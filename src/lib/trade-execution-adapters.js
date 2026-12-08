const ADDRESS = /^0x[a-fA-F0-9]{40}$/;
const HEX_DATA = /^0x(?:[a-fA-F0-9]{2})+$/;
const BASE_CHAIN_ID = 8453;
const ZEROEX_ALLOWANCE_HOLDER = "0x0000000000001ff3684f28c67538d4d072c22734";

const ADAPTERS = Object.freeze([
  {
    id:"0x",
    name:"0x AllowanceHolder",
    executionAdapterId:"0x-allowance-holder",
    chainId:BASE_CHAIN_ID,
    quoteModes:["price","firm"],
    supportsExactApproval:true,
    supportsSimulation:true,
    requiresUserSignature:true,
    spender:ZEROEX_ALLOWANCE_HOLDER
  }
]);

export function listExecutionAdapters(env = {}) {
  return ADAPTERS.map((adapter) => ({
    ...adapter,
    configured:adapter.id === "0x" ? Boolean(env.ZERO_EX_API_KEY) : false
  }));
}

export function bindFirmQuoteToExecutionAdapter({ quote, providerId, request, env = {} }) {
  const adapter = ADAPTERS.find((item) => item.id === String(providerId || ""));
  if (!adapter || !listExecutionAdapters(env).some((item) => item.id === adapter.id && item.configured)) {
    throw new Error("No configured, verified execution adapter is available for the selected quote provider.");
  }
  const sellToken = String(request?.sellToken || "").toLowerCase();
  const buyToken = String(request?.buyToken || "").toLowerCase();
  const taker = String(request?.taker || "").toLowerCase();
  const sellAmount = String(request?.sellAmount || "");
  if (Number(request?.chainId) !== adapter.chainId || !ADDRESS.test(sellToken) || !ADDRESS.test(buyToken) || sellToken === buyToken || !ADDRESS.test(taker) || !/^[1-9]\d*$/.test(sellAmount)) {
    throw new Error("The execution request is not bound to a valid Base wallet, token pair and exact input amount.");
  }
  if (!quote || quote.quoteType !== "firm" || Number(quote.chainId) !== adapter.chainId ||
      String(quote.sellToken || "").toLowerCase() !== sellToken ||
      String(quote.buyToken || "").toLowerCase() !== buyToken ||
      String(quote.sellAmount || "") !== sellAmount) {
    throw new Error("The firm quote does not match the selected provider, chain, token pair and exact input amount.");
  }
  const target = String(quote.allowanceTarget || "").toLowerCase();
  const tx = quote.transaction || {};
  if (target !== adapter.spender || String(tx.to || "").toLowerCase() !== adapter.spender ||
      !HEX_DATA.test(String(tx.data || "")) || String(tx.value ?? "0") !== "0") {
    throw new Error("The firm quote transaction target or payload does not match the verified execution adapter.");
  }
  return {
    ...quote,
    providerId:adapter.id,
    executionAdapterId:adapter.executionAdapterId,
    executionSupported:true,
    executionBinding:{chainId:adapter.chainId,sellToken,buyToken,sellAmount,taker},
    adapterCapabilities:{
      exactApproval:adapter.supportsExactApproval,
      transactionSimulation:adapter.supportsSimulation,
      userSignatureRequired:adapter.requiresUserSignature,
      custody:false,
      autonomousExecution:false
    }
  };
}
