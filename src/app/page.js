"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import styles from "./landing.module.css";
import BaseMark from "./components/BaseMark";

const tabs = {
  overview: { label:"PORTFOLIO VALUE", value:"$24,680", note:"Illustrative · not connected", secondLabel:"ASSETS MAPPED", second:"04", thirdLabel:"PRIORITY SIGNALS", third:"02", chart:"Portfolio movement", feed:[["Company filing detected","Issuer record · Sample","Review","amber"],["Liquidity has shifted","Market observation · Sample","Monitor","blue"],["Exposure mapped","Verified asset · Sample","Clear","blue"]] },
  exposure: { label:"MAPPED EXPOSURE", value:"4 assets", note:"Verified sample contracts", secondLabel:"COMPANY MATCHES", second:"04", thirdLabel:"UNRESOLVED", third:"01", chart:"Exposure by issuer", feed:[["Underlying issuer matched","Verified contract · Sample","Mapped","blue"],["One asset needs review","Identity check · Sample","Review","amber"],["Concentration observed","Portfolio context · Sample","Monitor","blue"]] },
  signals: { label:"PRIORITY SIGNALS", value:"02", note:"Illustrative · review recommended", secondLabel:"FILING LEADS", second:"03", thirdLabel:"MARKET FLAGS", third:"01", chart:"Signal activity", feed:[["New issuer filing","Primary source · Sample","Review","amber"],["Liquidity variation","DEX observation · Sample","Monitor","blue"],["No critical contract flag","Verified asset · Sample","Clear","blue"]] }
};
const ranges = {
  "1D":{value:"$24,680",change:"+2.4%",path:"M0 115 C35 105 42 78 78 89 S125 55 157 71 S205 45 239 59 S280 30 315 47 S360 28 391 41 S438 18 470 27 S500 12 520 17"},
  "1W":{value:"$24,110",change:"+1.8%",path:"M0 98 C38 112 55 75 92 83 S140 48 178 69 S220 62 258 47 S302 59 338 36 S382 42 420 31 S480 37 520 18"},
  "1M":{value:"$23,920",change:"+4.1%",path:"M0 124 C35 119 60 98 92 105 S145 74 180 86 S220 45 258 61 S302 40 338 52 S382 22 420 36 S480 26 520 14"},
  "1Y":{value:"$21,760",change:"+8.7%",path:"M0 130 C42 120 65 126 100 103 S150 115 188 80 S235 94 270 62 S320 79 360 45 S420 57 455 31 S492 34 520 10"}
};

export default function HomePage() {
  useEffect(()=>{
    const targets=Array.from(document.querySelectorAll(".home [data-landing-reveal]"));
    if(!targets.length)return;
    if(!("IntersectionObserver" in window)){
      targets.forEach(element=>element.classList.add("is-visible"));
      return;
    }
    const observer=new IntersectionObserver(entries=>{
      entries.forEach(entry=>{
        if(entry.isIntersecting){entry.target.classList.add("is-visible");observer.unobserve(entry.target);}
      });
    },{threshold:0.12,rootMargin:"0px 0px -5% 0px"});
    targets.forEach(element=>observer.observe(element));
    return ()=>observer.disconnect();
  },[]);

 const [tab,setTab]=useState("overview"),[range,setRange]=useState("1D");
 const router=useRouter();
 useEffect(()=>{
  const sections=document.querySelectorAll("."+styles.proof+",."+styles.process+",."+styles.method+",."+styles.final);
  sections.forEach((section,index)=>{
   section.classList.add(styles.reveal);
   section.style.setProperty("--reveal-delay",Math.min(index,2)*80+"ms");
  });
  if(!("IntersectionObserver" in window)){
   sections.forEach(section=>section.classList.add(styles.revealed));
   return;
  }
  const observer=new IntersectionObserver(entries=>{
   entries.forEach(entry=>{
    if(entry.isIntersecting){entry.target.classList.add(styles.revealed);observer.unobserve(entry.target);}
   });
  },{threshold:0.08,rootMargin:"0px 0px -5% 0px"});
  sections.forEach(section=>observer.observe(section));
  return ()=>observer.disconnect();
 },[]);
 function returnToWorkspace(event){event.preventDefault();let target="/overview";try{target=sessionStorage.getItem("ppc:return-path")||target;}catch{}router.push(target);}
 const sample=tabs[tab],movement=ranges[range];
 return <main className={styles.home}>
  <header className={styles.nav}>
   <Link className={styles.brand} href="/" aria-label="PPC home"><span className={styles.mark}>PPC</span><span><b>PORTFOLIO CLARITY</b><small>BUILT ON BASE</small></span></Link>
   <nav aria-label="Main navigation"><a href="#process">Product</a><a href="#method">Our approach</a><span className={styles.baseLabel}><BaseMark /> Built on Base</span></nav>
   <Link className={styles.launch} href="/overview" onClick={returnToWorkspace}>Open workspace <span>↗</span></Link>
  </header>
  <section className={styles.hero}>
   <div className={styles.copy}><div className={styles.eyebrow}>YOUR STOCK-LINKED TOKENS · BUILT ON BASE</div><h1>Build your stock index.<br/><em>Program every allocation.</em></h1><p className={styles.lede}>PPC lets you create custom baskets of stock-linked tokens on Base, set allocation and concentration rules, and simulate portfolio rebalancing before deciding whether to act.</p><div className={styles.actions}><Link className={styles.primary} href="/indexes">Open Index Studio <span>↗</span></Link><Link className={styles.secondary} href="/overview" onClick={returnToWorkspace}>Explore portfolio <span>↗</span></Link></div><div className={styles.assurance} aria-label="Programmable portfolios · Base Mainnet · User-controlled actions"><div className={styles.assuranceTrack}><span>YOU APPROVE EVERY ACTION</span><span>·</span><span className={styles.baseWithMark}><BaseMark /> BASE MAINNET</span><span>·</span><span>PROGRAMMABLE PORTFOLIOS</span><span>·</span><span>YOU APPROVE EVERY ACTION</span><span>·</span><span className={styles.baseWithMark}><BaseMark /> BASE MAINNET</span><span>·</span><span>PROGRAMMABLE PORTFOLIOS</span></div></div></div>
  </section>
  <section className={styles.proof} data-landing-reveal><div><b className={styles.baseWithMark}><BaseMark /> BASE MAINNET</b><span>Made for digital tokens linked to stocks</span></div><div><b>USER-APPROVED ACTIONS</b><span>You review every route and sign each transaction</span></div><div><b>VERIFIED TOKENS</b><span>Each token checked against its Base record</span></div><div><b>CHECKABLE SOURCES</b><span>See where information came from and what is still unknown</span></div></section>
  <section className={styles.process} id="process" data-landing-reveal><div className={styles.processHeading}><div className={styles.eyebrow}>HOW IT WORKS</div><h2>From custom index to rebalance.<br/><em>Rules you can inspect.</em></h2><p>Choose supported assets, define target allocations and simulate the changes before you approve any transaction.</p></div><div className={styles.steps}><article><div><span>◈</span><b>01</b></div><h3>Select</h3><p>Choose verified stock-linked tokens from the Base registry for your custom index.</p></article><article><div><span>▦</span><b>02</b></div><h3>Allocate</h3><p>Set target weights, cash reserve and maximum concentration rules.</p></article><article><div><span>⌕</span><b>03</b></div><h3>Simulate</h3><p>Compare current weights with your targets, inspect proposed buy/sell differences and decide what to do next.</p></article></div></section>
  <section className={styles.method} id="method" data-landing-reveal><div className={styles.methodCopy}><div className={styles.eyebrow}>THE EVIDENCE STANDARD</div><h2>Know what the data<br/><em>can—and cannot—tell you.</em></h2><p>Financial information can look more certain than it really is. PPC shows where it came from and what it can—and cannot—tell you, so you can make your own judgement.</p><Link className={styles.textLink} href="/investigations">Explore the intelligence workspace <span>↗</span></Link></div><div className={styles.methodList}>
   <article><b>01</b><section data-landing-reveal><strong>Displayed price ≠ guaranteed sale price</strong><p>Prices seen in trading pools are estimates. They do not guarantee how much you can sell for.</p></section></article><article><b>02</b><section data-landing-reveal><strong>A news story ≠ a confirmed effect</strong><p>Official company filings are original records. News stories are starting points to check, not proof on their own.</p></section></article><article><b>03</b><section data-landing-reveal><strong>Scenario ≠ prediction</strong><p>These examples describe what could happen if certain things are true. They are not predictions or promises.</p></section></article><article><b>04</b><section data-landing-reveal><strong>Owning a token ≠ owning company shares</strong><p>What a token gives you depends on its terms. Holding a token does not automatically mean you own shares in the company.</p></section></article>
  </div></section>
  <section className={styles.final} data-landing-reveal><div className={styles.eyebrow}>PROGRAMMABLE STOCK PORTFOLIOS</div><h2>Make your strategy<br/><em>visible and testable.</em></h2><p>Build an index, define the rules and inspect the rebalance before any wallet action.</p><Link className={styles.primary} href="/indexes">Build an index <span>↗</span></Link><small>Explore the demo without funding a wallet · You approve every transaction</small></section>
  <footer className={styles.footer}><Link className={styles.brand} href="/"><span className={styles.mark}>PPC</span><span><b>PORTFOLIO CLARITY</b><small>BUILT ON BASE</small></span></Link><span>Clearer information about stock-linked tokens.</span><span>Informational research. Not investment advice.</span><Link className={styles.footerLink} href="/settings">Workspace settings ↗</Link></footer>
 </main>;
}
