import { NextResponse } from "next/server";
import { applyTrustedCountryHeader } from "./lib/rwa-eligibility.js";

// vinext route handlers may rebuild Request objects and drop request.cf.
// Copy the edge country here, at the middleware boundary, after deleting any
// client-supplied value. The downstream API adapter trusts only this header.
export function proxy(request) {
  const headers = applyTrustedCountryHeader(request.headers, request.cf?.country);
  return NextResponse.next({ request: { headers } });
}

export const config = {
  matcher: ["/api/:path*"],
};
