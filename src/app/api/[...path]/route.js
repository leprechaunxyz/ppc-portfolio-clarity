import assetsHandler from "../../../api/assets.js";
import marketHandler from "../../../api/market.js";
import tradeQuoteHandler from "../../../api/trade-quote.js";
import rwaEligibilityHandler from "../../../api/rwa-eligibility.js";
import newsHandler from "../../../api/news.js";
import portfolioHandler from "../../../api/portfolio.js";
import reviewsHandler from "../../../api/reviews.js";
import investigationsHandler from "../../../api/investigations.js";
import { invokeLegacyApi } from "../_legacy-adapter.js";

const handlers = {
  assets: assetsHandler,
  market: marketHandler,
  "trade-quote": tradeQuoteHandler,
  "rwa-eligibility": rwaEligibilityHandler,
  news: newsHandler,
  portfolio: portfolioHandler,
  reviews: reviewsHandler,
  investigations: investigationsHandler,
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
