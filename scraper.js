const net = require('net');

function validatePublicUrl(input) {
  let url;
  try { url = new URL(input); } catch { throw new Error('Please provide a valid public webpage URL.'); }
  if (!['http:', 'https:'].includes(url.protocol)) throw new Error('Only public HTTP and HTTPS webpages are supported.');
  if (url.username || url.password) throw new Error('URLs containing login credentials are not supported.');
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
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
    if (host === '::1' || host.startsWith('fc') || host.startsWith('fd') || host.startsWith('fe8') ||
        host.startsWith('fe9') || host.startsWith('fea') || host.startsWith('feb')) {
      throw new Error('Private and reserved IP addresses are not supported.');
    }
  }
  return url;
}

function htmlToText(html) {
  return String(html)
    .replace(/<(script|style|noscript|svg|iframe)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<(br|\/p|\/div|\/li|\/h[1-6]|\/tr)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Math.min(Number(n), 0x10ffff)))
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s+/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

async function scrapePublicPage(input) {
  const url = validatePublicUrl(input);
  const apiKey = process.env.SCRAPERAPI_KEY;
  if (!apiKey) throw new Error('ScraperAPI is not configured. Add SCRAPERAPI_KEY in Railway Variables.');
  const endpoint = new URL('https://api.scraperapi.com/');
  endpoint.searchParams.set('api_key', apiKey);
  endpoint.searchParams.set('url', url.toString());
  const response = await fetch(endpoint, {
    method: 'GET',
    headers: { 'Accept': 'text/html,application/xhtml+xml' },
    signal: AbortSignal.timeout(45000)
  });
  if (!response.ok) throw new Error('ScraperAPI returned HTTP ' + response.status + '. Check your API key and plan limits.');
  const html = await response.text();
  if (html.length > 2_000_000) throw new Error('The webpage is too large to process (2 MB limit).');
  const title = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || url.hostname)
    .replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').trim().slice(0, 180);
  const text = htmlToText(html).slice(0, 4500);
  return { title, text, url: url.toString() };
}

module.exports = { scrapePublicPage };
