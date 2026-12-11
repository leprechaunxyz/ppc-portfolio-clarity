import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";

const port = 3187;
const origin = "http://127.0.0.1:" + port;
const routes = [
  ["/", "Build your stock basket."],
  ["/overview", "Overview"],
  ["/watchlist", "Companies you follow"],
  ["/portfolio", "Portfolio"],
  ["/indexes", "Build your basket"],
  ["/markets", "Prices"],
  ["/trade", "Buy or sell stock-linked tokens"],
  ["/intelligence", "Company research"],
  ["/intelligence?tab=dossiers", "Company reports"],
  ["/intelligence?tab=connections", "Related tokens"],
  ["/intelligence?tab=evidence", "Sources"],
  ["/intelligence?tab=signals", "Updates"],
  ["/research", "Company research"],
  ["/signals", "Updates"],
  ["/investigations", "Research notes"],
  ["/dossiers", "Company reports"],
  ["/connections", "Related tokens"],
  ["/evidence", "Sources"],
  ["/saved-companies", "Companies you follow"],
  ["/money-train", "Companies you follow"],
  ["/settings", "Settings"],
];

const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(port)], {
  cwd: process.cwd(),
  env: { ...process.env, PORT: String(port) },
  stdio: "ignore",
});

try {
  let ready = false;
  for (let attempt = 0; attempt < 60; attempt++) {
    if (server.exitCode !== null) throw new Error("Next.js production server exited before becoming ready.");
    try {
      const response = await fetch(origin + "/overview");
      if (response.status === 200) { ready = true; break; }
    } catch {}
    await delay(250);
  }
  assert.equal(ready, true, "Next.js production server did not become ready.");

  for (const [path, expected] of routes) {
    const response = await fetch(origin + path);
    assert.equal(response.status, 200, path + " should return HTTP 200");
    assert.match(response.headers.get("content-type") || "", /text\/html/i, path + " should render HTML");
    const html = await response.text();
    assert.match(html, /<html[^>]*data-theme="light"/i, path + " should use the native light theme");
    assert.match(html, /<body[\s>]/i, path + " should contain a rendered document body");
    assert.ok(html.includes(expected), path + " should render its expected page content");
    if (path === "/") {
      assert.ok(html.toLowerCase().includes("from your idea to a clear plan"), "landing page should explain the product workflow");
      assert.ok(html.toLowerCase().includes("what baskfolio shows you"), "landing page should explain its evidence standard");
      assert.ok(!html.includes("SAMPLE WORKSPACE"), "landing page should not render the dashboard preview");
    }
    if (path === "/portfolio") {
      assert.ok(html.includes("Public wallet address to scan"), "portfolio should request a real public wallet address");
      assert.ok(!html.includes("SIMULATED SAMPLE"), "portfolio should not render simulated sample holdings");
    }
    if (path !== "/") {
      assert.ok(html.includes("Connect wallet"), path + " should expose the shared wallet control");
      assert.ok(html.includes("Cloud Sync"), path + " should expose the shared Cloud Sync panel");
    }
    process.stdout.write("PASS " + path + "\n");
  }

  const verificationRoute = await fetch(origin + "/api/verification?addresses=invalid");
  assert.equal(verificationRoute.status, 400, "Keldrin verification route should reject malformed contract addresses");
  const verificationPayload = await verificationRoute.json();
  assert.match(verificationPayload.error || "", /valid Base contract addresses/i);

  const tradeStatus = await fetch(origin + "/api/trade-quote");
  assert.equal(tradeStatus.status, 200, "trade quote endpoint should expose its safe configuration status");
  const tradeStatusPayload = await tradeStatus.json();
  assert.equal(tradeStatusPayload.chainId, 8453, "trade routing must remain Base-only");
  for (const endpoint of ["investigations", "rwa-eligibility", "swap", "execute", "orders", "transactions"]) {
    const response = await fetch(origin + "/api/" + endpoint);
    assert.equal(response.status, 404, "retired endpoint /api/" + endpoint + " must remain unavailable");
  }

  process.stdout.write("Verified " + routes.length + " native Next.js routes.\n");
} finally {
  server.kill("SIGTERM");
}
