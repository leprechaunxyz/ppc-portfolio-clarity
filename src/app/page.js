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
   <div className={styles.copy}><div className={styles.eyebrow}>PORTFOLIO INTELLIGENCE / BUILT ON BASE</div><h1>Know what you hold.<br/><em>Understand what changes.</em></h1><p className={styles.lede}>PPC connects your Base portfolio to company research, verified asset data and contextual trading routes—so you can understand a development before deciding whether to act.</p><div className={styles.actions}><Link className={styles.primary} href="/overview" onClick={returnToWorkspace}>Explore portfolio <span>↗</span></Link><a className={styles.secondary} href="#process">How it works <span>↓</span></a></div><div className={styles.assurance} aria-label="Evidence-led research · Base Mainnet · User-controlled actions"><div className={styles.assuranceTrack}><span>USER-CONTROLLED ACTIONS</span><span>·</span><span className={styles.baseWithMark}><BaseMark /> BASE MAINNET</span><span>·</span><span>EVIDENCE-LED RESEARCH</span><span>·</span><span>USER-CONTROLLED ACTIONS</span><span>·</span><span className={styles.baseWithMark}><BaseMark /> BASE MAINNET</span><span>·</span><span>EVIDENCE-LED RESEARCH</span></div></div></div>
  </section>
  <section className={styles.proof} data-landing-reveal><div><b className={styles.baseWithMark}><BaseMark /> BASE MAINNET</b><span>Purpose-built for tokenized-stock holdings</span></div><div><b>USER-APPROVED ACTIONS</b><span>You review every route and sign each transaction</span></div><div><b>VERIFIED CONTRACTS</b><span>Asset identity matched to Base contract records</span></div><div><b>TRACEABLE EVIDENCE</b><span>Sources and uncertainty stay visible</span></div></section>
  <section className={styles.process} id="process" data-landing-reveal><div className={styles.processHeading}><div className={styles.eyebrow}>HOW IT WORKS</div><h2>From signal to decision.<br/><em>One connected workflow.</em></h2><p>Research first. Act only when the evidence and route make sense.</p></div><div className={styles.steps}><article><div><span>◈</span><b>01</b></div><h3>Connect</h3><p>Connect a compatible wallet and map supported tokenized-stock positions on Base.</p></article><article><div><span>▦</span><b>02</b></div><h3>Map</h3><p>Identify supported tokenized-stock holdings using verified contract records.</p></article><article><div><span>⌕</span><b>03</b></div><h3>Investigate</h3><p>Investigate company developments and available token/market data, compare evidence, understand uncertainty and prepare an action when you choose.</p></article></div></section>
  <section className={styles.method} id="method" data-landing-reveal><div className={styles.methodCopy}><div className={styles.eyebrow}>THE EVIDENCE STANDARD</div><h2>Know what the data<br/><em>can—and cannot—tell you.</em></h2><p>Financial data can look more certain than it is. The platform makes the distinction visible, so you can judge the evidence rather than rely on a confident-looking score.</p><Link className={styles.textLink} href="/investigations">Explore the intelligence workspace <span>↗</span></Link></div><div className={styles.methodList}>
   <article><b>01</b><section data-landing-reveal><strong>Observed market price ≠ guaranteed exit price</strong><p>DEX spot prices and pool liquidity are market observations, not executable quotes or guaranteed depth.</p></section></article><article><b>02</b><section data-landing-reveal><strong>News discovery ≠ verified impact</strong><p>Company filings are primary records. News results are leads to review, not automatic confirmation.</p></section></article><article><b>03</b><section data-landing-reveal><strong>Scenario ≠ prediction</strong><p>Conditional outcomes describe what could happen under stated assumptions—not price targets or probabilities.</p></section></article><article><b>04</b><section data-landing-reveal><strong>Token exposure ≠ share ownership</strong><p>Token rights depend on the issuer and instrument. The platform does not imply that a token is a direct share.</p></section></article>
  </div></section>
  <section className={styles.final} data-landing-reveal><div className={styles.eyebrow}>PORTFOLIO CLARITY STARTS HERE</div><h2>See your holdings<br/><em>in context.</em></h2><p>Connect your wallet on Base Mainnet to explore positions, investigate developments and make informed decisions.</p><Link className={styles.primary} href="/overview" onClick={returnToWorkspace}>Open the workspace <span>↗</span></Link><small>Explore the demo without funding a wallet · You approve every transaction</small></section>
  <footer className={styles.footer}><Link className={styles.brand} href="/"><span className={styles.mark}>PPC</span><span><b>PORTFOLIO CLARITY</b><small>BUILT ON BASE</small></span></Link><span>Independent portfolio intelligence for tokenized stocks.</span><span>Informational research. Not investment advice.</span><Link className={styles.footerLink} href="/settings">Workspace settings ↗</Link></footer>
 </main>;
}
