const endpoint = new URL("https://browserless.io");
endpoint.searchParams.set("token", process.env.BROWSERLESS_API_KEY);
endpoint.searchParams.set("proxy", "residential");

const res = await fetch(endpoint, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    url: "https://nowsecure.nl",
    content: true,
    cookies: true,
  }),
  signal: AbortSignal.timeout(120000),
});

if (!res.ok) {
  throw new Error(`HTTP ${res.status}: ${await res.text()}`);
}

const { content, cookies } = await res.json();
console.log("HTML length:", content?.length);
console.log("cf_clearance:", cookies?.find((c) => c.name === "cf_clearance") ? "received" : "missing");
