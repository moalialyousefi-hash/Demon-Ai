const puppeteer = require('puppeteer');

const BROWSERLESS_URL = process.env.BROWSERLESS_URL; // e.g. wss://chrome.browserless.io?token=YOUR_TOKEN
const GROQ_API_KEY = process.env.GROQ_API_KEY;
const GROQ_MODEL = 'meta-llama/llama-4-scout-17b-16e-instruct';

async function getBrowser() {
  if (BROWSERLESS_URL) {
    return puppeteer.connect({ browserWSEndpoint: BROWSERLESS_URL });
  }
  return puppeteer.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });
}

async function analyzeScreen(goal, base64Jpeg) {
  if (!GROQ_API_KEY) throw new Error('Missing GROQ_API_KEY');

  const res = await fetch('https://groq.com', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${GROQ_API_KEY}`,
    },
    body: JSON.stringify({
      model: GROQ_MODEL,
      temperature: 0,
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content: 'Analyze the UI screenshot and return JSON: {"summary": string, "nextStep": string}',
        },
        {
          role: 'user',
          content: [
            { type: 'text', text: `Goal: ${goal}` },
            { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${base64Jpeg}` } },
          ],
        },
      ],
    }),
  });

  if (!res.ok) throw new Error(`Groq error ${res.status}: ${await res.text()}`);
  const data = await res.json();
  return JSON.parse(data.choices[0].message.content);
}

async function inspectMyApp(targetUrl, goal) {
  const browser = await getBrowser();
  const page = await browser.newPage();
  try {
    await page.setViewport({ width: 1280, height: 800, deviceScaleFactor: 1 });
    await page.goto(targetUrl, { waitUntil: 'networkidle2', timeout: 25000 });
    const shot = await page.screenshot({ type: 'jpeg', quality: 80, encoding: 'base64' });
    return await analyzeScreen(goal, shot);
  } finally {
    await page.close().catch(() => {});
    if (BROWSERLESS_URL) browser.disconnect();
    else await browser.close().catch(() => {});
  }
}

module.exports = { getBrowser, analyzeScreen, inspectMyApp };
