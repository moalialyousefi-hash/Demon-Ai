'use strict';

const puppeteer = require('puppeteer');
const { validatePublicUrl } = require('./browser-helper');

const GROQ_API_URL = 'https://api.groq.com/openai/v1/chat/completions';
const GROQ_MODEL = process.env.GROQ_VISION_MODEL || 'qwen/qwen3.8-27b';

function requiredEnv(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing ${name}. Add it in Railway Variables.`);
  return value;
}

async function getBrowser() {
  const endpoint = (process.env.BROWSER_WS_ENDPOINT || process.env.BROWSERLESS_URL || '').trim();
  if (!endpoint) throw new Error('Missing BROWSER_WS_ENDPOINT (or BROWSERLESS_URL) in Railway Variables.');
  return puppeteer.connect({ browserWSEndpoint: endpoint, protocolTimeout: 60000 });
}

async function analyzeScreen(goal, base64Jpeg) {
  const apiKey = requiredEnv('GROQ_API_KEY');
  if (typeof base64Jpeg !== 'string' || !base64Jpeg.length) {
    throw new Error('A JPEG screenshot encoded as base64 is required.');
  }

  const response = await fetch(GROQ_API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: GROQ_MODEL,
      temperature: 0.2,
      max_completion_tokens: 1200,
      reasoning_effort: 'high',
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content: 'You are a visual webpage analyst. Describe the visible page and suggest a safe, ordinary next step. Do not attempt to bypass access controls, CAPTCHAs, sign-in checks, or other site restrictions. Return JSON with keys summary and nextStep.',
        },
        {
          role: 'user',
          content: [
            { type: 'text', text: `Goal: ${String(goal || 'Summarise this public webpage').slice(0, 1000)}` },
            { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${base64Jpeg}` } },
          ],
        },
      ],
    }),
  });

  if (!response.ok) {
    const detail = (await response.text()).slice(0, 1500);
    throw new Error(`Groq API returned HTTP ${response.status}: ${detail}`);
  }

  const payload = await response.json();
  const text = payload.choices?.[0]?.message?.content;
  if (!text) throw new Error('Groq returned an empty response.');
  try {
    return JSON.parse(text);
  } catch {
    return { summary: text, nextStep: 'Review the page manually.' };
  }
}

async function inspectMyApp(targetUrl, goal) {
  const url = validatePublicUrl(targetUrl);
  const browser = await getBrowser();
  let page;
  try {
    page = await browser.newPage();
    await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
    await page.goto(url.toString(), { waitUntil: 'domcontentloaded', timeout: 30000 });
    const screenshot = await page.screenshot({
      type: 'jpeg',
      quality: 85,
      encoding: 'base64',
      fullPage: false,
    });
    const analysis = await analyzeScreen(goal, screenshot);
    return { url: url.toString(), title: await page.title(), analysis };
  } finally {
    if (page) await page.close().catch(() => {});
    browser.disconnect();
  }
}

module.exports = { getBrowser, analyzeScreen, inspectMyApp };
