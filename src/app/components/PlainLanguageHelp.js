export default function PlainLanguageHelp() {
  const terms = [
    ["Basket (also called an index)","A group of company-linked tokens collected together, like items in a shopping basket."],
    ["Your chosen split (allocation)","The percentage of your basket you want in each company. For example, 40% in one and 30% in each of two others."],
    ["Rebalance","A possible adjustment to bring your basket closer to the percentages you chose. PPC calculates the difference; it does not make the trade automatically."],
    ["Change from your plan (drift)","How far your current percentages have moved away from the split you originally chose."],
    ["Money left aside (cash reserve)","The part of your total value you choose not to assign to any company token."],
    ["Limit for one company (concentration cap)","The maximum share of your basket you allow to sit in one company."],
    ["Percentage point","A way to compare two percentages. If a share goes from 20% to 25%, that is a change of 5 percentage points."],
    ["Stock code (also called a ticker)","A short code used to identify a stock. Apple’s stock code is AAPL."],
    ["Company behind a token","The business that a stock or stock-linked token relates to."],
    ["Companies you follow","A saved list of companies you want to keep an eye on. Some apps call this a watchlist."],
    ["Stock-linked token","A digital token connected to a stock or company-related asset. It does not automatically give you ownership of company shares."],
    ["Token address","The unique public code that identifies a token on the Base network."],
    ["Base","A blockchain network where tokens and transactions are recorded."],
    ["Blockchain","A shared digital record of token balances and transactions."],
    ["Wallet","The app or account you use to hold tokens and approve actions."],
    ["Wallet address","The public code that identifies a wallet. It is not your password or private key."],
    ["Trading pool","A marketplace on Base where people exchange tokens."],
    ["DEX (trading service)","Short for decentralised exchange: a marketplace where people trade tokens directly through blockchain software. PPC usually says trading service or trading pool instead."],
    ["Price estimate","A recent price seen in a trading pool. It is not a guaranteed sale price."],
    ["Trade offer","A provider’s current offer for a specific trade. It can change or expire before you approve it."],
    ["Price movement","The difference between the price you expected and the price available when a trade happens. Traders often call this slippage."],
    ["Money available to trade","The amount of tokens or money currently available in a trading pool. It does not guarantee that a trade will complete at the displayed price."],
    ["Trading activity","How much of a token has been bought and sold during a period."],
    ["Company reference price","A value reported by the company or token provider. It can differ from the price people are currently paying."],
    ["Basis points","A small unit for showing price changes. 100 basis points equals 1%."],
    ["Company issuer","A formal term for the company that created or is responsible for a stock or financial product. PPC uses the word company instead."],
    ["Network fee","A fee paid to process an action on the Base network. It is also called gas."],
    ["USDC","A digital token designed to stay worth about one U.S. dollar. It is used to pay for some trades."],
    ["Permit2 (one-time token permission)","A tool some trading services use to request permission to use a specific amount of your token. Your wallet still asks you to approve it."],
    ["Share amount","The number of company shares a token is designed to represent. The exact amount depends on the token’s rules."],
    ["Trade provider","A service that gives a price or helps carry out a token trade."],
    ["Token permission","A wallet approval that lets a trading service use a specific amount of a token. It is separate from approving the trade itself."],
    ["Test transaction","A safety check PPC runs before asking your wallet to approve a trade. It does not move your funds."],
    ["Official company document","Information published by the company or a regulator. For U.S. companies, this can include documents filed with the SEC, the U.S. securities regulator."],
    ["News result","A story or search result worth checking. Finding it does not prove that every claim in it is correct."],
    ["Background checks","PPC’s automatic checks for company updates, token changes and wallet activity. They only report information they can verify."],
    ["Eligibility","Whether the token’s rules allow a particular wallet to hold or transfer it."],
    ["Trading restriction","A rule that can stop a token or wallet from being used in a trade."],
    ["Cloud Sync","An optional feature that saves selected research notes and settings online for the wallet you connect."]
  ];
  return <details style={{margin:"0 0 14px",border:"1px solid var(--line)",borderRadius:10,background:"var(--surface)",color:"var(--text)"}}>
    <summary style={{cursor:"pointer",padding:"11px 14px",fontSize:13,fontWeight:700}}>Need help with a term? <span style={{fontWeight:500,color:"var(--muted)"}}>Read the plain-English guide</span></summary>
    <div style={{padding:"0 14px 14px",display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(220px,1fr))",gap:"10px 18px"}}>
      {terms.map(([term,meaning])=><div key={term}><b style={{fontSize:12}}>{term}</b><p style={{margin:"3px 0 0",fontSize:12,lineHeight:1.5,color:"var(--muted)"}}>{meaning}</p></div>)}
    </div>
  </details>;
}
