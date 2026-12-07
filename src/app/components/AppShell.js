"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import WalletConnect from "./WalletConnect";
import CloudSync from "./CloudSync";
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
  ["Overview","/overview","⌂","Portfolio at a glance and latest intelligence"],
  ["Portfolio","/portfolio","◫","Scan supported holdings in a Base wallet"],
  ["Watchlist","/watchlist","＋","Find and track verified companies"],
  ["Signals","/signals","⌁","Issuer events and priority developments"],
  ["Research","/research","⌕","Search company news and source material"],
  ["Investigations","/investigations","◎","Record theses, risks and follow-up work"],
  ["Dossiers","/dossiers","▤","Company profiles and issuer intelligence"],
  ["Connections","/connections","⌘","Inspect token and wallet relationships"],
  ["Evidence","/evidence","◇","Review sources and supporting evidence"],
  ["Saved Companies","/saved-companies","▣","Manage your tracked companies"],
  ["Money Train","/money-train","↗","Monitor tracked companies and market context"],
  ["Settings","/settings","⚙","Manage workspace and account preferences"]
];

const ICON_PATHS = {
  home:"M3 10.5 12 3l9 7.5M5.5 9.5V21h13V9.5M9 21v-7h6v7",
  portfolio:"M4 19V5m0 14h17M7 15l4-5 3 2 6-7",
  watchlist:"M12 5v14M5 12h14",
  signals:"M3 12h4l3-8 4 16 3-8h4",
  research:"M10.5 18a7.5 7.5 0 1 1 0-15 7.5 7.5 0 0 1 0 15ZM16 16l5 5",
  investigations:"M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM12 8v4l3 2",
  dossiers:"M6 3h9l4 4v14H6zM14 3v5h5M9 12h7M9 16h7",
  connections:"M6 6h.01M18 6h.01M12 18h.01M6 6l6 12 6-12M6 6h12",
  evidence:"M5 3h14v18H5zM8 12l2.5 2.5L16 9",
  saved:"M6 3h12v18l-6-4-6 4z",
  money:"M4 17 10 11l4 4 6-8M14 7h6v6",
  settings:"M4 7h16M4 17h16M9 4v6m6 4v6"
};
function NavIcon({name}) {
  return <svg className="navicon-svg" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={ICON_PATHS[name]||ICON_PATHS.home}/></svg>;
}

const PAGE_TITLES = Object.fromEntries(NAV.map(([label,href])=>[href,label]));

export default function AppShell({ title, children }) {
  const pathname = usePathname();
  const isWorkspace = pathname !== "/";
  const pageTitle = title || PAGE_TITLES[pathname] || "Workspace";
  const [menuOpen,setMenuOpen] = useState(false);
  const [theme,setTheme] = useState("light");
  useEffect(()=>{
    const applyTheme=()=>{
      let next="light";
      try { next=localStorage.getItem("ppc:theme")==="dark"?"dark":"light"; } catch {}
      setTheme(next);
      document.documentElement.dataset.theme=next;
      import("../../appkit.js").then(({appKit})=>appKit.setThemeMode?.(next)).catch(()=>{});
    };
    applyTheme();
    window.addEventListener("storage",applyTheme);
    window.addEventListener("ppc:theme-changed",applyTheme);
    return ()=>{window.removeEventListener("storage",applyTheme);window.removeEventListener("ppc:theme-changed",applyTheme);};
  },[]);
  function toggleTheme(){
    const next=theme==="dark"?"light":"dark";
    setTheme(next);
    document.documentElement.dataset.theme=next;
    try { localStorage.setItem("ppc:theme",next); } catch {}
    import("../../appkit.js").then(({appKit})=>appKit.setThemeMode?.(next)).catch(()=>{});
    window.dispatchEvent(new Event("ppc:theme-changed"));
  }
  const sidebarRef = useRef(null);
  useLayoutEffect(() => {
    if (!isWorkspace || !sidebarRef.current) return;
    const sidebar=sidebarRef.current;
    const top=Math.max(rememberedSidebarScroll,readSidebarAxis("ppc:sidebar-scroll"));
    const left=Math.max(rememberedSidebarScrollLeft,readSidebarAxis("ppc:sidebar-scroll-left"));
    sidebar.scrollTop=top; sidebar.scrollLeft=left;
    rememberedSidebarScroll=top; rememberedSidebarScrollLeft=left;
  },[isWorkspace]);
  useEffect(()=>{setMenuOpen(false);},[pathname]);
  useEffect(()=>{
    const content=document.querySelector(".content");
    if(!content)return;
    const targets=content.querySelectorAll(":scope > *, .metric, .panel, .status, .overviewgrid > *, .intelitem");
    const observer=new IntersectionObserver(entries=>entries.forEach(entry=>{
      if(entry.isIntersecting){entry.target.classList.add("is-revealed");observer.unobserve(entry.target);}
    }),{threshold:.12,rootMargin:"0px 0px -36px 0px"});
    targets.forEach((target,index)=>{
      target.classList.add("scroll-reveal");
      target.style.setProperty("--reveal-delay",String(Math.min(index%5,4)*65)+"ms");
      observer.observe(target);
    });
    return ()=>observer.disconnect();
  },[pathname]);
  function rememberNavPosition(){
    if(sidebarRef.current)writeSidebarScroll(sidebarRef.current);
    try{sessionStorage.setItem("ppc:return-path",pathname+window.location.search+window.location.hash);}catch{}
    setMenuOpen(false);
  }
  if(!isWorkspace)return children;
  return <div className="app">
    <aside ref={sidebarRef} className="sidebar" onScroll={event=>writeSidebarScroll(event.currentTarget)}>
      <Link className="brand home-link" href="/" aria-label="PPC home" onClick={rememberNavPosition}>
        <span className="mark">PPC</span><span><span className="brandname">PORTFOLIO CLARITY</span><span className="brandtag">BUILT ON BASE</span></span>
      </Link>
      <div className="navgroup"><div className="navlabel">Workspace</div>
        {NAV.map(([label,href,glyph])=><Link key={href} className={`navitem${href===pathname?" active":""}`} href={href} onClick={rememberNavPosition}><span className="navicon"><NavIcon name={href==="/overview"?"home":href==="/portfolio"?"portfolio":href==="/watchlist"?"watchlist":href==="/signals"?"signals":href==="/research"?"research":href==="/investigations"?"investigations":href==="/dossiers"?"dossiers":href==="/connections"?"connections":href==="/evidence"?"evidence":href==="/saved-companies"?"saved":href==="/money-train"?"money":"settings"}/></span>{label}</Link>)}
      </div>
      <div className="sidebarbottom"><div className="networktag"><BaseMark/> BASE MAINNET · READ-ONLY</div><div className="sidehint">Independent portfolio intelligence. No transaction execution.</div></div>
    </aside>
    <button type="button" aria-label="Close navigation" className={`mobileoverlay${menuOpen?" show":""}`} onClick={()=>setMenuOpen(false)}/>
    <main className="main">
      <div className="topbar" role="banner">
        <Link className="topbrand" href="/" aria-label="Return to PPC landing page" onClick={rememberNavPosition}><span className="topbrandmark">PPC</span></Link>
        <div className="crumb"><strong>{pageTitle}</strong></div>
        <div className="topactions"><button type="button" className="theme-toggle" onClick={toggleTheme} aria-label={`Switch to ${theme==="dark"?"light":"dark"} mode`} aria-pressed={theme==="dark"} title={`Switch to ${theme==="dark"?"light":"dark"} mode`}><span aria-hidden="true">{theme==="dark"?"☀":"☾"}</span></button><a className="top-demo-link" href="/#demo">Demo</a><WalletConnect/><CloudSync compact/></div>
      </div>
      <div className="content">{children}</div>
    </main>
    <button type="button" className="mobile-nav-fab" aria-label="Open workspace navigation" aria-expanded={menuOpen} onClick={()=>setMenuOpen(value=>!value)}><span>{menuOpen?"×":"☰"}</span></button>
    {menuOpen&&<div className="mobile-nav-backdrop" onClick={()=>setMenuOpen(false)}>
      <section className="mobile-nav-panel" role="dialog" aria-modal="true" aria-label="Workspace navigation" onClick={event=>event.stopPropagation()}>
        <div className="mobile-nav-head"><div><b>Workspace</b><small>Choose where to go</small></div><button type="button" onClick={()=>setMenuOpen(false)} aria-label="Close menu">×</button></div>
        <div className="mobile-nav-grid">{NAV.map(([label,href,glyph,description])=><Link key={href} href={href} className={`mobile-nav-card${href===pathname?" active":""}`} onClick={rememberNavPosition}><span className="mobile-nav-icon"><NavIcon name={href==="/overview"?"home":href==="/portfolio"?"portfolio":href==="/watchlist"?"watchlist":href==="/signals"?"signals":href==="/research"?"research":href==="/investigations"?"investigations":href==="/dossiers"?"dossiers":href==="/connections"?"connections":href==="/evidence"?"evidence":href==="/saved-companies"?"saved":href==="/money-train"?"money":"settings"}/></span><b>{label}</b><small>{description}</small></Link>)}</div>
        <div className="mobile-nav-fade" aria-hidden="true"/>
      </section>
    </div>}
  </div>;
}
