import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const frontend = await readFile(new URL("../public/assets/index-CzdTiGqH.js", import.meta.url), "utf8");

test("CSV valuation basis requires a usable DEX USD price", () => {
  assert.ok(frontend.includes('d?.priceUsd!=null?"DEX spot":h?"Fresh issuer NAV reference":"No current reference"'));
});

test("exposure breakdown labels DEX only when a usable USD price exists", () => {
  assert.ok(frontend.includes('(d.market?.priceUsd!=null?"DEX spot":"fresh NAV reference")'));
});

test("largest holding ranking excludes stale issuer NAV when no DEX price exists", () => {
  assert.ok(frontend.includes('b.shares*(b.market?.priceUsd??(!b.navStale?b.navPrice:0))-g.shares*(g.market?.priceUsd??(!g.navStale?g.navPrice:0))'));
});

test("position-linked timeline labels the actual valuation source", () => {
  assert.ok(frontend.includes('(T?.priceUsd!=null?"DEX pool observation":f.navStale?"No current reference":"Issuer NAV reference")'));
});
