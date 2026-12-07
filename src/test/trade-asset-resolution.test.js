import test from "node:test";
import assert from "node:assert/strict";
import { normalizeAssetLookup, resolveVerifiedTradeAsset } from "../lib/trade-asset-resolution.js";

const nvidia = {
  address: "0x0000000000000000000000000000000000000001",
  name: "NVIDIA Corporation",
  symbol: "NVDA",
};
const apple = {
  address: "0x0000000000000000000000000000000000000002",
  name: "Apple Inc.",
  symbol: "AAPL",
};

test("normalizes issuer suffixes and stock descriptors for deterministic matching", () => {
  assert.equal(normalizeAssetLookup("NVIDIA Corporation"), "nvidia");
  assert.equal(normalizeAssetLookup("Apple stock"), "apple");
  assert.equal(normalizeAssetLookup("NVDA"), "nvda");
});

test("resolves an explicit asset by exact issuer name or ticker", () => {
  assert.equal(resolveVerifiedTradeAsset({assetQuery:"NVIDIA"}, [nvidia,apple], apple.address).asset.address, nvidia.address);
  assert.equal(resolveVerifiedTradeAsset({assetQuery:"AAPL"}, [nvidia,apple], nvidia.address).asset.address, apple.address);
});

test("uses selected company context only when the requested asset matches it", () => {
  assert.equal(resolveVerifiedTradeAsset({assetQuery:"Apple"}, [nvidia,apple], apple.address).asset.address, apple.address);
  assert.equal(resolveVerifiedTradeAsset({assetQuery:"Apple"}, [nvidia,apple], nvidia.address).asset.address, apple.address);
});

test("does not silently fall back to the selected company for an unresolved request", () => {
  const result = resolveVerifiedTradeAsset({assetQuery:"Unknown Robotics"}, [nvidia,apple], nvidia.address);
  assert.equal(result.asset, undefined);
  assert.match(result.error, /couldn't match/);
});

test("requires an exact ticker when issuer-name matching is ambiguous", () => {
  const duplicate = {...nvidia,address:"0x0000000000000000000000000000000000000003",symbol:"NVDA2"};
  const result = resolveVerifiedTradeAsset({assetQuery:"NVIDIA"}, [nvidia,duplicate], "");
  assert.equal(result.asset, undefined);
  assert.match(result.error, /more than one/);
});
