"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import styles from "./landing.module.css";
import BaseMark from "./components/BaseMark";

const tabs = {
  overview: { label:"PORTFOLIO VALUE", value:"$24,680", note:"Illustrative · not connected", secondLabel:"ASSETS MAPPED", second:"04", thirdLabel:"PRIORITY SIGNALS", third:"02", chart:"Portfolio movement", feed:[["Company filing detected","Issuer record · Sample","Review","amber"],["Liquidity has shifted","Market observation · Sample","Monitor","blue"],["Exposure mapped","Verified asset · Sample","Clear","green"]] },
  exposure: { label:"MAPPED EXPOSURE", value:"4 assets", note:"Verified sample contracts", secondLabel:"COMPANY MATCHES", second:"04", thirdLabel:"UNRESOLVED", third:"01", chart:"Exposure by issuer", feed:[["Underlying issuer matched","Verified contract · Sample","Mapped","green"],["One asset needs review","Identity check · Sample","Review","amber"],["Concentration observed","Portfolio context · Sample","Monitor","blue"]] },
  signals: { label:"PRIORITY SIGNALS", value:"02", note:"Illustrative · review recommended", secondLabel:"FILING LEADS", second:"03", thirdLabel:"MARKET FLAGS", third:"01", chart:"Signal activity", feed:[["New issuer filing","Primary source · Sample","Review","amber"],["Liquidity variation","DEX observation · Sample","Monitor","blue"],["No critical contract flag","Verified asset · Sample","Clear","green"]] }
};
const ranges = {
  "1D":{value:"$24,680",change:"+2.4%",path:"M0 115 C35 105 42 78 78 89 S125 55 157 71 S205 45 239 59 S280 30 315 47 S360 28 391 41 S438 18 470 27 S500 12 520 17"},
  "1W":{value:"$24,110",change:"+1.8%",path:"M0 98 C38 112 55 75 92 83 S140 48 178 69 S220 62 258 47 S302 59 338 36 S382 42 420 31 S480 37 520 18"},
  "1M":{value:"$23,920",change:"+4.1%",path:"M0 124 C35 119 60 98 92 105 S145 74 180 86 S220 45 258 61 S302 40 338 52 S382 22 420 36 S480 26 520 14"},
  "1Y":{value:"$21,760",change:"+8.7%",path:"M0 130 C42 120 65 126 100 103 S150 115 188 80 S235 94 270 62 S320 79 360 45 S420 57 455 31 S492 34 520 10"}
};

export default function HomePage() {
 const [tab,setTab]=useState("overview"),[range,setRange]=useState("1D"),[theme,setTheme]=useState("light");
 const router=useRouter();
 function returnToWorkspace(event){event.preventDefault();let target="/overview";try{target=sessionStorage.getItem("ppc:return-path")||target;}catch{}router.push(target);}
 useEffect(() => {
  const applyTheme=()=>{
   let next="light";
   try { next=localStorage.getItem("ppc:theme")==="dark"?"dark":"light"; } catch {}
   setTheme(next);
   document.documentElement.dataset.theme=next;
   import("../appkit.js").then(({appKit})=>appKit.setThemeMode?.(next)).catch(()=>{});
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
  import("../appkit.js").then(({appKit})=>appKit.setThemeMode?.(next)).catch(()=>{});
  window.dispatchEvent(new Event("ppc:theme-changed"));
 }
 useEffect(() => {
  const targets = document.querySelectorAll("main > header, main > section, main > section > div, main > section article, main > footer");
  const observer = new IntersectionObserver(entries => entries.forEach(entry => {
   if (entry.isIntersecting) { entry.target.classList.add(styles.revealed); observer.unobserve(entry.target); }
  }), { threshold: 0.14, rootMargin: "0px 0px -44px 0px" });
  targets.forEach((target,index) => { target.classList.add(styles.reveal); target.style.setProperty("--reveal-delay", String(Math.min(index % 4,3)*75)+"ms"); observer.observe(target); });
  return () => observer.disconnect();
 }, []);
 const sample=tabs[tab],movement=ranges[range];
 return <main className={styles.home}>
  <header className={styles.nav}>
   <Link className={styles.brand} href="/" aria-label="PPC home"><span className={styles.mark}>PPC</span><span><b>PORTFOLIO CLARITY</b><small>BUILT ON BASE</small></span></Link>
   <nav aria-label="Main navigation"><a href="#platform">Product</a><a href="#method">Our approach</a><span className={styles.baseLabel}><BaseMark /> Built on Base</span></nav>
   <div className={styles.navActions}><button type="button" className={styles.themeToggle} onClick={toggleTheme} aria-label={`Switch to ${theme==="dark"?"light":"dark"} mode`} aria-pressed={theme==="dark"} title={`Switch to ${theme==="dark"?"light":"dark"} mode`}>{theme==="dark"?"☀":"☾"}</button><Link className={styles.launch} href="/overview" onClick={returnToWorkspace}>Open workspace <span>↗</span></Link></div>
  </header>
  <section className={styles.hero}>
   <div className={styles.copy}><div className={styles.eyebrow}>PORTFOLIO INTELLIGENCE / BUILT ON BASE</div><h1>Know what you hold.<br/><em>See the full picture.</em></h1><p className={styles.lede}>Connect a wallet to map supported tokenized-stock holdings, follow company developments and assess the market context around every position.</p><div className={styles.actions}><Link className={styles.primary} href="/overview" onClick={returnToWorkspace}>Explore your portfolio <span>↗</span></Link><a className={styles.secondary} href="#platform">Discover the platform <span>↓</span></a></div><div className={styles.assurance}><span>READ-ONLY BY DESIGN</span><span>·</span><span className={styles.baseWithMark}><BaseMark /> Base Mainnet</span><span>·</span><span>Evidence-led research</span></div></div>
   <div className={styles.demoWrap} id="demo"><div className={styles.demo}>
    <div className={styles.windowbar}><div><span className={styles.miniMark}>◈</span><b>SAMPLE WORKSPACE</b></div><span className={styles.live}><i/> INTERACTIVE PREVIEW</span></div>
    <div className={styles.demoTop}><div><small>PORTFOLIO / OVERVIEW</small><b>Your portfolio at a glance</b></div><span className={styles.sampleChip}>SAMPLE DATA <i>●</i></span></div>
    <div className={styles.tabs} role="tablist" aria-label="Preview dashboard sections">{Object.keys(tabs).map(key=><button key={key} type="button" role="tab" aria-selected={tab===key} className={tab===key?styles.selected:""} onClick={()=>setTab(key)}>{key[0].toUpperCase()+key.slice(1)}{key==="signals"&&<i>2</i>}</button>)}</div>
    <div className={styles.stats}><article className={styles.primaryStat}><small>{sample.label}</small><strong>{tab==="overview"?movement.value:sample.value}</strong><span>{sample.note}</span></article><article><small>{sample.secondLabel}</small><strong>{sample.second}</strong><span>Verified sample set</span></article><article><small>{sample.thirdLabel}</small><strong>{sample.third}</strong><span>Review recommended</span></article></div>
    <div className={styles.demoLower}><section className={styles.chartBox}><div className={styles.cardTitle}><b>{sample.chart}</b><div className={styles.ranges}>{Object.keys(ranges).map(key=><button key={key} type="button" className={range===key?styles.selected:""} onClick={()=>setRange(key)}>{key}</button>)}</div></div><div className={styles.chartValue}><b>{movement.value}</b><span>{movement.change} ↗</span></div><svg viewBox="0 0 520 150" role="img" aria-label="Illustrative sample portfolio chart"><defs><linearGradient id="landingFill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#b8cdf7" stopOpacity=".24"/><stop offset="1" stopColor="#b8cdf7" stopOpacity="0"/></linearGradient></defs><path d={movement.path+" L520 150 L0 150Z"} fill="url(#landingFill)"/><path d={movement.path} fill="none" stroke="#245bd6" strokeWidth="2.5" strokeLinecap="round"/></svg><div className={styles.chartAxis}><span>Illustrative movement only</span><span>Not historical performance</span></div></section>
    <section className={styles.signalBox}><div className={styles.cardTitle}><b>Attention queue</b><span>DEMO</span></div><div className={styles.feed}>{sample.feed.map(([title,meta,status,color])=><article key={title}><i className={styles[color]}/><span><b>{title}</b><small>{meta}</small></span><em>{status}</em></article>)}</div></section></div>
    <div className={styles.demoFoot}><span><i/> READ-ONLY BY DESIGN</span><span>Sample portfolio · no wallet connected</span></div>
   </div><div className={styles.demoCaption}><span>01 / PRODUCT PREVIEW</span><span>Explore the tabs and time ranges</span></div></div>
  </section>
  <section className={styles.proof}><div><b className={styles.baseWithMark}><BaseMark /> BASE MAINNET</b><span>Purpose-built for tokenized-stock holdings</span></div><div><b>READ-ONLY</b><span>No asset-moving transactions or token approvals</span></div><div><b>VERIFIED CONTRACTS</b><span>Asset identity checked onchain</span></div><div><b>TRACEABLE EVIDENCE</b><span>Sources and uncertainty stay visible</span></div></section>
  <section className={styles.section} id="platform"><div className={styles.sectionIntro}><div className={styles.eyebrow}>THE PLATFORM</div><h2>More than a balance.<br/><em>A clearer view of every position.</em></h2><p>Price is only one part of the picture. The platform brings your holdings, company developments and onchain market conditions into one coherent view.</p></div>
   <div className={styles.features}><article><div className={styles.featureTop}><span>01 / EXPOSURE</span><b>01</b></div><h3>Know what<br/>you actually hold.</h3><p>Map supported token balances to verified underlying companies. Unresolved assets stay unresolved—never silently classified.</p><div className={styles.featureBottom}>VERIFIED CONTRACTS <span>Company mapping</span></div></article>
   <article><div className={styles.featureTop}><span>02 / INTELLIGENCE</span><b>02</b></div><h3>Company events,<br/>put into context.</h3><p>Bring filings and relevant developments closer to the assets they may affect. Start with the source, not the headline.</p><div className={styles.featureBottom}>PRIMARY FILINGS <span>Source traceability</span></div></article>
   <article><div className={styles.featureTop}><span>03 / MARKET CONTEXT</span><b>03</b></div><h3>Understand the<br/>market around it.</h3><p>See observed DEX pricing, pool liquidity and token-level flags without confusing a market snapshot for an executable exit.</p><div className={styles.featureBottom}>DEX OBSERVATIONS <span>Liquidity context</span></div></article>
   <article><div className={styles.featureTop}><span>04 / DECISION SUPPORT</span><b>04</b></div><h3>Clarity, without<br/>false certainty.</h3><p>Separate evidence from interpretation. Explore conditional scenarios, counter-evidence and what could invalidate an assessment.</p><div className={styles.featureBottom}>EVIDENCE LEDGER <span>Conditional scenarios</span></div></article></div>
  </section>
  <section className={styles.process}><div className={styles.processHeading}><div className={styles.eyebrow}>HOW IT WORKS</div><h2>Three steps.<br/><em>One informed view.</em></h2><p>Three deliberate steps. No unnecessary complexity.</p></div><div className={styles.steps}><article><div><span>◈</span><b>01</b></div><h3>Connect</h3><p>Link a compatible wallet. The platform reads public balances on Base Mainnet—nothing more.</p></article><article><div><span>▦</span><b>02</b></div><h3>Map</h3><p>Identify supported tokenized-stock holdings using verified contract records.</p></article><article><div><span>⌕</span><b>03</b></div><h3>Investigate</h3><p>Review company developments, market context, evidence and potential risks in one place.</p></article></div></section>
  <section className={styles.method} id="method"><div className={styles.methodCopy}><div className={styles.eyebrow}>THE EVIDENCE STANDARD</div><h2>Know what the data<br/><em>can—and cannot—tell you.</em></h2><p>Financial data can look more certain than it is. The platform makes the distinction visible, so you can judge the evidence rather than rely on a confident-looking score.</p><Link className={styles.textLink} href="/investigations">Explore the intelligence workspace <span>↗</span></Link></div><div className={styles.methodList}>
   <article><b>01</b><section><strong>Observed market price ≠ guaranteed exit price</strong><p>DEX spot prices and pool liquidity are market observations, not executable quotes or guaranteed depth.</p></section></article><article><b>02</b><section><strong>News discovery ≠ verified impact</strong><p>Company filings are primary records. News results are leads to review, not automatic confirmation.</p></section></article><article><b>03</b><section><strong>Scenario ≠ prediction</strong><p>Conditional outcomes describe what could happen under stated assumptions—not price targets or probabilities.</p></section></article><article><b>04</b><section><strong>Token exposure ≠ share ownership</strong><p>Token rights depend on the issuer and instrument. The platform does not imply that a token is a direct share.</p></section></article>
  </div></section>
  <section className={styles.final}><div className={styles.eyebrow}>PORTFOLIO CLARITY STARTS HERE</div><h2>See your holdings<br/><em>in context.</em></h2><p>Connect your wallet on Base Mainnet and explore your portfolio with context—not noise.</p><Link className={styles.primary} href="/overview" onClick={returnToWorkspace}>Open the workspace <span>↗</span></Link><small>Read-only access · No wallet funding required to explore</small></section>
  <footer className={styles.footer}><Link className={styles.brand} href="/"><span className={styles.mark}>PPC</span><span><b>PORTFOLIO CLARITY</b><small>BUILT ON BASE</small></span></Link><span>Independent portfolio intelligence for tokenized stocks.</span><span>Informational research. Not investment advice.</span><Link className={styles.footerLink} href="/settings">Workspace settings ↗</Link></footer>
 </main>;
}
