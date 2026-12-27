import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
const panel=readFileSync(new URL("../panel.js",import.meta.url),"utf8");
const source=panel+"\n"+readFileSync(new URL("../content.js",import.meta.url),"utf8");
const core=readFileSync(new URL("../core.js",import.meta.url),"utf8");
function fixture({draft=null,mode="live",href="https://site.test/a",duration=55,debug=true,keyAvailable=true,encodeError=false,getModel=()=>"iris.5.glance"}={}){
  const nodes=new Map(),frames=new Map(),calls=[],draftCalls=[],tracks=[],observers=[];
  const timers=new Set();
  let message;
  let i=0,now=0,finish,fail,opacity="1",blobSize=256;
  const appended=[];
  const downloads=[],objects=new Map();let urlCounter=0;
  const mockURL={createObjectURL(blob){const key="blob:mock-"+(++urlCounter);objects.set(key,blob);return key;},revokeObjectURL(key){objects.delete(key)}};
  const element=id=>({value:id==="mode"?mode:id==="caption-display"?"auto":id==="duration"?"custom":"6",style:{},hidden:true,dataset:{},children:[],remove(){this.removed=true;},removeAttribute(n){delete this[n];},load(){},append(...children){this.children.push(...children)},replaceChildren(...children){this.children=children},click(){if(this.download)downloads.push({name:this.download,blob:objects.get(this.href)})}});
  const player=Object.assign(new EventTarget(),{clientWidth:720,clientHeight:400,readyState:4,videoWidth:720,videoHeight:400,playbackRate:1,paused:true,isConnected:true,currentSrc:"https://site.test/a.mp4",currentTime:12,duration,ended:false,muted:false,
    getBoundingClientRect(){return {width:720,height:400,left:0,top:0,right:720,bottom:400};},
    play(){this.paused=false;return Promise.resolve();},pause(){this.paused=true;this.dispatchEvent(new Event("pause"));},contains(){return false;},
    addTextTrack(){
      const cues=[];
      const track={
        mode:"hidden",
        // Chrome keeps the cues but hides the list while the track is disabled.
        get cues(){return this.mode==="disabled"?null:cues;},
        addCue(cue){cues.push(cue);},
        removeCue(cue){const i=cues.indexOf(cue);assert.notEqual(i,-1);cues.splice(i,1);}
      };
      tracks.push(track);return track;
    }
  });
  player.seekable={length:1,start:()=>0,end:()=>player.duration};
  const node=id=>{if(!nodes.has(id))nodes.set(id,element(id));return nodes.get(id);};
  const ctx={drawImage(){},getImageData(){}};
  let stopped=0;
  const document=Object.assign(new EventTarget(),{hidden:false,documentElement:{append(el){appended.push(el)}},querySelectorAll(){return [player];},createElement(tag){
    if(tag==="canvas")return {getContext:()=>ctx,captureStream:()=>({getTracks:()=>[{stop:()=>stopped++}]})};
    return Object.assign(element(tag),{attachShadow(){return this.shadow={getElementById:node,children:[],append(el){this.children.push(el)}}}});
  }});
  const window=new EventTarget(),location={href};
  class MediaRecorder{static isTypeSupported(){return true;} constructor(){this.state="inactive";this.mimeType="video/mp4";}start(){this.state="recording";}stop(){this.state="inactive";queueMicrotask(()=>{this.ondataavailable({data:new Blob([new Uint8Array(blobSize)])});this.onstop();});}}
  class FileReader{readAsDataURL(){queueMicrotask(()=>{if(encodeError)return this.onerror();this.result="data:video/mp4;base64,AAAB";this.onload();});}}
  class Observer{constructor(cb){this.cb=cb;observers.push(this);}observe(){}disconnect(){this.disconnected=true;}}
  const s=vm.createContext({chrome:{runtime:{id:"fixture",onMessage:{addListener(fn){message=fn;}},async sendMessage(m){
    if(m.type.startsWith("draft-")){draftCalls.push(m);return draft?draft(m):{ok:true,supported:false};}calls.push(m);if(m.type==="has-key")return {ok:true,available:keyAvailable};if(m.type==="get-model")return {ok:true,model:getModel()};if(m.type==="recognize")return new Promise((resolve,reject)=>{finish=resolve;fail=reject;});
  }}},document,window,location,innerWidth:1200,innerHeight:900,AbortController,Blob,URL:mockURL,MediaRecorder,FileReader,MutationObserver:Observer,ResizeObserver:Observer,getComputedStyle:()=>({opacity}),VTTCue:class{constructor(startTime,endTime,text){Object.assign(this,{startTime,endTime,text});}},performance:{now:()=>now},setTimeout,clearTimeout,setInterval(fn){timers.add(fn);return fn;},clearInterval(fn){timers.delete(fn);},requestAnimationFrame(fn){frames.set(++i,fn);return i;},cancelAnimationFrame(id){frames.delete(id);}});
  vm.runInContext(core,s);if(debug)s.SignSideCore.debugOffline=true;vm.runInContext(source,s);
  const tick=()=>new Promise(resolve=>setImmediate(resolve));
  function frame(){
    // A callback requested during this frame runs on the next one.
    for(const [id,fn] of [...frames])if(frames.delete(id))fn(now);
  }
  async function capture(finishNormally=true){
    await tick();const start=player.currentTime,work=node("capture").onclick();
    await tick();
    if(finishNormally){const seconds=Number(node("duration").value==="custom"?node("custom-duration").value:node("duration").value);player.currentTime=start+seconds;now+=seconds*1000;frame();await work;}return {work};
  }
  return {node,player,tracks,calls,draftCalls,window,location,downloads,appended,timers,frame,frames,progress:(m,sender={id:"fixture"})=>message({type:"translation-progress",...m},sender),setOpacity:v=>{opacity=v;},setBlobSize:n=>{blobSize=n;},toggle:()=>s.SignSidePanel.toggle(),pendingReply:()=>finish,finish:(...a)=>finish(...a),fail:(...a)=>fail(...a),capture,tick,setElapsed:ms=>{now=ms;},stopped:()=>stopped,mutate:records=>observers.filter(x=>!x.disconnected).forEach(x=>x.cb(records))};
}
test("navigation during capture stops tracks and leaves no Send preview",async()=>{
  const f=fixture(),{work}=await f.capture(false);
  f.window.dispatchEvent(new Event("pagehide"));await work;
  assert.equal(f.stopped(),1);assert.equal(f.node("review").hidden,true);
  assert.equal(f.calls.filter(x=>x.type==="recognize").length,0);
});
test("source attribute change discards ready preview before consent can transfer it",async()=>{
  const f=fixture();await f.capture();
  assert.equal(f.node("review").hidden,false);
  f.mutate([{type:"attributes",target:f.player}]);
  await f.node("send").onclick({isTrusted:true});
  assert.equal(f.node("review").hidden,true);assert.equal(f.node("send").disabled,true);
  assert.equal(f.calls.filter(x=>x.type==="recognize").length,0);
});
test("source replacement after upload prevents stale timed text on new source",async()=>{
  const f=fixture();await f.capture();
  const send=f.node("send").onclick({isTrusted:true});await f.tick();
  assert.equal(f.calls.filter(x=>x.type==="recognize").length,1);
  f.player.currentSrc="https://site.test/b.mp4";f.player.dispatchEvent(new Event("emptied"));
  f.finish({ok:true,segments:[{start:1.25,end:2.75,text:"Original only"}]});await send;
  assert.equal(f.tracks.length,0);
});
test("preview never sends; only a trusted explicit Send installs absolute native cue times",async()=>{
  const f=fixture();await f.capture();
  assert.equal(f.node("review").hidden,false);assert.equal(f.node("send").disabled,false);
  assert.equal(f.calls.filter(x=>x.type==="recognize").length,0);
  await f.node("send").onclick({isTrusted:false});
  assert.equal(f.calls.filter(x=>x.type==="recognize").length,0);
  const send=f.node("send").onclick({isTrusted:true});await f.tick();
  f.finish({ok:true,segments:[{start:1.25,end:2.75,text:"first"},{start:4,end:5,text:"second"}]});await send;
  assert.deepEqual(f.tracks[0].cues.map(c=>[c.startTime,c.endTime]),[[13.25,14.75],[16,17]]);
});

test("lost recognition message warns of possible quota usage without retry",async()=>{
  const f=fixture();await f.capture();
  const send=f.node("send").onclick({isTrusted:true});await f.tick();
  f.fail(new Error("The message port closed"));await send;
  assert.match(f.node("status").textContent,/may still process the clip and use quota/);
  assert.match(f.node("status").textContent,/No automatic retry/);
  assert.equal(f.node("review").hidden,true);
  assert.equal(f.node("send").disabled,true);
  assert.equal(f.calls.filter(x=>x.type==="recognize").length,1);
});
test("missing recognition response also warns about possible quota usage",async()=>{
  const f=fixture();await f.capture();
  const send=f.node("send").onclick({isTrusted:true});await f.tick();
  f.finish(undefined);await send;
  assert.match(f.node("status").textContent,/may still process the clip and use quota/);
  assert.equal(f.calls.filter(x=>x.type==="recognize").length,1);
});
test("explicit provider error retains its specific explanation",async()=>{
  const f=fixture();await f.capture();
  const send=f.node("send").onclick({isTrusted:true});await f.tick();
  f.finish({ok:false,error:"Invalid clip or missing confirmation."});await send;
  assert.equal(f.node("status").textContent,"Invalid clip or missing confirmation.");
  assert.equal(f.calls.filter(x=>x.type==="recognize").length,1);
});

test("discarded preview cannot send even on a trusted click",async()=>{
  const f=fixture();await f.capture();
  f.node("discard").onclick();
  await f.node("send").onclick({isTrusted:true});
  assert.equal(f.node("review").hidden,true);
  assert.equal(f.node("send").disabled,true);
  assert.equal(f.calls.filter(x=>x.type==="recognize").length,0);
});

test("caption display wraps within a narrower box and moves without changing timed text",async()=>{
  const f=fixture();await f.capture();const send=f.node("send").onclick({isTrusted:true});await f.tick();
  f.finish({ok:true,segments:[{start:0,end:5,text:"A long caption should wrap in a smaller box and not alter the original caption text or timing."}]});await send;
  const cue=f.tracks[0].cues[0],before=[cue.startTime,cue.endTime,cue.text];
  assert.deepEqual([cue.line,cue.lineAlign,cue.size,cue.position],[-2,"end",72,50]);
  f.node("caption-position").value="top";f.node("caption-position").onchange();
  assert.deepEqual([cue.line,cue.lineAlign,cue.size],[1,"start",72]);
  assert.deepEqual([cue.startTime,cue.endTime,cue.text],before);
  f.node("caption-position").value="bottom";f.node("caption-position").onchange();
  assert.equal(cue.line,-2);assert.equal(f.calls.filter(x=>x.type==="recognize").length,1);
});

test("normal end-of-media pause before ended preserves the short offline capture",async()=>{
  const f=fixture();f.node("mode").value="demo";
  f.player.duration=17;const {work}=await f.capture(false);
  f.player.currentTime=17;f.player.ended=true;f.setElapsed(5000);
  // Chrome may dispatch pause before ended on natural completion.
  f.player.pause();f.player.dispatchEvent(new Event("ended"));await work;
  assert.equal(f.node("results").hidden,false);
  assert.equal(f.node("export").disabled,false);
  assert.equal(f.node("export").textContent,"Export demo SRT");
  assert.match(f.node("status").textContent,/Offline demo/);
  assert.equal(f.tracks[0].cues.length,3);
  assert.equal(f.tracks[0].cues[0].startTime,12);
  assert.equal(f.tracks[0].cues[2].endTime,17);
  assert.equal(f.calls.length,0);
});
test("a mid-video pause is not accepted as normal completion",async()=>{
  const f=fixture();f.node("mode").value="demo";const {work}=await f.capture(false);
  f.player.currentTime=14;f.setElapsed(2000);f.player.pause();await work;
  assert.match(f.node("status").textContent,/Playback paused unexpectedly/);
  assert.equal(f.node("results").hidden,true);
  assert.equal(f.tracks.length,0);
});

test("successive offline captures accumulate, edit, replay and export six sorted labeled cues",async()=>{
  const f=fixture();f.node("mode").value="demo";
  await f.capture();await f.capture();
  assert.equal(f.tracks.length,1);
  assert.equal(f.tracks[0].cues.length,6);
  assert.deepEqual(f.tracks[0].cues.map(c=>[c.startTime,c.endTime]),[[12,14],[14,16],[16,18],[18,20],[20,22],[22,24]]);
  assert.match(f.node("summary").textContent,/2 captured segments · 6 draft captions/);
  const row=f.node("editors").children[0],input=row.children[1];
  input.value="Corrected sample";input.onchange();
  assert.equal(f.tracks[0].cues[0].text,"[Demo] Corrected sample");
  input.value="";input.onchange();assert.equal(input.value,"[Demo] Corrected sample");
  await row.children[2].onclick();assert.equal(f.player.currentTime,12);
  f.player.currentTime=14;f.player.dispatchEvent(new Event("timeupdate"));assert.equal(f.player.paused,true);
  await f.node("replay").onclick();assert.equal(f.player.currentTime,12);
  f.player.currentTime=23;f.player.dispatchEvent(new Event("timeupdate"));assert.equal(f.player.paused,false);
  f.player.currentTime=24;f.player.dispatchEvent(new Event("timeupdate"));assert.equal(f.player.paused,true);
  f.node("export").onclick();assert.equal(f.downloads[0].name,"signside-demo.srt");
  const srt=await f.downloads[0].blob.text();
  assert.match(srt,/1\n00:00:12,000 --> 00:00:14,000\n\[Demo\] Corrected sample/);
  assert.match(srt,/6\n00:00:22,000 --> 00:00:24,000\n\[Demo\] Third caption/);
  assert.equal(f.calls.length,0);
});
test("Replay cue stops inside the selected native cue even between timeupdate events",async()=>{
  const f=fixture({mode:"demo"});await f.capture();
  const v=f.player;
  await f.node("editors").children[0].children[2].onclick();
  v.currentTime=13.5;f.frame();assert.equal(v.paused,false);
  v.currentTime=13.99;f.frame();
  assert.equal(v.paused,true);
  assert.ok(v.currentTime>=13.95&&v.currentTime<14);
  assert.equal(f.tracks[0].mode,"showing");
  assert.equal(f.frames.size,0);
  assert.equal(f.node("results").dataset.replaying,"no");
});
test("Replay cue recovers from an exact or late boundary without showing the next overlay or changing the SRT",async()=>{
  const f=fixture({mode:"demo"});await f.capture();
  const v=f.player,q=f.node;
  q("caption-display").value="overlay";q("caption-display").onchange();
  q("export").onclick();
  for(const time of [14,14.22]){
    await q("editors").children[0].children[2].onclick();
    v.currentTime=12.5;v.dispatchEvent(new Event("timeupdate"));
    const overlay=f.appended[1],text=overlay.shadow.children[0];
    assert.equal(text.textContent,"[Demo] First caption");
    v.currentTime=time;v.dispatchEvent(new Event("timeupdate"));
    assert.equal(v.paused,true);
    assert.ok(v.currentTime>=13.95&&v.currentTime<14);
    assert.equal(overlay.style.display,"block");
    assert.equal(text.textContent,"[Demo] First caption");
    assert.equal(f.frames.size,0);
  }
  q("export").onclick();
  assert.equal(await f.downloads[1].blob.text(),await f.downloads[0].blob.text());
  assert.equal(f.calls.length,0);
});
test("a short restored cue can start and finish without rewinding into the previous cue",async()=>{
  const cues=[{start:0,end:1,text:"before"},{start:1,end:1.008,text:"brief"},{start:1.008,end:2,text:"after"}];
  const f=fixture({debug:false,draft:()=>({ok:true,supported:true,draft:{ranges:[{start:0,end:2}],cues}})});
  await f.tick();
  const v=f.player;
  await f.node("editors").children[1].children[2].onclick();
  assert.ok(v.currentTime>1&&v.currentTime<1.004,"seek inside the cue so Chrome drops its neighbor");
  f.frame();assert.equal(v.paused,false);
  v.currentTime=1.06;f.frame();
  assert.equal(v.paused,true);
  assert.ok(v.currentTime>1&&v.currentTime<1.008);
  assert.equal(f.draftCalls.length,1);
});
test("replacing a cue replay with a whole draft or a manual seek cancels the old stop",async()=>{
  const f=fixture({mode:"demo"});await f.capture();
  const v=f.player,q=f.node,play=q("editors").children[0].children[2].onclick;
  await play();await q("replay").onclick();
  v.currentTime=14.17;f.frame();v.dispatchEvent(new Event("timeupdate"));
  assert.equal(v.paused,false);assert.equal(v.currentTime,14.17);
  v.currentTime=18;v.dispatchEvent(new Event("timeupdate"));
  assert.equal(v.paused,true);assert.equal(v.currentTime,18);
  await play();slider(f).key("PageUp");
  assert.equal(f.frames.size,0);assert.equal(v.currentTime,22);
  await play();v.currentTime=27;v.dispatchEvent(new Event("seeking"));
  v.dispatchEvent(new Event("seeked"));f.frame();v.dispatchEvent(new Event("timeupdate"));
  assert.equal(v.currentTime,27);assert.equal(v.paused,false);assert.equal(f.frames.size,0);
});
test("an earlier play rejection cannot cancel the next cue or leave a stale stop on a replacement video",async()=>{
  const f=fixture({mode:"demo"});await f.capture();
  const v=f.player,rows=f.node("editors").children,play=v.play;
  let rejectFirst;
  v.play=()=>new Promise((resolve,reject)=>{rejectFirst=reject;});
  const first=rows[0].children[2].onclick();
  v.play=play;
  await rows[1].children[2].onclick();
  rejectFirst(new Error("superseded"));await first;
  assert.doesNotMatch(f.node("status").textContent,/superseded/);
  v.currentTime=15.99;f.frame();assert.equal(v.paused,true);
  await rows[0].children[2].onclick();
  v.currentSrc="https://site.test/replacement.mp4";v.currentTime=25;
  f.frame();
  assert.equal(v.paused,false);assert.equal(v.currentTime,25);assert.equal(f.frames.size,0);
});
test("pausing a cue by hand releases the replay stop before ordinary playback resumes",async()=>{
  const f=fixture({mode:"demo"});await f.capture();
  const v=f.player;
  await f.node("editors").children[0].children[2].onclick();
  v.currentTime=13;v.pause();assert.equal(f.frames.size,0);
  await v.play();v.currentTime=14.2;v.dispatchEvent(new Event("timeupdate"));
  assert.equal(v.paused,false);assert.equal(v.currentTime,14.2);
});
test("out-of-order captures export chronologically and overlapping captures are refused without erasing drafts",async()=>{
  const f=fixture();f.node("mode").value="demo";f.player.currentTime=24;await f.capture();
  f.player.currentTime=12;await f.capture();
  f.player.currentTime=13;await f.node("capture").onclick();
  assert.match(f.node("status").textContent,/overlaps an earlier capture/);
  assert.equal(f.tracks[0].cues.length,6);
  f.node("export").onclick();const srt=await f.downloads[0].blob.text();
  assert.match(srt,/^1\n00:00:12,000/);assert.match(srt,/6\n00:00:28,000 --> 00:00:30,000/);
  assert.equal(f.calls.length,0);
});
test("discarding or failing a later live capture preserves earlier captions and never auto-uploads",async()=>{
  const f=fixture();await f.capture();
  let work=f.node("send").onclick({isTrusted:true});await f.tick();
  f.finish({ok:true,segments:[{start:0,end:6,text:"first"}]});await work;
  assert.equal(f.tracks[0].cues.length,1);
  await f.capture();f.node("discard").onclick();
  assert.equal(f.tracks[0].cues.length,1);
  await f.capture();work=f.node("send").onclick({isTrusted:true});await f.tick();
  f.fail(Error("response lost"));await work;
  assert.equal(f.tracks[0].cues.length,1);
  assert.match(f.node("status").textContent,/may still process/);
  f.node("export").onclick();assert.equal(f.downloads[0].name,"signside-draft.srt");
  assert.match(await f.downloads[0].blob.text(),/first/);
  assert.equal(f.calls.filter(m=>m.type==="recognize").length,2);
});
test("multiple successful live captures accumulate without mixing sample and real captions",async()=>{
  const f=fixture();
  for(const text of ["first","second"]){
    await f.capture();const work=f.node("send").onclick({isTrusted:true});await f.tick();
    f.finish({ok:true,segments:[{start:0,end:6,text}]});await work;
  }
  assert.deepEqual(f.tracks[0].cues.map(c=>[c.startTime,c.endTime,c.text]),[[12,18,"first"],[18,24,"second"]]);
  f.node("mode").value="demo";f.node("mode").onchange();assert.equal(f.node("mode").value,"live");
  assert.match(f.node("status").textContent,/Export or clear/);
  f.node("export").onclick();assert.match(await f.downloads[0].blob.text(),/2\n00:00:18,000 --> 00:00:24,000\nsecond/);
  assert.equal(f.calls.filter(m=>m.type==="recognize").length,2);
});
test("closing the panel preserves the draft but source navigation clears all cues",async()=>{
  const f=fixture();f.node("mode").value="demo";await f.capture();
  f.node("close").onclick();assert.equal(f.tracks[0].cues.length,3);
  f.player.currentSrc="https://site.test/b.mp4";f.player.dispatchEvent(new Event("emptied"));
  assert.equal(f.tracks[0].mode,"disabled");f.tracks[0].mode="hidden";
  assert.equal(f.tracks[0].cues.length,0);assert.equal(f.node("results").hidden,true);
});
test("deleting a disabled subtitle track removes old cues before the same player restores another draft",async()=>{
  let text="Deleted caption";
  const f=fixture({debug:false,draft:m=>{
    if(m.type==="draft-delete"){text=null;return {ok:true,supported:true,revision:"deleted"};}
    assert.equal(m.type,"draft-load");
    return {ok:true,supported:true,revision:"saved",draft:{
      ranges:[{start:0,end:5}],cues:[{start:1,end:4,text}]
    }};
  }});
  await f.tick();
  const track=f.tracks[0];
  assert.equal(track.cues[0].text,text);
  track.mode="disabled";
  assert.equal(track.cues,null);
  await f.node("clear").onclick();await f.node("clear").onclick();
  assert.equal(text,null);
  assert.equal(track.mode,"disabled");
  text="Replacement caption";
  await f.node("restore").onclick();
  assert.equal(f.tracks.length,1);
  assert.deepEqual(track.cues.map(c=>c.text),[text]);
  assert.equal(f.node("editors").children.length,1);
});

test("closing while recognition is in flight keeps the paid result for later review",async()=>{
  const f=fixture();await f.capture();const pending=f.node("send").onclick({isTrusted:true});await f.tick();
  f.node("close").onclick();
  f.finish({ok:true,segments:[{start:0,end:6,text:"Keep this draft"}]});await pending;
  assert.equal(f.tracks[0].cues.length,1);assert.equal(f.tracks[0].cues[0].text,"Keep this draft");
  assert.equal(f.calls.filter(m=>m.type==="recognize").length,1);
});
test("a new capture whose actual span overlaps an existing segment is refused before Send",async()=>{
  const f=fixture();f.node("mode").value="demo";f.player.currentTime=24;await f.capture();
  f.player.currentTime=18;const {work}=await f.capture(false);
  f.player.currentTime=24.04;f.setElapsed(12040);
  // Complete capture via a natural EOF event; the extra frame crosses the prior segment.
  f.player.ended=true;f.player.pause();f.player.dispatchEvent(new Event("ended"));await work;
  assert.match(f.node("status").textContent,/Capture overlapped/);
  assert.equal(f.tracks[0].cues.length,3);assert.equal(f.calls.length,0);
});

test("invisible backing video uses a separate timed overlay, preserving native cues and edits",async()=>{
  const f=fixture();f.setOpacity("0");f.node("mode").value="demo";
  await f.capture();
  assert.equal(f.tracks[0].mode,"hidden");
  f.player.currentTime=12.5;f.player.dispatchEvent(new Event("timeupdate"));
  const overlay=f.appended[1],text=overlay.shadow.children[0];
  assert.equal(overlay.style.display,"block");assert.equal(text.textContent,"[Demo] First caption");
  const originalTop=overlay.style.top;
  f.node("caption-position").value="top";f.node("caption-position").onchange();
  assert.notEqual(overlay.style.top,originalTop);
  const input=f.node("editors").children[0].children[1];
  input.value="<corrected>";input.onchange();
  assert.equal(text.textContent,"[Demo] <corrected>");
  assert.equal(f.tracks[0].cues[0].text,"[Demo] &lt;corrected&gt;");
  f.player.currentTime=14;f.player.dispatchEvent(new Event("seeked"));
  assert.equal(text.textContent,"[Demo] Second caption");
  f.node("close").onclick();assert.equal(overlay.style.display,"block");
  f.player.currentTime=18;f.player.dispatchEvent(new Event("timeupdate"));assert.equal(overlay.style.display,"none");
  f.player.currentTime=15;f.player.dispatchEvent(new Event("timeupdate"));
  f.player.currentSrc="https://site.test/b.mp4";f.player.dispatchEvent(new Event("emptied"));
  assert.equal(overlay.removed,true);assert.equal(f.tracks[0].mode,"disabled");
  assert.equal(f.calls.length,0);
});
test("native default and explicit renderer selection do not duplicate captions",async()=>{
  const f=fixture();f.node("mode").value="demo";await f.capture();
  f.player.currentTime=13;f.player.dispatchEvent(new Event("timeupdate"));
  assert.equal(f.tracks[0].mode,"showing");assert.equal(f.appended.length,1);
  f.node("caption-display").value="overlay";f.node("caption-display").onchange();
  const overlay=f.appended[1];
  assert.equal(f.tracks[0].mode,"hidden");assert.equal(overlay.style.display,"block");
  f.node("caption-display").value="native";f.node("caption-display").onchange();
  assert.equal(f.tracks[0].mode,"showing");assert.equal(overlay.style.display,"none");
  f.node("clear").onclick();assert.equal(overlay.removed,true);
});

test("duration presets include 5, 10, 15, 30, 60 with default 10 and a custom numeric field",()=>{
  assert.match(source,/<option value="5">5 seconds<\/option><option value="10" selected>10 seconds<\/option><option value="15">15 seconds<\/option><option value="30">30 seconds<\/option><option value="60">60 seconds<\/option><option value="custom">Custom<\/option>/);
  assert.match(source,/id="custom-duration" type="number" min="2" max="120" step="1"/);
});
test("30, 60 and custom 90 seconds create complete offline timed drafts",async()=>{
  for(const [preset,custom,length] of [["30","6",30],["60","6",60],["custom","90",90]]){
    const f=fixture();f.node("mode").value="demo";f.player.duration=132;
    f.node("duration").value=preset;f.node("custom-duration").value=custom;f.node("duration").onchange();
    assert.equal(f.node("custom-row").hidden,preset!=="custom");
    await f.capture();assert.equal(f.tracks[0].cues[0].startTime,12);
    assert.equal(f.tracks[0].cues[2].endTime,12+length);
    assert.equal(f.calls.length,0);
  }
});
test("reject invalid custom duration before recording or contacting provider",async()=>{
  const f=fixture();await f.tick();f.node("duration").value="custom";
  for(const value of ["","1","121","3.5","not a number"]){
    f.node("custom-duration").value=value;f.node("custom-duration").onchange();
    await f.node("capture").onclick();
    assert.match(f.node("status").textContent,/whole-number duration/);
    assert.equal(f.calls.length,0);assert.equal(f.stopped(),0);
  }
});
test("changing custom or preset duration discards unsent preview without sending",async()=>{
  const f=fixture();await f.capture();assert.equal(f.node("review").hidden,false);
  f.node("custom-duration").value="20";f.node("custom-duration").onchange();
  assert.equal(f.node("review").hidden,true);assert.equal(f.node("send").disabled,true);
  await f.node("send").onclick({isTrusted:true});
  assert.equal(f.calls.filter(x=>x.type==="recognize").length,0);
});

test("long recording accepts a nine MB clip and rejects clips over twenty MB",async()=>{
  const f=fixture();f.player.duration=200;f.node("duration").value="60";f.setBlobSize(9000000);await f.capture();
  assert.equal(f.node("review").hidden,false);assert.equal(f.node("send").disabled,false);
  f.node("discard").onclick();f.player.currentTime=0;f.setBlobSize(20000001);await f.capture();
  assert.equal(f.node("review").hidden,true);assert.equal(f.node("send").disabled,true);
  assert.match(f.node("status").textContent,/20 MB limit/);
  assert.equal(f.calls.filter(x=>x.type==="recognize").length,0);
});

test("paid draft and edits persist, restore without recognition/key, and delete explicitly",async()=>{
  let revision=null,saved=null;
  const storage=async m=>{
    if(m.type==="draft-load")return {ok:true,supported:true,revision,draft:saved};
    assert.equal(m.revision,revision);
    revision=String(Number(revision??0)+1);
    saved=m.type==="draft-delete"?null:structuredClone(m.draft);
    return {ok:true,supported:true,revision};
  };
  const f=fixture({draft:storage});await f.capture();const work=f.node("send").onclick({isTrusted:true});await f.tick();
  f.finish({ok:true,segments:[{start:1,end:4,text:"paid caption"}]});await work;
  assert.equal(saved.cues[0].text,"paid caption");assert.match(f.node("storage-status").textContent,/saved locally/i);
  const edit=f.node("editors").children[0].children[1];edit.value="Edited paid caption";edit.onchange();await f.tick();
  assert.equal(saved.cues[0].text,"Edited paid caption");
  const reopened=fixture({draft:storage});await reopened.tick();
  assert.equal(reopened.tracks[0].cues[0].text,"Edited paid caption");assert.equal(reopened.tracks[0].cues[0].startTime,13);
  assert.equal(reopened.calls.length,0);reopened.node("export").onclick();assert.match(await reopened.downloads[0].blob.text(),/Edited paid caption/);
  await reopened.node("clear").onclick();assert(saved);await reopened.node("clear").onclick();assert.equal(saved,null);
  const afterDelete=fixture({draft:storage});await afterDelete.tick();assert.equal(afterDelete.tracks.length,0);
});
test("a refused delete after a duration change keeps the draft exportable and requires fresh confirmation",async()=>{
  const f=fixture({debug:false,draft:m=>{
    if(m.type==="draft-load")return savedRanges([{start:0,end:6}])(m);
    assert.equal(m.type,"draft-delete");
    assert.equal(m.revision,"test");
    return m.duration===55?{ok:true,supported:true,revision:"deleted"}:{ok:true,supported:false,incompatible:true};
  }});
  await f.tick();
  f.player.duration=60;f.player.dispatchEvent(new Event("durationchange"));
  await f.node("clear").onclick();await f.node("clear").onclick();
  assert.match(f.node("storage-status").textContent,/could not delete.*duration/i);
  assert.doesNotMatch(f.node("status").textContent,/cleared|confirm delete/i);
  assert.equal(f.node("clear").dataset.confirm,"");
  assert.equal(f.node("clear").disabled,false);
  assert.equal(f.node("editors").children.length,1);
  assert.equal(f.tracks[0].cues[0].text,"Sample 0");
  f.node("export").onclick();
  assert.match(await f.downloads[0].blob.text(),/Sample 0/);
  f.player.duration=55;f.player.dispatchEvent(new Event("durationchange"));
  await f.node("clear").onclick();
  assert.equal(f.draftCalls.filter(m=>m.type==="draft-delete").length,1);
  await f.node("clear").onclick();
  assert.equal(f.draftCalls.filter(m=>m.type==="draft-delete").length,2);
  assert.equal(f.node("editors").children.length,0);
  assert.match(f.node("status").textContent,/cleared/i);
});
test("late restore cannot attach paid captions to a replaced source",async()=>{
  let finish;const f=fixture({draft:()=>new Promise(resolve=>{finish=resolve;})});
  f.player.currentSrc="https://site.test/other.mp4";f.player.dispatchEvent(new Event("emptied"));
  finish({ok:true,supported:true,revision:"one",draft:{ranges:[{start:0,end:6}],cues:[{start:1,end:2,text:"old"}]}});await f.tick();
  assert.equal(f.tracks.length,0);assert.equal(f.calls.length,0);
});
test("a failed local save keeps the successful paid SRT exportable",async()=>{
  const f=fixture({draft:m=>m.type==="draft-load"?{ok:true,supported:true,revision:null,draft:null}:{ok:false,error:"Quota exceeded"}});
  await f.capture();const work=f.node("send").onclick({isTrusted:true});await f.tick();f.finish({ok:true,segments:[{start:0,end:4,text:"paid caption"}]});await work;
  assert.match(f.node("storage-status").textContent,/Not saved.*export SRT/i);f.node("export").onclick();assert.match(await f.downloads[0].blob.text(),/paid caption/);
  assert.equal(f.calls.filter(x=>x.type==="recognize").length,1);
});

test("failed edit after a successful save cannot be dropped by switching modes",async()=>{
  let saved=null,revision=null,failNext=false;
  const storage=async m=>{
    if(m.type==="draft-load")return {ok:true,supported:true,revision,draft:m.mode==="live"?saved:null};
    assert.equal(m.revision,revision);
    if(failNext){failNext=false;return {ok:false,error:"Quota exceeded"};}
    revision=String(Number(revision??0)+1);saved=structuredClone(m.draft);
    return {ok:true,supported:true,revision};
  };
  const f=fixture({draft:storage});await f.capture();const work=f.node("send").onclick({isTrusted:true});await f.tick();
  f.finish({ok:true,segments:[{start:1,end:4,text:"Paid first version"}]});await work;
  assert.equal(saved.cues[0].text,"Paid first version");
  failNext=true;
  const edit=f.node("editors").children[0].children[1];edit.value="New edited wording";edit.onchange();await f.tick();
  assert.match(f.node("storage-status").textContent,/Not saved/);
  assert.equal(saved.cues[0].text,"Paid first version");
  f.node("mode").value="demo";f.node("mode").onchange();await f.tick();
  assert.equal(f.node("mode").value,"live");
  assert.equal(f.tracks[0].cues[0].text,"New edited wording");
  assert.equal(f.tracks[0].cues[0].startTime,13);
  f.node("export").onclick();
  assert.match(await f.downloads[0].blob.text(),/New edited wording/);
  assert.equal(f.calls.filter(x=>x.type==="recognize").length,1);
  assert.equal(f.node("retry-save").hidden,false);
  f.node("retry-save").onclick();await f.tick();
  assert.equal(saved.cues[0].text,"New edited wording");
  assert.equal(f.node("retry-save").hidden,true);
  assert.match(f.node("storage-status").textContent,/saved locally/i);
  f.node("mode").value="demo";f.node("mode").onchange();await f.tick();
  assert.equal(f.node("mode").value,"demo");
  f.node("mode").value="live";f.node("mode").onchange();await f.tick();
  assert.equal(f.tracks.flatMap(t=>t.cues)[0].text,"New edited wording");
  assert.equal(f.calls.filter(x=>x.type==="recognize").length,1);
});

test("queued generations do not mark the latest draft saved when only an older update succeeds",async()=>{
  let revision=null,saved=null,pending=[];
  const storage=async m=>{
    if(m.type==="draft-load")return {ok:true,supported:true,revision,draft:m.mode==="demo"?saved:null};
    assert.equal(m.revision,revision);
    if(!saved){saved=structuredClone(m.draft);revision="first";return {ok:true,supported:true,revision};}
    return new Promise(resolve=>pending.push({m,resolve}));
  };
  const f=fixture({draft:storage,mode:"demo"});await f.capture();
  const edit=f.node("editors").children[0].children[1];
  edit.value="First edit";edit.onchange();await f.tick();assert.equal(pending.length,1);
  edit.value="Newest edit";edit.onchange();await f.tick();assert.equal(pending.length,1);
  f.node("mode").value="live";f.node("mode").onchange();
  assert.equal(f.node("mode").value,"demo");
  let old=pending.shift();saved=structuredClone(old.m.draft);revision="second";
  old.resolve({ok:true,supported:true,revision});await f.tick();
  assert.equal(pending.length,1);
  assert.match(f.node("storage-status").textContent,/Saving captions/);
  f.node("retry-save").onclick();assert.equal(pending.length,1);
  pending.shift().resolve({ok:false,error:"Temporary storage failure"});await f.tick();
  assert.match(f.node("storage-status").textContent,/Not saved/);
  assert.equal(saved.cues[0].text,"[Demo] First edit");
  f.node("mode").value="live";f.node("mode").onchange();assert.equal(f.node("mode").value,"demo");
  assert.equal(f.tracks[0].cues[0].text,"[Demo] Newest edit");
  f.node("export").onclick();assert.match(await f.downloads[0].blob.text(),/\[Demo\] Newest edit/);
  f.node("retry-save").onclick();await f.tick();
  const latest=pending.shift();saved=structuredClone(latest.m.draft);revision="third";
  latest.resolve({ok:true,supported:true,revision});await f.tick();
  assert.equal(saved.cues[0].text,"[Demo] Newest edit");
  assert.match(f.node("storage-status").textContent,/saved locally/i);
  assert.equal(f.calls.length,0);
});

test("later queued successful save includes all edits after an earlier write fails",async()=>{
  let revision=null,saved=null,pending=[];
  const storage=async m=>{
    if(m.type==="draft-load")return {ok:true,supported:true,revision,draft:null};
    assert.equal(m.revision,revision);
    if(!saved){saved=structuredClone(m.draft);revision="first";return {ok:true,supported:true,revision};}
    return new Promise(resolve=>pending.push({m,resolve}));
  };
  const f=fixture({draft:storage,mode:"demo"});await f.capture();
  const edit=f.node("editors").children[0].children[1];
  edit.value="First edit";edit.onchange();await f.tick();
  const another=f.node("editors").children[1].children[1];
  another.value="Second edit";another.onchange();await f.tick();
  pending.shift().resolve({ok:false,error:"Temporary storage failure"});await f.tick();
  assert.equal(pending.length,1);
  const latest=pending.shift();saved=structuredClone(latest.m.draft);revision="second";
  latest.resolve({ok:true,supported:true,revision});await f.tick();
  assert.deepEqual(saved.cues.slice(0,2).map(c=>c.text),["[Demo] First edit","[Demo] Second edit"]);
  assert.match(f.node("storage-status").textContent,/saved locally/i);
  f.node("mode").value="live";f.node("mode").onchange();await f.tick();
  assert.equal(f.node("mode").value,"live");
  assert.equal(f.calls.length,0);
});


test("release UI starts in live mode and never restores old demo drafts",async()=>{
  const f=fixture({debug:false,mode:"demo",keyAvailable:false,draft:m=>({ok:true,supported:true,revision:null,draft:m.mode==="demo"?{ranges:[{start:0,end:6}],cues:[{start:0,end:6,text:"[Demo] old"}]}:null})});
  await f.tick();assert.equal(f.node("mode").value,"live");assert.equal(f.node("debug-row").hidden,true);
  assert.equal(f.node("settings").textContent,"Set API key");assert.equal(f.node("settings").className,"primary");assert.equal(f.node("capture").disabled,true);assert.match(f.node("key-status").textContent,/required/);
  assert(f.draftCalls.every(m=>m.mode==="live"));assert.equal(f.tracks.length,0);
  f.node("mode").value="demo";f.node("mode").onchange();assert.equal(f.node("mode").value,"live");
  await f.node("capture").onclick();assert.match(f.node("status").textContent,/Add your own/);assert.equal(f.tracks.length,0);
  assert(!f.calls.some(m=>m.type==="recognize"));
});
test("release build has explicit no-upload preview and live captions only",async()=>{
  const f=fixture({debug:false,mode:"demo"});await f.tick();assert.equal(f.node("debug-row").hidden,true);
  await f.capture();assert.equal(f.node("review").hidden,false);assert.equal(f.tracks.length,0);
  assert(!f.calls.some(m=>m.type==="recognize"));
  const work=f.node("send").onclick({isTrusted:true});await f.tick();f.finish({ok:true,segments:[{start:1,end:4,text:"Actual caption"}]});await work;
  assert.equal(f.node("export").textContent,"Export SRT");assert.equal(f.tracks[0].cues[0].text,"Actual caption");
});

function savedRanges(ranges){
  const cues=ranges.map(({start,end},i)=>({start:start+.25,end:end-.5,text:"Sample "+i}));
  return m=>{
    assert.equal(m.type,"draft-load","opening and seeking must never write to a draft");
    return {ok:true,supported:true,revision:"test",draft:{ranges,cues}};
  };
}

test("player events update the clock and playhead without inventing a duration",async()=>{
  const f=fixture({duration:NaN});await f.tick();
  assert.equal(f.node("elapsed").textContent,"0:12");
  assert.equal(f.node("timeline").hidden,true);assert.equal(f.node("total").hidden,true);
  assert.equal(f.node("progress-label").textContent,"");assert.equal(f.node("capture").disabled,true);
  assert.equal(f.draftCalls.length,0);
  f.player.currentTime=32.7;f.player.duration=Infinity;f.player.dispatchEvent(new Event("durationchange"));
  assert.equal(f.node("elapsed").textContent,"0:32");
  assert.equal(f.node("timeline").hidden,true);assert.equal(f.node("jump").disabled,true);
  assert.match(f.node("playback-state").textContent,/Live/);
  assert.equal(f.draftCalls.length,0);
  f.player.duration=165;f.player.dispatchEvent(new Event("loadedmetadata"));await f.tick();
  assert.equal(f.node("total").textContent,"/ 2:45");assert.equal(f.node("timeline").hidden,false);
  assert.equal(f.node("capture").disabled,false);assert.equal(f.draftCalls.length,1);
  f.player.currentTime=82.5;f.player.paused=false;f.player.dispatchEvent(new Event("play"));
  assert.equal(f.node("playback-state").textContent,"Playing");assert.equal(f.node("playhead").style.left,"50%");
  f.player.currentTime=165;f.player.dispatchEvent(new Event("timeupdate"));
  assert.equal(f.node("playhead").style.left,"100%");assert.equal(f.node("elapsed").textContent,"2:45");
  f.player.pause();assert.equal(f.node("playback-state").textContent,"Paused");
});
test("a new duration supersedes a pending lookup and restores only the new video length",async()=>{
  let answer;
  const f=fixture({draft:m=>m.duration===55?new Promise(r=>{answer=r;}):savedRanges([{start:5,end:35}])(m)});
  f.player.duration=165;f.player.dispatchEvent(new Event("durationchange"));
  answer({ok:true,supported:true,draft:{ranges:[{start:0,end:5}],cues:[{start:0,end:4,text:"stale"}]}});
  await f.tick();
  assert.deepEqual(f.draftCalls.map(m=>m.duration),[55,165]);
  assert.equal(f.node("progress-label").textContent,"Drafts for 30s of 2m 45s");
  assert.deepEqual(f.tracks[0].cues.map(c=>c.text),["Sample 0"]);
  assert.equal(f.node("draft-panel").hidden,false);
  f.player.duration=Infinity;f.player.dispatchEvent(new Event("durationchange"));
  assert.equal(f.node("timeline").hidden,true);assert.equal(f.node("jump").hidden,true);
  f.player.duration=165;f.player.dispatchEvent(new Event("durationchange"));
  assert.equal(f.node("progress-label").textContent,"Drafts for 30s of 2m 45s");
  assert.equal(f.tracks[0].cues.length,1);
});
test("only successful captures count, independently of returned cue lengths and preview state",async()=>{
  const f=fixture({duration:60});await f.capture();
  assert.equal(f.node("progress-label").textContent,"Drafts for 0s of 1m");
  assert.equal(f.node("segments").children.length,0);
  const pending=f.node("send").onclick({isTrusted:true});await f.tick();
  assert.equal(f.node("segments").children.length,0);
  f.finish({ok:true,segments:[{start:4,end:4.25,text:"short phrase"}]});await pending;
  assert.equal(f.node("progress-label").textContent,"Drafts for 6s of 1m");
  const segment=f.node("segments").children[0];assert.equal(segment.style.left,"20%");assert.equal(segment.style.width,"10%");
  await f.capture();f.node("jump").onclick();assert.equal(f.player.currentTime,24);
  f.node("discard").onclick();assert.equal(f.node("segments").children.length,1);
  await f.capture();const next=f.node("send").onclick({isTrusted:true});await f.tick();
  f.finish({ok:true,segments:[]});await next;
  assert.equal(f.node("progress-label").textContent,"Drafts for 6s of 1m");
  await f.node("clear").onclick();assert.equal(f.node("segments").children.length,0);
  assert.equal(f.node("total").textContent,"/ 1:00");
});
test("jump pauses replay at the earliest usable saved gap and never captures, edits, saves or sends",async()=>{
  const ranges=[{start:0,end:7.125},{start:8,end:13},{start:16,end:21},{start:44,end:53.9}];
  const f=fixture({draft:savedRanges(ranges),debug:false,keyAvailable:false});await f.tick();
  assert.equal(f.node("segments").children.length,4);
  const before={drafts:f.draftCalls.length,calls:f.calls.length,text:f.tracks[0].cues.map(c=>c.text)};
  await f.node("replay").onclick();f.player.currentTime=38;
  f.node("jump").onclick();await f.tick();
  assert.equal(f.player.currentTime,13);assert.equal(f.player.paused,true);
  assert.equal(f.node("results").dataset.replaying,"no");
  assert.equal(f.node("elapsed").textContent,"0:13");assert.equal(f.node("capture-panel").hidden,false);
  assert.equal(f.node("capture").disabled,true);assert.equal(f.node("review").hidden,true);
  assert.equal(f.stopped(),0);assert.equal(f.draftCalls.length,before.drafts);
  assert.equal(f.calls.length,before.calls);assert.deepEqual(f.tracks[0].cues.map(c=>c.text),before.text);
});
test("asynchronous seek uses actual time, rejects overlaps and rechecks the duration",async()=>{
  const f=fixture({draft:savedRanges([{start:0,end:10},{start:14,end:28}])});
  await f.tick();let position=45;
  Object.defineProperty(f.player,"currentTime",{get(){return position;},set(t){this.seeking=true;this.dispatchEvent(new Event("seeking"));}});
  const finishAt=time=>{position=time;f.player.seeking=false;f.player.dispatchEvent(new Event("seeked"));};
  f.node("jump").onclick();assert.equal(f.node("capture").disabled,true);
  finishAt(9.98);
  assert.equal(f.node("elapsed").textContent,"0:09");assert.equal(f.node("status").dataset.tone,"error");
  await f.node("capture").onclick();assert.match(f.node("status").textContent,/overlaps/);
  f.node("jump").onclick();finishAt(10.5);assert.match(f.node("gap-note").textContent,/3\.5s/);
  f.node("jump").onclick();f.player.duration=11;f.player.dispatchEvent(new Event("durationchange"));finishAt(10);
  assert.equal(f.node("jump").disabled,true);assert.match(f.node("gap-note").textContent,/under 2s/);
  assert.equal(f.stopped(),0);assert.equal(f.calls.length,0);assert.equal(f.draftCalls.length,1);
});
test("a two-second interior gap is bounded only on explicit capture and a short tail stays visible",async()=>{
  const f=fixture({duration:15,draft:savedRanges([{start:0,end:5},{start:7,end:13.75}])});await f.tick();
  f.node("jump").onclick();assert.equal(f.player.currentTime,5);
  assert.equal(f.node("custom-duration").value,"6");assert.equal(f.stopped(),0);
  const {work}=await f.capture(false);
  f.player.currentTime=7.013;f.setElapsed(2013);f.player.ended=true;f.player.pause();await work;
  assert.equal(f.node("review").hidden,false);assert.equal(f.node("segments").children.length,2);
  assert.equal(f.node("clip-info").textContent,"Source 0:05 – 0:07");
  assert.equal(f.calls.filter(m=>m.type==="recognize").length,0);
  const tail=fixture({duration:15,draft:savedRanges([{start:0,end:13.75}])});await tail.tick();
  assert.equal(tail.node("jump").disabled,true);assert.match(tail.node("gap-note").textContent,/under 2s/);
  assert.equal(tail.node("progress-label").textContent,"Drafts for 13.7s of 15s");
  tail.node("jump").onclick();assert.equal(tail.player.currentTime,12);
});
test("a changed or non-seekable source cannot be jumped to or sent",async()=>{
  const f=fixture({draft:savedRanges([{start:0,end:5}])});await f.tick();
  f.player.seekable={length:0};f.player.dispatchEvent(new Event("progress"));
  assert.equal(f.node("jump").disabled,true);f.node("jump").onclick();assert.equal(f.player.currentTime,12);
  f.player.currentSrc="other";f.player.dispatchEvent(new Event("emptied"));
  assert.equal(f.node("timeline").hidden,true);assert.equal(f.node("segments").children.length,0);
  assert.equal(f.node("jump").hidden,true);assert.equal(f.calls.length,0);
  const g=fixture();await g.capture();g.player.duration=16;g.player.dispatchEvent(new Event("durationchange"));
  await g.node("send").onclick({isTrusted:true});assert.equal(g.node("review").hidden,true);
  assert.equal(g.calls.filter(m=>m.type==="recognize").length,0);
});

test("exactly two seconds at EOF retain the paused frame even when play resolves late",async()=>{
  const f=fixture({duration:14});await f.tick();
  f.player.play=async function(){this.paused=false;this.currentTime+=.012;this.dispatchEvent(new Event("play"));};
  const {work}=await f.capture(false);
  f.player.currentTime=14;f.player.ended=true;f.setElapsed(1990);f.player.pause();await work;
  assert.equal(f.node("review").hidden,false);
  assert.equal(f.node("clip-info").textContent,"Source 0:12 – 0:14");
  assert.equal(f.calls.filter(m=>m.type==="recognize").length,0);
});
test("a paused start cannot silently move between Capture and recorder startup",async()=>{
  const f=fixture();await f.tick();
  const capture=f.node("capture").onclick();f.player.currentTime=24;await capture;
  assert.equal(f.node("review").hidden,true);
  assert.match(f.node("status").textContent,/playhead moved/);
  assert.equal(f.stopped(),0);assert.equal(f.calls.filter(m=>m.type==="recognize").length,0);
});
test("a paused frame cannot move during the draft lookup after Clear, even before a seek event",async()=>{
  let deleted=false,resolveLoad;
  const f=fixture({debug:false,draft:m=>{
    if(m.type==="draft-delete"){deleted=true;return {ok:true,supported:true,revision:"deleted"};}
    if(!deleted)return savedRanges([{start:0,end:6}])(m);
    return new Promise(resolve=>{resolveLoad=resolve;});
  }});
  await f.tick();
  await f.node("clear").onclick();await f.node("clear").onclick();
  const work=f.node("capture").onclick();
  assert.equal(typeof resolveLoad,"function");
  f.player.currentTime=24;
  resolveLoad({ok:true,supported:true,draft:null,revision:"deleted"});
  await f.tick();
  if(!f.player.paused)f.node("cancel").onclick();
  await work;
  assert.match(f.node("status").textContent,/playhead moved/);
  assert.equal(f.stopped(),0);
  assert.equal(f.node("capture").disabled,false);
  assert.equal(f.node("review").hidden,true);
  assert.equal(f.calls.some(m=>m.type==="recognize"),false);
  await f.capture();
  assert.equal(f.node("clip-info").textContent,"Source 0:24 – 0:30");
});
test("capture setup allows normal playback but rejects a completed seek while checking settings",async()=>{
  const f=fixture({debug:false});await f.tick();
  f.player.paused=false;
  const first=f.node("capture").onclick();
  f.player.currentTime=24;
  f.player.dispatchEvent(new Event("seeking"));f.player.dispatchEvent(new Event("seeked"));
  await f.tick();
  if(!f.node("cancel").hidden)f.node("cancel").onclick();
  await first;
  assert.match(f.node("status").textContent,/playhead moved/);
  assert.equal(f.stopped(),0);
  assert.equal(f.player.paused,false);
  const retry=f.node("capture").onclick();
  f.player.currentTime+=.04;f.player.dispatchEvent(new Event("timeupdate"));
  await f.tick();
  assert.equal(f.node("cancel").hidden,false);
  f.node("cancel").onclick();await retry;
  assert.equal(f.stopped(),1);
  assert.equal(f.calls.some(m=>m.type==="recognize"),false);
});

test("a result for a different duration cannot install stale ranges after a confirmed request",async()=>{
  const f=fixture();await f.capture();
  const send=f.node("send").onclick({isTrusted:true});await f.tick();
  f.player.duration=10;f.player.dispatchEvent(new Event("durationchange"));
  f.finish({ok:true,segments:[{start:1,end:2,text:"no longer fits"}]});await send;await f.tick();
  assert.equal(f.node("segments").children.length,0);assert.equal(f.tracks.length,0);
  assert.equal(f.calls.filter(m=>m.type==="recognize").length,1);
  assert.match(f.node("status").textContent,/Check usage/);
});
test("a small metadata refinement during translation retains the saved revision",async()=>{
  let saved;
  const f=fixture({draft:m=>{
    if(m.type==="draft-load")return {ok:true,supported:true,revision:"current",draft:null};
    saved=m;return {ok:true,supported:true,revision:"new"};
  }});
  await f.capture();const send=f.node("send").onclick({isTrusted:true});await f.tick();
  f.player.duration=55.01;f.player.dispatchEvent(new Event("durationchange"));
  f.finish({ok:true,segments:[{start:1,end:2,text:"fits"}]});await send;
  assert.equal(saved.revision,"current");assert.equal(saved.duration,55.01);
  assert.equal(f.node("segments").children.length,1);
});

test("only trusted Send starts one scoped activity, with elapsed time and ordered worker stages",async()=>{
  const f=fixture(),q=f.node;
  await f.capture();
  assert.equal(f.timers.size,0);
  const work=q("send").onclick({isTrusted:true});
  assert.equal(q("job-phase").textContent,"Preparing clip…");
  assert.equal(q("translation").hidden,false);
  assert.equal(q("job-source").textContent,q("clip-info").textContent);
  assert.equal(q("job-elapsed").textContent,"0:00");
  assert.equal(q("review").hidden,true);
  assert.equal(q("send").disabled,true);
  assert.equal(f.timers.size,1);
  await q("send").onclick({isTrusted:true});
  await f.tick();
  const requests=f.calls.filter(m=>m.type==="recognize");
  assert.equal(requests.length,1);
  const {requestId}=requests[0];
  assert.ok(Number.isSafeInteger(requestId));
  const advance=(stage,sequence)=>f.progress({requestId,stage,sequence});
  advance("sending",1);
  assert.equal(q("job-phase").textContent,"Sending to Sign-Speak…");
  advance("queued",2);
  assert.equal(q("job-phase").textContent,"Waiting in queue…");
  for(const sender of [{id:"other"},{id:"fixture",tab:{id:7}}])
    f.progress({requestId,stage:"in_progress",sequence:3},sender);
  f.progress({requestId:requestId+1,stage:"in_progress",sequence:3});
  advance("sending",1);advance("untrusted response",3);advance("in_progress",NaN);
  assert.equal(q("job-phase").textContent,"Waiting in queue…");
  advance("in_progress",3);
  f.setElapsed(13000);for(const tick of f.timers)tick();
  assert.equal(q("job-elapsed").textContent,"0:07");
  assert.equal(q("job-phase").textContent,"Translating clip…");
  f.finish({ok:true,segments:[{start:0,end:1,text:"Fixture"}]});
  await work;
  advance("queued",4);
  assert.equal(q("job-phase").textContent,"");
  assert.equal(q("translation").hidden,true);
  assert.equal(f.timers.size,0);
  assert.equal(q("status").dataset.tone,"success");
  assert.equal(q("status").textContent,"1 draft subtitle added.");
  assert.equal(q("draft-panel").hidden,false);
});
test("a previous video's progress and result cannot unlock a newer translation",async()=>{
  const f=fixture(),q=f.node;
  const begin=async()=>{
    await f.capture();
    const done=q("send").onclick({isTrusted:true});
    await f.tick();
    const id=f.calls.filter(m=>m.type==="recognize").at(-1).requestId;
    return {done,id,reply:f.pendingReply()};
  };
  const first=await begin();
  f.progress({requestId:first.id,stage:"queued",sequence:1});
  f.player.currentSrc="https://site.test/b.mp4";f.player.dispatchEvent(new Event("emptied"));
  assert.equal(f.timers.size,0);assert.equal(q("translation").hidden,true);
  assert.match(q("status").textContent,/may still finish and use credits/);
  await q("restore").onclick();
  const second=await begin();
  assert.notEqual(first.id,second.id);
  f.progress({requestId:second.id,stage:"sending",sequence:1});
  f.progress({requestId:first.id,stage:"in_progress",sequence:2});
  first.reply({ok:true,segments:[{start:1,end:3,text:"Wrong video"}]});
  await first.done;
  assert.equal(q("job-phase").textContent,"Sending to Sign-Speak…");
  assert.equal(q("tab-draft").disabled,true);
  assert.equal(f.timers.size,1);
  assert.equal(f.tracks.length,0);
  second.reply({ok:true,segments:[{start:1,end:2,text:"Right video"}]});
  await second.done;
  assert.equal(f.timers.size,0);
  assert.deepEqual(f.tracks[0].cues.map(c=>c.text),["Right video"]);
});
test("a preparation error stays local, stops the timer and allows a new capture",async()=>{
  const f=fixture({encodeError:true}),q=f.node;
  await f.capture();await q("send").onclick({isTrusted:true});
  assert.equal(f.calls.some(m=>m.type==="recognize"),false);
  assert.equal(q("translation").hidden,true);assert.equal(f.timers.size,0);
  assert.equal(q("capture").disabled,false);
  assert.match(q("status").textContent,/Could not prepare this clip. Nothing was sent/);
});
test("empty results, quota errors and incomplete jobs keep earlier subtitles and ranges",async()=>{
  const f=fixture(),q=f.node;
  async function send(result){
    await f.capture();
    const work=q("send").onclick({isTrusted:true});await f.tick();
    const {requestId}=f.calls.filter(m=>m.type==="recognize").at(-1);
    f.progress({requestId,stage:"sending",sequence:1});
    f.finish(result);await work;
    assert.equal(q("translation").hidden,true);assert.equal(f.timers.size,0);
  }
  await send({ok:true,segments:[{start:0,end:1,text:"Keep me"}]});
  const ranges=q("progress-label").textContent;
  for(const [result,match] of [
    [{ok:true,segments:[]},/no usable timed subtitles/],
    [{ok:false,error:"Sign-Speak reported a credit, quota, or rate limit."},/quota/],
    [{ok:false,error:"The translation is still pending. It may still complete and use quota."},/still pending/]
  ]){
    await send(result);
    assert.equal(q("status").dataset.tone,"error");
    assert.match(q("status").textContent,match);
    assert.match(q("status").textContent,/Earlier subtitles are unchanged/);
    assert.deepEqual(f.tracks[0].cues.map(c=>c.text),["Keep me"]);
    assert.equal(q("progress-label").textContent,ranges);
    assert.equal(q("export").disabled,false);
  }
  assert.equal(f.calls.filter(m=>m.type==="recognize").length,4);
});
test("closing the panel keeps a pending job and its first failure visible on return",async()=>{
  const f=fixture(),q=f.node;
  await f.capture();
  const done=q("send").onclick({isTrusted:true});await f.tick();
  q("close").onclick();
  f.finish({ok:false,error:"The translation is still pending. It may still complete and use quota."});
  await done;
  f.toggle();await f.tick();
  assert.match(q("status").textContent,/may still complete and use quota/);
  assert.equal(f.timers.size,0);assert.equal(q("capture").disabled,false);
  assert.equal(f.calls.filter(m=>m.type==="recognize").length,1);
});

function slider(f){
  const input=f.node("seek");
  let captured;
  input.focus=()=>{};
  input.getBoundingClientRect=()=>({left:10,width:100});
  input.setPointerCapture=id=>{captured=id;};
  input.hasPointerCapture=id=>captured===id;
  input.releasePointerCapture=()=>{captured=null;};
  const pointer=(name,pct,id=1)=>input["onpointer"+name]({button:0,pointerId:id,clientX:10+pct,preventDefault(){}});
  const key=(key,shiftKey=false)=>input.onkeydown({key,shiftKey,preventDefault(){}});
  return {input,pointer,key};
}
test("drag previews one target, preserves playback and reads the actual asynchronous landing",async()=>{
  const f=fixture({duration:60});await f.tick();
  const {pointer,input}=slider(f),v=f.player;
  v.paused=false;
  let position=12,writes=[];
  Object.defineProperty(v,"currentTime",{get(){return position;},set(t){writes.push(t);this.seeking=true;this.dispatchEvent(new Event("seeking"));}});
  pointer("down",30);pointer("move",75);
  position=13;v.dispatchEvent(new Event("timeupdate"));
  assert.equal(f.node("playback-state").textContent,"Seek to 0:45");
  assert.equal(f.node("elapsed").textContent,"0:13");
  assert.deepEqual(writes,[]);
  pointer("up",75,2);assert.deepEqual(writes,[]);
  pointer("up",75);assert.deepEqual(writes,[45]);
  assert.equal(f.node("capture").disabled,true);
  assert.equal(f.node("seek-target").hidden,true);
  assert.equal(input.value,"13");
  position=44.5;v.seeking=false;v.dispatchEvent(new Event("seeked"));
  assert.equal(input.value,"44.5");
  assert.equal(f.node("elapsed").textContent,"0:44");assert.equal(v.paused,false);
  assert.equal(f.stopped(),0);assert.equal(f.calls.length,0);
});
test("keyboard, native input and pointer use current seekable windows and stay inert without them",async()=>{
  const f=fixture({duration:60});await f.tick();
  const {input,key,pointer}=slider(f),v=f.player;
  v.seekable={length:2,start:i=>[2,19][i],end:i=>[12,51][i]};
  v.dispatchEvent(new Event("progress"));key("ArrowRight");assert.equal(v.currentTime,19);
  key("ArrowLeft");assert.equal(v.currentTime,12);
  key("Home");assert.equal(v.currentTime,2);
  key("ArrowUp",true);assert.equal(v.currentTime,7);
  key("End");assert.equal(v.currentTime,51);
  key("PageDown");assert.equal(v.currentTime,41);
  input.value="14";input.oninput();assert.equal(v.currentTime,12);
  pointer("down",78);v.seekable={length:1,start:()=>5,end:()=>36};
  pointer("up",90);assert.equal(v.currentTime,36);
  v.seekable={length:0};v.dispatchEvent(new Event("progress"));assert.equal(input.disabled,true);
  pointer("down",0);pointer("up",0);key("Home");input.value=0;input.oninput();
  assert.equal(v.currentTime,36);
  v.seekable={length:1,start:()=>0,end:()=>60};
  for(const d of [Infinity,NaN,0]){
    v.duration=d;v.dispatchEvent(new Event("durationchange"));
    assert.equal(input.disabled,true);assert.equal(f.node("timeline").hidden,true);
    key("Home");assert.equal(v.currentTime,36);
  }
  v.duration=60;v.dispatchEvent(new Event("loadedmetadata"));await f.tick();
  assert.equal(input.disabled,false);key("Home");assert.equal(v.currentTime,0);
  assert.equal(v.paused,true);assert.equal(f.calls.length,0);
});
test("drag cancellation, metadata changes and replaced sources cannot seek a stale video",async()=>{
  const f=fixture({duration:60});await f.tick();
  const {pointer,input,key}=slider(f),v=f.player;
  for(const cancel of [()=>input.onpointercancel(),()=>input.onlostpointercapture(),()=>input.onblur(),()=>key("Escape"),
    ()=>{v.duration=50;v.dispatchEvent(new Event("durationchange"));},
    ()=>{v.currentSrc="other";v.dispatchEvent(new Event("emptied"));}]){
    pointer("down",33);cancel();pointer("up",44);await f.tick();
    assert.equal(v.currentTime,12);assert.equal(f.node("seek-target").hidden,true);
  }
  assert.equal(f.calls.length,0);
});
test("a manual seek even to the same point clears a latched gap, leaves saved green ranges intact and never sends",async()=>{
  const f=fixture({duration:20,draft:savedRanges([{start:0,end:5},{start:7,end:14}])});await f.tick();
  const {pointer}=slider(f),q=f.node;
  assert.equal(q("segments").children.length,2);assert.equal(q("pending-range").hidden,true);
  q("jump").onclick();assert.equal(f.player.currentTime,5);
  assert.equal(q("status").dataset.tone,"jump");
  pointer("down",25);pointer("up",25);
  assert.equal(f.player.currentTime,5);assert.equal(q("status").textContent,"");
  assert.equal(q("segments").children.length,2);
  await q("capture").onclick();
  assert.match(q("status").textContent,/overlaps/);
  assert.equal(f.calls.length,0);assert.equal(f.stopped(),0);
  assert.equal(f.draftCalls.length,1);
});
test("orange follows recorded time, locks seek, survives private preview and clears on cancel or discard",async()=>{
  const f=fixture({duration:60}),q=f.node,{key,pointer,input}=slider(f);
  const {work}=await f.capture(false);
  const orange=q("pending-range");
  assert.equal(input.disabled,true);assert.equal(q("clip-state").textContent,"Recording");
  assert.equal(orange.style.left,"20%");assert.equal(orange.style.width,"0%");
  f.player.currentTime=15;f.player.dispatchEvent(new Event("timeupdate"));
  assert.equal(orange.style.width,"5%");
  key("Home");pointer("down",90);pointer("up",90);
  assert.equal(f.player.currentTime,15);assert.equal(q("segments").children.length,0);
  q("cancel").onclick();await work;
  assert.equal(orange.hidden,true);assert.equal(input.disabled,false);
  await f.capture();assert.equal(q("player").hidden,false);
  assert.equal(q("clip-state").textContent,"Not sent");assert.equal(input.disabled,true);
  assert.equal(orange.style.left,"25%");assert.equal(orange.style.width,"10%");
  f.player.currentTime=35;f.player.dispatchEvent(new Event("timeupdate"));
  key("End");assert.equal(f.player.currentTime,35);
  assert.equal(orange.style.left,"25%");assert.equal(orange.style.width,"10%");
  assert.equal(f.calls.some(m=>m.type==="recognize"),false);
  q("discard").onclick();assert.equal(orange.hidden,true);assert.equal(input.disabled,false);
});
test("processing holds the actual clip, switches to green only on usable cues, and clears on every terminal path",async()=>{
  const f=fixture({duration:60}),q=f.node,{key,input}=slider(f);
  const orange=q("pending-range"),green=q("segments");
  for(const [i,response] of [
    {ok:true,segments:[{start:2,end:3,text:"Keep me"}]},
    {ok:true,segments:[]},
    {ok:false,error:"The translation is still pending and may use quota."},
    {ok:false,error:"Translation failed."}
  ].entries()){
    await f.capture();
    const start=orange.style.left;
    const done=q("send").onclick({isTrusted:true});
    assert.equal(q("clip-state").textContent,"Processing");
    assert.equal(orange.hidden,false);
    assert.equal(q("player").hidden,false);
    await f.tick();
    const {requestId}=f.calls.filter(m=>m.type==="recognize").at(-1);
    f.progress({requestId,stage:"in_progress",sequence:1});
    assert.equal(orange.style.left,start);assert.equal(orange.style.width,"10%");
    assert.equal(input.disabled,true);key("Home");assert.equal(f.player.currentTime,18+i*6);
    assert.equal(green.children.length,i?1:0);
    f.finish(response);await done;
    assert.equal(orange.hidden,true);assert.equal(input.disabled,false);
    assert.equal(green.children.length,1);
    assert.equal(green.children[0].style.left,"20%");assert.equal(green.children[0].style.width,"10%");
    assert.equal(q("progress-label").textContent,"Drafts for 6s of 1m");
  }
  await f.capture();
  const done=q("send").onclick({isTrusted:true});await f.tick();
  f.player.currentSrc="different";f.player.dispatchEvent(new Event("emptied"));
  assert.equal(orange.hidden,true);assert.equal(q("timeline").hidden,true);
  f.finish({ok:true,segments:[{start:0,end:1,text:"Late"}]});await done;
  assert.equal(green.children.length,0);assert.equal(orange.hidden,true);
});

test("capture, preview, progress and confirmed send keep one model even across a settings change",async()=>{
  let selected="iris.5.glance",draft=null;
  const store=m=>{
    if(m.type==="draft-load")return {ok:true,supported:true,revision:null,draft};
    assert.equal(m.type,"draft-save");
    draft=structuredClone(m.draft);
    assert.deepEqual(Object.keys(draft).sort(),["cues","ranges"]);
    return {ok:true,supported:true,revision:"saved"};
  };
  const f=fixture({debug:false,getModel:()=>selected,draft:store}),q=f.node;
  for(const [i,name] of ["Glance","Glimpse","View","Gaze"].entries()){
    f.player.currentTime=i*9;
    const model="iris.5."+name.toLowerCase();
    selected=model;
    await f.capture();
    assert.equal(q("settings").textContent,"Settings");
    assert.equal(q("clip-model").textContent,"IRIS 5 "+name);
    selected=name==="Gaze"?"iris.5.glimpse":"iris.5.gaze";
    f.window.dispatchEvent(new Event("focus"));await f.tick();
    assert.equal(q("clip-model").textContent,"IRIS 5 "+name);
    assert.equal(f.calls.filter(m=>m.type==="recognize").length,i);
    const send=q("send").onclick({isTrusted:true});
    assert.equal(q("job-model").textContent,"Sign-Speak IRIS 5 "+name);
    await f.tick();
    const calls=f.calls.filter(m=>m.type==="recognize");
    assert.equal(calls.length,i+1);
    assert.equal(calls.at(-1).model,model);
    assert.equal(calls.at(-1).confirmed,true);
    f.finish({ok:true,segments:[{start:.5,end:1.5,text:name+" draft"}]});
    await send;
  }
  assert.equal(draft.ranges.length,4);
  const reopened=fixture({debug:false,keyAvailable:false,getModel:()=>"iris.5.view",draft:store});
  await reopened.tick();
  assert.deepEqual(reopened.tracks[0].cues.map(c=>c.text),["Glance draft","Glimpse draft","View draft","Gaze draft"]);
  assert.equal(reopened.calls.some(m=>m.type==="recognize"),false);
  assert.equal(reopened.node("export").disabled,false);
});
test("a discarded preview cannot carry its model into the next capture",async()=>{
  let model="iris.5.gaze";
  const f=fixture({debug:false,getModel:()=>model});
  await f.capture();
  f.node("discard").onclick();
  model="iris.5.view";await f.capture();
  assert.equal(f.node("clip-model").textContent,"IRIS 5 View");
  assert.equal(f.calls.some(m=>m.type==="recognize"),false);
});
test("a malformed worker preference cannot produce a preview or a send",async()=>{
  const f=fixture({debug:false,getModel:()=>"unsupported"});
  await f.tick();await f.node("capture").onclick();
  assert.match(f.node("status").textContent,/recognition model/);
  assert.equal(f.player.paused,true);
  assert.equal(f.node("send").disabled,true);
  assert.equal(f.calls.some(m=>m.type==="recognize"),false);
});
