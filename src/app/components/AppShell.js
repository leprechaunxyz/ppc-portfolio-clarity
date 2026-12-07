"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import WalletConnect from "./WalletConnect";
import BaseMark from "./BaseMark";

const NAV = [
  ["Overview","/overview","⌂"],["Portfolio","/portfolio","◫"],["Signals","/signals","⌁"],
  ["Research","/research","⌕"],["Investigations","/investigations","◎"],["Dossiers","/dossiers","▤"],
  ["Connections","/connections","⌘"],["Evidence","/evidence","◇"],["Watchlist","/watchlist","＋"],
  ["Saved Companies","/saved-companies","▣"],["Money Train","/money-train","↗"],["Settings","/settings","⚙"]
];

export default function AppShell({ title, children }) {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const sidebarRef = useRef(null);
  useEffect(() => {
    const sidebar = sidebarRef.current;
    if (!sidebar) return;
    const saved = Number(sessionStorage.getItem("ppc:sidebar-scroll") || 0);
    sidebar.scrollTop = saved;
  }, [pathname]);
  function rememberNavPosition() {
    if (sidebarRef.current) sessionStorage.setItem("ppc:sidebar-scroll", String(sidebarRef.current.scrollTop));
    setMenuOpen(false);
  }
  return (
    <div className="app">
      <aside ref={sidebarRef} className={`sidebar${menuOpen ? " open" : ""}`} onScroll={event => sessionStorage.setItem("ppc:sidebar-scroll", String(event.currentTarget.scrollTop))}>
        <Link className="brand home-link" href="/overview" onClick={rememberNavPosition}>
          <span className="mark">P</span>
          <span><span className="brandname">PPC</span><span className="brandtag">Portfolio Clarity</span></span>
        </Link>
        <div className="navgroup">
          <div className="navlabel">Workspace</div>
          {NAV.map(([label, href, glyph]) => (
            <Link key={href} className={`navitem${(href === pathname || (pathname === "/" && href === "/overview")) ? " active" : ""}`} href={href} onClick={rememberNavPosition}>
              <span className="navicon">{glyph}</span>{label}
            </Link>
          ))}
        </div>
        <div className="sidebarbottom">
          <div className="networktag"><BaseMark /> BASE MAINNET · READ-ONLY</div>
          <div className="sidehint">Independent portfolio intelligence. No transaction execution.</div>
        </div>
      </aside>
      <button type="button" aria-label="Close navigation" className={`mobileoverlay${menuOpen ? " show" : ""}`} onClick={() => setMenuOpen(false)} />
      <main className="main">
        <div className="topbar">
          <button type="button" className="mobilemenu" aria-label="Open navigation" aria-expanded={menuOpen} onClick={() => setMenuOpen(value => !value)}>☰</button>
          <div className="crumb">PPC / <strong>{title}</strong></div>
          <div className="topactions"><WalletConnect /></div>
        </div>
        <div className="content">{children}</div>
      </main>
    </div>
  );
}
