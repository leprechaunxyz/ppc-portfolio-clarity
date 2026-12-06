"use client";

import { useEffect } from "react";

/**
 * Compatibility mount for the existing production-tested PPC interface.
 * The old Vite bundle is deliberately kept intact while screens are moved
 * into React components in subsequent migration commits. This prevents the
 * framework switch from silently dropping wallet, watchlist, and research flows.
 */
export default function HomePage() {
  useEffect(() => {
    const script = document.createElement("script");
    script.type = "module";
    script.src = "/assets/index-CzdTiGqH.js";
    script.dataset.ppcLegacyBridge = "true";
    script.onerror = () => {
      const root = document.getElementById("root");
      if (root) root.innerHTML = '<main role="alert" style="padding:24px;color:#f08f91">PPC could not load its application bundle. Please refresh or try again shortly.</main>';
    };
    document.body.appendChild(script);
    return () => {
      script.remove();
      const root = document.getElementById("root");
      if (root) root.replaceChildren();
    };
  }, []);

  return <div id="root" suppressHydrationWarning />;
}
