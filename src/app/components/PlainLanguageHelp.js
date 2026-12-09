export default function PlainLanguageHelp() {
  const terms = [
    ["Ticker","A short code used to identify a stock. Apple’s ticker is AAPL."],
    ["Company / issuer","The business behind a stock or stock-linked token."],
    ["Following list","A list of companies you want to keep an eye on. It is sometimes called a watchlist."],
    ["DEX","Short for decentralised exchange: a trading marketplace that runs on a blockchain rather than through a traditional broker."],
    ["Company reference price (NAV)","A value reported by the company or token provider. It may differ from the price people are currently paying."],
    ["SEC filing","An official document a company sends to the U.S. Securities and Exchange Commission, the U.S. securities regulator."],
    ["B20 token","A type of stock-linked token used by some Base stock products. Its exact rules and share calculation depend on the token."],
    ["Trade provider","A service that offers a price or helps carry out a token trade."],
    ["USDC","A digital token designed to stay worth about one U.S. dollar. It is used to pay for some trades."],
    ["Cloud Sync","An optional feature that saves selected research notes and settings online for the wallet you connect."],
    ["Blockchain","A shared digital record that stores token balances and transactions."],
    ["Wallet address","The public code that identifies a wallet. Sharing it does not reveal your password or private key."],
    ["Trading activity","How much of a token has been bought and sold during a period. High activity does not guarantee you can sell at the displayed price."],
    ["Gas","Another name for the fee paid to process an action on a blockchain. PPC calls this the network fee."];
    ["Tokenized stock","A digital token linked to a stock or company-related asset. Its rights depend on the product; it is not automatically the same as owning company shares."],
    ["Token contract","The unique Base address that identifies a token. It helps PPC tell similar-looking tokens apart."],
    ["Base","The blockchain network where these tokens and transactions are recorded."],
    ["Wallet","The app or account you use to hold tokens and approve transactions."],
    ["Trading pool","A marketplace on Base where people swap tokens. The displayed price can differ from the price you actually receive."],
    ["Money available to trade","The amount of tokens or money currently available in a trading pool. A large amount does not guarantee that every trade will complete at that price."],
    ["Price estimate","A recent price seen in a trading pool. It is not a guaranteed sale price."],
    ["Trade quote","A provider’s current offer for a specific trade. It can change or expire before you approve it."],
    ["Price movement (slippage)","The difference between the price you expected and the price available when the trade happens."],
    ["Network fee","A fee paid to process a transaction on the Base network."],
    ["Company reference price","A value reported by the token provider or company. It can be different from the price people are currently trading at."],
    ["Official source","Information published by the company itself or a regulator, such as an SEC filing."],
    ["News result","A story or search result worth checking. It is a starting point, not proof that the claim is correct."],
    ["Background checks","PPC’s automatic checks for company updates, token changes and wallet activity. They only report events they can verify."],
    ["Token permission","A wallet approval that lets a trading app use a specific amount of a token. It is separate from making the trade."],
    ["Test transaction","A check PPC runs before asking your wallet to approve a trade. It does not move your funds."],
    ["Eligibility","Whether the token’s rules allow a particular wallet to hold or transfer it."]
  ];
  return <details style={{margin:"0 0 14px",border:"1px solid var(--line)",borderRadius:10,background:"var(--surface)",color:"var(--text)"}}>
    <summary style={{cursor:"pointer",padding:"11px 14px",fontSize:13,fontWeight:700}}>Need help with a term? <span style={{fontWeight:500,color:"var(--muted)"}}>Read the plain-English guide</span></summary>
    <div style={{padding:"0 14px 14px",display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(220px,1fr))",gap:"10px 18px"}}>
      {terms.map(([term,meaning])=><div key={term}><b style={{fontSize:12}}>{term}</b><p style={{margin:"3px 0 0",fontSize:12,lineHeight:1.5,color:"var(--muted)"}}>{meaning}</p></div>)}
    </div>
  </details>;
}
