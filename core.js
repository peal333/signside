(function(root){
"use strict";
const capturePresets=[5,10,15,30,60],minCapture=2,maxDuration=120,maxClipBytes=20000000;
// Shared by Settings, the preview, and the worker. Never construct an API
// alias from arbitrary page text or a preference outside this list.
const recognitionModels=Object.freeze({
  "iris.5.glimpse":"Glimpse",
  "iris.5.glance":"Glance",
  "iris.5.view":"View",
  "iris.5.gaze":"Gaze"
});
const defaultModel="iris.5.glance";
function isRecognitionModel(value){
  return typeof value==="string"&&Object.hasOwn(recognitionModels,value);
}
function durationSeconds(preset,custom){
  const n=Number(preset==="custom"?custom:preset);
  if(preset==="custom"){
    if(!Number.isInteger(n)||n<minCapture||n>maxDuration)throw Error("Enter a whole-number duration from 2 to "+maxDuration+" seconds.");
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

function clock(seconds){
  if(!Number.isFinite(seconds)||seconds<0)return "–:––";
  const s=Math.floor(seconds),h=Math.floor(s/3600);
  const pad=n=>String(n).padStart(2,"0");
  return (h?h+":"+pad(Math.floor(s/60)%60):Math.floor(s/60))+":"+pad(s%60);
}
function span(seconds){
  if(seconds>0&&seconds<1)return "<1s";
  const tenths=Math.floor(seconds*10),h=Math.floor(tenths/36000),m=Math.floor(tenths/600)%60,s=tenths%600/10;
  return [h&&h+"h",m&&m+"m",(s||!tenths)&&s+"s"].filter(Boolean).join(" ");
}
// Only successful captures have ranges. Cue timings can cover much less of a clip.
function draftTimeline(ranges,duration){
  if(!Number.isFinite(duration)||duration<=0)return null;
  const segments=[],gaps=[];
  let cursor=0,covered=0;
  for(const r of [...ranges].sort((a,b)=>a.start-b.start)){
    const start=Math.max(0,r.start),end=Math.min(duration,r.end);
    if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start||end<=cursor)continue;
    if(start>cursor)gaps.push({start:cursor,end:start});
    if(start<=cursor&&segments.length)segments.at(-1).end=end;
    else segments.push({start,end});
    covered+=end-Math.max(cursor,start);
    cursor=end;
  }
  if(cursor<duration)gaps.push({start:cursor,end:duration});
  return {duration,segments,covered,gaps};
}
// A seekable window can exclude the beginning of a gap. Never offer a jump
// into a window with less than two seconds of uncaptured media remaining.
function nextGap(timeline,seekable){
  if(!timeline)return null;
  for(const gap of timeline.gaps){
    if(gap.end-gap.start<minCapture)continue;
    if(!seekable)return gap;
    for(let i=0;i<seekable.length;i++){
      const start=Math.max(gap.start,seekable.start(i)),end=Math.min(gap.end,seekable.end(i));
      if(end-start>=minCapture)return {start,end};
    }
  }
  return null;
}
// HTMLMediaElement.seekable can contain disjoint windows. A pointer goes
// to the nearest edge. Arrow keys must be able to cross a hole in either direction.
function seekTarget(windows,duration,time,direction=0){
  if(!Number.isFinite(time)||!Number.isFinite(duration)||duration<=0)return null;
  let previous=null;
  for(let i=0;i<windows?.length;i++){
    const a=windows.start(i),b=windows.end(i);
    if(!Number.isFinite(a)||!Number.isFinite(b))continue;
    const start=Math.max(0,a),end=Math.min(b,duration);
    if(end<=start)continue;
    if(time<start){
      if(previous===null||direction>0)return start;
      if(direction<0)return previous;
      return time-previous<=start-time?previous:start;
    }
    if(time<=end)return time;
    previous=end;
  }
  return previous;
}
// Developer-only switch. Release builds keep sample output inaccessible.
const debugOffline=false;
root.SignSideCore={recognitionModels,defaultModel,isRecognitionModel,debugOffline,cues,fixture,srt,timestamp,overlaps,editedText,capturePresets,maxDuration,maxClipBytes,durationSeconds,minCapture,clock,span,draftTimeline,nextGap,seekTarget};
})(globalThis);
