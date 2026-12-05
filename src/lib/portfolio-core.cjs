function buildHolding(token,rawBalance,nowMs=Date.now()){
 if(typeof rawBalance!=="string"||!/^0x[0-9a-f]+$/i.test(rawBalance))throw new Error("Invalid token balance result");
 const n=BigInt(rawBalance);if(n===0n)return null;
 const decimals=Number(token.decimals??8);if(!Number.isInteger(decimals)||decimals<0||decimals>36)throw new Error("Unsupported token decimals");
 const amount=Number(n)/Math.pow(10,decimals);if(!Number.isFinite(amount))throw new Error("Token balance exceeds supported numeric range");
 const multiplierRaw=Number(token.multiplier??1),multiplier=Number.isFinite(multiplierRaw)&&multiplierRaw>0?multiplierRaw:1;
 const navRaw=Number(token.nav_price??0),nav=Number.isFinite(navRaw)&&navRaw>0?navRaw:0;
 const updated=token.nav_price_updated_at?new Date(token.nav_price_updated_at):null,age=updated&&!Number.isNaN(updated.getTime())?nowMs-updated.getTime():null,stale=age===null||age<0||age>24*60*60*1000;
 return {address:token.contract_address,symbol:token.symbol,name:token.name,decimals,balance:amount,shares:amount*multiplier,multiplier,navPrice:nav||null,navUpdatedAt:token.nav_price_updated_at||null,navStale:stale,referenceValue:nav>0&&!stale?amount*multiplier*nav:null,icon:token.icon_url||null,pausedFeatures:token.paused_features||[]};
}
module.exports={buildHolding};
