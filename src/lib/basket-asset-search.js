export function filterBasketAssets(assets, query) {
  const list = Array.isArray(assets) ? assets : [];
  const needle = String(query || "").trim().toLowerCase();
  if (!needle) return list;
  return list.filter((asset) => [asset?.name, asset?.symbol].some((value) => String(value || "").toLowerCase().includes(needle)));
}
