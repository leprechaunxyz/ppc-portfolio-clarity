const ADDRESS = /^0x[a-f0-9]{40}$/i;

function finitePositive(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : null;
}

function dateKey(value) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) throw new Error("Every historical observation needs a valid date.");
  return date.toISOString().slice(0, 10);
}

function rebalancePeriod(date, cadence) {
  const month = date.slice(0, 7);
  if (cadence === "monthly") return month;
  if (cadence === "quarterly") return month.slice(0, 4) + "-Q" + (Math.floor((Number(month.slice(5, 7)) - 1) / 3) + 1);
  return "never";
}

/**
 * Deterministic, source-aware historical portfolio simulation.
 * Input prices must be supplied by the caller; this module never fetches,
 * interpolates, or fabricates market observations.
 */
export function runHistoricalBacktest({
  constituents,
  observations,
  initialCapital = 10000,
  cashReserve = 0,
  rebalance = "monthly",
  feeBps = 0,
  slippageBps = 0,
  source,
  benchmarkAddress = null,
  driftThreshold = 5,
} = {}) {
  if (!Array.isArray(constituents) || !constituents.length) throw new Error("Choose at least one index constituent.");
  if (!Array.isArray(observations) || observations.length < 2) throw new Error("At least two historical price observations are required.");
  if (typeof source !== "string" || !source.trim()) throw new Error("Historical data provenance is required.");
  const capital = Number(initialCapital);
  const reserve = Number(cashReserve);
  const fee = Number(feeBps);
  const slippage = Number(slippageBps);
  if (!Number.isFinite(capital) || capital <= 0) throw new Error("Initial capital must be greater than zero.");
  if (!Number.isFinite(reserve) || reserve < 0 || reserve > 100) throw new Error("Cash reserve must be between 0 and 100%.");
  if (!Number.isFinite(fee) || fee < 0 || fee > 1000 || !Number.isFinite(slippage) || slippage < 0 || slippage > 1000) {
    throw new Error("Fee and slippage assumptions must each be between 0 and 1,000 basis points.");
  }
  const drift = Number(driftThreshold);
  if (!["never", "monthly", "quarterly", "drift"].includes(rebalance)) throw new Error("Choose never, monthly, quarterly or drift-threshold rebalancing.");
  if (!Number.isFinite(drift) || drift < 0.1 || drift > 50) throw new Error("Drift threshold must be between 0.1 and 50 percentage points.");

  const seen = new Set();
  const assets = constituents.map(item => {
    const address = String(item?.address || "").toLowerCase();
    const weight = Number(item?.weight);
    if (!ADDRESS.test(address)) throw new Error("Every constituent needs an exact Base contract address.");
    if (seen.has(address)) throw new Error("A constituent can only appear once.");
    seen.add(address);
    if (!Number.isFinite(weight) || weight < 0 || weight > 100) throw new Error("Constituent weights must be between 0 and 100%.");
    return { address, weight: weight / 100 };
  });
  const invested = assets.reduce((sum, item) => sum + item.weight, 0);
  if (Math.abs(invested + reserve / 100 - 1) > 0.0001) throw new Error("Constituent weights plus cash reserve must total 100%.");
  const benchmark = benchmarkAddress ? String(benchmarkAddress).toLowerCase() : null;
  if (benchmark && !ADDRESS.test(benchmark)) throw new Error("Benchmark must use an exact Base contract address.");

  const normalized = observations.map(item => ({
    date: dateKey(item?.date),
    prices: item?.prices && typeof item.prices === "object" ? item.prices : {},
  })).sort((a, b) => a.date.localeCompare(b.date));
  for (let i = 1; i < normalized.length; i += 1) {
    if (normalized[i].date === normalized[i - 1].date) throw new Error("Historical observations cannot contain duplicate dates.");
  }
  const required = [...assets.map(item => item.address), ...(benchmark ? [benchmark] : [])];
  const usable = [];
  const skippedDates = [];
  for (const item of normalized) {
    const prices = {};
    let complete = true;
    for (const address of required) {
      const raw = item.prices[address] ?? item.prices[address.toUpperCase()];
      const price = finitePositive(raw);
      if (price === null) { complete = false; break; }
      prices[address] = price;
    }
    if (complete) usable.push({ date: item.date, prices });
    else skippedDates.push(item.date);
  }
  if (usable.length < 2) throw new Error("Fewer than two complete observations remain after excluding missing or invalid prices.");

  let equity = capital;
  let weights = Object.fromEntries(assets.map(item => [item.address, item.weight]));
  let cashWeight = reserve / 100;
  let priorPeriod = rebalancePeriod(usable[0].date, rebalance);
  let totalCosts = 0;
  let grossTurnover = 0;
  let peak = capital;
  let maxDrawdown = 0;
  const curve = [{ date: usable[0].date, value: capital, drawdown: 0 }];
  let benchmarkValue = capital;
  const benchmarkStart = benchmark ? usable[0].prices[benchmark] : null;
  const benchmarkCurve = benchmark ? [{ date: usable[0].date, value: capital }] : [];

  for (let i = 1; i < usable.length; i += 1) {
    const previous = usable[i - 1];
    const current = usable[i];
    let portfolioReturn = 0;
    const assetReturns = {};
    for (const asset of assets) {
      const change = current.prices[asset.address] / previous.prices[asset.address] - 1;
      assetReturns[asset.address] = change;
      portfolioReturn += weights[asset.address] * change;
    }
    equity *= 1 + portfolioReturn;
    const period = rebalancePeriod(current.date, rebalance);
    const drifted = {};
    let total = cashWeight;
    for (const asset of assets) {
      drifted[asset.address] = weights[asset.address] * (1 + assetReturns[asset.address]);
      total += drifted[asset.address];
    }
    const driftedCash = total > 0 ? cashWeight / total : cashWeight;
    const driftedWeights = Object.fromEntries(assets.map(asset => [asset.address, total > 0 ? drifted[asset.address] / total : 0]));
    const maximumDrift = Math.max(
      Math.abs(reserve / 100 - driftedCash),
      ...assets.map(asset => Math.abs(asset.weight - driftedWeights[asset.address]))
    ) * 100;
    const periodicRebalance = (rebalance === "monthly" || rebalance === "quarterly") && period !== priorPeriod;
    const driftRebalance = rebalance === "drift" && maximumDrift >= drift;
    if (periodicRebalance || driftRebalance) {
      const turnover = (assets.reduce((sum, asset) => sum + Math.abs(asset.weight - driftedWeights[asset.address]), 0) + Math.abs(reserve / 100 - driftedCash)) / 2;
      const traded = equity * turnover;
      const cost = traded * (fee + slippage) / 10000;
      equity -= cost;
      totalCosts += cost;
      grossTurnover += traded;
      weights = Object.fromEntries(assets.map(asset => [asset.address, asset.weight]));
      cashWeight = reserve / 100;
      if (periodicRebalance) priorPeriod = period;
    } else {
      weights = driftedWeights;
      cashWeight = driftedCash;
    }
    peak = Math.max(peak, equity);
    const drawdown = peak > 0 ? (peak - equity) / peak : 0;
    maxDrawdown = Math.max(maxDrawdown, drawdown);
    curve.push({ date: current.date, value: Number(equity.toFixed(8)), drawdown: Number(drawdown.toFixed(8)) });
    if (benchmark) {
      benchmarkValue *= current.prices[benchmark] / previous.prices[benchmark];
      benchmarkCurve.push({ date: current.date, value: Number(benchmarkValue.toFixed(8)) });
    }
  }

  const first = usable[0].date;
  const last = usable[usable.length - 1].date;
  const elapsedDays = Math.max(1, (Date.parse(last) - Date.parse(first)) / 86400000);
  const totalReturn = equity / capital - 1;
  return {
    methodology: "close-to-close return proxy between consecutive usable observations; excluded dates are not interpolated and may create multi-day intervals; cash reserve earns 0%; no dividends, corporate actions or taxes unless already reflected in supplied prices",
    assumptions: { initialCapital: capital, cashReserve: reserve, rebalance, driftThreshold: drift, feeBps: fee, slippageBps: slippage },
    provenance: source.trim(),
    coverage: { requestedObservations: normalized.length, usedObservations: usable.length, skippedDates, startDate: first, endDate: last },
    initialCapital: capital,
    finalValue: Number(equity.toFixed(2)),
    totalReturn: Number(totalReturn.toFixed(8)),
    annualizedReturn: Number((Math.pow(Math.max(0, equity / capital), 365 / elapsedDays) - 1).toFixed(8)),
    maxDrawdown: Number(maxDrawdown.toFixed(8)),
    estimatedCosts: Number(totalCosts.toFixed(2)),
    grossTurnover: Number(grossTurnover.toFixed(2)),
    curve,
    benchmark: benchmark ? { address: benchmark, finalValue: Number(benchmarkValue.toFixed(2)), totalReturn: Number((benchmarkValue / capital - 1).toFixed(8)), curve: benchmarkCurve } : null,
  };
}
