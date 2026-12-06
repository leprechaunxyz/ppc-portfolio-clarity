import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const source = await readFile(new URL("../public/sw.js", import.meta.url), "utf8");

async function clickNotification(url) {
  const listeners = {};
  let navigated = "";
  let pending;
  const client = {
    focus: async () => {},
    navigate: async target => { navigated = target; },
  };
  const self = {
    location: { origin: "https://ppc-portfolio-clarity.vercel.app" },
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
