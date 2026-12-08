const puppeteer = require('puppeteer');

const BROWSERLESS_URL = process.env.BROWSERLESS_URL; // e.g. wss://chrome.browserless.io?token=YOUR_TOKEN
const GROQ_API_KEY = process.env.GROQ_API_KEY;
const GROQ_MODEL = 'meta-llama/qwen/qwen3.8-27b-17b-16e-instruct';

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

async function loginToOwnApp(page, { loginUrl, username, password, cookies = [] }) {
  if (cookies.length > 0) {
    await page.setCookie(...cookies);
  }

  await page.goto(loginUrl, { waitUntil: 'networkidle2', timeout: 25000 });

  // Skip login form if session cookies already authenticated the user
  const hasPasswordField = await page.$('input[type="password"]');
  const hasUserField = await page.$('input[type="email"], input[type="text"], input[name*="user" i]');
  if (!hasPasswordField && !hasUserField) {
    return { status: 'already_authenticated', cookies: await page.cookies() };
  }

  // Step 1: Fill username/email if present
  if (hasUserField) {
    await hasUserField.click({ clickCount: 3 });
    await hasUserField.type(username, { delay: 25 });
  }

  // Step 2: Handle split two-step login flows where password appears after submitting username
  let passInput = await page.$('input[type="password"]');
  if (!passInput) {
    await page.keyboard.press('Enter');
    passInput = await page.waitForSelector('input[type="password"]', { visible: true, timeout: 10000 });
  }

  // Step 3: Fill password and wait for navigation or network idle
  await passInput.click({ clickCount: 3 });
  await passInput.type(password, { delay: 25 });
  await Promise.all([
    page.waitForNavigation({ waitUntil: 'networkidle2', timeout: 15000 }).catch(() => {}),
    page.keyboard.press('Enter'),
  ]);

  const shot = await page.screenshot({ type: 'jpeg', quality: 80, encoding: 'base64' });
  const verification = await analyzeScreen('Verify if login succeeded or if an error message is displayed.', shot);

  return {
    status: 'login_attempted',
    verification,
    cookies: await page.cookies(),
  };
}

module.exports = { getBrowser, analyzeScreen, inspectMyApp, loginToOwnApp };

async function optimizePageSpeed(page) {
  await page.setRequestInterception(true);
  page.on('request', (req) => {
    const type = req.resourceType();
    if (['image', 'font', 'media'].includes(type)) {
      req.abort();
    } else {
      req.continue();
    }
  });
}

module.exports = { getBrowser, analyzeScreen, inspectMyApp, loginToOwnApp, optimizePageSpeed };
