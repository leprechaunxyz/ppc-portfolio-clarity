const MULTICALL3="0xca11bde05977b3631167028862be2a173976ca11";
const word=n=>BigInt(n).toString(16).padStart(64,"0");
function encodeBytes(hex){const value=String(hex||"0x").replace(/^0x/,"").toLowerCase();return word(value.length/2)+value.padEnd(Math.ceil(value.length/64)*64,"0");}
function encodeAggregate3(calls){
 const tuples=calls.map(call=>{const address=String(call.target||"").replace(/^0x/,"").toLowerCase();if(!/^[a-f0-9]{40}$/.test(address))throw new Error("Invalid Multicall target");const data=String(call.callData||"0x");if(!/^0x([a-f0-9]{2})*$/i.test(data))throw new Error("Invalid Multicall calldata");return address.padStart(64,"0")+word(1)+word(96)+encodeBytes(data);});
 let offset=calls.length*32;const offsets=tuples.map(tuple=>{const value=word(offset);offset+=tuple.length/2;return value;});
 return "0x82ad56cb"+word(32)+word(calls.length)+offsets.join("")+tuples.join("");
}
function decodeAggregate3(raw){
 if(typeof raw!=="string"||!/^0x[0-9a-f]+$/i.test(raw))throw new Error("Invalid Multicall response");
 const data=raw.slice(2),read=(at)=>{const part=data.slice(at,at+64);if(part.length!==64)throw new Error("Truncated Multicall response");return BigInt("0x"+part);};
 const arrayStart=Number(read(0))*2,length=Number(read(arrayStart)),offsetsStart=arrayStart+64;
 if(!Number.isSafeInteger(length)||length<0||length>1000)throw new Error("Invalid Multicall result count");
 const results=[];
 for(let i=0;i<length;i++){
  const tupleStart=offsetsStart+Number(read(offs��󞀀