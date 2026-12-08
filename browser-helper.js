const net = require('node:net');
const puppeteer = require('puppeteer');

function validatePublicUrl(input) {
  let url;
  try { url = new URL(input); } catch { throw new Error('Please provide a valid public webpage URL.'); }
  if (!['http:', 'https:'].includes(url.protocol)) throw new Error('Only public HTTP and HTTPS webpages are supported.');
  if (url.username || url.password) throw new Error('URLs containing login credentials are not supported.');
  const host = url.hostname.toLowerCase().replace(/^\\[|\\]$/g, '');
  if (!host || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) {
    throw new Error('Private and local network addresses are not supported.');
  }
  if (net.isIP(host) === 4) {
    const [a,b] = host.split('.').map(Number);
    if (a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) ||
        (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) ||
        (a === 100 && b >= 64 && b <= 127) || a >= 224) {
      throw new Error('Private and reserved IP addresses are not supported.');
    }
  } else if (net.isIP(host) === 6) {
    if (host === '::1' || host.startsWith('fc') || host.startsWith('fd') || host.startsWith('fe8') || host.startsWith('fe9') || host.startsWith('fea') || host.startsWith('feb')) {
      throw new Error('Private and reserved IP addresses are not supported.');
    }
  }
  return url;
}

async function inspectPublicPage(input) {
  const url = validatePublicUrl(input);
  const endpoint = (process.env.BROWSER_WS_ENDPOINT || process.env.BROWSERLESS_URL || '').trim();
  if (!endpoint) throw new Error('Browser API is not configured. Add BROWSER_WS_ENDPOINT in Railway Variables.');
  const browser = await puppeteer.connect({ browserWSEndpoint: endpoint, protocolTimeout: 25000 });
  let page;
  try {
    page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 800 });
    await page.goto(url.toString(), { waitUntil: 'domcontentloaded', timeout: 20000 });
    const result = await page.evaluate(() => ({
      title: document.title || location.hostname,
      text: (document.body?.innerText || '').replace(/\\s+/g, ' ').trim().slice(0, 1800)
    }));
    return { ...result, url: url.toString() };
  } finally {
    if (page) await page.close().catch(() => {});
    browser.disconnect();
  }
}

module.exports = { inspectPublicPage };
