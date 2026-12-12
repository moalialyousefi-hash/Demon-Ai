import http from "node:http";

const PORT = process.env.PORT || 3000;
const API_KEY = process.env.BROWSERLESS_API_KEY;

const server = http.createServer(async (req, res) => {
  // Healthcheck route for Railway
  if (req.method === "GET" && req.url === "/") {
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({ status: "ok" }));
  }

  // Scrape endpoint: POST /scrape with {"url": "https://..."}
  if (req.method === "POST" && req.url === "/scrape") {
    if (!API_KEY) {
      res.writeHead(500, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ error: "Missing BROWSERLESS_API_KEY" }));
    }

    let body = "";
    for await (const chunk of req) body += chunk;

    try {
      const { url: targetUrl } = JSON.parse(body || "{}");
      if (!targetUrl) {
        res.writeHead(400, { "Content-Type": "application/json" });
        return res.end(JSON.stringify({ error: "Missing target url" }));
      }

      const endpoint = new URL("https://production-lon.browserless.io/unblock");
      endpoint.searchParams.set("token", API_KEY);
      endpoint.searchParams.set("proxy", "residential");

      const blRes = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: targetUrl,
          content: true,
          cookies: true,
        }),
        signal: AbortSignal.timeout(120000),
      });

      if (!blRes.ok) {
        const errText = await blRes.text();
        res.writeHead(blRes.status, { "Content-Type": "application/json" });
        return res.end(JSON.stringify({ error: errText }));
      }

      const { content, cookies } = await blRes.json();
      const clearance = cookies?.find((c) => c.name === "cf_clearance");

      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(
        JSON.stringify({
          htmlLength: content?.length ?? 0,
          cfClearanceReceived: Boolean(clearance),
          content,
        })
      );
    } catch (err) {
      res.writeHead(500, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ error: err.message }));
    }
  }

  res.writeHead(404, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ error: "Not found" }));
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`Server listening on port ${PORT}`);
});
