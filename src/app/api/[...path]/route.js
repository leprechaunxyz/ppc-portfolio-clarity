import assetsHandler from "../../../api/assets.js";
import marketHandler from "../../../api/market.js";
import newsHandler from "../../../api/news.js";
import portfolioHandler from "../../../api/portfolio.js";
import reviewsHandler from "../../../api/reviews.js";
import tradeQuoteHandler from "../../../api/trade-quote.js";
import agentAnalysisHandler from "../../../api/agent-analysis.js";
import verificationHandler from "../../../api/verification.js";
import { invokeLegacyApi } from "../_legacy-adapter.js";

const handlers = {
  assets: assetsHandler,
  market: marketHandler,
  news: newsHandler,
  portfolio: portfolioHandler,
  reviews: reviewsHandler,
  "trade-quote": tradeQuoteHandler,
  "agent-analysis": agentAnalysisHandler,
  verification: verificationHandler,
};

async function dispatch(request) {
  const pathname = new URL(request.url).pathname;
  const endpoint = pathname.replace(/^\/api\//, "").split("/")[0];
  const handler = handlers[endpoint];
  if (!handler) return Response.json({ error: "API endpoint not found" }, { status: 404 });
  return invokeLegacyApi(handler, request);
}

export const GET = dispatch;
export const POST = dispatch;
export const DELETE = dispatch;
export const OPTIONS = dispatch;
