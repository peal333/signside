(function(root){
"use strict";
const capturePresets=[5,10,15,30,60],minCapture=2,maxDuration=120,maxClipBytes=20000000;
const draftLimits=Object.freeze({clips:1000,captions:2000,characters:1000000});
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
// Chrome can return 5.137 after a seek to .137 + 5. Remove only floating
// point noise near the media clock's microsecond grid, not a real gap.
function mediaEnd(start,duration){
  const end=start+duration,micros=Math.round(end*1e6)/1e6;
  return Math.abs(end-micros)<1e-9?micros:end;
}
function normalize(item,offset,duration,clipEnd) {
  if(!item||typeof item.start!=="number"||typeof item.end!=="number"||
     typeof item.text!=="string"||!item.text.trim()||![offset,duration,item.start,item.end].every(Number.isFinite)) return null;
  const a=Math.max(0,item.start),b=Math.min(duration,item.end);
  const start=offset+a,end=b===duration?clipEnd:offset+b;
  return b>a&&end>start?{start,end,text:item.text.trim()}:null;
}
// When available, keep the player's exact endpoint instead of rebuilding
// it from a difference and a sum. Leave interior phrase times untouched.
function cues(data,offset,duration,clipEnd=offset+duration){
  if(!Array.isArray(data?.segments)) throw Error("The API returned no documented segments array.");
  return data.segments.map(p=>normalize(p,offset,duration,clipEnd)).filter(Boolean).sort((a,b)=>a.start-b.start);
}
function fixture(offset,duration,clipEnd=offset+duration){
  const labels=["[Sample] First caption","[Sample] Second caption","[Sample] Third caption"];
  const boundaries=[offset,offset+duration/3,offset+2*duration/3,clipEnd];
  return labels.map((text,i)=>({start:boundaries[i],end:boundaries[i+1],text}));
}
function timestamp(sec){const n=Math.round(sec*1000);return [Math.floor(n/3600000),Math.floor(n/60000)%60,Math.floor(n/1000)%60].map(s=>String(s).padStart(2,"0")).join(":")+","+String(n%1000).padStart(3,"0");}
function captionText(value,multiline){
  const text=String(value);
  return multiline?text.replace(/\r\n?/g,"\n").replace(/\n(?:[ \t]*\n)+/g,"\n"):text.replace(/[\r\n]+/g," ");
}
function srt(c,multiline=false){return c.map((x,i)=>(i+1)+"\n"+timestamp(x.start)+" --> "+timestamp(x.end)+"\n"+captionText(x.text,multiline)+"\n").join("\n");}
function overlaps(ranges,start,end){
  return ranges.some(r=>start<r.end&&end>r.start);
}
function editedText(text,offline,multiline=false){
  let t=captionText(text,multiline).trim();
  if(offline){t=t.replace(/^\[Sample\]\s*/,"").trim();return t?"[Sample] "+t:"";}
  return t;
}

// Use video time, to SRT precision. Accept pasted SRT timestamps as well as
// plain seconds and the shorter clock shown in the editor.
function cueClock(seconds){
  return timestamp(seconds).replace(/^00:/,"").replace(/^0(?=\d:)/,"").replace(",",".");
}
function parseCueTime(value){
  const parts=String(value).trim().replace(",",".").split(":");
  const seconds=parts.pop();
  if(parts.length>2||!/^(\d+(\.\d{1,3})?|\.\d{1,3})$/.test(seconds)||
    parts.some(n=>!/^\d+$/.test(n))||(parts.length&&Number(seconds)>=60)||
    (parts.length===2&&Number(parts[1])>=60))return null;
  const time=parts.reduce((n,part)=>n*60+Number(part),0)*60+Number(seconds);
  return Number.isSafeInteger(Math.round(time*1000))?Math.round(time*1000)/1000:null;
}
const millis=time=>Math.round(time*1000);
// Keep exact sub-millisecond media boundaries when the displayed value has
// not changed or an edit touches an adjacent cue. Never move a neighbor.
function cueTiming(range,others,startText,endText,original){
  const start=parseCueTime(startText),end=parseCueTime(endText);
  if(start===null||end===null)throw Error("Enter seconds or a video time like 1:23.500.");
  if(end<=start)throw Error("End must be after start.");
  if(millis(start)<millis(range.start)||millis(end)>millis(range.end))
    throw Error("Stay within this clip, "+cueClock(range.start)+" – "+cueClock(range.end)+".");
  const snap=(time,edges)=>edges.find(edge=>millis(edge)===millis(time))??time;
  const a=snap(start,[original?.start,range.start,...others.map(c=>c.end)]);
  const b=snap(end,[original?.end,range.end,...others.map(c=>c.start)]);
  // Imported speakers can already overlap. Let the creator preview those
  // lines or reduce the overlap, while rejecting any new shared interval.
  const conflict=others.some(c=>a<c.end&&b>c.start&&(!original||
    Math.max(a,c.start)<original.start||Math.min(b,c.end)>original.end));
  if(conflict)throw Error("This overlaps another caption. Shorten it or choose a free interval.");
  return {start:a,end:b};
}
// Captions and clip ranges stay sorted. Gaps between phrases are distinct
// from the timeline's gaps between captures.
function captionGap(range,cues,playhead){
  let cursor=range.start;
  const gaps=[];
  for(const cue of cues){
    if(millis(cue.start)>millis(cursor))gaps.push({start:cursor,end:cue.start});
    cursor=Math.max(cursor,cue.end);
  }
  if(millis(cursor)<millis(range.end))gaps.push({start:cursor,end:range.end});
  return gaps.find(g=>playhead>=g.start&&playhead<g.end)??gaps[0]??null;
}
// Avoid suggesting a sliver when the playhead is resting at a cue boundary.
// Any interior millisecond is still allowed when explicitly entered.
function splitPoint(cue,playhead){
  const start=millis(cue.start),end=millis(cue.end),at=millis(playhead);
  if(end-start<2)return null;
  return (at-start>=250&&end-at>=250?at:Math.round((start+end)/2))/1000;
}
// Suggest a word break near the text cursor, or the middle of the line.
// Never cut through a character, a fingerspelled name or a joined emoji.
function splitText(text,offline,caret){
  const words=offline?text.replace(/^\[Sample\]\s*/,""):text;
  const index=caret-(text.length-words.length);
  const target=index>0&&index<words.length?index:words.length/2;
  let best=null;
  for(const space of words.matchAll(/\s+/gu)){
    const i=space.index;
    if(i>0&&i+space[0].length<words.length&&(best===null||Math.abs(i-target)<Math.abs(best-target)))best=i;
  }
  return best===null?[words,""]:[words.slice(0,best),words.slice(best).trimStart()];
}
function splitCue(item,at,before,after,offline,multiline=false){
  const time=parseCueTime(at);
  if(time===null||millis(time)<=millis(item.start)||millis(time)>=millis(item.end))
    throw Error("Choose a split time after "+cueClock(item.start)+" and before "+cueClock(item.end)+".");
  const first=editedText(before,offline,multiline),second=editedText(after,offline,multiline);
  if(!first||!second)throw Error("Enter text for both captions before splitting.");
  return [{start:item.start,end:time,text:first},{start:time,end:item.end,text:second}];
}
function clock(seconds){
  if(!Number.isFinite(seconds)||seconds<0)return "–:––";
  const s=Math.floor(seconds),h=Math.floor(s/3600);
  const pad=n=>String(n).padStart(2,"0");
  return (h?h+":"+pad(Math.floor(s/60)%60):Math.floor(s/60))+":"+pad(s%60);
}
function span(seconds){
  if(seconds>0&&seconds<1)return "<1s";
  // Ignore subtraction noise at exact tenths without rounding up real gaps.
  const tenths=Math.floor(seconds*10+1e-9),h=Math.floor(tenths/36000),m=Math.floor(tenths/600)%60,s=tenths%600/10;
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
function hasCaptureTime(start,end){return Number.isFinite(start)&&Number.isFinite(end)&&end>=mediaEnd(start,minCapture);}
// A seekable window can exclude the beginning of a gap. Never offer a jump
// into a window with less than two seconds of uncaptured media remaining.
function nextGap(timeline,seekable){
  if(!timeline)return null;
  for(const gap of timeline.gaps){
    if(!hasCaptureTime(gap.start,gap.end))continue;
    if(!seekable)return gap;
    for(let i=0;i<seekable.length;i++){
      const start=Math.max(gap.start,seekable.start(i)),end=Math.min(gap.end,seekable.end(i));
      if(hasCaptureTime(start,end))return {start,end};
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
// Set true for local tests to force offline capture even with a saved key.
const debugOffline=false;
root.SignSideCore={
  recognitionModels,defaultModel,isRecognitionModel,debugOffline,draftLimits,
  cues,fixture,srt,timestamp,overlaps,captionText,editedText,cueClock,parseCueTime,cueTiming,captionGap,
  splitPoint,splitText,splitCue,
  capturePresets,maxDuration,maxClipBytes,durationSeconds,minCapture,mediaEnd,hasCaptureTime,
  clock,span,draftTimeline,nextGap,seekTarget
};
})(globalThis);
