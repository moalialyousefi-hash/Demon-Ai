const puppeteer = require('puppeteer');

const BROWSERLESS_URL = (process.env.BROWSERLESS_URL || '').trim();

async function connectBrowser() {
  if (BROWSERLESS_URL) {
    return await puppeteer.connect({
      browserWSEndpoint: BROWSERLESS_URL,
      protocolTimeout: 25000,
    });
  }

  return await puppeteer.launch({
    headless: true,
    protocolTimeout: 25000,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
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

module.exports = { connectBrowser, runWithDiagnostics };
