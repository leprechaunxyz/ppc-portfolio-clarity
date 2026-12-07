"use client";

export default function Pagination({ total = 0, page = 1, pageSize = 5, onChange }) {
  const pages=Math.max(1,Math.ceil(total/pageSize));
  if(total<=pageSize)return null;
  const start=Math.max(1,Math.min(page-2,pages-4));
  const visible=Array.from({length:Math.min(5,pages)},(_,i)=>start+i);
  return <nav className="pagination" aria-label="List pagination">
    <button type="button" onClick={()=>onChange(Math.max(1,page-1))} disabled={page<=1}>Previous</button>
    <div>{visible.map(number=><button type="button" key={number} className={number===page?"active":""} aria-current={number===page?"page":undefined} onClick={()=>onChange(number)}>{number}</button>)}</div>
    <button type="button" onClick={()=>onChange(Math.min(pages,page+1))} disabled={page>=pages}>Next</button>
  </nav>;
}
