const puppeteer = require('puppeteer');

const BRIGHTDATA_WSS = (process.env.BRIGHTDATA_WSS || '').trim();
const BROWSERLESS_URL = (process.env.BROWSERLESS_URL || '').trim();

function formatBrowserlessUrl(raw) {
  if (!raw) return null;
  return raw.startsWith('ws') ? raw : `wss://production-lon.browserless.io?token=${raw}`;
}

function formatBrightDataUrl(raw) {
  if (!raw) return null;
  return raw.startsWith('ws') ? raw : `wss://${raw}@brd.superproxy.io:9222`;
}

// 1. Default connection: Uses Browserless (for regular scraping/tasks)
async function connectBrowser() {
  const wsEndpoint = formatBrowserlessUrl(BROWSERLESS_URL);
  if (wsEndpoint) {
    return await puppeteer.connect({
      browserWSEndpoint: wsEndpoint,
      protocolTimeout: 25000,
    });
  }

  return await puppeteer.launch({
    headless: true,
    protocolTimeout: 25000,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
  });
}

// 2. Bright Data connection: Uses Scraping Browser (for login + CAPTCHA solving)
async function connectBrightDataBrowser() {
  const wsEndpoint = formatBrightDataUrl(BRIGHTDATA_WSS);
  if (!wsEndpoint) {
    throw new Error('BRIGHTDATA_WSS is missing in Railway Variables');
  }
  return await puppeteer.connect({
    browserWSEndpoint: wsEndpoint,
    protocolTimeout: 60000,
  });
}

async function runWithDiagnostics(targetUrl, taskFn, timeoutMs = 30000) {
  let browser = null;
  let page = null;

  const timer = new Promise((_, reject) =>
    setTimeout(() => reject(new Error(`Task timed out after ${timeoutMs / 1000}s`)), timeoutMs)
  );

  try {
    return await Promise.race([
      (async () => {
        browser = await connectBrowser();
        page = await browser.newPage();
        await page.setViewport({ width: 1280, height: 800, deviceScaleFactor: 1 });
        await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 15000 });
        return await taskFn(page);
      })(),
      timer,
    ]);
  } catch (err) {
    let errorScreenshot = null;
    if (page) {
      errorScreenshot = await Promise.race([
        page.screenshot({ type: 'jpeg', quality: 80 }),
        new Promise((r) => setTimeout(() => r(null), 4000)),
      ]).catch(() => null);
    }
    throw Object.assign(err, { screenshot: errorScreenshot });
  } finally {
    if (page) await page.close().catch(() => {});
    if (browser) {
      if (BROWSERLESS_URL) browser.disconnect();
      else await browser.close().catch(() => {});
    }
  }
}

module.exports = { connectBrowser, connectBrightDataBrowser, runWithDiagnostics };
