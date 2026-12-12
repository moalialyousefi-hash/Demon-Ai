'use strict';

const { bdclient } = require('@brightdata/sdk');

function validatePublicUrl(input) {
  const url = new URL(input);

  if (!['http:', 'https:'].includes(url.protocol)) {
    throw new Error('Only HTTP and HTTPS URLs are supported.');
  }

  if (url.username || url.password) {
    throw new Error('URLs containing credentials are not allowed.');
  }

  if (
    url.hostname === 'localhost' ||
    url.hostname.endsWith('.localhost') ||
    url.hostname === '127.0.0.1' ||
    url.hostname === '::1' ||
    url.hostname === '0.0.0.0'
  ) {
    throw new Error('Local addresses are not supported.');
  }

  return url;
}

function htmlToText(html) {
  return html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

async function scrapePublicPage(input) {
  const url = validatePublicUrl(input);
  const apiKey = process.env.BRIGHTDATA_API_KEY;

  if (!apiKey) {
    throw new Error('BRIGHTDATA_API_KEY is missing from Railway Variables.');
  }

  const client = new bdclient({
    apiKey,
    webUnlockerZone:
      process.env.BRIGHTDATA_WEB_UNLOCKER_ZONE || 'sdk_unlocker'
  });

  try {
    const result = await client.scrapeUrl(url.toString());

    const html = typeof result === 'string'
      ? result
      : result?.data || result?.content || result?.html || '';

    if (typeof html !== 'string' || !html.trim()) {
      throw new Error('Bright Data returned an empty or unexpected response.');
    }

    if (html.length > 2000000) {
      throw new Error('Website response exceeds the 2 MB limit.');
    }

    const title = (
      html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]
      || url.hostname
    )
      .replace(/<[^>]+>/g, '')
      .replace(/&amp;/gi, '&')
      .trim()
      .slice(0, 180);

    return {
      title,
      text: htmlToText(html).slice(0, 4500),
      url: url.toString()
    };
  } finally {
    if (typeof client.close === 'function') {
      await client.close();
    }
  }
}

module.exports = { scrapePublicPage };
