'use strict';

const puppeteer = require('puppeteer');

function validatePublicUrl(input) {
  const url = new URL(input);

  if (!['http:', 'https:'].includes(url.protocol)) {
    throw new Error('Only HTTP and HTTPS URLs are supported.');
  }

  if (url.username || url.password) {
    throw new Error('URLs containing credentials are not allowed.');
  }

  const hostname = url.hostname.toLowerCase();
  if (
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname === '127.0.0.1' ||
    hostname === '::1' ||
    hostname === '0.0.0.0'
  ) {
    throw new Error('Local addresses are not supported.');
  }

  return url;
}

function htmlToText(html) {
  return html
    .replace(/<script\\b[^>]*>[\\s\\S]*?<\\/script>/gi, ' ')
    .replace(/<style\\b[^>]*>[\\s\\S]*?<\\/style>/gi, ' ')
    .replace(/<noscript\\b[^>]*>[\\s\\S]*?<\\/noscript>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\\s+/g, ' ')
    .trim();
}

function isCloudflareChallenge(html, title, status) {
  const sample = (String(title || '') + ' ' + String(html || '').slice(0, 250000)).toLowerCase();
  const challengeMarkers = [
    'just a moment...',
    'checking your browser',
    'attention required! | cloudflare',
    'cf-chl-',
    'challenge-platform',
    '/cdn-cgi/challenge-platform/'
  ];

  return challengeMarkers.some(marker => sample.includes(marker)) ||
    ([403, 429, 503].includes(status) && sample.includes('cloudflare'));
}

async function scrapePublicPage(input) {
  const url = validatePublicUrl(input);
  const username = process.env.BRIGHTDATA_BROWSER_API_USERNAME;
  const password = process.env.BRIGHTDATA_BROWSER_API_PASSWORD;

  if (!username || !password) {
    throw new Error(
      'Bright Data Browser API credentials are missing from Railway Variables.'
    );
  }

  const auth = `${encodeURIComponent(username)}:${encodeURIComponent(password)}`;
  const browserWSEndpoint = `wss://${auth}@brd.superproxy.io:9222`;

  let browser;

  try {
    browser = await puppeteer.connect({
      browserWSEndpoint
    });

    const page = await browser.newPage();
    const response = await page.goto(url.toString(), {
      waitUntil: 'domcontentloaded',
      timeout: 120000
    });

    const html = await page.content();

    if (typeof html !== 'string' || !html.trim()) {
      throw new Error('Bright Data Browser API returned an empty page.');
    }

    if (html.length > 2000000) {
      throw new Error('Website response exceeds the 2 MB limit.');
    }

    const title = (await page.title() || url.hostname)
      .replace(/[\\*_~`]/g, '')
      .trim()
      .slice(0, 180);

    const status = response ? response.status() : null;
    if (isCloudflareChallenge(html, title, status)) {
      throw new Error(
        'Cloudflare protection was detected. Bright Data returned a verification/challenge page rather than the requested content. This scraper does not bypass the challenge; use a permitted access method or complete verification manually.'
      );
    }

    return {
      title,
      text: htmlToText(html).slice(0, 4500),
      url: url.toString(),
      status
    };
  } finally {
    if (browser) {
      await browser.close().catch(() => {});
    }
  }
}

module.exports = { scrapePublicPage };
