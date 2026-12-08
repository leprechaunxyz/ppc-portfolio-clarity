import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const source = await readFile(new URL("../public/sw.js", import.meta.url), "utf8");

async function clickNotification(url, origin = "https://ppc-portfolio-clarity.vercel.app") {
  const listeners = {};
  let navigated = "";
  let pending;
  const client = {
    focus: async () => {},
    navigate: async target => { navigated = target; },
  };
  const self = {
    location: { origin },
    registration: { pushManager: { getSubscription: async () => null } },
    clients: {
      matchAll: async () => [client],
      openWindow: async target => { navigated = target; },
    },
    addEventListener: (name, callback) => { listeners[name] = callback; },
  };
  vm.runInNewContext(source, { self, URL, console });
  listeners.notificationclick({
    notification: { data: { url }, close() {} },
    waitUntil: promise => { pending = promise; },
  });
  await pending;
  return navigated;
}

test("push notification clicks translate legacy hash routes into native Next.js paths", async () => {
  assert.equal(
    await clickNotification("https://ppc-portfolio-clarity.vercel.app/#/watchlist"),
    "https://ppc-portfolio-clarity.vercel.app/watchlist",
  );
});

test("push notification clicks reject cross-origin destinations", async () => {
  assert.equal(
    await clickNotification("https://attacker.example/#/settings"),
    "https://ppc-portfolio-clarity.vercel.app/watchlist",
  );
});

test("push notification clicks preserve valid same-origin native routes", async () => {
  assert.equal(
    await clickNotification("https://ppc-portfolio-clarity.vercel.app/money-train?view=tracked"),
    "https://ppc-portfolio-clarity.vercel.app/money-train?view=tracked",
  );
});


test("relative push destinations resolve on the active preview or production origin", async () => {
  const previewOrigin = "https://ppc-portfolio-clarity-preview.leprechaunxyz.workers.dev";
  assert.equal(
    await clickNotification("/intelligence?tab=research&q=AAPLC", previewOrigin),
    previewOrigin + "/intelligence?tab=research&q=AAPLC",
  );
  const worker = await readFile(new URL("../workers/ppc-clarity-data.js", import.meta.url), "utf8");
  assert.match(worker, /url:"\/intelligence\?tab=research&q="/);
  assert.doesNotMatch(worker, /url:"https:\/\/ppc-portfolio-clarity\.vercel\.app\/intelligence/);
});
