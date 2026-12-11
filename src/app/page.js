"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import styles from "./landing.module.css";
import BaseMark from "./components/BaseMark";
import BaskfolioMark from "./components/BaskfolioMark";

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
 const [tab,setTab]=useState("overview"),[range,setRange]=useState("1D");
 useEffect(() => {
  if (typeof IntersectionObserver === "undefined") return;
  const root = document.documentElement;
  let observer;
  try {
   observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
     if (entry.isIntersecting) {
      entry.target.classList.add("is-visible");
      observer.unobserve(entry.target);
     }
    });
   }, { threshold: 0.12, rootMargin: "0px 0px -6% 0px" });
   document.querySelectorAll("[data-landing-reveal]").forEach((section) => observer.observe(section));
   root.classList.add("landing-reveal-ready");
  } catch {
   observer?.disconnect();
   root.classList.remove("landing-reveal-ready");
  }
  return () => {
   observer?.disconnect();
   root.classList.remove("landing-reveal-ready");
  };
 }, []);
 const router=useRouter();
 function returnToWorkspace(event){event.preventDefault();let target="/overview";try{target=sessionStorage.getItem("ppc:return-path")||target;}catch{}router.push(target);}
 const sample=tabs[tab],movement=ranges[range];
 return <main className={styles.home}>
  <header className={styles.nav}>
   <Link className={styles.brand} href="/" aria-label="Baskfolio home"><span className={styles.mark}><BaskfolioMark /></span><span><b>BASKFOLIO</b><small>BUILT ON BASE</small></span></Link>
   <nav aria-label="Main navigation"><a href="#how">How it works</a><a href="#rules">Your control</a><a href="#words">Plain-English guide</a><span className={styles.baseLabel}><BaseMark /> Built on Base</span></nav>
   <Link className={styles.launch} href="/overview" onClick={returnToWorkspace}>Open workspace <span>↗</span></Link>
  </header>
  <section className={styles.hero}>
   <div className={styles.copy}><div className={styles.eyebrow}>A CLEARER WAY TO ORGANISE STOCK-LINKED TOKENS</div><h1>Build your stock basket.<br/><em>Choose how it works.</em></h1><p className={styles.lede}>Baskfolio helps you group digital tokens linked to companies, choose how much you want in each, and preview possible changes before you decide what to do.</p><div className={styles.actions}><Link className={styles.primary} href="/indexes">Build your basket <span>↗</span></Link><Link className={styles.secondary} href="/overview" onClick={returnToWorkspace}>Explore portfolio <span>↗</span></Link><Link className={styles.secondary} href="/trade">Compare trade routes <span>↗</span></Link></div><div className={styles.assurance} aria-label="Programmable portfolios · Base Mainnet · User-controlled actions"><div className={styles.assuranceTrack}><span>YOU APPROVE EVERY ACTION</span><span>·</span><span className={styles.baseWithMark}><BaseMark /> BASE MAINNET</span><span>·</span><span>PROGRAMMABLE PORTFOLIOS</span><span>·</span><span>YOU APPROVE EVERY ACTION</span><span>·</span><span className={styles.baseWithMark}><BaseMark /> BASE MAINNET</span><span>·</span><span>PROGRAMMABLE PORTFOLIOS</span></div></div></div>
  </section>
  <section className={styles.proof} data-landing-reveal><div><b className={styles.baseWithMark}><BaseMark /> BASE MAINNET</b><span>Made for digital tokens linked to stocks</span></div><div><b>USER-APPROVED ACTIONS</b><span>You review every route and sign each transaction</span></div><div><b>VERIFIED TOKENS</b><span>Each token checked against its Base record</span></div><div><b>CHECKABLE SOURCES</b><span>See where information came from and what is still unknown</span></div></section>
  <section className={styles.features} id="how"><article><div className={styles.featureTop}><span>01 / BUILD</span><b>01</b></div><h3>Create a basket of stock-linked tokens</h3><p>Choose the companies you want your basket to follow. Baskfolio brings the selected digital tokens together in one simple view.</p><div className={styles.featureBottom}><span>Choose what goes in</span><span>↗</span></div></article><article><div className={styles.featureTop}><span>02 / SET RULES</span><b>02</b></div><h3>Choose how much goes into each</h3><p>Set the percentage you want in each company, keep some money aside if you like, and limit how much one company can take up.</p><div className={styles.featureBottom}><span>Make your own mix</span><span>↗</span></div></article><article><div className={styles.featureTop}><span>03 / CHECK</span><b>03</b></div><h3>See what has changed</h3><p>Compare your chosen mix with the mix you currently have. See which amounts would need to go up or down.</p><div className={styles.featureBottom}><span>Understand the difference</span><span>↗</span></div></article><article><div className={styles.featureTop}><span>04 / DECIDE</span><b>04</b></div><h3>Review before you act</h3><p>Baskfolio shows a practice calculation first. Nothing is bought or sold by this calculation, and you remain in control of any wallet action.</p><div className={styles.featureBottom}><span>You stay in control</span><span>↗</span></div></article></section>
  <section className={styles.process} id="process"><div className={styles.processHeading}><div className={styles.eyebrow}>HOW IT WORKS</div><h2>From your idea to a clear plan.<br/><em>Every step explained.</em></h2><p>Pick the stock-linked tokens you want, decide how to divide your basket, and preview possible changes. You do not need to know trading terminology to get started.</p></div><div className={styles.steps}><article><div><span>◈</span><b>01</b></div><h3>Select</h3><p>Pick the supported digital tokens connected to the companies you want to follow.</p></article><article><div><span>▦</span><b>02</b></div><h3>Allocate</h3><p>Choose how to split your basket, how much to leave aside, and a limit for any one company.</p></article><article><div><span>⌕</span><b>03</b></div><h3>Simulate</h3><p>See how your current basket differs from your chosen plan. Review the suggested changes; nothing happens automatically.</p></article></div></section>
  <section className={styles.method} id="method"><div className={styles.methodCopy}><div className={styles.eyebrow}>WHAT BASKFOLIO SHOWS YOU</div><h2>Know what the data<br/><em>can—and cannot—tell you.</em></h2><p>Financial information can look more certain than it really is. Baskfolio shows where it came from and what it can—and cannot—tell you, so you can make your own judgement.</p><Link className={styles.textLink} href="/investigations">Explore company information <span>↗</span></Link></div><div className={styles.methodList}>
   <article><b>01</b><section data-landing-reveal><strong>Displayed price ≠ guaranteed sale price</strong><p>Prices seen in trading pools are estimates. They do not guarantee how much you can sell for.</p></section></article><article><b>02</b><section data-landing-reveal><strong>A news story ≠ a confirmed effect</strong><p>Official company filings are original records. News stories are starting points to check, not proof on their own.</p></section></article><article><b>03</b><section data-landing-reveal><strong>Scenario ≠ prediction</strong><p>These examples describe what could happen if certain things are true. They are not predictions or promises.</p></section></article><article><b>04</b><section data-landing-reveal><strong>Owning a token ≠ owning company shares</strong><p>What a token gives you depends on its terms. Holding a token does not automatically mean you own shares in the company.</p></section></article>
  </div></section>
  <section className={styles.final} id="rules"><div className={styles.eyebrow}>YOUR MONEY · YOUR DECISION</div><h2>Understand your choices.<br/><em>Stay in control.</em></h2><p>Build a basket, choose your limits, and see a clear preview before deciding whether to take any action.</p><Link className={styles.primary} href="/indexes">Build your basket <span>↗</span></Link><small>Explore the demo without funding a wallet · You approve every transaction</small></section>
  <section className={styles.glossary} id="words"><div className={styles.eyebrow}>NO FINANCE BACKGROUND REQUIRED</div><h2>Stock-market words,<br/><em>in everyday language.</em></h2><p className={styles.glossaryIntro}>A quick guide to the words you may see inside Baskfolio.</p><div className={styles.glossaryGrid}><article><b>Stock-linked token</b><p>A digital token connected to a company or stock. It does not automatically mean you own shares in that company.</p></article><article><b>Basket (often called an index)</b><p>A group of different tokens collected together. Think of it like a shopping basket, but each item represents a company-linked token.</p></article><article><b>Allocation</b><p>How you divide your basket. For example, 40% in one company and 30% in each of two others.</p></article><article><b>Rebalance</b><p>Adjusting the basket when it no longer matches the split you chose. Baskfolio only calculates a possible adjustment; it does not make the trade for you.</p></article><article><b>Concentration limit</b><p>A cap on how much of your basket can be in one company. It helps stop one item taking up more than you intended.</p></article><article><b>Cash reserve</b><p>The part of your total value you choose to leave unallocated rather than divide among the tokens.</p></article><article><b>Drift</b><p>How far your current basket has moved away from the percentages you originally chose.</p></article><article><b>Base</b><p>The blockchain network where supported tokens and transactions are recorded.</p></article></div><p className={styles.glossaryNote}>These explanations describe the Baskfolio prototype. A token’s actual rights and risks depend on its issuer and terms.</p></section>
  <footer className={styles.footer}><Link className={styles.brand} href="/"><span className={styles.mark}><BaskfolioMark /></span><span><b>BASKFOLIO</b><small>BUILT ON BASE</small></span></Link><span>Clearer information about stock-linked tokens.</span><span>Informational research. Not investment advice.</span><div className={styles.footerContact} aria-label="Contact Baskfolio"><a href="https://x.com/baskfolio" target="_blank" rel="noopener noreferrer">X / Twitter</a><a href="mailto:baskfolio@gmail.com">Email</a></div><Link className={styles.footerLink} href="/settings">Workspace settings ↗</Link></footer>
 </main>;
}
