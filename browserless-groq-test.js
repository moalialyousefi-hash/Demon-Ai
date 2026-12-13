'use strict';

const puppeteer = require('puppeteer');

const GROQ_API_URL = 'https://api.groq.com/openai/v1/chat/completions';
const GROQ_MODEL = process.env.GROQ_VISION_MODEL || 'qwen/qwen3.8-27b';

function validatePublicUrl(input) {
  let url;
  try {
    url = new URL(input);
  } catch {
    throw new Error('Enter a valid public HTTP or HTTPS URL.');
  }
  if (!['http:', 'https:'].includes(url.protocol)) {
    throw new Error('Only HTTP and HTTPS URLs are supported.');
  }
  if (url.username || url.password) {
    throw new Error('URLs containing credentials are not allowed.');
  }
  const host = url.hostname.toLowerCase();
  if (host === 'localhost' || host.endsWith('.localhost') ||
      host === '127.0.0.1' || host === '::1' || host === '0.0.0.0') {
    throw new Error('Local addresses are not supported.');
  }
  return url;
}

function requiredEnv(name) {
  const value = process.env[name];
  if (!value || !value.trim()) {
    throw new Error('Missing ' + name + '. Add it in Railway Variables.');
  }
  return value.trim();
}

async function getBrowser() {
  const raw = (process.env.BROWSER_WS_ENDPOINT || process.env.BROWSERLESS_URL || '').trim();
  if (!raw) {
    throw new Error('Missing BROWSERLESS_URL in Railway Variables.');
  }
  const endpoint = raw.startsWith('ws')
    ? raw
    : 'wss://production-lon.browserless.io?token=' + encodeURIComponent(raw);
  return puppeteer.connect({ browserWSEndpoint: endpoint, protocolTimeout: 60000 });
}

function detectCloudflareBlock(title, bodyText, html) {
  const sample = [title, bodyText, html].join('\n').toLowerCase();
  const indicators = [
    'just a moment',
    'checking your browser',
    'verify you are human',
    'performing security verification',
    'attention required',
    'cf-chl-',
    'challenge-platform',
    'cloudflare ray id',
    'enable javascript and cookies to continue'
  ];
  const matches = indicators.filter(item => sample.includes(item));
  return {
    blocked: matches.length > 0,
    provider: matches.length > 0 ? 'Cloudflare (likely)' : null,
    indicators: matches
  };
}

async function analyzeScreen(goal, base64Jpeg, cloudflare = { blocked: false, indicators: [] }) {
  const apiKey = requiredEnv('GROQ_API_KEY');
  if (typeof base64Jpeg !== 'string' || !base64Jpeg.length) {
    throw new Error('A JPEG screenshot encoded as base64 is required.');
  }

  const response = await fetch(GROQ_API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer ' + apiKey
    },
    body: JSON.stringify({
      model: GROQ_MODEL,
      temperature: 0.2,
      max_completion_tokens: 1200,
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content: 'You are a visual webpage analyst. Analyze the supplied screenshot. Identify whether it shows a Cloudflare challenge, access-denied page, CAPTCHA, or ordinary webpage. Explain only what is visible and suggest safe next steps, such as completing verification manually or contacting the site owner. Never bypass, solve, automate, or evade a challenge or access control. Return JSON with keys summary, nextStep, cloudflareBlocked.'
        },
        {
          role: 'user',
          content: [
            {
              type: 'text',
              text: 'Goal: ' + String(goal || 'Summarise this public webpage').slice(0, 1000) +
                '\nCloudflare indicators detected in page markup: ' + JSON.stringify(cloudflare)
            },
            { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,' + base64Jpeg } }
          ]
        }
      ]
    }),
    signal: AbortSignal.timeout(60000)
  });

  if (!response.ok) {
    const detail = (await response.text()).slice(0, 1500);
    throw new Error('Groq API returned HTTP ' + response.status + ': ' + detail);
  }

  const payload = await response.json();
  const answer = payload.choices?.[0]?.message?.content;
  if (!answer) throw new Error('Groq returned an empty response.');
  try {
    return JSON.parse(answer);
  } catch {
    return { summary: answer, nextStep: 'Review the page manually.' };
  }
}

async function inspectMyApp(targetUrl, goal) {
  const url = validatePublicUrl(targetUrl);
  const browser = await getBrowser();
  let page;
  try {
    page = await browser.newPage();
    await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
    const response = await page.goto(url.toString(), {
      waitUntil: 'domcontentloaded',
      timeout: 30000
    }).catch(error => {
      if (error.name === 'TimeoutError') return null;
      throw error;
    });
    const title = await page.title().catch(() => '');
    const pageText = await page.evaluate(() => document.body?.innerText || '').catch(() => '');
    const html = await page.content().catch(() => '');
    const cloudflare = detectCloudflareBlock(title, pageText, html);
    const screenshot = await page.screenshot({
      type: 'jpeg',
      quality: 85,
      encoding: 'base64',
      fullPage: false
    });
    const analysis = await analyzeScreen(goal, screenshot, cloudflare);
    return {
      url: url.toString(),
      title,
      httpStatus: response ? response.status() : null,
      cloudflare,
      screenshotAnalyzedByGroq: true,
      analysis
    };
  } finally {
    if (page) await page.close().catch(() => {});
    browser.disconnect();
  }
}

module.exports = { getBrowser, analyzeScreen, inspectMyApp, detectCloudflareBlock };
