import test from "node:test";
import assert from "node:assert/strict";
import worker from "../workers/ppc-clarity-data.js";

const token = "0x1111111111111111111111111111111111111111";
const wallet = "0x2222222222222222222222222222222222222222";
const external = "0x3333333333333333333333333333333333333333";
const hash = "0x" + "a".repeat(64);

function makeEnv(initialState, subscriptions = [{
  user_id: wallet, symbol: "AAPLC", token_address: token,
  min_priority: "all", notify_elevated: 1, notify_standard: 1,
}]) {
  const state = {
    last_scanned_block: 100,
    status: "success",
    error: null,
    pending_from_block: null,
    pending_to_block: null,
    page_key: null,
    page_key_updated_at: null,
    ...initialState,
  };
  const events = new Map();
  const eventRows = [];
  const rpcCalls = [];
  const columns = [
    "address", "symbol", "last_scanned_block", "last_checked_at", "status",
    "error", "pending_from_block", "pending_to_block", "page_key", "page_key_updated_at",
  ];
  const DB = {
    prepare(sql) {
      let args = [];
      const statement = {
        bind(...values) { args = values; return statement; },
        async all() {
          if (sql.includes("FROM alert_subscriptions s LEFT JOIN alert_preferences")) {
            return { results: subscriptions };
          }
          if (sql.includes("SELECT address,decimals,last_checked_at FROM token_monitoring_state")) {
            return { results: [{ address: token, decimals: 6, last_checked_at: new Date().toISOString() }] };
          }
          if (sql.includes("PRAGMA table_info(token_transfer_monitor_state)")) {
            return { results: columns.map(name => ({ name })) };
          }
          if (sql.includes("SELECT endpoint,p256dh,auth FROM alert_push_subscriptions")) {
            return { results: [] };
          }
          return { results: [] };
        },
        async first() {
          if (sql.includes("SELECT last_scanned_block,last_checked_at,status,pending_from_block")) {
            return { ...state };
          }
          if (sql.includes("SELECT email,enabled,cadence,last_digest_at FROM alert_email_preferences")) {
            return null;
          }
          return null;
        },
        async run() {
          if (sql.startsWith("INSERT INTO token_transfer_monitor_state")) {
            Object.assign(state, {
              last_scanned_block: args[2],
              last_checked_at: args[3],
              status: args[4],
              error: args[5],
            });
            return { meta: { changes: 1 } };
          }
          if (sql.startsWith("UPDATE token_transfer_monitor_state SET pending_from_block=?")) {
            Object.assign(state, {
              pending_from_block: args[0],
              pending_to_block: args[1],
              page_key: args[2],
              page_key_updated_at: args[3],
            });
            return { meta: { changes: 1 } };
          }
          if (sql.startsWith("UPDATE token_transfer_monitor_state SET pending_from_block=NULL")) {
            Object.assign(state, {
              pending_from_block: null,
              pending_to_block: null,
              page_key: null,
              page_key_updated_at: null,
            });
            return { meta: { changes: 1 } };
          }
          if (sql.startsWith("INSERT INTO alert_events")) {
            const key = args[1] + ":" + args[3];
            if (events.has(key)) return { meta: { changes: 0 } };
            events.set(key, true);
            eventRows.push({ userId: args[1], eventKey: args[3], type: args[4], title: args[5] });
            return { meta: { changes: 1 } };
          }
          return { meta: { changes: 1 } };
        },
      };
      return statement;
    },
  };
  return { env: { DB, BASE_RPC_URL: "https://alchemy.example/v2/free-tier" }, state, eventRows, rpcCalls };
}

function rpcResponse(result, status = 200) {
  return new Response(JSON.stringify(result), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function makeTransfer() {
  return {
    category: "erc20",
    uniqueId: hash + ":log:0",
    hash,
    blockNum: "0x100",
    from: wallet,
    to: external,
    rawContract: { address: token, value: "0xf4240", decimal: "0x6" },
  };
}

function scheduledAt(minute) {
  return Date.UTC(2026, 11, 8, 11, minute, 0);
}

test("a failed Transfers API request preserves the cursor and the next scheduled run retries the same range", async () => {
  const mock = makeEnv({ last_scanned_block: 100 });
  const originalFetch = globalThis.fetch;
  let failTransfersOnce = true;
  const requests = [];
  globalThis.fetch = async (_url, options) => {
    assert.ok(options.signal instanceof AbortSignal, "Base RPC requests must have a bounded abort signal");
    const body = JSON.parse(options.body);
    requests.push(body);
    if (body.method === "eth_chainId") return rpcResponse({ result: "0x2105" });
    if (body.method === "eth_blockNumber") return rpcResponse({ result: "0x7d0" });
    if (body.method === "alchemy_getAssetTransfers" && failTransfersOnce) {
      failTransfersOnce = false;
      return rpcResponse({ error: { message: "temporary provider rate limit" } }, 429);
    }
    if (body.method === "alchemy_getAssetTransfers") {
      return rpcResponse({ result: { transfers: [] } });
    }
    throw new Error("Unexpected RPC method: " + body.method);
  };

  try {
    await worker.scheduled({ scheduledTime: scheduledAt(5) }, mock.env, {});
    assert.equal(mock.state.last_scanned_block, 100);
    assert.equal(mock.state.status, "error");
    assert.match(mock.state.error, /HTTP 429/);

    await worker.scheduled({ scheduledTime: scheduledAt(10) }, mock.env, {});
    assert.equal(mock.state.last_scanned_block, 500);
    assert.equal(mock.state.status, "success");
    assert.equal(mock.state.error, null);

    const ranges = requests
      .filter(request => request.method === "alchemy_getAssetTransfers")
      .map(request => [request.params[0].fromBlock, request.params[0].toBlock]);
    assert.deepEqual(ranges, [["0x65", "0x1f4"], ["0x65", "0x1f4"]]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test("a transfer involving one subscribed wallet does not alert another wallet subscribed to the same token", async () => {
  const secondWallet = "0x4444444444444444444444444444444444444444";
  const mock = makeEnv({ last_scanned_block: 100 }, [
    { user_id: wallet, symbol: "AAPLC", token_address: token, min_priority: "all", notify_elevated: 1, notify_standard: 1 },
    { user_id: secondWallet, symbol: "AAPLC", token_address: token, min_priority: "all", notify_elevated: 1, notify_standard: 1 },
  ]);
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (_url, options) => {
    const body = JSON.parse(options.body);
    if (body.method === "eth_chainId") return rpcResponse({ result: "0x2105" });
    if (body.method === "eth_blockNumber") return rpcResponse({ result: "0x7d0" });
    if (body.method === "alchemy_getAssetTransfers") {
      return rpcResponse({ result: { transfers: [makeTransfer()] } });
    }
    throw new Error("Unexpected RPC method: " + body.method);
  };

  try {
    await worker.scheduled({ scheduledTime: scheduledAt(5) }, mock.env, {});
    assert.equal(mock.state.last_scanned_block, 500);
    assert.equal(mock.eventRows.length, 1);
    assert.equal(mock.eventRows[0].userId, wallet);
    assert.notEqual(mock.eventRows[0].userId, secondWallet);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("zero-value ERC-20 transfers do not create wallet alerts but still advance the scan cursor", async () => {
  const mock = makeEnv({ last_scanned_block: 100 });
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (_url, options) => {
    const body = JSON.parse(options.body);
    if (body.method === "eth_chainId") return rpcResponse({ result: "0x2105" });
    if (body.method === "eth_blockNumber") return rpcResponse({ result: "0x7d0" });
    if (body.method === "alchemy_getAssetTransfers") {
      const zeroValueTransfer = makeTransfer();
      zeroValueTransfer.rawContract.value = "0x0";
      return rpcResponse({ result: { transfers: [zeroValueTransfer] } });
    }
    throw new Error("Unexpected RPC method: " + body.method);
  };

  try {
    await worker.scheduled({ scheduledTime: scheduledAt(5) }, mock.env, {});
    assert.equal(mock.state.last_scanned_block, 500);
    assert.equal(mock.state.status, "success");
    assert.equal(mock.eventRows.length, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("a page-key retry replays a duplicate transfer without creating a duplicate wallet alert", async () => {
  const mock = makeEnv({ last_scanned_block: 100 });
  const originalFetch = globalThis.fetch;
  let transferCalls = 0;
  globalThis.fetch = async (_url, options) => {
    const body = JSON.parse(options.body);
    if (body.method === "eth_chainId") return rpcResponse({ result: "0x2105" });
    if (body.method === "eth_blockNumber") return rpcResponse({ result: "0x7d0" });
    if (body.method === "alchemy_getAssetTransfers") {
      transferCalls++;
      if (transferCalls === 1) {
        return rpcResponse({ result: { transfers: [makeTransfer()], pageKey: "page-2" } });
      }
      if (transferCalls === 2) {
        return rpcResponse({ error: { message: "temporary page fetch failure" } }, 429);
      }
      assert.equal(body.params[0].pageKey, "page-2");
      return rpcResponse({ result: { transfers: [makeTransfer()] } });
    }
    throw new Error("Unexpected RPC method: " + body.method);
  };

  try {
    await worker.scheduled({ scheduledTime: scheduledAt(5) }, mock.env, {});
    assert.equal(mock.state.last_scanned_block, 100);
    assert.equal(mock.state.status, "error");
    assert.equal(mock.state.page_key, "page-2");
    assert.equal(mock.eventRows.length, 1);

    await worker.scheduled({ scheduledTime: scheduledAt(10) }, mock.env, {});
    assert.equal(mock.state.last_scanned_block, 500);
    assert.equal(mock.state.status, "success");
    assert.equal(mock.state.page_key, null);
    assert.equal(mock.eventRows.length, 1);
    assert.equal(mock.eventRows[0].type, "Base token transfer");
    assert.match(mock.eventRows[0].title, /not proof of a buy or sell/i);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("a malformed Base transfer record fails closed without advancing the scan cursor", async () => {
  const mock = makeEnv({ last_scanned_block: 100 });
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (_url, options) => {
    assert.ok(options.signal instanceof AbortSignal, "Base RPC requests must have a bounded abort signal");
    const body = JSON.parse(options.body);
    if (body.method === "eth_chainId") return rpcResponse({ result: "0x2105" });
    if (body.method === "eth_blockNumber") return rpcResponse({ result: "0x7d0" });
    if (body.method === "alchemy_getAssetTransfers") {
      const malformed = makeTransfer();
      malformed.uniqueId = "not-a-transaction-log-identity";
      return rpcResponse({ result: { transfers: [malformed] } });
    }
    throw new Error("Unexpected RPC method: " + body.method);
  };

  try {
    await worker.scheduled({ scheduledTime: scheduledAt(5) }, mock.env, {});
    assert.equal(mock.state.last_scanned_block, 100);
    assert.equal(mock.state.status, "error");
    assert.match(mock.state.error, /Malformed Alchemy ERC-20 transfer record/);
    assert.equal(mock.eventRows.length, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test("a non-Base RPC endpoint fails closed before reading blocks or transfers", async () => {
  const mock = makeEnv({ last_scanned_block: 100 });
  const originalFetch = globalThis.fetch;
  const methods = [];
  globalThis.fetch = async (_url, options) => {
    const body = JSON.parse(options.body);
    methods.push(body.method);
    if (body.method === "eth_chainId") return rpcResponse({ result: "0x1" });
    throw new Error("Unexpected RPC method after wrong chain: " + body.method);
  };

  try {
    await worker.scheduled({ scheduledTime: scheduledAt(5) }, mock.env, {});
    assert.deepEqual(methods, ["eth_chainId"]);
    assert.equal(mock.state.last_scanned_block, 100);
    assert.equal(mock.state.status, "error");
    assert.match(mock.state.error, /expected 8453/);
    assert.equal(mock.eventRows.length, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("a malformed Base head height does not advance the stored transfer cursor", async () => {
  const mock = makeEnv({ last_scanned_block: 100 });
  const originalFetch = globalThis.fetch;
  const methods = [];
  globalThis.fetch = async (_url, options) => {
    const body = JSON.parse(options.body);
    methods.push(body.method);
    if (body.method === "eth_chainId") return rpcResponse({ result: "0x2105" });
    if (body.method === "eth_blockNumber") return rpcResponse({ result: "0x" + "f".repeat(80) });
    throw new Error("Unexpected RPC method after invalid head: " + body.method);
  };

  try {
    await worker.scheduled({ scheduledTime: scheduledAt(5) }, mock.env, {});
    assert.deepEqual(methods, ["eth_chainId", "eth_blockNumber"]);
    assert.equal(mock.state.last_scanned_block, 100);
    assert.equal(mock.state.status, "error");
    assert.match(mock.state.error, /invalid block height/);
    assert.equal(mock.eventRows.length, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("transfer pagination is bounded and retains its exact range and page key for the next run", async () => {
  const mock = makeEnv({ last_scanned_block: 100 });
  const originalFetch = globalThis.fetch;
  const transferRequests = [];
  globalThis.fetch = async (_url, options) => {
    const body = JSON.parse(options.body);
    if (body.method === "eth_chainId") return rpcResponse({ result: "0x2105" });
    if (body.method === "eth_blockNumber") return rpcResponse({ result: "0x7d0" });
    if (body.method === "alchemy_getAssetTransfers") {
      transferRequests.push(body.params[0]);
      return rpcResponse({ result: { transfers: [], pageKey: "next-page-" + transferRequests.length } });
    }
    throw new Error("Unexpected RPC method: " + body.method);
  };

  try {
    await worker.scheduled({ scheduledTime: scheduledAt(5) }, mock.env, {});
    assert.equal(transferRequests.length, 5);
    assert.equal(mock.state.last_scanned_block, 100);
    assert.equal(mock.state.status, "catching_up");
    assert.equal(mock.state.pending_from_block, 101);
    assert.equal(mock.state.pending_to_block, 500);
    assert.equal(mock.state.page_key, "next-page-5");
    assert.ok(mock.state.page_key_updated_at);
    assert.ok(transferRequests.every(request => request.fromBlock === "0x65" && request.toBlock === "0x1f4"));
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test("an expired Alchemy page key is discarded and the exact uncommitted range is replayed from the cursor", async () => {
  const mock = makeEnv({
    last_scanned_block: 100,
    pending_from_block: 101,
    pending_to_block: 500,
    page_key: "expired-page-key",
    page_key_updated_at: "2026-12-08T10:00:00.000Z",
    status: "catching_up",
  });
  const originalFetch = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async (_url, options) => {
    const body = JSON.parse(options.body);
    requests.push(body);
    if (body.method === "eth_chainId") return rpcResponse({ result: "0x2105" });
    if (body.method === "eth_blockNumber") return rpcResponse({ result: "0x7d0" });
    if (body.method === "alchemy_getAssetTransfers") {
      assert.equal(body.params[0].pageKey, undefined, "expired provider pagination tokens must not be reused");
      return rpcResponse({ result: { transfers: [] } });
    }
    throw new Error("Unexpected RPC method: " + body.method);
  };

  try {
    await worker.scheduled({ scheduledTime: scheduledAt(5) }, mock.env, {});
    const transferRequest = requests.find(request => request.method === "alchemy_getAssetTransfers");
    assert.ok(transferRequest);
    assert.equal(transferRequest.params[0].fromBlock, "0x65");
    assert.equal(transferRequest.params[0].toBlock, "0x1f4");
    assert.equal(mock.state.last_scanned_block, 500);
    assert.equal(mock.state.status, "success");
    assert.equal(mock.state.pending_from_block, null);
    assert.equal(mock.state.pending_to_block, null);
    assert.equal(mock.state.page_key, null);
    assert.equal(mock.eventRows.length, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
