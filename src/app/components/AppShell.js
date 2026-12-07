"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import WalletConnect from "./WalletConnect";
import CloudSync from "./CloudSync";
import BaseMark from "./BaseMark";
import DemoModeToggle from "./DemoModeToggle";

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
  ["Markets","/markets","↗","Aggregated market prices, liquidity and venue observations"],
  ["Trade","/trade","⇄","Compare routes and prepare wallet-authorized trades"],
  ["Watchlist","/watchlist","＋","Find and track verified companies"],
  ["Signals","/signals","⌁","Issuer events and priority developments"],
  ["Research","/research","⌕","Search company news and source material"],
  ["Investigations","/investigations","◎","Record theses, risks and follow-up work"],
  ["Dossiers","/dossiers","▤","Company profiles and issuer intelligence"],
  ["Connections","/connections","⌘","Inspect token and wallet relationships"],
  ["Evidence","/evidence","◇","Review sources and supporting evidence"],
  ["Saved","/saved-companies","▣","Manage your tracked companies"],
  ["Money Train","/money-train","↗","Monitor tracked companies and market context"],
  ["Settings","/settings","⚙","Manage workspace and account preferences"]
];

const ICON_PATHS = {
  home:"M3 10.5 12 3l9 7.5M5.5 9.5V21h13V9.5M9 21v-7h6v7",
  portfolio:"M4 19V5m0 14h17M7 15l4-5 3 2 6-7",
  trade:"M4 7h16M4 17h16M8 7l4 5 4-5M8 17l4-5 4 5",
  watchlist:"M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01",
  signals:"M3 12h4l3-8 4 16 3-8h4",
  research:"M10.5 18a7.5 7.5 0 1 1 0-15 7.5 7.5 0 0 1 0 15ZM16 16l5 5",
  investigations:"M12 3v4M12 17v4M3 12h4M17 12h4M5.64 5.64l2.83 2.83M15.53 15.53l2.83 2.83M18.36 5.64l-2.83 2.83M8.47 15.53l-2.83 2.83M15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0Z",
  dossiers:"M6 3h9l4 4v14H6zM14 3v5h5M9 12h7M9 16h7",
  connections:"M8 7a3 3 0 1 1-6 0 3 3 0 0 1 6 0ZM22 7a3 3 0 1 1-6 0 3 3 0 0 1 6 0ZM15 19a3 3 0 1 1-6 0 3 3 0 0 1 6 0ZM7.5 9.5l3 6.5m6-6.5-3 6.5M8 7h8",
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
  const sidebarRef = useRef(null);
  const mobilePanelRef = useRef(null);
  const mobileMenuScroll = useRef(0);
  const previousPath = useRef(pathname);
  useLayoutEffect(() => {
    if (!isWorkspace || !sidebarRef.current) return;
    const sidebar=sidebarRef.current;
    const top=Math.max(rememberedSidebarScroll,readSidebarAxis("ppc:sidebar-scroll"));
    const left=Math.max(rememberedSidebarScrollLeft,readSidebarAxis("ppc:sidebar-scroll-left"));
    sidebar.scrollTop=top; sidebar.scrollLeft=left;
    rememberedSidebarScroll=top; rememberedSidebarScrollLeft=left;
  },[isWorkspace]);
  useEffect(()=>{
    if(!isWorkspace)return;
    const root=document.querySelector(".content");
    if(!root)return;
    const targets=Array.from(root.children).filter(element=>element.tagName!=="FOOTER");
    targets.forEach((element,index)=>{
      element.classList.add("scroll-reveal");
      element.style.setProperty("--reveal-delay",Math.min(index,3)*65+"ms");
    });
    if(!("IntersectionObserver" in window)){
      targets.forEach(element=>element.classList.add("is-revealed"));
      return;
    }
    const observer=new IntersectionObserver(entries=>{
      entries.forEach(entry=>{
        if(entry.isIntersecting){entry.target.classList.add("is-revealed");observer.unobserve(entry.target);}
      });
    },{threshold:0.08,rootMargin:"0px 0px -4% 0px"});
    targets.forEach(element=>observer.observe(element));
    return ()=>observer.disconnect();
  },[isWorkspace,pathname]);
  useEffect(()=>{
    const applyTheme=()=>{let theme="light";try{theme=localStorage.getItem("ppc:theme")==="dark"?"dark":"light";}catch{}document.documentElement.dataset.theme=theme;import("../../appkit.js").then(({appKit})=>appKit.setThemeMode?.(theme)).catch(()=>{});};
    applyTheme();
    window.addEventListener("storage",applyTheme);
    window.addEventListener("ppc:theme-changed",applyTheme);
    return ()=>{window.removeEventListener("storage",applyTheme);window.removeEventListener("ppc:theme-changed",applyTheme);};
  },[]);
  useEffect(()=>{
    if (previousPath.current !== pathname) {
      previousPath.current = pathname;
      setMenuOpen(false);
      window.scrollTo({top:0,left:0,behavior:"instant"});
    }
  },[pathname]);
  useLayoutEffect(()=>{
    if(menuOpen && mobilePanelRef.current) mobilePanelRef.current.scrollTop=mobileMenuScroll.current;
  },[menuOpen]);
  useEffect(()=>{
    if(!menuOpen)return;
    const previous=document.body.style.overflow;
    const previousTouch=document.body.style.touchAction;
    const previousOverscroll=document.body.style.overscrollBehaviorY;
    const previousHtmlOverflow=document.documentElement.style.overflow;
    const previousHtmlOverscroll=document.documentElement.style.overscrollBehaviorY;
    document.body.style.overflow="hidden";
    document.body.style.overscrollBehaviorY="none";
    document.documentElement.style.overflow="hidden";
    document.documentElement.style.overscrollBehaviorY="none";
    const preventBackgroundTouch=(event)=>{
      if(!mobilePanelRef.current?.contains(event.target)) event.preventDefault();
    };
    document.addEventListener("touchmove",preventBackgroundTouch,{passive:false});
    return ()=>{
      document.body.style.overflow=previous;
      document.body.style.touchAction=previousTouch;
      document.body.style.overscrollBehaviorY=previousOverscroll;
      document.documentElement.style.overflow=previousHtmlOverflow;
      document.documentElement.style.overscrollBehaviorY=previousHtmlOverscroll;
      document.removeEventListener("touchmove",preventBackgroundTouch);
    };
  },[menuOpen]);
  function rememberNavPosition(){
    if(sidebarRef.current)writeSidebarScroll(sidebarRef.current);
    try{sessionStorage.setItem("ppc:return-path",pathname+window.location.search+window.location.hash);}catch{}
    if (mobilePanelRef.current) mobileMenuScroll.current = mobilePanelRef.current.scrollTop;
    setMenuOpen(false);
  }
  function toggleMenu(){
    if(menuOpen && mobilePanelRef.current) mobileMenuScroll.current=mobilePanelRef.current.scrollTop;
    setMenuOpen(value=>!value);
  }
  if(!isWorkspace)return children;
  return <div className="app">
    <aside ref={sidebarRef} className="sidebar desktop-sidebar" onScroll={event=>writeSidebarScroll(event.currentTarget)}>
      <Link className="brand home-link" href="/" aria-label="PPC home" onClick={rememberNavPosition}>
        <span className="mark">PPC</span><span className="brandname">PORTFOLIO CLARITY</span>
      </Link>
      <div className="navgroup"><div className="navlabel">Workspace</div>
        {NAV.map(([label,href,glyph])=><Link key={href} className={`navitem${href===pathname?" active":""}`} href={href} onClick={rememberNavPosition}><span className="navicon"><NavIcon name={href==="/overview"?"home":href==="/portfolio"?"portfolio":href==="/trade"?"trade":href==="/watchlist"?"watchlist":href==="/signals"?"signals":href==="/research"?"research":href==="/investigations"?"investigations":href==="/dossiers"?"dossiers":href==="/connections"?"connections":href==="/evidence"?"evidence":href==="/saved-companies"?"saved":href==="/money-train"?"money":"settings"}/></span>{label}</Link>)}
      </div>
      <div className="sidebarbottom"><div className="networktag"><BaseMark/> BASE MAINNET · DEX AGGREGATION</div><div className="sidehint">Non-custodial trading. You review and authorize every transaction in your wallet.</div></div>
    </aside>
    <button type="button" aria-label="Close navigation" className={`mobileoverlay${menuOpen?" show":""}`} onClick={()=>setMenuOpen(false)}/>
    <main className="main">
      <div className="topbar">
        <Link className="topbrand" href="/" aria-label="PPC home"><span className="mark">PPC</span></Link>
        <div className="topactions"><DemoModeToggle/><WalletConnect/><CloudSync compact/></div>
      </div>
      <div className="content">{children}</div>
    </main>
    <button type="button" className={`mobile-nav-fab${menuOpen?" is-open":""}`} aria-label={menuOpen?"Close workspace navigation":"Open workspace navigation"} aria-expanded={menuOpen} onClick={toggleMenu}>
      <span className="hamburger-lines" aria-hidden="true"><i/><i/><i/></span>
    </button>
    <div className={`mobile-nav-backdrop${menuOpen?" show":""}`} aria-hidden={!menuOpen} onClick={()=>setMenuOpen(false)}>
      <section ref={mobilePanelRef} className="mobile-nav-panel" role="dialog" aria-modal={menuOpen?"true":undefined} aria-label="Workspace navigation" onClick={event=>event.stopPropagation()} onScroll={event=>{mobileMenuScroll.current=event.currentTarget.scrollTop;}} onWheel={event=>event.stopPropagation()}>
        <div className="mobile-nav-cardframe"><div className="mobile-nav-handle" aria-hidden="true"/><div className="mobile-nav-head"><div><b>Workspace</b><small>Choose where to go</small></div></div>
        <div className="mobile-nav-sections">{[
          {title:"Portfolio",items:NAV.slice(0,5)},
          {title:"Intelligence",items:NAV.slice(5,11)},
          {title:"Workspace",items:NAV.slice(11)}
        ].map(group=><div className="mobile-nav-section" key={group.title}><h3>{group.title}</h3><div className="mobile-nav-grid">{group.items.map(([label,href])=><Link key={href} href={href} aria-current={href===pathname?"page":undefined} className={`mobile-nav-card${href===pathname?" active":""}`} onClick={rememberNavPosition}><span className="mobile-nav-icon"><NavIcon name={href==="/overview"?"home":href==="/portfolio"?"portfolio":href==="/trade"?"trade":href==="/watchlist"?"watchlist":href==="/signals"?"signals":href==="/research"?"research":href==="/investigations"?"investigations":href==="/dossiers"?"dossiers":href==="/connections"?"connections":href==="/evidence"?"evidence":href==="/saved-companies"?"saved":href==="/money-train"?"money":"settings"}/></span><b>{label}</b></Link>)}</div></div>)}</div></div>
      </section>
    </div>
  </div>;
}
