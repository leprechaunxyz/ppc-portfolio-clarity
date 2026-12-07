"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import WalletConnect from "./WalletConnect";
import BaseMark from "./BaseMark";

let rememberedSidebarScroll = 0;
let rememberedSidebarScrollLeft = 0;

function readSidebarAxis(key) {
  try { return Math.max(0, Number(sessionStorage.getItem(key) || 0) || 0); }
  catch { return 0; }
}

function writeSidebarScroll(element) {
  rememberedSidebarScroll = Math.max(0, Number(element?.scrollTop) || 0);
  rememberedSidebarScrollLeft = Math.max(0, Number(element?.scrollLeft) || 0);
  try {
    sessionStorage.setItem("ppc:sidebar-scroll", String(rememberedSidebarScroll));
    sessionStorage.setItem("ppc:sidebar-scroll-left", String(rememberedSidebarScrollLeft));
  } catch {}
}

const NAV = [
  ["Overview","/overview","⌂"],["Portfolio","/portfolio","◫"],["Signals","/signals","⌁"],
  ["Research","/research","⌕"],["Investigations","/investigations","◎"],["Dossiers","/dossiers","▤"],
  ["Connections","/connections","⌘"],["Evidence","/evidence","◇"],["Watchlist","/watchlist","＋"],
  ["Saved Companies","/saved-companies","▣"],["Money Train","/money-train","↗"],["Settings","/settings","⚙"]
];

const PAGE_TITLES = {
  "/overview":"Overview","/watchlist":"Watchlist","/portfolio":"Portfolio","/research":"Research",
  "/signals":"Signals","/investigations":"Investigations","/dossiers":"Dossiers","/connections":"Connections",
  "/evidence":"Evidence","/saved-companies":"Saved Companies","/money-train":"Money Train","/settings":"Settings"
};

export default function AppShell({ title, children }) {
  const pathname = usePathname();
  const isWorkspace = pathname !== "/";
  const pageTitle = title || PAGE_TITLES[pathname] || "Workspace";
  const [menuOpen, setMenuOpen] = useState(false);
  const sidebarRef = useRef(null);
  useLayoutEffect(() => {
    if (!isWorkspace) return;
    const sidebar = sidebarRef.current;
    if (!sidebar) return;
    const storedTop = readSidebarAxis("ppc:sidebar-scroll");
    const storedLeft = readSidebarAxis("ppc:sidebar-scroll-left");
    const restoreTop = Math.max(rememberedSidebarScroll, storedTop);
    const restoreLeft = Math.max(rememberedSidebarScrollLeft, storedLeft);
    sidebar.scrollTop = restoreTop;
    sidebar.scrollLeft = restoreLeft;
    rememberedSidebarScroll = restoreTop;
    rememberedSidebarScrollLeft = restoreLeft;
  }, [isWorkspace]);
  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);
  useEffect(() => {
    const content = document.querySelector(".content");
    if (!content) return;
    const targets = content.querySelectorAll(":scope > *, .metric, .panel, .status, .overviewgrid > *, .intelitem");
    const observer = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-revealed");
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12, rootMargin: "0px 0px -36px 0px" });
    targets.forEach((target, index) => {
      target.classList.add("scroll-reveal");
      target.style.setProperty("--reveal-delay", String(Math.min(index % 5, 4) * 65) + "ms");
      observer.observe(target);
    });
    return () => observer.disconnect();
  }, [pathname]);
  function rememberNavPosition() {
    if (sidebarRef.current) {
      writeSidebarScroll(sidebarRef.current);
    }
    setMenuOpen(false);
  }
  if (!isWorkspace) return children;
  return (
    <div className="app">
      <aside ref={sidebarRef} className={`sidebar${menuOpen ? " open" : ""}`} onScroll={event => writeSidebarScroll(event.currentTarget)}>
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
          <div className="crumb">PPC / <strong>{pageTitle}</strong></div>
          <div className="topactions"><WalletConnect /></div>
        </div>
        <div className="content">{children}</div>
      </main>
    </div>
  );
}
