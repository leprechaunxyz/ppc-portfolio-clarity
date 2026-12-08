"use client";

import { useEffect, useState } from "react";

const KEY = "ppc:demo-mode";

export default function DemoModeToggle() {
  const [enabled, setEnabled] = useState(true);

  useEffect(() => {
    try { setEnabled(localStorage.getItem(KEY) !== "off"); } catch { setEnabled(true); }
    const sync = () => {
      try { setEnabled(localStorage.getItem(KEY) !== "off"); } catch {}
    };
    window.addEventListener("storage", sync);
    window.addEventListener("ppc:demo-mode-changed", sync);
    return () => {
      window.removeEventListener("storage", sync);
      window.removeEventListener("ppc:demo-mode-changed", sync);
    };
  }, []);

  function toggle() {
    const next = !enabled;
    setEnabled(next);
    try { localStorage.setItem(KEY, next ? "on" : "off"); } catch {}
    window.dispatchEvent(new CustomEvent("ppc:demo-mode-changed", { detail: { enabled: next } }));
  }

  return <button type="button" className="demo-mode-toggle" onClick={toggle} aria-pressed={enabled} title={enabled ? "Demo data is active. Switch to live data." : "Live data mode. Switch to demo data."} style={{border:"1px solid #c9d8f5",background:enabled?"#eaf1ff":"#ffffff",color:"#245bd6",fontWeight:800,padding:"8px 10px",borderRadius:8,fontSize:10,cursor:"pointer",whiteSpace:"nowrap"}}>
    {enabled ? "DEMO ON" : "LIVE DATA"}
  </button>;
}
