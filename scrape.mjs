import Browserless from "@browserless.io/bap-ts";

const browser = Browserless.connect({
  browserWSEndpoint: "wss://production-sfo.browserless.io/stealth/bql",
  token: process.env.BROWSERLESS_API_KEY,
  timeout: 60000,
});

try {
  const page = await browser.newPage();
  await page.proxy({ sticky: true });
  await page.goto("https://nowsecure.nl", { waitUntil: "firstContentfulPaint" });

  const challenge = await page.solve({ type: "cloudflare" });
  console.log("Challenge:", challenge);

  const { text } = await page.text({ selector: "body" });
  console.log("Page text:", text.slice(0, 200));
} finally {
  await browser.close();
}
