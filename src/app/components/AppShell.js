"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import WalletConnect from "./WalletConnect";

const NAV = [
  ["Overview","/overview","⌂"],["Portfolio","/portfolio","◫"],["Signals","/signals","⌁"],
  ["Research","/research","⌕"],["Investigations","/investigations","◎"],["Dossiers","/dossiers","▤"],
  ["Connections","/connections","⌘"],["Evidence","/evidence","◇"],["Watchlist","/watchlist","＋"],
  ["Saved Companies","/saved-companies","▣"],["Money Train","/money-train","↗"],["Settings","/settings","⚙"]
];

export default function AppShell({ title, children }) {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  return (
    <div className="app">
      <aside className={`sidebar${menuOpen ? " open" : ""}`}>
        <a className="brand home-link" href="/overview">
          <span className="mark">P</span>
          <span><span className="brandname">PPC</span><span className="brandtag">Portfolio Clarity</span></span>
        </a>
        <div className="navgroup">
          <div className="navlabel">Workspace</div>
          {NAV.map(([label, href, glyph]) => (
            <a key={href} className={`navitem${(href === pathname || (pathname === "/" && href === "/overview")) ? " active" : ""}`} href={href} onClick={() => setMenuOpen(false)}>
              <span className="navicon">{glyph}</span>{label}
            </a>
          ))}
        </div>
        <div className="sidebarbottom">
          <div className="networktag"><i className="networkdot" /> BASE MAINNET · READ-ONLY</div>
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
