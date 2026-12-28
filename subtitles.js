// User-authored captions use the original video clock. A file is parsed and
// checked completely before the editor offers any changes to the draft.
globalThis.SignSideSubtitles=(()=>{
  "use strict";
  const ms=t=>Math.round(1000*t);
  const order=(a,b)=>a.start-b.start||a.end-b.end;
  function decode(buffer){
    const bytes=new Uint8Array(buffer);
    const encoding=bytes[0]===255&&bytes[1]===254?"utf-16le":
      bytes[0]===254&&bytes[1]===255?"utf-16be":"utf-8";
    try{return new TextDecoder(encoding,{fatal:true}).decode(bytes);}
    catch{throw Error("Could not read the subtitle text. Save the SRT as UTF-8 and try again.");}
  }
  const stamp=/^(\d+):([0-5]\d):([0-5]\d)[,.](\d{1,3})$/;
  function milliseconds(value){
    const parts=stamp.exec(value);
    if(!parts)return null;
    const [,h,m,s,fraction]=parts;
    const time=(Number(h)*3600+Number(m)*60+Number(s))*1000+Number(fraction.padEnd(3,"0"));
    return Number.isSafeInteger(time)?time:null;
  }
  function parse(text,duration){
    if(!Number.isFinite(duration)||duration<=0)throw Error("Open a video before importing an SRT.");
    if(typeof text!=="string"||!text.trim())throw Error("This SRT file is empty.");
    if(text.includes("\0"))throw Error("This file contains unreadable text. Save it as a UTF-8 SRT.");
    const blocks=text.replace(/^\uFEFF/,"").replace(/\r\n?/g,"\n").trim().split(/\n(?:[ \t]*\n)+/);
    const cues=blocks.map((block,index)=>{
      const lines=block.split("\n");
      if(/^\s*\d+\s*$/.test(lines[0]))lines.shift();
      const times=(lines.shift()??"").split("-->").map(time=>time.trim());
      const start=milliseconds(times[0]),end=milliseconds(times[1]);
      const error=reason=>Error("Caption "+(index+1)+": "+reason);
      if(times.length!==2||start===null||end===null)
        throw error("expected SRT timing like 00:00:01,000 --> 00:00:03,500.");
      if(end<=start)throw error("the end must be after the start.");
      if(end>ms(duration))throw error("ends after this video. Check the video or correct the SRT timing.");
      if(lines.some(line=>/^\s*\d+:\d\d:\d\d[,.]\d+\s*-->/.test(line)))
        throw error("separate each caption with a blank line.");
      const words=lines.join("\n").trim();
      if(!words)throw error("missing caption text.");
      // Align the last millisecond to a fractional media endpoint, so the
      // exported timestamp is identical and no native cue exceeds the video.
      return {start:start/1000,end:end===ms(duration)?duration:end/1000,text:words};
    }).sort(order);
    let overlaps=0,last=0,samples=0;
    for(const cue of cues){
      if(cue.start<last)overlaps++;
      if(/^\[(Sample|Demo)\](?:\s|$)/.test(cue.text))samples++;
      last=Math.max(last,cue.end);
    }
    return {cues,overlaps,samples,end:last};
  }
  // A merge must never duplicate or overwrite an existing interval. Already
  // overlapping lines within one file can belong to two different speakers.
  function merge(existing,imported){
    let i=0;
    for(const item of imported){
      while(i<existing.length&&existing[i].end<=item.start)i++;
      if(i<existing.length&&existing[i].start<item.end)return null;
    }
    return existing.concat(imported).sort(order);
  }
  // Start at the playhead if it is free, otherwise use the next gap. A short
  // suggested end keeps writing the next line possible even on long videos.
  function suggest(range,cues,playhead){
    const gaps=[];
    let cursor=range.start;
    for(const cue of cues){
      if(ms(cue.start)>ms(cursor))gaps.push({start:cursor,end:cue.start});
      cursor=Math.max(cursor,cue.end);
    }
    if(ms(range.end)>ms(cursor))gaps.push({start:cursor,end:range.end});
    const gap=gaps.find(g=>ms(g.end)>ms(playhead))??gaps[0];
    if(!gap)return null;
    const start=ms(playhead)>ms(gap.start)&&ms(playhead)<ms(gap.end)?ms(playhead)/1000:gap.start;
    return {start,end:Math.min(gap.end,(ms(start)+3000)/1000)};
  }
  return {decode,parse,merge,suggest};
})();
