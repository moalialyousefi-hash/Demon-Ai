'use strict';

const { BrightDataClient } = require('@brightdata/sdk');

function validatePublicUrl(input) {
  const url = new URL(input);

  if (!['http:', 'https:'].includes(url.protocol)) {
    throw new Error('Only HTTP and HTTPS URLs are supported.');
  }

  if (url.username || url.password) {
    throw new Error('URLs containing credentials are not allowed.');
  }

  return url;
}

async function scrapePublicPage(input) {
  const url = validatePublicUrl(input);
  const apiKey = process.env.BRIGHTDATA_API_KEY;

  if (!apiKey) {
    throw new Error('BRIGHTDATA_API_KEY is missing from Railway Variables.');
  }

  const client = new BrightDataClient(apiKey, {
    zone: process.env.BRIGHTDATA_ZONE || 'web_unlocker1'
  });

  const result = await client.webUnlocker.unlock(url.toString());

  const html = typeof result === 'string'
    ? result
    : result?.body || result?.data || '';

  if (!html || typeof html !== 'string') {
    throw new Error('Bright Data returned no HTML content.');
  }

  if (html.length > 2000000) {
    throw new Error('Website response exceeds the 2 MB limit.');
  }

  const title = (
    html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]
    || url.hostname
  )
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .trim()
    .slice(0, 180);

  const text = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 4500);

  return {
    title,
    text,
    url: url.toString()
  };
}

module.exports = { scrapePublicPage };
