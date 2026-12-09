import test from "node:test";
import assert from "node:assert/strict";
import { compareTokenRegistrySnapshots, indexMarketPairsByAddress, normalizeTokenRegistrySnapshot } from "../lib/token-registry-monitor.js";

const token = {
  address: "0x1111111111111111111111111111111111111111",
  symbol: "AAPLX",
  total_supply: "1000000",
  paused_features: [],
  nav_price: "200.00",
  multiplier: 1,
};

test("normalizes verified registry, issuer and DEX observations separately", () => {
  const snapshot = normalizeTokenRegistrySnapshot(token, { priceUsd: "201.5", liquidityUsd: 500000, fetchedAt: "2026-12-07T12:00:00Z" }, "2026-12-07T12:00:00Z");
  assert.equal(snapshot.address, token.address);
  assert.equal(snapshot.totalSupply, "1000000");
  assert.equal(snapshot.navPrice, "200.00");
  assert.equal(snapshot.marketPriceUsd, "201.5");
  assert.equal(snapshot.liquidityUsd, "500000");
  assert.equal(snapshot.marketObservedAt, "2026-12-07T12:00:00Z");
  assert.deepEqual(snapshot.pausedFeatures, []);
});

test("indexes DEX pairs with the response-level retrieval timestamp", () => {
  const fetchedAt = "2026-12-09T12:00:00Z";
  const indexed = indexMarketPairsByAddress([
    { address: token.address, priceUsd: "201.5", liquidityUsd: "100000" },
    { address: token.address.toUpperCase(), priceUsd: "202", liquidityUsd: "200000" },
    { address: "invalid", priceUsd: "1", liquidityUsd: "1" },
  ], fetchedAt);
  assert.equal(indexed.size, 1);
  assert.equal(indexed.get(token.address).fetchedAt, fetchedAt);
  assert.equal(indexed.get(token.address).priceUsd, "202");
});

test("preserves a pair-specific retrieval timestamp when available", () => {
  const indexed = indexMarketPairsByAddress([
    { address: token.address, priceUsd: "201.5", liquidityUsd: "100000", fetchedAt: "2026-12-09T11:59:00Z" },
  ], "2026-12-09T12:00:00Z");
  assert.equal(indexed.get(token.address).fetchedAt, "2026-12-09T11:59:00Z");
});

test("does not create alerts for the first baseline snapshot", () => {
  const current = normalizeTokenRegistrySnapshot(token, null, "2026-12-07T12:00:00Z");
  assert.deepEqual(compareTokenRegistrySnapshots(null, current), []);
});

test("detects supply, issuer pause, multiplier and NAV changes", () => {
  const previous = { total_supply:"1000000", paused_features:"[]", nav_price:"200", multiplier:"1" };
  const current = { totalSupply:"1100000", pausedFeatures:["transfer"], navPrice:"205", multiplier:"2" };
  const changes = compareTokenRegistrySnapshots(previous, current);
  assert.ok(changes.some(item => item.type === "Token supply change"));
  assert.ok(changes.some(item => item.type === "Issuer control change" && item.priority === "Elevated review focus"));
  assert.ok(changes.some(item => item.type === "Asset multiplier change" && item.priority === "Elevated review focus"));
  assert.ok(changes.some(item => item.type === "Issuer reference value update"));
});

test("detects material DEX liquidity and market-price moves without conflating issuer NAV", () => {
  const previous = { liquidity_usd:"100000", market_price_usd:"100", nav_price:"100" };
  const current = { liquidityUsd:"70000", marketPriceUsd:"106", navPrice:"100" };
  const changes = compareTokenRegistrySnapshots(previous, current);
  assert.ok(changes.some(item => item.type === "DEX liquidity observation" && item.priority === "Elevated review focus"));
  assert.ok(changes.some(item => item.type === "DEX market price observation"));
  assert.equal(changes.some(item => item.type === "Issuer reference value update"), false);
});

test("does not interpret missing market data as a 100 percent liquidity or price collapse", () => {
  const previous = { liquidity_usd:"100000", market_price_usd:"100" };
  const current = { liquidityUsd:null, marketPriceUsd:null };
  assert.deepEqual(compareTokenRegistrySnapshots(previous, current), []);
});

test("preserves unknown issuer pause and multiplier metadata instead of treating it as clear or one", () => {
  const unknown = normalizeTokenRegistrySnapshot({
    address: token.address,
    symbol: token.symbol,
    total_supply: token.total_supply,
  });
  assert.equal(unknown.pausedFeatures, null);
  assert.equal(unknown.multiplier, null);

  const changes = compareTokenRegistrySnapshots(
    { paused_features: '["transfer"]', multiplier: "2" },
    { pausedFeatures: unknown.pausedFeatures, multiplier: unknown.multiplier },
  );
  assert.equal(changes.some(item => item.type === "Issuer control change"), false);
  assert.equal(changes.some(item => item.type === "Asset multiplier change"), false);
});

test("only reports pause clearance when the current issuer pause list is explicitly known", () => {
  const unknownChanges = compareTokenRegistrySnapshots(
    { paused_features: '["transfer"]' },
    { pausedFeatures: null },
  );
  assert.equal(unknownChanges.some(item => item.type === "Issuer control change"), false);

  const knownClearance = compareTokenRegistrySnapshots(
    { paused_features: '["transfer"]' },
    { pausedFeatures: [] },
  );
  assert.ok(knownClearance.some(item => item.type === "Issuer control change" && item.priority === "Standard review"));
});

test("preserves verified registry decimals and leaves missing decimals unknown", () => {
  const known = normalizeTokenRegistrySnapshot({ ...token, decimals: 8 });
  const unknown = normalizeTokenRegistrySnapshot({ ...token, decimals: null });
  assert.equal(known.decimals, 8);
  assert.equal(unknown.decimals, null);
});
