"use client";
import {useState} from "react";
import styles from "./research.module.css";
import Pagination from "../components/Pagination";

export default function ResearchPage(){
 const [query,setQuery]=useState(""),[items,setItems]=useState([]),[loading,setLoading]=useState(false),[error,setError]=useState(""),[searched,setSearched]=useState(false),[page,setPage]=useState(1);
 async function search(e){e.preventDefault();const q=query.trim();if(!q)return;if(q.length>120){setError("Search phrase is too long (120 characters maximum).");return;}const scrollY=window.scrollY;setLoading(true);setError("");setSearched(true);setPage(1);try{const r=await fetch("/api/news?q="+encodeURIComponent(q),{cache:"no-store"});const p=await r.json();if(!r.ok)throw new Error(p.error||"Research search failed.");setItems(Array.isArray(p.items)?p.items:[]);window.requestAnimationFrame(()=>window.scrollTo(0,scrollY));}catch(c){setError(c.message||"Could not retrieve research.");setItems([]);window.requestAnimationFrame(()=>window.scrollTo(0,scrollY));}finally{setLoading(false);}}
 return <>
  <div style={{maxWidth:1120,margin:"0 auto"}}>
   <section className={styles.heading}><div className={styles.kicker}>ISSUER & MARKET DISCOVERY</div><h1>Research</h1><p>Search company names, tickers or exact phrases across available publisher feeds. Headlines are discovery leads—not verified conclusions.</p></section>
   <form className={styles.search} onSubmit={search}><label htmlFor="research-query">Search research sources</label><div><input id="research-query" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Company name, ticker or phrase…" maxLength={120}/><button disabled={loading}>{loading?"Searching…":"Search →"}</button></div><small>Maximum 120 characters. Original sources should be reviewed before relying on a claim.</small></form>
   {error&&<p className={styles.error} role="alert">{error}</p>}
   <section className={styles.panel}><div className={styles.panelHead}><h2>{searched?"Search results":"Research feed"}</h2><span>{loading?"Searching…":searched?items.length+" results":"Awaiting search"}</span></div>
   {loading?<p className={styles.empty}>Checking available publisher feeds…</p>:items.length?<>{items.slice((page-1)*5,page*5).map((item,i)=><article className={styles.item} key={item.url||i}><div className={styles.meta}>{item.source||item.publisher||"External publisher"} · {item.publishedAt||"Publication date unavailable"}</div><h3>{item.title}</h3>{item.description&&<p>{item.description}</p>}<a href={item.url} target="_blank" rel="noopener noreferrer">Review original source ↗</a></article>)}<Pagination total={items.length} page={page} pageSize={5} onChange={setPage}/></>:<p className={styles.empty}>{searched?"No matching feed items were returned. Try the registered company name or a broader phrase.":"Enter a company name, ticker or phrase above to begin."}</p>}
   </section>
   <footer style={{borderTop:"1px solid #e3e8ef",marginTop:38,paddingTop:18,color:"#718096",fontSize:10}}>Source material is external and may be incomplete, delayed or inaccurate. Informational research only; not investment advice.</footer>
  </div>
 </>;
}
