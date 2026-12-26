(function(root){
"use strict";
const capturePresets=[5,10,15,30,60],maxDuration=120,maxClipBytes=20000000;
function durationSeconds(preset,custom){
  const n=Number(preset==="custom"?custom:preset);
  if(preset==="custom"){
    if(!Number.isInteger(n)||n<2||n>maxDuration)throw Error("Enter a whole-number duration from 2 to "+maxDuration+" seconds.");
  }else if(!capturePresets.includes(n))throw Error("Choose a supported capture duration.");
  return n;
}
function normalize(item,offset,duration) {
  if(!item||typeof item.start!=="number"||typeof item.end!=="number"||
     typeof item.text!=="string"||!item.text.trim()||![offset,duration,item.start,item.end].every(Number.isFinite)) return null;
  const a=Math.max(0,item.start),b=Math.min(duration,item.end);
  return b>a?{start:offset+a,end:offset+b,text:item.text.trim().slice(0,600)}:null;
}
function cues(data,offset,duration){
  if(!Array.isArray(data?.segments)) throw Error("The API returned no documented segments array.");
  return data.segments.map(p=>normalize(p,offset,duration)).filter(Boolean).sort((a,b)=>a.start-b.start);
}
function fixture(offset,duration){
  const labels=["[Demo] First caption","[Demo] Second caption","[Demo] Third caption"];
  return labels.map((text,i)=>({start:offset+i*duration/3,end:offset+(i+1)*duration/3,text}));
}
function timestamp(sec){const n=Math.round(sec*1000);return [Math.floor(n/3600000),Math.floor(n/60000)%60,Math.floor(n/1000)%60].map(s=>String(s).padStart(2,"0")).join(":")+","+String(n%1000).padStart(3,"0");}
function srt(c){return c.map((x,i)=>(i+1)+"\n"+timestamp(x.start)+" --> "+timestamp(x.end)+"\n"+x.text.replace(/[\r\n]+/g," ")+"\n").join("\n");}
function overlaps(ranges,start,end){
  return ranges.some(r=>start<r.end&&end>r.start);
}
function editedText(text,demo){
  let t=String(text).replace(/[\r\n]+/g," ").trim();
  if(demo){t=t.replace(/^\[Demo\]\s*/,"").trim();return t?"[Demo] "+t.slice(0,593):"";}
  return t.slice(0,600);
}
// Developer-only switch. Release builds keep sample output inaccessible.
const debugOffline=false;
root.SignSideCore={debugOffline,cues,fixture,srt,timestamp,overlaps,editedText,capturePresets,maxDuration,maxClipBytes,durationSeconds};
})(globalThis);