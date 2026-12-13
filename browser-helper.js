const puppeteer = require('puppeteer');

// Format: wss://brd-customer-hl_6e5d66d3-zone-scraping_browser1:YOUR_PASSWORD@brd.superproxy.io:9222
const BRIGHTDATA_WSS = (process.env.BRIGHTDATA_WSS || '').trim();
const BROWSERLESS_URL = (process.env.BROWSERLESS_URL || '').trim();

function getWsEndpoint() {
  if (BRIGHTDATA_WSS) {
    return BRIGHTDATA_WSS.startsWith('ws')
      ? BRIGHTDATA_WSS
      : `wss://${BRIGHTDATA_WSS}@brd.superproxy.io:9222`;
  }
  if (BROWSERLESS_URL) {
    return BROWSERLESS_URL.startsWith('ws')
      ? BROWSERLESS_URL
      : `wss://production-lon.browserless.io?token=${BROWSERLESS_URL}`;
  }
  return null;
}

async function connectBrowser() {
  const wsEndpoint = getWsEndpoint();
  if (wsEndpoint) {
    return await puppeteer.connect({
      browserWSEndpoint: wsEndpoint,
      protocolTimeout: 60000,
    });
  }

  return await puppeteer.launch({
    headless: true,
    protocolTimeout: 25000,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
  });
}

async function runWithDiagnostics(targetUrl, taskFn, timeoutMs = 45000) {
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
        await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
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
      if (BRIGHTDATA_WSS) await browser.close().catch(() => {});
      else if (BROWSERLESS_URL) browser.disconnect();
      else await browser.close().catch(() => {});
    }
  }
}

module.exports = { connectBrowser, runWithDiagnostics };
