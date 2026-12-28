import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
const panel=readFileSync(new URL("../panel.js",import.meta.url),"utf8");
const previousScripts=panel+"\n"+readFileSync(new URL("../editor.js",import.meta.url),"utf8")+"\n"+readFileSync(new URL("../content.js",import.meta.url),"utf8");
const source=readFileSync(new URL("../subtitles.js",import.meta.url),"utf8")+"\n"+previousScripts;
const core=readFileSync(new URL("../core.js",import.meta.url),"utf8");
function fixture({localVideo=false,staleWorker=false,draft=null,href="https://site.test/a",duration=55,debug=false,keyAvailable=true,getKey=()=>keyAvailable,encodeError=false,getModel=()=>"iris.5.glance"}={}){
  const nodes=new Map(),frames=new Map(),calls=[],keyChecks=[],draftCalls=[],tracks=[],observers=[];
  const timers=new Set();
  let message;
  let i=0,now=0,finish,fail,opacity="1",blobSize=256;
  const appended=[];
  const downloads=[],objects=new Map();let urlCounter=0;
  const mockURL={createObjectURL(blob){const key="blob:mock-"+(++urlCounter);objects.set(key,blob);return key;},revokeObjectURL(key){objects.delete(key)}};
  let focused;
  const element=id=>({tagName:id.toUpperCase(),attributes:{},setAttribute(n,v){this.attributes[n]=v;},getAttribute(n){return this.attributes[n];},focus(){focused=this;},value:id==="caption-display"?"auto":id==="duration"?"custom":"6",style:{},hidden:true,dataset:{},children:[],remove(){this.removed=true;},removeAttribute(n){delete this.attributes[n];delete this[n];},load(){},append(...children){this.children.push(...children)},replaceChildren(...children){this.children=children},click(){if(this.download)downloads.push({name:this.download,blob:objects.get(this.href)})}});
  const player=Object.assign(new EventTarget(),{clientWidth:720,clientHeight:400,readyState:4,videoWidth:720,videoHeight:400,playbackRate:1,paused:true,isConnected:true,currentSrc:"https://site.test/a.mp4",currentTime:12,duration,ended:false,muted:false,
    getBoundingClientRect(){return {width:720,height:400,left:0,top:0,right:720,bottom:400};},
    play(){this.paused=false;return Promise.resolve();},pause(){this.paused=true;this.dispatchEvent(new Event("pause"));},contains(){return false;},
    addTextTrack(){
      const cues=[];
      const track=new class extends EventTarget{
        mode="hidden";
        // Chrome keeps the cues but hides the list while the track is disabled.
        get cues(){return this.mode==="disabled"?null:cues;}
        addCue(cue){cues.push(cue);}
        removeCue(cue){const i=cues.indexOf(cue);assert.notEqual(i,-1);cues.splice(i,1);}
      }();
      tracks.push(track);return track;
    }
  });
  player.seekable={length:1,start:()=>0,end:()=>player.duration};
  const node=id=>{if(!nodes.has(id))nodes.set(id,element(id));return nodes.get(id);};
  const ctx={drawImage(){},getImageData(){}};
  let stopped=0;
  const document=Object.assign(new EventTarget(),{hidden:false,documentElement:{append(el){appended.push(el)}},querySelectorAll(){return [player];},createElement(tag){
    if(tag==="canvas")return {getContext:()=>ctx,captureStream:()=>({getTracks:()=>[{stop:()=>stopped++}]})};
    return Object.assign(tag==="textarea"?new EventTarget():{},element(tag),{attachShadow(){return this.shadow={getElementById:node,children:[],append(el){this.children.push(el)}}}});
  }});
  const window=new EventTarget(),location={href};
  class MediaRecorder{static isTypeSupported(){return true;} constructor(){this.state="inactive";this.mimeType="video/mp4";}start(){this.state="recording";}stop(){this.state="inactive";queueMicrotask(()=>{this.ondataavailable({data:new Blob([new Uint8Array(blobSize)])});this.onstop();});}}
  class FileReader{readAsDataURL(){queueMicrotask(()=>{if(encodeError)return this.onerror();this.result="data:video/mp4;base64,AAAB";this.onload();});}}
  class Observer{constructor(cb){this.cb=cb;observers.push(this);}observe(){this.disconnected=false;}disconnect(){this.disconnected=true;}}
  const s=vm.createContext({TextDecoder,chrome:{runtime:{id:"fixture",onMessage:{addListener(fn){message=fn;}},async sendMessage(m){
    if(m.type.startsWith("draft-")){draftCalls.push(m);return draft?draft(m):{ok:true,supported:false};}if(m.type==="has-key"){keyChecks.push(m);return {ok:true,available:await getKey()};}calls.push(m);if(m.type==="get-model")return {ok:true,model:getModel()};if(m.type==="recognize")return new Promise((resolve,reject)=>{finish=resolve;fail=reject;});
  }}},document,window,location,innerWidth:1200,innerHeight:900,AbortController,Blob,URL:mockURL,MediaRecorder,FileReader,MutationObserver:Observer,ResizeObserver:Observer,getComputedStyle:()=>({opacity}),VTTCue:class{constructor(startTime,endTime,text){Object.assign(this,{startTime,endTime,text});}},performance:{now:()=>now},setTimeout,clearTimeout,setInterval(fn){timers.add(fn);return fn;},clearInterval(fn){timers.delete(fn);},requestAnimationFrame(fn){frames.set(++i,fn);return i;},cancelAnimationFrame(id){frames.delete(id);}});
  if(localVideo)s.SignSideLocal={mount:document.documentElement,video:player,fileId:"c".repeat(64),recipient:"fixture-tab"};
  vm.runInContext(core,s);if(debug)s.SignSideCore.debugOffline=true;vm.runInContext(staleWorker?previousScripts:source,s);
  if(localVideo)s.SignSidePanel.openLocal();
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
  const descendants=el=>el.children.flatMap(c=>[c,...descendants(c)]);
  const elements=()=>[...descendants(node("editors")),...descendants(node("manual-form")),...descendants(node("author-form"))];
  const rows=()=>elements().filter(e=>e.className==="cue-editor");
  const action=label=>elements().find(e=>e.attributes["aria-label"]===label&&e.tagName==="BUTTON");
  const changeKey=async available=>{keyAvailable=available;window.dispatchEvent(new Event("focus"));await tick();};
  const notifyKey=async(available,sender={id:"fixture"})=>{
    keyAvailable=available;message({type:"key-settings-changed"},sender);await tick();
  };
  return {panel:s.SignSidePanel,node,player,tracks,calls,keyChecks,changeKey,notifyKey,draftCalls,rows,elements,action,window,document,location,downloads,appended,timers,frame,frames,focused:()=>focused,progress:(m,sender={id:"fixture"})=>message({type:"translation-progress",...m},sender),setOpacity:v=>{opacity=v;},setBlobSize:n=>{blobSize=n;},toggle:()=>s.SignSidePanel.toggle(),pendingReply:()=>finish,finish:(...a)=>finish(...a),fail:(...a)=>fail(...a),capture,tick,setElapsed:ms=>{now=ms;},stopped:()=>stopped,mutate:records=>observers.filter(x=>!x.disconnected).forEach(x=>x.cb(records))};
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
  const f=fixture({keyAvailable:false});
  f.player.duration=17;const {work}=await f.capture(false);
  f.player.currentTime=17;f.player.ended=true;f.setElapsed(5000);
  // Chrome may dispatch pause before ended on natural completion.
  f.player.pause();f.player.dispatchEvent(new Event("ended"));await work;
  assert.equal(f.node("results").hidden,false);
  assert.equal(f.node("export").disabled,false);
  assert.equal(f.node("export").textContent,"Export offline SRT");
  assert.match(f.node("status").textContent,/Offline/);
  assert.equal(f.tracks[0].cues.length,3);
  assert.equal(f.tracks[0].cues[0].startTime,12);
  assert.equal(f.tracks[0].cues[2].endTime,17);
  assert.equal(f.calls.length,0);
});
test("capturing and replaying the end of a looping player stops at the tail and restores loop",async()=>{
  const f=fixture({keyAvailable:false,duration:15}),v=f.player;
  v.loop=true;
  const {work}=await f.capture(false);
  assert.equal(v.loop,false);
  v.currentTime=15;v.ended=true;f.setElapsed(3000);v.pause();await work;
  assert.equal(v.loop,true);assert.equal(v.muted,false);assert.equal(v.paused,true);
  const saved=await exportSrt(f);
  assert.match(saved,/00:00:14,000 --> 00:00:15,000/);
  v.ended=false;
  await f.node("replay").onclick();
  assert.equal(v.loop,false);
  v.currentTime=15;v.dispatchEvent(new Event("timeupdate"));
  assert.equal(v.paused,true);assert.equal(v.loop,true);
  await click(f,"Replay cue 3 from 0:14.000");
  assert.equal(v.loop,false);v.currentTime=14.99;f.frame();
  assert.equal(v.paused,true);assert.equal(v.loop,true);
  assert.equal(await exportSrt(f),saved);
});
test("canceling capture or range playback releases the player's loop setting, including failed play",async()=>{
  const f=fixture({keyAvailable:false,duration:18}),v=f.player;
  v.loop=true;
  const {work}=await f.capture(false);
  assert.equal(v.loop,false);f.node("cancel").onclick();await work;
  assert.equal(v.loop,true);
  await f.capture();assert.equal(v.loop,true);
  await click(f,"Replay cue 1 from 0:12.000");assert.equal(v.loop,true);
  click(f,"Edit timing for caption 3");await click(f,"Play range");
  assert.equal(v.loop,false);click(f,"Stop range");assert.equal(v.loop,true);click(f,"Cancel");
  await f.node("replay").onclick();assert.equal(v.loop,false);v.pause();assert.equal(v.loop,true);
  await f.node("replay").onclick();v.dispatchEvent(new Event("seeking"));assert.equal(v.loop,true);
  v.play=async()=>{throw Error("Playback blocked");};
  await f.node("replay").onclick();assert.equal(v.loop,true);
  assert.equal(f.calls.length,0);
});
test("an immediate restart in a site's ended handler cannot carry capture or replay into a second lap",async()=>{
  const f=fixture({keyAvailable:false,duration:15}),v=f.player;
  function siteRestart(){
    v.currentTime=15;v.ended=true;v.paused=true;
    v.dispatchEvent(new Event("timeupdate"));v.dispatchEvent(new Event("pause"));
    // The site seeks and calls play in its own ended listener, before
    // SignSide receives ended. New seeking and play events follow later.
    v.currentTime=.233;v.paused=false;v.ended=false;v.dispatchEvent(new Event("ended"));
  }
  const {work}=await f.capture(false);f.setElapsed(3000);siteRestart();await work;
  assert.equal(v.paused,true);assert(v.currentTime>14.95&&v.currentTime<15);
  const original=await exportSrt(f);
  assert.match(original,/00:00:15,000\n\[Sample\] Third caption/);
  await f.node("replay").onclick();siteRestart();
  assert.equal(v.paused,true);assert(v.currentTime>14.95&&v.currentTime<15);
  assert.equal(await exportSrt(f),original);
  await v.play();v.dispatchEvent(new Event("play"));siteRestart();
  assert.equal(v.paused,false);assert.equal(v.currentTime,.233);
  assert.equal(f.calls.length,0);
});
test("a mid-video pause is not accepted as normal completion",async()=>{
  const f=fixture({keyAvailable:false});const {work}=await f.capture(false);
  f.player.currentTime=14;f.setElapsed(2000);f.player.pause();await work;
  assert.match(f.node("status").textContent,/Playback paused unexpectedly/);
  assert.equal(f.node("results").hidden,true);
  assert.equal(f.tracks.length,0);
});

test("interrupted capture releases recording, restores mute and leaves saved captions unchanged",async()=>{
  for(const [event,reason] of [["cancel",/canceled/],["ratechange",/speed changed/],["waiting",/buffered/],
    ["seeking",/Seeking/],["early-seek",/Seeking/],["visibilitychange",/visible/],["stalled",/stalled/]]){
    const store=localDrafts(timedDraft()),f=fixture({draft:store.draft}),v=f.player,q=f.node;
    await f.tick();
    const original=await exportSrt(f),muted=event==="seeking";
    v.currentTime=31;v.muted=muted;
    const {work}=await f.capture(false);
    assert.equal(v.muted,true);assert.equal(v.paused,false);
    if(event==="cancel")q("cancel").onclick();
    else if(event==="visibilitychange"){f.document.hidden=true;f.document.dispatchEvent(new Event(event));}
    else if(event==="early-seek"){v.seeking=true;v.currentTime=42;f.frame();}
    else if(event==="stalled"){f.setElapsed(1600);f.frame();}
    else v.dispatchEvent(new Event(event));
    await work;
    assert.match(q("status").textContent,reason);
    assert.equal(q("review").hidden,true);assert.equal(v.muted,muted);assert.equal(v.paused,true);
    assert.equal(f.stopped(),1);assert.equal(f.frames.size,0);
    assert.equal(await exportSrt(f),original);
    assert.deepEqual(store.data.live,timedDraft());
    assert.equal(f.calls.filter(m=>m.type==="recognize").length,0);
  }
});
test("successive offline captures accumulate, edit, replay and export six sorted labeled cues",async()=>{
  const f=fixture({keyAvailable:false});
  await f.capture();await f.capture();
  assert.equal(f.tracks.length,1);
  assert.equal(f.tracks[0].cues.length,6);
  assert.deepEqual(f.tracks[0].cues.map(c=>[c.startTime,c.endTime]),[[12,14],[14,16],[16,18],[18,20],[20,22],[22,24]]);
  assert.match(f.node("summary").textContent,/2 captured segments · 6 draft captions/);
  const row=f.rows()[0],input=row.children[1];
  input.value="Corrected sample";input.onchange();
  assert.equal(f.tracks[0].cues[0].text,"[Sample] Corrected sample");
  input.value="";input.onchange();assert.equal(input.value,"[Sample] Corrected sample");
  await click(f,"Replay cue 1 from 0:12.000");assert.equal(f.player.currentTime,12);
  f.player.currentTime=14;f.player.dispatchEvent(new Event("timeupdate"));assert.equal(f.player.paused,true);
  await f.node("replay").onclick();assert.equal(f.player.currentTime,12);
  f.player.currentTime=23;f.player.dispatchEvent(new Event("timeupdate"));assert.equal(f.player.paused,false);
  f.player.currentTime=24;f.player.dispatchEvent(new Event("timeupdate"));assert.equal(f.player.paused,true);
  f.node("export").onclick();assert.equal(f.downloads[0].name,"signside-offline.srt");
  const srt=await f.downloads[0].blob.text();
  assert.match(srt,/1\n00:00:12,000 --> 00:00:14,000\n\[Sample\] Corrected sample/);
  assert.match(srt,/6\n00:00:22,000 --> 00:00:24,000\n\[Sample\] Third caption/);
  assert.equal(f.calls.length,0);
});
test("Replay cue stops inside the selected native cue even between timeupdate events",async()=>{
  const f=fixture({keyAvailable:false});await f.capture();
  const v=f.player;
  await click(f,"Replay cue 1 from 0:12.000");
  v.currentTime=13.5;f.frame();assert.equal(v.paused,false);
  v.currentTime=13.99;f.frame();
  assert.equal(v.paused,true);
  assert.ok(v.currentTime>=13.95&&v.currentTime<14);
  assert.equal(f.tracks[0].mode,"showing");
  assert.equal(f.frames.size,0);
  assert.equal(f.node("results").dataset.replaying,"no");
});
test("Replay cue recovers from an exact or late boundary without showing the next overlay or changing the SRT",async()=>{
  const f=fixture({keyAvailable:false});await f.capture();
  const v=f.player,q=f.node;
  q("caption-display").value="overlay";q("caption-display").onchange();
  q("export").onclick();
  for(const time of [14,14.22]){
    await click(f,"Replay cue 1 from 0:12.000");
    v.currentTime=12.5;v.dispatchEvent(new Event("timeupdate"));
    const overlay=f.appended[1],text=overlay.shadow.children[0];
    assert.equal(text.textContent,"[Sample] First caption");
    v.currentTime=time;v.dispatchEvent(new Event("timeupdate"));
    assert.equal(v.paused,true);
    assert.ok(v.currentTime>=13.95&&v.currentTime<14);
    assert.equal(overlay.style.display,"block");
    assert.equal(text.textContent,"[Sample] First caption");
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
  await click(f,"Replay cue 2 from 0:01.000");
  assert.ok(v.currentTime>1&&v.currentTime<1.004,"seek inside the cue so Chrome drops its neighbor");
  f.frame();assert.equal(v.paused,false);
  v.currentTime=1.06;f.frame();
  assert.equal(v.paused,true);
  assert.ok(v.currentTime>1&&v.currentTime<1.008);
  assert.equal(f.draftCalls.length,1);
});
test("replacing a cue replay with a whole draft or a manual seek cancels the old stop",async()=>{
  const f=fixture({keyAvailable:false});await f.capture();
  const v=f.player,q=f.node,play=()=>click(f,"Replay cue 1 from 0:12.000");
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
  const f=fixture({keyAvailable:false});await f.capture();
  const v=f.player,play=v.play;
  let rejectFirst;
  v.play=()=>new Promise((resolve,reject)=>{rejectFirst=reject;});
  const first=click(f,"Replay cue 1 from 0:12.000");
  v.play=play;
  await click(f,"Replay cue 2 from 0:14.000");
  rejectFirst(new Error("superseded"));await first;
  assert.doesNotMatch(f.node("status").textContent,/superseded/);
  v.currentTime=15.99;f.frame();assert.equal(v.paused,true);
  await click(f,"Replay cue 1 from 0:12.000");
  v.currentSrc="https://site.test/replacement.mp4";v.currentTime=25;
  f.frame();
  assert.equal(v.paused,false);assert.equal(v.currentTime,25);assert.equal(f.frames.size,0);
});
test("pausing a cue by hand releases the replay stop before ordinary playback resumes",async()=>{
  const f=fixture({keyAvailable:false});await f.capture();
  const v=f.player;
  await click(f,"Replay cue 1 from 0:12.000");
  v.currentTime=13;v.pause();assert.equal(f.frames.size,0);
  await v.play();v.currentTime=14.2;v.dispatchEvent(new Event("timeupdate"));
  assert.equal(v.paused,false);assert.equal(v.currentTime,14.2);
});
test("out-of-order captures export chronologically and overlapping captures are refused without erasing drafts",async()=>{
  const f=fixture({keyAvailable:false});f.player.currentTime=24;await f.capture();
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
  await f.changeKey(false);
  assert.equal(f.node("capture").disabled,true);
  assert.equal(f.node("switch-draft").textContent,"Use offline captions");
  f.node("export").onclick();assert.match(await f.downloads[0].blob.text(),/2\n00:00:18,000 --> 00:00:24,000\nsecond/);
  assert.equal(f.calls.filter(m=>m.type==="recognize").length,2);
});
test("closing the panel preserves the draft but source navigation clears all cues",async()=>{
  const f=fixture({keyAvailable:false});await f.capture();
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
  assert.equal(f.rows().length,1);
});

test("closing while recognition is in flight keeps the paid result for later review",async()=>{
  const f=fixture();await f.capture();const pending=f.node("send").onclick({isTrusted:true});await f.tick();
  f.node("close").onclick();
  f.finish({ok:true,segments:[{start:0,end:6,text:"Keep this draft"}]});await pending;
  assert.equal(f.tracks[0].cues.length,1);assert.equal(f.tracks[0].cues[0].text,"Keep this draft");
  assert.equal(f.calls.filter(m=>m.type==="recognize").length,1);
});
test("a new capture whose actual span overlaps an existing segment is refused before Send",async()=>{
  const f=fixture({keyAvailable:false});f.player.currentTime=24;await f.capture();
  f.player.currentTime=18;const {work}=await f.capture(false);
  f.player.currentTime=24.04;f.setElapsed(12040);
  // Complete capture via a natural EOF event; the extra frame crosses the prior segment.
  f.player.ended=true;f.player.pause();f.player.dispatchEvent(new Event("ended"));await work;
  assert.match(f.node("status").textContent,/Capture overlapped/);
  assert.equal(f.tracks[0].cues.length,3);assert.equal(f.calls.length,0);
});

test("invisible backing video uses a separate timed overlay, preserving native cues and edits",async()=>{
  const f=fixture({keyAvailable:false});f.setOpacity("0");
  await f.capture();
  assert.equal(f.tracks[0].mode,"hidden");
  f.player.currentTime=12.5;f.player.dispatchEvent(new Event("timeupdate"));
  const overlay=f.appended[1],text=overlay.shadow.children[0];
  assert.equal(overlay.style.display,"block");assert.equal(text.textContent,"[Sample] First caption");
  const originalTop=overlay.style.top;
  f.node("caption-position").value="top";f.node("caption-position").onchange();
  assert.notEqual(overlay.style.top,originalTop);
  const input=f.rows()[0].children[1];
  input.value="<corrected>";input.onchange();
  assert.equal(text.textContent,"[Sample] <corrected>");
  assert.equal(f.tracks[0].cues[0].text,"[Sample] &lt;corrected&gt;");
  f.player.currentTime=14;f.player.dispatchEvent(new Event("seeked"));
  assert.equal(text.textContent,"[Sample] Second caption");
  f.node("close").onclick();assert.equal(overlay.style.display,"block");
  f.player.currentTime=18;f.player.dispatchEvent(new Event("timeupdate"));assert.equal(overlay.style.display,"none");
  f.player.currentTime=15;f.player.dispatchEvent(new Event("timeupdate"));
  f.player.currentSrc="https://site.test/b.mp4";f.player.dispatchEvent(new Event("emptied"));
  assert.equal(overlay.removed,true);assert.equal(f.tracks[0].mode,"disabled");
  assert.equal(f.calls.length,0);
});
test("native default and explicit renderer selection do not duplicate captions",async()=>{
  const f=fixture({keyAvailable:false});await f.capture();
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
    const f=fixture({keyAvailable:false});f.player.duration=132;
    f.node("duration").value=preset;f.node("custom-duration").value=custom;f.node("duration").onchange();
    assert.equal(f.node("custom-row").hidden,preset!=="custom");
    await f.capture();assert.equal(f.tracks[0].cues[0].startTime,12);
    assert.equal(f.tracks[0].cues[2].endTime,12+length);
    assert.equal(f.calls.length,0);
  }
});
test("late animation ticks leave an exact two-second tail after consecutive captures",async()=>{
  const store=localDrafts(),f=fixture({duration:130,keyAvailable:false,draft:store.draft});
  const v=f.player,q=f.node;
  v.currentTime=0;
  for(const [length,stop] of [[120,120],[8,128]]){
    q("custom-duration").value=String(length);
    const {work}=await f.capture(false);
    v.currentTime=stop+.013;f.setElapsed(stop*1000+13);f.frame();await work;
    assert.equal(store.data.offline.ranges.at(-1).end,stop);
    assert.equal(v.currentTime,stop);
    assert.equal(q("jump").disabled,false);
    assert.equal(q("capture").disabled,false);
  }
  q("jump").onclick();
  assert.equal(v.currentTime,128);
  const {work}=await f.capture(false);
  v.currentTime=130;f.setElapsed(130026);v.ended=true;v.pause();await work;
  assert.deepEqual(store.data.offline.ranges,[{start:0,end:120},{start:120,end:128},{start:128,end:130}]);
  assert.match(await exportSrt(f),/00:02:10,000\n\[Sample\] Third caption/);
  assert.equal(q("jump").disabled,true);assert.equal(f.calls.length,0);
});
test("offset captures meet at a shared fractional boundary without blocking the next two-second gap",async()=>{
  const store=localDrafts(),f=fixture({duration:30,keyAvailable:false,draft:store.draft});
  const v=f.player,q=f.node;
  q("duration").value="5";
  v.currentTime=7.137;await f.capture();
  v.currentTime=.137;await f.capture();
  assert.equal(store.data.offline.ranges[0].end,5.137);
  assert.equal(store.data.offline.cues[2].end,5.137);
  q("jump").onclick();assert.equal(v.currentTime,5.137);
  const {work}=await f.capture(false);
  v.currentTime=7.145;f.setElapsed(12008);f.frame();await work;
  assert.deepEqual(store.data.offline.ranges,[{start:.137,end:5.137},{start:5.137,end:7.137},{start:7.137,end:12.137}]);
  assert.equal(store.data.offline.cues.length,9);
  assert.equal(q("segments").children.length,1);
});
test("preview, translation progress and export agree on the fractional source interval",async()=>{
  const f=fixture(),q=f.node;
  f.player.currentTime=.137;q("custom-duration").value="2";
  await f.capture();
  assert.equal(q("clip-info").textContent,"Source 0:00.137 – 0:02.137");
  assert.equal(f.calls.filter(m=>m.type==="recognize").length,0);
  const send=q("send").onclick({isTrusted:true});await f.tick();
  assert.equal(q("job-source").textContent,q("clip-info").textContent);
  f.finish({ok:true,segments:[{start:0,end:3,text:"Full phrase"}]});await send;
  assert.match(await exportSrt(f),/00:00:00,137 --> 00:00:02,137/);
});
test("a late frame clips live response timing to the selected range even if the player refuses a return seek",async()=>{
  const f=fixture(),v=f.player;
  const {work}=await f.capture(false);
  Object.defineProperty(v,"currentTime",{get(){return 18.017;},set(){throw Error("Cannot seek");}});
  f.setElapsed(6017);f.frame();await work;
  assert.equal(f.node("review").hidden,false);
  const send=f.node("send").onclick({isTrusted:true});await f.tick();
  f.finish({ok:true,segments:[{start:2,end:7,text:"Stop at the selected time"}]});await send;
  assert.equal(f.tracks[0].cues[0].endTime,18);
  assert.match(await exportSrt(f),/00:00:14,000 --> 00:00:18,000/);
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
  const edit=f.rows()[0].children[1];edit.value="Edited paid caption";edit.onchange();await f.tick();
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
  assert.equal(f.rows().length,1);
  assert.equal(f.tracks[0].cues[0].text,"Sample 0");
  f.node("export").onclick();
  assert.match(await f.downloads[0].blob.text(),/Sample 0/);
  f.player.duration=55;f.player.dispatchEvent(new Event("durationchange"));
  await f.node("clear").onclick();
  assert.equal(f.draftCalls.filter(m=>m.type==="draft-delete").length,1);
  await f.node("clear").onclick();
  assert.equal(f.draftCalls.filter(m=>m.type==="draft-delete").length,2);
  assert.equal(f.rows().length,0);
  assert.match(f.node("status").textContent,/cleared/i);
});
test("late restore cannot attach paid captions to a replaced source",async()=>{
  let finish;const f=fixture({draft:()=>new Promise(resolve=>{finish=resolve;})});
  await f.tick();f.player.currentSrc="https://site.test/other.mp4";f.player.dispatchEvent(new Event("emptied"));
  finish({ok:true,supported:true,revision:"one",draft:{ranges:[{start:0,end:6}],cues:[{start:1,end:2,text:"old"}]}});await f.tick();
  assert.equal(f.tracks.length,0);assert.equal(f.calls.length,0);
});
test("Find video rechecks a replaced player for the same saved captions without capturing again",async()=>{
  const store=localDrafts(),f=fixture({keyAvailable:false,draft:store.draft,
    href:"https://www.tiktok.com/@creator/video/12345"});
  await f.capture();
  const line=f.rows()[0].children[1];
  line.value="Keep this phrase 🤟🏽";line.onchange();await f.tick();
  const before=await exportSrt(f),saves=f.draftCalls.filter(m=>m.type==="draft-save").length;
  f.player.currentSrc="blob:https://www.tiktok.com/new-source";
  f.player.dispatchEvent(new Event("emptied"));await f.tick();
  assert.equal(f.rows().length,0);
  assert.equal(f.node("find-video").hidden,false);
  assert.match(f.node("status").textContent,/Find video/);
  assert.doesNotMatch(f.node("status").textContent,/unsent clip/i);
  f.node("find-video").onclick();await f.tick();
  assert.equal(f.node("find-video").hidden,true);
  assert.equal(f.draftCalls.at(-1).source,f.player.currentSrc);
  assert.equal(await exportSrt(f),before);
  assert.equal(f.draftCalls.filter(m=>m.type==="draft-save").length,saves);
  assert.equal(f.calls.length,0);
});
test("a failed local save keeps the successful paid SRT exportable",async()=>{
  const f=fixture({draft:m=>m.type==="draft-load"?{ok:true,supported:true,revision:null,draft:null}:{ok:false,error:"Quota exceeded"}});
  await f.capture();const work=f.node("send").onclick({isTrusted:true});await f.tick();f.finish({ok:true,segments:[{start:0,end:4,text:"paid caption"}]});await work;
  assert.match(f.node("storage-status").textContent,/Not saved.*storage is full.*Export your SRT/);
  f.node("export").onclick();assert.match(await f.downloads[0].blob.text(),/paid caption/);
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
  const edit=f.rows()[0].children[1];edit.value="New edited wording";edit.onchange();await f.tick();
  assert.match(f.node("storage-status").textContent,/Not saved/);
  assert.equal(saved.cues[0].text,"Paid first version");
  await f.changeKey(false);
  assert.equal(f.node("capture").disabled,true);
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
  await f.node("switch-draft").onclick();
  assert.equal(f.node("capture").disabled,false);
  await f.changeKey(true);
  assert.equal(f.tracks.flatMap(t=>t.cues)[0].text,"New edited wording");
  assert.equal(f.calls.filter(x=>x.type==="recognize").length,1);
});

test("queued generations do not mark the latest draft saved when only an older update succeeds",async()=>{
  let revision=null,saved=null,pending=[];
  const storage=async m=>{
    if(m.type==="draft-load")return {ok:true,supported:true,revision,draft:m.mode==="offline"?saved:null};
    assert.equal(m.revision,revision);
    if(!saved){saved=structuredClone(m.draft);revision="first";return {ok:true,supported:true,revision};}
    return new Promise(resolve=>pending.push({m,resolve}));
  };
  const f=fixture({draft:storage,keyAvailable:false});await f.capture();
  const edit=f.rows()[0].children[1];
  edit.value="First edit";edit.onchange();await f.tick();assert.equal(pending.length,1);
  edit.value="Newest edit";edit.onchange();await f.tick();assert.equal(pending.length,1);
  await f.changeKey(true);
  assert.equal(f.node("switch-draft").disabled,true);
  let old=pending.shift();saved=structuredClone(old.m.draft);revision="second";
  old.resolve({ok:true,supported:true,revision});await f.tick();
  assert.equal(pending.length,1);
  assert.match(f.node("storage-status").textContent,/Saving captions/);
  f.node("retry-save").onclick();assert.equal(pending.length,1);
  pending.shift().resolve({ok:false,error:"Temporary storage failure"});await f.tick();
  assert.match(f.node("storage-status").textContent,/Not saved/);
  assert.equal(saved.cues[0].text,"[Sample] First edit");
  await f.changeKey(true);assert.equal(f.node("capture").disabled,true);
  assert.equal(f.tracks[0].cues[0].text,"[Sample] Newest edit");
  f.node("export").onclick();assert.match(await f.downloads[0].blob.text(),/\[Sample\] Newest edit/);
  f.node("retry-save").onclick();await f.tick();
  const latest=pending.shift();saved=structuredClone(latest.m.draft);revision="third";
  latest.resolve({ok:true,supported:true,revision});await f.tick();
  assert.equal(saved.cues[0].text,"[Sample] Newest edit");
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
  const f=fixture({draft:storage,keyAvailable:false});await f.capture();
  const edit=f.rows()[0].children[1];
  edit.value="First edit";edit.onchange();await f.tick();
  const another=f.rows()[1].children[1];
  another.value="Second edit";another.onchange();await f.tick();
  pending.shift().resolve({ok:false,error:"Temporary storage failure"});await f.tick();
  assert.equal(pending.length,1);
  const latest=pending.shift();saved=structuredClone(latest.m.draft);revision="second";
  latest.resolve({ok:true,supported:true,revision});await f.tick();
  assert.deepEqual(saved.cues.slice(0,2).map(c=>c.text),["[Sample] First edit","[Sample] Second edit"]);
  assert.match(f.node("storage-status").textContent,/saved locally/i);
  await f.changeKey(true);
  assert.equal(f.node("subtitle").textContent,"ASL → English");
  assert.equal(f.rows().length,0);
  assert.equal(f.calls.length,0);
});


test("the default keyless panel captures offline without a mode selector or any provider message",async()=>{
  const f=fixture({keyAvailable:false});
  await f.tick();
  assert.equal(f.node("settings").textContent,"Set API key");
  assert.equal(f.node("capture").disabled,false);assert.match(f.node("key-status").textContent,/Offline/);
  assert.doesNotMatch(panel,/id="mode"|Debug mode|Offline demo/);
  await f.capture();
  assert.equal(f.tracks[0].cues.length,3);
  assert(f.tracks[0].cues.every(c=>c.text.startsWith("[Sample] ")));
  assert.equal(f.node("review").hidden,true);
  await f.node("send").onclick({isTrusted:true});
  assert.equal(f.calls.length,0);
});
test("with a key the release has an explicit no-upload preview and live captions only",async()=>{
  const f=fixture();await f.tick();
  await f.capture();assert.equal(f.node("review").hidden,false);assert.equal(f.tracks.length,0);
  assert(!f.calls.some(m=>m.type==="recognize"));
  const work=f.node("send").onclick({isTrusted:true});await f.tick();f.finish({ok:true,segments:[{start:1,end:4,text:"Actual caption"}]});await work;
  assert.equal(f.node("export").textContent,"Export SRT");assert.equal(f.tracks[0].cues[0].text,"Actual caption");
});

function savedRanges(ranges){
  const cues=ranges.map(({start,end},i)=>({start:start+.25,end:end-.5,text:"Sample "+i}));
  return m=>{
    assert.equal(m.type,"draft-load","opening and seeking must never write to a draft");
    if(m.mode==="offline")return {ok:true,supported:true,draft:null};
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
  await f.tick();f.player.duration=165;f.player.dispatchEvent(new Event("durationchange"));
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
test("Escape on the timeline cancels a drag first, then the pending edit and restores focus",async()=>{
  const store=localDrafts(timedDraft()),f=fixture({draft:store.draft});
  await f.tick();
  const {key,pointer}=slider(f),original=await exportSrt(f);
  const trigger=f.action("Edit timing for caption 2");
  click(f,"Edit timing for caption 2");form(f).end.value="17.125";
  pointer("down",64);key("Escape");pointer("up",64);
  assert.equal(f.player.currentTime,12);assert.equal(form(f).end.value,"17.125");
  key("ArrowRight");assert.equal(f.player.currentTime,13);
  key("Escape");assert.equal(f.focused(),trigger);
  assert.equal(f.action("Apply timing"),undefined);
  assert.equal(await exportSrt(f),original);
  assert.equal(f.draftCalls.filter(m=>m.type==="draft-save").length,0);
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
    if(m.type==="draft-load")return {ok:true,supported:true,revision:null,draft:m.mode==="live"?draft:null};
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

// A small revision-aware store lets the UI tests exercise all three draft slots,
// including reading a paid draft when the browser no longer has a key.
function localDrafts(live=null,offline=null,manual){
  const data={live,offline},versions={live:null,offline:null,manual:null};
  if(manual!==undefined)data.manual=manual;
  let serial=0;
  const draft=m=>{
    const mode=m.mode;
    assert(["live","offline","manual"].includes(mode));
    if(m.type==="draft-load")return {ok:true,supported:true,draft:structuredClone(data[mode]??null),
      hasManual:!!(m.includeManual&&data.manual?.cues.length),revision:versions[mode]};
    assert.equal(m.revision,versions[mode]);
    data[mode]=m.type==="draft-delete"||mode==="manual"&&!m.draft.cues.length?null:structuredClone(m.draft);
    versions[mode]=String(++serial);
    return {ok:true,supported:true,revision:versions[mode]};
  };
  return {data,draft};
}
const timedDraft=()=>({
  ranges:[{start:0,end:10},{start:10,end:20},{start:23,end:29}],
  cues:[{start:.5,end:6,text:"Earlier edit"},{start:10,end:13,text:"First three seconds"},{start:24,end:29,text:"Later edit"}]
});
const form=f=>{
  const box=f.elements().find(e=>e.className==="edit-box");
  assert.ok(box,"editor should be open");
  const fields=f.elements().filter(e=>e.tagName==="INPUT");
  return {box,start:fields[0],end:fields[1],text:f.elements().find(e=>e.tagName==="TEXTAREA"&&!e.id),
    error:f.elements().find(e=>e.className==="error")};
};
const click=(f,label)=>{
  const button=f.action(label);
  assert(button,"Missing button: "+label);
  assert(!button.disabled,"Disabled button: "+label);
  return button.onclick();
};
const exportSrt=async f=>{
  assert.equal(f.node("export").disabled,false);
  f.node("export").onclick();
  return f.downloads.at(-1).blob.text();
};
test("developer switch forces offline even with a key and hides existing live data",async()=>{
  const store=localDrafts(timedDraft());
  const f=fixture({debug:true,keyAvailable:true,draft:store.draft});
  await f.capture();
  assert.equal(f.keyChecks.length,0);
  assert.equal(f.calls.length,0);
  assert.deepEqual(f.draftCalls.map(m=>[m.type,m.mode]),[["draft-load","offline"],["draft-save","offline"]]);
  assert.equal(f.node("draft-access").hidden,true);
  assert.equal(f.node("review").hidden,true);
  assert.equal(f.node("send").disabled,true);
  assert.deepEqual(store.data.live,timedDraft());
  assert.equal(store.data.offline.cues.length,3);
  assert.match(await exportSrt(f),/\[Sample\]/);
});

test("setting and forgetting the key separates offline edits and live results on the same page",async()=>{
  const store=localDrafts();
  const f=fixture({keyAvailable:false,draft:store.draft});
  await f.capture();
  const input=f.rows()[0].children[1];input.value="Hand edit";input.onchange();await f.tick();
  const sample=await exportSrt(f);
  await f.changeKey(true);
  assert.equal(f.rows().length,0);
  assert.equal(f.node("settings").textContent,"Settings");
  f.player.currentTime=12;
  await f.capture();
  assert.equal(f.node("review").hidden,false);
  assert.equal(f.calls.some(m=>m.type==="recognize"),false);
  const send=f.node("send").onclick({isTrusted:true});await f.tick();
  f.finish({ok:true,segments:[{start:0,end:4,text:"Translation"}]});await send;
  assert.deepEqual(store.data.live.cues,[{start:12,end:16,text:"Translation"}]);
  await f.changeKey(false);
  assert.equal(f.node("capture").disabled,true);
  assert.match(await exportSrt(f),/Translation/);
  await f.node("switch-draft").onclick();
  assert.equal(f.node("capture").disabled,false);
  assert.equal(await exportSrt(f),sample);
  assert.equal(f.node("switch-draft").textContent,"Review translation");
  await f.node("switch-draft").onclick();
  assert.doesNotMatch(await exportSrt(f),/Sample|Hand edit/);
  const reopened=fixture({keyAvailable:false,draft:store.draft});await reopened.tick();
  assert.equal(await exportSrt(reopened),sample);
  await reopened.node("switch-draft").onclick();
  assert.match(await exportSrt(reopened),/Translation/);
  assert.equal(f.calls.filter(m=>m.type==="recognize").length,1);
});
test("a player rejecting the other draft leaves the current edits, track, export and history available",async()=>{
  const offline={ranges:[{start:12,end:18}],cues:[{start:12,end:18,text:"[Sample] Initial caption"}]};
  const store=localDrafts(timedDraft(),offline),f=fixture({keyAvailable:false,draft:store.draft});
  const q=f.node;
  await f.tick();
  const before=await exportSrt(f);
  const input=f.rows()[0].children[1];input.value="My sample edit";input.onchange();await f.tick();
  const edited=await exportSrt(f),track=f.tracks[0],original=track.cues.slice();
  const add=track.addCue;
  track.addCue=function(cue){
    if(cue.text==="First three seconds")throw Error("Native track unavailable");
    add.call(this,cue);
  };
  await q("switch-draft").onclick();
  assert.match(q("status").textContent,/Could not open/);
  assert.deepEqual(track.cues,original);
  assert.equal(track.mode,"showing");
  assert.equal(await exportSrt(f),edited);
  assert.equal(q("undo").disabled,false);
  q("undo").onclick();await f.tick();assert.equal(await exportSrt(f),before);
  track.addCue=add;
  await q("switch-draft").onclick();
  assert.equal(q("undo").disabled,true);assert.equal(q("redo").disabled,true);
  assert.match(await exportSrt(f),/First three seconds/);
  assert.deepEqual(track.cues.map(c=>c.text),store.data.live.cues.map(c=>c.text));
  assert.deepEqual(store.data.live,timedDraft());
  assert.equal(f.calls.length,0);
});
test("forgetting the key mid-recording restores saved samples after the live recorder releases the player",async()=>{
  const offline={ranges:[{start:7,end:12}],cues:[{start:8,end:12,text:"[Sample] Retain my correction"}]};
  const store=localDrafts(null,offline),f=fixture({draft:store.draft});
  const {work}=await f.capture(false);
  assert.equal(f.player.paused,false);assert.equal(f.player.muted,true);
  await f.notifyKey(false);await work;await f.tick();
  assert.equal(f.player.paused,true);assert.equal(f.player.muted,false);
  assert.equal(f.stopped(),1);assert.equal(f.node("review").hidden,true);
  assert.equal(f.node("send").disabled,true);
  assert.equal(f.rows().length,1);
  assert.match(await exportSrt(f),/\[Sample\] Retain my correction/);
  assert.deepEqual(store.data,{live:null,offline});
  assert.equal(f.calls.filter(m=>m.type==="recognize").length,0);
});
test("setting a key while recording samples cannot authorize sending or mix in a translation",async()=>{
  const store=localDrafts(),f=fixture({draft:store.draft,keyAvailable:false});
  const {work}=await f.capture(false);
  await f.notifyKey(true);f.player.currentTime=18;f.setElapsed(6000);f.frame();await work;
  assert.equal(f.node("review").hidden,true);assert.equal(f.node("send").disabled,true);
  assert.equal(f.node("switch-draft").textContent,"Open translation draft");
  assert.equal(store.data.live,null);assert.equal(store.data.offline.cues.length,3);
  assert.equal(f.node("export").textContent,"Export offline SRT");
  assert.equal(f.calls.length,0);
});
test("forgetting a key discards a preview and cannot turn it into an offline or a submitted clip",async()=>{
  const f=fixture();await f.capture();
  await f.changeKey(false);
  await f.node("send").onclick({isTrusted:true});
  assert.equal(f.calls.some(m=>m.type==="recognize"),false);
  assert.equal(f.node("review").hidden,true);
  assert.equal(f.rows().length,0);
  await f.capture();
  assert.equal(f.rows().length,3);
  assert.equal(f.node("export").textContent,"Export offline SRT");
});
test("a failed key lookup never enables capture and a stale result cannot undo a newer offline decision",async()=>{
  let finish,reads=0;
  const f=fixture({getKey:async()=>{
    if(++reads===1)throw Error("Storage unavailable");
    if(reads===2)return new Promise(resolve=>{finish=resolve;});
    return false;
  }});
  await f.tick();
  assert.equal(f.node("capture").disabled,true);
  assert.match(f.node("status").textContent,/Could not check/);
  f.window.dispatchEvent(new Event("focus"));await f.tick();
  f.window.dispatchEvent(new Event("focus"));await f.tick();
  finish(true);await f.tick();
  await f.capture();
  assert.equal(f.rows().length,3);assert.equal(f.calls.length,0);
});

test("long text survives live and offline editing, native rendering, saving, reload and SRT export",async()=>{
  const original="word ".repeat(120)+"END";
  const edit="x".repeat(599)+"🌻 <flower> & petals"+" words".repeat(240);
  for(const offline of [false,true]){
    const store=localDrafts();
    const f=fixture({keyAvailable:!offline,draft:store.draft});await f.capture();
    if(!offline){
      const send=f.node("send").onclick({isTrusted:true});await f.tick();
      f.finish({ok:true,segments:[{start:0,end:5,text:original}]});await send;
      assert.equal(f.rows()[0].children[1].value,original);
      assert((await exportSrt(f)).endsWith(original+"\n"));
    }
    const input=f.rows()[0].children[1];
    assert.equal(input.maxLength,undefined);
    input.value=edit;input.onchange();await f.tick();
    const expected=(offline?"[Sample] ":"")+edit;
    assert.equal(store.data[offline?"offline":"live"].cues[0].text,expected);
    assert.equal(f.tracks[0].cues[0].text,expected.replace("<flower> &","&lt;flower&gt; &amp;"));
    const reopened=fixture({keyAvailable:!offline,draft:store.draft});await reopened.tick();
    assert.equal(reopened.rows()[0].children[1].value,expected);
    assert((await exportSrt(reopened)).includes(expected));
  }
});

test("a missing seven seconds can be added and retimed in place without recapturing or changing surrounding clips",async()=>{
  const store=localDrafts(timedDraft()),f=fixture({draft:store.draft});await f.tick();
  const original=structuredClone(store.data.live);
  click(f,"Add caption to clip 2");
  const {start,end,text,error}=form(f);
  assert.equal(start.value,"0:13.000");
  assert.equal(end.value,"0:20.000");
  assert.equal(f.node("export").disabled,true);
  assert.equal(f.node("capture").disabled,true);
  assert.equal(f.node("seek").disabled,false);
  text.value=" ";click(f,"Add caption");assert.match(error.textContent,/Enter caption text/);
  text.value="The missing phrase.";click(f,"Add caption");await f.tick();
  assert.deepEqual(store.data.live.ranges,original.ranges);
  assert.deepEqual(store.data.live.cues,[...original.cues.slice(0,2),{start:13,end:20,text:text.value},original.cues[2]]);
  assert.equal(f.node("count").textContent,"4");
  click(f,"Edit timing for caption 3");
  f.player.currentTime=14.625;
  click(f,"Use playhead for start of caption 3");
  const fields=form(f);assert.equal(fields.start.value,"0:14.625");
  fields.end.value="00:00:19,888";fields.end.onkeydown({key:"Enter",preventDefault(){}});await f.tick();
  const expected={start:14.625,end:19.888,text:text.value};
  assert.deepEqual(store.data.live.cues[2],expected);
  assert.equal(f.tracks[0].cues.length,4);
  assert.ok(f.tracks[0].cues.some(c=>c.startTime===expected.start&&c.endTime===expected.end&&c.text===expected.text));
  assert.match(await exportSrt(f),/3\n00:00:14,625 --> 00:00:19,888\nThe missing phrase\.\n/);
  assert.equal(f.calls.length,0);assert.equal(f.stopped(),0);
  const loaded=fixture({draft:store.draft,keyAvailable:false});await loaded.tick();
  assert.equal(await exportSrt(loaded),await exportSrt(f));
  await click(loaded,"Replay cue 3 from 0:14.625");
  assert.equal(loaded.player.currentTime,14.625);
  loaded.player.currentTime=20;loaded.frame();assert.equal(loaded.player.paused,true);
  assert(loaded.player.currentTime<19.888);
  assert.equal(loaded.calls.length,0);
});

test("invalid timing and Escape keep the exact old cues without a storage write",async()=>{
  const store=localDrafts(),f=fixture({keyAvailable:false,draft:store.draft});await f.capture();
  const old=await exportSrt(f),writes=f.draftCalls.length;
  click(f,"Edit timing for caption 2");
  const {box,start,end,error}=form(f);
  for(const [a,b,problem] of [["-1","16",/Enter seconds/],["15","15",/after/],["11","14",/within/],
    ["16","19",/within/],["13.999","15",/overlap/],["14","16.001",/overlap/]]){
    start.value=a;end.value=b;click(f,"Apply timing");
    assert.match(error.textContent,problem);
    assert.equal(f.draftCalls.length,writes);
    assert.equal(f.node("clear").disabled,true);
    assert.equal(f.node("tab-capture").disabled,true);
    assert.equal(f.node("export").disabled,true);
  }
  box.onkeydown({key:"Escape",preventDefault(){},stopPropagation(){}});
  assert.equal(f.node("clear").disabled,false);
  assert.equal(f.node("tab-capture").disabled,false);
  assert.equal(await exportSrt(f),old);
  assert.equal(f.calls.length,0);
});

test("full offline clips offer an explicit split, preserve the first line, replay and remove only the added caption",async()=>{
  const store=localDrafts(),f=fixture({keyAvailable:false,draft:store.draft});await f.capture();
  f.player.currentTime=14.6;
  click(f,"Add caption to clip 1");
  let fields=form(f);
  assert.equal(fields.start.value,"0:14.600");
  assert.equal(fields.end.value,"0:16.000");
  assert.equal(f.action("Add caption"),undefined);
  click(f,"Cancel");
  assert.equal(store.data.offline.cues.length,3);
  click(f,"Add caption to clip 1");fields=form(f);fields.text.value="Inserted";
  fields.start.value="14";click(f,"Shorten & add");assert.match(fields.error.textContent,/Leave time/);
  fields.start.value="14.6";click(f,"Shorten & add");await f.tick();
  assert.deepEqual(store.data.offline.cues.slice(1,3),[
    {start:14,end:14.6,text:"[Sample] Second caption"},{start:14.6,end:16,text:"[Sample] Inserted"}
  ]);
  assert.equal(f.tracks[0].cues.length,4);
  await click(f,"Replay cue 3 from 0:14.600");
  assert.ok(f.player.currentTime>14.6&&f.player.currentTime<14.602);
  click(f,"Edit timing for caption 3");click(f,"Remove caption 3");
  assert.equal(form(f).box.attributes["aria-label"],"Remove caption 3?");
  assert.equal(form(f).box.attributes["aria-describedby"],"remove-caption-text");
  click(f,"Cancel");
  assert.match(await exportSrt(f),/Inserted/);
  click(f,"Edit timing for caption 3");click(f,"Remove caption 3");
  click(f,"Confirm removal of caption 3");await f.tick();
  assert.equal(f.tracks[0].cues.length,3);
  assert.equal(f.frames.size,0);
  assert.equal(store.data.offline.cues.length,3);
  assert.doesNotMatch(await exportSrt(f),/Inserted/);
  assert.equal(f.calls.length,0);
});

test("retiming can reorder a caption and updates the paused overlay immediately",async()=>{
  const initial=timedDraft();
  initial.cues.splice(2,0,{start:16,end:17,text:"Move me"});
  const store=localDrafts(initial),f=fixture({draft:store.draft});await f.tick();
  f.node("caption-display").value="overlay";f.node("caption-display").onchange();
  const overlay=f.appended[1];assert.equal(overlay.shadow.children[0].textContent,"First three seconds");
  click(f,"Edit timing for caption 2");
  form(f).start.value="18";form(f).end.value="20";
  click(f,"Apply timing");await f.tick();
  assert.equal(overlay.style.display,"none");
  assert.deepEqual(store.data.live.cues.map(c=>c.start),[.5,16,18,24]);
  assert.deepEqual(f.rows().map(row=>row.children[1].value),["Earlier edit","Move me","First three seconds","Later edit"]);
  f.player.currentTime=18.5;f.player.dispatchEvent(new Event("timeupdate"));
  assert.equal(overlay.style.display,"block");assert.equal(overlay.shadow.children[0].textContent,"First three seconds");
  assert.match(await exportSrt(f),/Move me\n\n3\n00:00:18,000/);
});

test("failed native update rolls back and a failed save still exports corrected timings",async()=>{
  const initial=timedDraft();
  const f=fixture({draft:m=>m.type==="draft-load"?{ok:true,supported:true,draft:initial}:{ok:false,error:"Quota exceeded"}});
  await f.tick();const old=await exportSrt(f);
  click(f,"Add caption to clip 2");
  const fields=form(f);fields.text.value="New line";
  const track=f.tracks[0],addCue=track.addCue;
  track.addCue=cue=>{if(cue.text==="New line")throw Error("failed");addCue(cue);};
  click(f,"Add caption");
  assert.match(fields.error.textContent,/previous text was kept/);
  assert.deepEqual(track.cues.map(c=>c.text),initial.cues.map(c=>c.text));
  click(f,"Cancel");
  assert.equal(await exportSrt(f),old);
  track.addCue=addCue;
  click(f,"Edit timing for caption 2");form(f).end.value="19";
  click(f,"Apply timing");await f.tick();
  assert.match(f.node("storage-status").textContent,/Not saved.*storage is full/);
  assert.match(await exportSrt(f),/00:00:10,000 --> 00:00:19,000/);
});

test("a trusted Settings notification refreshes the open panel without relying on tab focus",async()=>{
  const store=localDrafts(),f=fixture({draft:store.draft,keyAvailable:false});await f.capture();
  await f.notifyKey(true,{id:"other"});
  await f.notifyKey(true,{id:"fixture",tab:{id:123}});
  assert.equal(f.node("export").textContent,"Export offline SRT");
  await f.notifyKey(true);
  assert.equal(f.node("settings").textContent,"Settings");
  assert.equal(f.rows().length,0);
  await f.capture();assert.equal(f.node("review").hidden,false);
  await f.notifyKey(false);
  assert.equal(f.node("review").hidden,true);
  assert.equal(f.rows().length,3);
  assert.equal(f.calls.some(m=>m.type==="recognize"),false);
});

test("a retry uses only the selected range, is previewed before sending and requires approval before replacing captions",async()=>{
  const store=localDrafts(timedDraft()),f=fixture({draft:store.draft});await f.tick();
  const q=f.node;
  q("duration").value="custom";q("custom-duration").value="invalid";
  // The current playhead and preset have no bearing on the selected clip.
  f.player.currentTime=54;
  const original=await exportSrt(f);
  const otherCues=[f.tracks[0].cues[0],f.tracks[0].cues[2]];
  click(f,"Retranslate clip 2");
  assert.equal(f.player.currentTime,54);
  click(f,"Cancel");
  assert.equal(await exportSrt(f),original);
  click(f,"Retranslate clip 2");
  const recording=click(f,"Capture clip 2 again");await f.tick();
  assert.equal(f.player.currentTime,10);assert.equal(f.player.paused,false);
  assert.equal(q("seek").disabled,true);
  f.player.currentTime=20.012;f.setElapsed(10012);f.frame();await recording;
  assert.equal(q("clip-info").textContent,"Replace 0:10.000 – 0:20.000");
  assert.equal(q("replace-note").hidden,false);
  assert.equal(q("review").hidden,false);
  assert.equal(f.calls.some(m=>m.type==="recognize"),false);
  await q("send").onclick({isTrusted:false});
  assert.equal(f.calls.some(m=>m.type==="recognize"),false);
  const sending=q("send").onclick({isTrusted:true});await f.tick();
  await q("send").onclick({isTrusted:true});
  assert.equal(f.calls.filter(m=>m.type==="recognize").length,1);
  f.finish({ok:true,segments:[{start:4.5,end:12,text:"End"},{start:-1,end:4.5,text:"Beginning"}]});await sending;
  assert.equal(q("draft-panel").hidden,false);
  assert.equal(q("export").disabled,true);
  assert.equal(f.tracks[0].cues[1].text,"First three seconds");
  assert.deepEqual(store.data.live,timedDraft());
  assert.equal(f.draftCalls.length,1);
  click(f,"Use new captions for clip 2");await f.tick();
  assert.equal(f.draftCalls.length,2);
  assert.deepEqual(store.data.live.ranges,timedDraft().ranges);
  assert.deepEqual(store.data.live.cues,[timedDraft().cues[0],
    {start:10,end:14.5,text:"Beginning"},{start:14.5,end:20,text:"End"},timedDraft().cues[2]]);
  assert(otherCues.every(c=>f.tracks[0].cues.includes(c)));
  assert.equal(f.tracks[0].cues.length,4);
  const srt=await exportSrt(f);
  assert.match(srt,/Earlier edit[\s\S]*Beginning[\s\S]*End[\s\S]*Later edit/);
  assert.doesNotMatch(srt,/First three seconds/);
  assert.equal(q("segments").children.length,2);
  const reopened=fixture({draft:store.draft});await reopened.tick();
  assert.equal(await exportSrt(reopened),srt);
});

async function previewSecond(f){
  click(f,"Retranslate clip 2");
  const recording=click(f,"Capture clip 2 again");await f.tick();
  assert.equal(f.player.currentTime,10);
  f.player.currentTime=20;f.setElapsed(10000);f.frame();await recording;
  assert.equal(f.node("review").hidden,false);
}
test("cancel, discard, empty, provider failure, lost response and rejection of a proposed retry leave all edits intact",async()=>{
  for(const outcome of ["cancel","discard","empty","failure","lost","reject"]){
    const store=localDrafts(timedDraft()),f=fixture({draft:store.draft});await f.tick();
    const first=await exportSrt(f);
    if(outcome==="cancel"){
      click(f,"Retranslate clip 2");
      const recording=click(f,"Capture clip 2 again");await f.tick();
      f.node("cancel").onclick();await recording;
    }else{
      await previewSecond(f);
      if(outcome==="discard")f.node("discard").onclick();
      else{
        const send=f.node("send").onclick({isTrusted:true});await f.tick();
        if(outcome==="lost")f.fail(Error("Port closed"));
        else if(outcome==="failure")f.finish({ok:false,error:"No credits"});
        else f.finish({ok:true,segments:outcome==="empty"?[]:[{start:0,end:3,text:"Replacement"}]});
        await send;
        if(outcome==="reject"){
          f.toggle();f.toggle();await f.tick();
          click(f,"Keep original captions for clip 2");
        }else assert.match(f.node("status").textContent,/unchanged/);
      }
    }
    assert.equal(f.node("draft-panel").hidden,false,outcome);
    assert.equal(await exportSrt(f),first,outcome);
    assert.equal(f.draftCalls.length,1);
    assert.deepEqual(store.data.live,timedDraft());
    assert.equal(f.calls.filter(m=>m.type==="recognize").length,["cancel","discard"].includes(outcome)?0:1);
  }
});
test("clamped, unavailable, interrupted and canceled retry seeks cannot record or submit the wrong video",async()=>{
  for(const outcome of ["clamp","nonseekable","cancel","source"]){
    const store=localDrafts(timedDraft()),f=fixture({draft:store.draft});await f.tick();
    if(outcome==="nonseekable")f.player.seekable={length:1,start:()=>10,end:()=>19.9};
    else Object.defineProperty(f.player,"currentTime",{get:()=>12,set(){f.player.seeking=outcome!=="clamp";}});
    click(f,"Retranslate clip 2");
    const attempt=click(f,"Capture clip 2 again");await f.tick();
    if(outcome==="cancel")f.node("cancel").onclick();
    if(outcome==="source"){f.player.currentSrc="https://site.test/b.mp4";f.player.dispatchEvent(new Event("emptied"));}
    await attempt;
    assert.equal(f.stopped(),0);
    assert.equal(f.node("review").hidden,true);
    assert.equal(f.calls.length,0);
    assert.deepEqual(store.data.live,timedDraft());
    assert.equal(f.rows().length,outcome==="source"?0:3);
  }
});
test("source changes invalidate a pending replacement before it can be applied",async()=>{
  const store=localDrafts(timedDraft()),f=fixture({draft:store.draft});await f.tick();
  await previewSecond(f);
  const send=f.node("send").onclick({isTrusted:true});await f.tick();
  f.finish({ok:true,segments:[{start:0,end:3,text:"Proposed"}]});await send;
  const apply=f.action("Use new captions for clip 2");
  assert.ok(apply);
  f.player.currentSrc="https://site.test/b.mp4";f.player.dispatchEvent(new Event("emptied"));
  apply.onclick();await f.tick();
  assert.equal(f.rows().length,0);
  assert.equal(f.draftCalls.length,1);
  assert.deepEqual(store.data.live,timedDraft());
  assert.equal(f.node("tab-capture").disabled,false);
});
test("offline recapture works on a fully covered timeline and does not make an API call",async()=>{
  const store=localDrafts(),f=fixture({keyAvailable:false,draft:store.draft,duration:6});
  f.player.currentTime=0;await f.capture();
  const input=f.rows()[0].children[1];input.value="Keep until approved";input.onchange();await f.tick();
  assert.equal(f.node("capture").disabled,true);
  click(f,"Recapture clip 1");
  const retry=click(f,"Capture clip 1 again");await f.tick();
  assert.equal(f.player.currentTime,0);
  f.player.currentTime=6;f.setElapsed(12000);f.frame();await retry;
  assert.match(store.data.offline.cues[0].text,/Keep until approved/);
  assert.equal(f.node("review").hidden,true);
  click(f,"Use new captions for clip 1");await f.tick();
  assert.equal(store.data.offline.cues[0].text,"[Sample] First caption");
  assert.equal(f.tracks[0].cues.length,3);
  assert.equal(f.calls.length,0);
});

test("a failed translation lookup cannot hide existing sample captions or discard an unsaved change",async()=>{
  const samples={ranges:[{start:1,end:9}],cues:[{start:1,end:3,text:"[Sample] Test"}]};
  const f=fixture({keyAvailable:false,draft:m=>{
    if(m.type==="draft-load"&&m.mode==="offline")return {ok:true,supported:true,draft:samples};
    return {ok:false,error:"Temporarily unavailable"};
  }});
  await f.tick();
  assert.match(await exportSrt(f),/Sample.*Test/);
  assert.equal(f.node("switch-draft").textContent,"Check again");
  const input=f.rows()[0].children[1];input.value="New wording";input.onchange();await f.tick();
  await f.node("switch-draft").onclick();
  assert.match(f.node("status").textContent,/Could not open the other draft/);
  assert.match(f.node("storage-status").textContent,/Not saved/);
  assert.match(await exportSrt(f),/Sample.*New wording/);
  assert.equal(f.calls.length,0);
});

test("temporary drafts survive switching keys and closing the panel with an empty alternate draft",async()=>{
  const f=fixture();
  await f.capture();
  const paid=f.node("send").onclick({isTrusted:true});await f.tick();
  f.finish({ok:true,segments:[{start:0,end:1,text:"Keep this"}]});await paid;
  await f.changeKey(false);
  assert.equal(f.action("Retranslate clip 1").disabled,true);
  await f.node("switch-draft").onclick();
  assert.equal(f.rows().length,0);
  f.toggle();f.toggle();await f.tick();
  if(!f.rows().length)await f.node("switch-draft").onclick();
  assert.match(await exportSrt(f),/Keep this/);
  await f.node("switch-draft").onclick();
  await f.capture();
  assert.match(await exportSrt(f),/\[Sample\]/);
  await f.changeKey(true);
  await f.node("switch-draft").onclick();
  assert.match(await exportSrt(f),/Keep this/);
  await f.changeKey(false);await f.node("switch-draft").onclick();
  assert.match(await exportSrt(f),/\[Sample\]/);
  assert.equal(f.calls.filter(m=>m.type==="recognize").length,1);
});

test("duration changes during review block acceptance and keep the original translation exportable",async()=>{
  const store=localDrafts(timedDraft()),f=fixture({draft:store.draft});await f.tick();
  const first=await exportSrt(f);
  await previewSecond(f);
  const send=f.node("send").onclick({isTrusted:true});await f.tick();
  f.finish({ok:true,segments:[{start:0,end:3,text:"Proposed"}]});await send;
  f.player.duration+=2;f.player.dispatchEvent(new Event("durationchange"));
  click(f,"Use new captions for clip 2");
  assert.match(form(f).error.textContent,/video changed/);
  assert.equal(f.draftCalls.length,1);
  click(f,"Keep original captions for clip 2");
  assert.match(f.node("status").textContent,/Original captions kept/);
  assert.equal(await exportSrt(f),first);
});

test("keyboard and button nudges adjust tenths, and applying a pending edit never crosses draft slots",async()=>{
  const store=localDrafts(),f=fixture({keyAvailable:false,draft:store.draft});await f.capture();
  click(f,"Edit timing for caption 1");
  assert.equal(f.node("elapsed").textContent,"0:18.000");
  const fields=form(f);
  click(f,"Move start of caption 1 0.1 seconds later");
  assert.equal(fields.start.value,"0:12.100");
  fields.end.onkeydown({key:"ArrowDown",preventDefault(){}});
  assert.equal(fields.end.value,"0:13.900");
  fields.end.onkeydown({key:"ArrowUp",preventDefault(){}});
  assert.equal(fields.end.value,"0:14.000");
  await f.notifyKey(true);
  assert.equal(f.node("switch-draft").disabled,true);
  click(f,"Apply timing");await f.tick();
  assert.equal(store.data.offline.cues[0].start,12.1);
  assert.equal(store.data.live,null);
  assert.equal(f.node("elapsed").textContent,"0:18");
  assert.equal(f.node("capture").disabled,true);
  await f.node("switch-draft").onclick();
  assert.equal(f.node("capture").disabled,false);
  assert.equal(f.rows().length,0);assert.equal(f.calls.length,0);
});

test("a fractional two-second clip at the end of a video can be retried without extending its boundaries",async()=>{
  const range={start:2.1,end:4.1};
  const store=localDrafts({ranges:[range],cues:[{...range,text:"My edit"}]});
  const f=fixture({duration:4.1,draft:store.draft});await f.tick();
  click(f,"Retranslate clip 1");
  const retry=click(f,"Capture clip 1 again");await f.tick();
  assert.equal(f.player.currentTime,2.1);assert.equal(f.player.paused,false);
  f.player.currentTime=4.1;f.setElapsed(2000);f.player.ended=true;f.player.pause();await retry;
  assert.equal(f.node("review").hidden,false);
  assert.equal(f.node("clip-info").textContent,"Replace 0:02.100 – 0:04.100");
  assert.match(f.node("send").attributes["aria-describedby"],/replace-note/);
  assert.match(f.node("preview-title").attributes["aria-describedby"],/replace-note/);
  f.node("discard").onclick();
  assert.match(await exportSrt(f),/00:00:02,100 --> 00:00:04,100\nMy edit/);
});
test("starting a timing edit pauses cue replay without changing unrelated video playback",async()=>{
  const f=fixture({keyAvailable:false});await f.capture();
  await click(f,"Replay cue 1 from 0:12.000");
  f.player.currentTime=13.245;
  click(f,"Edit timing for caption 1");
  assert.equal(f.player.paused,true);assert.equal(f.frames.size,0);
  click(f,"Use playhead for end of caption 1");
  assert.equal(form(f).end.value,"0:13.245");
  click(f,"Cancel");
  await f.player.play();
  click(f,"Edit timing for caption 2");
  assert.equal(f.player.paused,false);
  click(f,"Cancel");
});

test("empty or label-only offline lines restore the current wording with an inline accessible explanation",async()=>{
  const f=fixture({keyAvailable:false});await f.capture();
  const row=f.rows()[1],input=row.children[1];
  const warning=row.children.find(e=>e.className==="cue-warning");
  assert.equal(warning.attributes.role,"alert");
  input.value="[Sample] ";input.onchange();
  assert.equal(input.value,"[Sample] Second caption");
  assert.match(warning.textContent,/Timing → Remove/);
  input.oninput();assert.equal(warning.textContent,"");
  input.value="New";input.onchange();
  assert.equal(input.value,"[Sample] New");
  assert.equal(f.tracks[0].cues[1].text,input.value);
});

test("a draft conflict preserves continued edits without offering or queueing impossible retries",async()=>{
  const f=fixture({draft:m=>m.type==="draft-load"?{ok:true,supported:true,draft:timedDraft(),revision:"first"}:
    {ok:false,code:"draft-conflict",error:"Saved captions changed in another tab. Export this draft, then reload."}});
  await f.tick();
  const first=f.rows()[0].children[1],second=f.rows()[1].children[1];
  first.value="Initial correction";first.onchange();
  second.value="Queued correction";second.onchange();await f.tick();
  assert.equal(f.node("retry-save").hidden,true);
  assert.equal(f.node("storage-status").dataset.unsaved,"true");
  assert.match(f.node("storage-status").textContent,/changed in another tab/);
  assert.doesNotMatch(f.node("storage-status").textContent,/Retry local save/);
  click(f,"Edit timing for caption 2");form(f).end.value="15";click(f,"Apply timing");await f.tick();
  f.node("retry-save").onclick();await f.tick();
  assert.equal(f.draftCalls.filter(m=>m.type==="draft-save").length,1);
  assert.match(await exportSrt(f),/Initial correction[\s\S]*00:00:15,000\nQueued correction/);
});

test("a stale delete cannot hide unsaved export or offer retries against the newer draft",async()=>{
  const f=fixture({draft:m=>{
    if(m.type==="draft-load")return {ok:true,supported:true,draft:timedDraft(),revision:"first"};
    if(m.type==="draft-save")return {ok:false,error:"Temporary storage failure"};
    return {ok:false,code:"draft-conflict",error:"Saved captions changed in another tab."};
  }});
  await f.tick();
  const q=f.node,input=f.rows()[0].children[1];
  input.value="Keep my local edit";input.onchange();await f.tick();
  assert.equal(q("retry-save").hidden,false);assert.equal(q("export-unsaved").hidden,false);
  await q("clear").onclick();await q("clear").onclick();
  assert.match(q("storage-status").textContent,/Could not delete.*another tab/);
  assert.equal(q("storage-status").dataset.unsaved,"true");
  assert.equal(q("retry-save").hidden,true);assert.equal(q("export-unsaved").hidden,false);
  input.value="Further local changes";input.onchange();await f.tick();
  assert.equal(f.draftCalls.filter(m=>m.type==="draft-save").length,1);
  q("export-unsaved").onclick();
  assert.match(await f.downloads.at(-1).blob.text(),/Further local changes/);
  assert.equal(f.calls.length,0);
});

test("the first edit after a rejected delete of a previously clean draft is marked unsaved",async()=>{
  const f=fixture({draft:m=>m.type==="draft-load"?{ok:true,supported:true,draft:timedDraft(),revision:"first"}:
    {ok:false,code:"draft-conflict",error:"Saved captions changed in another tab. Export before leaving."}});
  await f.tick();
  const q=f.node;
  await q("clear").onclick();await q("clear").onclick();
  assert.equal(q("export-unsaved").hidden,true);
  const input=f.rows()[0].children[1];
  input.value="My correction";input.onchange();await f.tick();
  assert.equal(q("export-unsaved").hidden,false);assert.equal(q("retry-save").hidden,true);
  assert.match(q("storage-status").textContent,/Not saved.*another tab/);
  assert.equal(f.draftCalls.filter(m=>m.type==="draft-save").length,0);
  assert.match(await exportSrt(f),/My correction/);
});
test("a full Chrome storage area offers a clear recovery message, complete export and local retry",async()=>{
  const store=localDrafts(timedDraft());
  let full=true;
  const f=fixture({draft:m=>m.type==="draft-save"&&full?
    {ok:false,error:"Resource::kQuotaBytes quota exceeded"}:store.draft(m)});
  await f.tick();
  const q=f.node,input=f.rows()[0].children[1];
  const text="Signed 🤟🏽 ".repeat(140)+"END";
  input.value=text;input.onchange();await f.tick();
  assert.match(q("storage-status").textContent,/storage is full.*Export.*retry/i);
  assert.doesNotMatch(q("storage-status").textContent,/kQuota|Resource/);
  assert.equal(q("retry-save").hidden,false);assert.equal(q("export-unsaved").hidden,false);
  q("export-unsaved").onclick();
  assert((await f.downloads.at(-1).blob.text()).includes(text));
  assert.deepEqual(store.data.live,timedDraft());
  full=false;await q("retry-save").onclick();
  assert.equal(store.data.live.cues[0].text,text);
  assert.equal(q("retry-save").hidden,true);assert.equal(q("export-unsaved").hidden,true);
  assert.equal(f.calls.length,0);
});
test("an oversized overall draft exports intact and a smaller next edit can save normally",async()=>{
  const store=localDrafts(timedDraft());
  let tooLarge=true;
  const f=fixture({draft:m=>m.type==="draft-save"&&tooLarge?
    {ok:false,code:"draft-limit",error:"Saved captions are too large. Export the full SRT before leaving."}:store.draft(m)});
  await f.tick();
  const input=f.rows()[0].children[1];
  const long="x".repeat(12000)+"THE END";
  input.value=long;input.onchange();await f.tick();
  assert.equal(f.node("retry-save").hidden,true);
  assert.match(f.node("storage-status").textContent,/Export the full SRT/);
  assert((await exportSrt(f)).includes(long));
  const recovery=f.node("export-unsaved");
  assert.equal(recovery.hidden,false);
  recovery.onclick();
  assert.equal(f.downloads.at(-1).name,"signside-draft.srt");
  assert((await f.downloads.at(-1).blob.text()).includes(long));
  tooLarge=false;input.value="Updated";input.onchange();await f.tick();
  assert.equal(store.data.live.cues[0].text,"Updated");
  assert.equal(recovery.hidden,true);
  assert.equal(f.node("storage-status").dataset.unsaved,"false");
  assert.match(f.node("storage-status").textContent,/saved locally/);
});

test("captions follow playback without moving focus and Find caption chooses the nearest line in a gap",async()=>{
  const store=localDrafts(timedDraft()),f=fixture({draft:store.draft});await f.tick();
  const [first,second,last]=f.rows(),q=f.node;
  assert.equal(second.children[1].attributes["aria-current"],"time");
  q("find-caption").onclick();
  assert.equal(f.focused(),second.children[1]);
  f.player.currentTime=13;f.player.dispatchEvent(new Event("timeupdate"));
  assert.equal(second.children[1].attributes["aria-current"],undefined);
  assert.equal(second.dataset.current,"false");
  assert.equal(f.focused(),second.children[1]);
  f.player.currentTime=23;f.player.dispatchEvent(new Event("timeupdate"));
  q("find-caption").onclick();
  assert.equal(f.focused(),last.children[1]);
  assert.equal(f.player.currentTime,23);
  f.player.currentTime=.5;f.player.dispatchEvent(new Event("timeupdate"));
  assert.equal(first.dataset.current,"true");
  assert.equal(f.focused(),last.children[1]);
  click(f,"Edit timing for caption 1");
  assert.equal(q("find-caption").disabled,true);
  q("find-caption").onclick();
  assert.equal(f.focused(),form(f).start);
  click(f,"Cancel");
  assert.equal(q("find-caption").disabled,false);
  assert.equal(f.calls.length,0);
  assert.equal(f.draftCalls.length,1);
});

test("Ctrl or Command Enter saves and replays the edited caption, respecting composition and empty text",async()=>{
  for(const modifier of ["ctrlKey","metaKey"]){
    const store=localDrafts(timedDraft()),f=fixture({draft:store.draft});await f.tick();
    const input=f.rows()[1].children[1];
    let prevented=0,stopped=0;
    const event={key:"Enter",[modifier]:true,preventDefault(){prevented++;},stopPropagation(){stopped++;}};
    input.value="🎬 A more accurate translation";
    input.onkeydown({...event,isComposing:true});input.onkeydown({...event,[modifier]:false});
    assert.equal(prevented,0);assert.equal(f.player.paused,true);
    await input.onkeydown(event);await f.tick();
    assert.equal(prevented,1);assert.equal(stopped,1);
    assert.equal(store.data.live.cues[1].text,input.value);
    assert.equal(f.player.currentTime,10);assert.equal(f.player.paused,false);
    f.player.pause();input.value=" ";await input.onkeydown(event);
    assert.equal(f.player.paused,true);
    assert.equal(input.value,store.data.live.cues[1].text);
    assert.equal(f.draftCalls.filter(m=>m.type==="draft-save").length,1);
    assert.equal(f.calls.length,0);
  }
});

test("undo and redo round-trip wording, addition, timing and removal including the saved SRT",async()=>{
  const store=localDrafts(timedDraft()),f=fixture({draft:store.draft}),q=f.node;await f.tick();
  const versions=[await exportSrt(f)];
  assert.equal(q("undo").disabled,true);assert.equal(q("redo").disabled,true);
  const input=f.rows()[0].children[1];
  input.value="Edited "+("phrase ".repeat(100))+"🌻";input.onchange();
  versions.push(await exportSrt(f));
  click(f,"Add caption to clip 2");
  assert.equal(q("undo").disabled,true);
  q("undo").onclick();form(f).text.value="New words";click(f,"Add caption");
  versions.push(await exportSrt(f));
  click(f,"Edit timing for caption 3");form(f).end.value="19.75";click(f,"Apply timing");
  versions.push(await exportSrt(f));
  click(f,"Edit timing for caption 3");click(f,"Remove caption 3");click(f,"Confirm removal of caption 3");
  versions.push(await exportSrt(f));
  assert.match(q("undo").title,/removal in clip 2/);
  for(let i=3;i>=0;i--){
    q("undo").onclick();assert.equal(await exportSrt(f),versions[i]);
  }
  assert.equal(q("undo").disabled,true);assert.equal(q("redo").disabled,false);
  assert.equal(f.focused(),f.rows()[0].children[1]);
  await f.tick();assert.deepEqual(store.data.live,timedDraft());
  for(let i=1;i<=4;i++){
    q("redo").onclick();assert.equal(await exportSrt(f),versions[i]);
  }
  assert.equal(q("redo").disabled,true);
  await f.tick();
  const reopen=fixture({draft:store.draft});await reopen.tick();
  assert.equal(await exportSrt(reopen),versions[4]);assert.equal(reopen.node("undo").disabled,true);
  assert.equal(f.calls.length,0);
});

test("undoing an accepted replacement is local and preserves a later capture",async()=>{
  const store=localDrafts(timedDraft()),f=fixture({draft:store.draft}),q=f.node;await f.tick();
  const input=f.rows()[1].children[1];
  input.value="Creator's choice";input.onchange();await f.tick();
  await previewSecond(f);
  const work=q("send").onclick({isTrusted:true});await f.tick();
  f.finish({ok:true,segments:[{start:1,end:3,text:"New phrase"},{start:4,end:6,text:"Second"}]});await work;
  assert.equal(q("undo").disabled,true);
  click(f,"Use new captions for clip 2");await f.tick();
  f.player.currentTime=30;await f.capture();
  const last=q("send").onclick({isTrusted:true});await f.tick();
  f.finish({ok:true,segments:[{start:0,end:6,text:"Another clip"}]});await last;
  const latest=await exportSrt(f);
  assert.match(q("undo").title,/replacement in clip 2/);
  q("undo").onclick();await f.tick();
  assert.deepEqual(store.data.live.cues.map(c=>c.text),["Earlier edit","Creator's choice","Later edit","Another clip"]);
  assert.equal(store.data.live.ranges.length,4);
  q("redo").onclick();await f.tick();
  assert.equal(await exportSrt(f),latest);
  assert.equal(f.calls.filter(c=>c.type==="recognize").length,2);
  assert.equal(f.stopped(),2);
});

test("no-op edits keep redo, a changed edit branches history, and changing draft clears both stacks",async()=>{
  const store=localDrafts(timedDraft()),f=fixture({keyAvailable:false,draft:store.draft}),q=f.node;await f.tick();
  await q("switch-draft").onclick();await f.capture();
  const first=await exportSrt(f);
  click(f,"Add caption to clip 1");form(f).text.value="Another phrase";click(f,"Shorten & add");
  q("undo").onclick();await f.tick();
  assert.equal(await exportSrt(f),first);assert.equal(q("redo").disabled,false);
  const writes=f.draftCalls.length;
  click(f,"Edit timing for caption 1");click(f,"Apply timing");
  f.rows()[0].children[1].onchange();await f.tick();
  assert.equal(q("redo").disabled,false);assert.equal(f.draftCalls.length,writes);
  const next=f.rows()[0].children[1];
  next.value="A new branch";next.onchange();await f.tick();
  assert.equal(q("redo").disabled,true);assert.equal(q("undo").disabled,false);
  await f.changeKey(true);
  assert.equal(q("undo").disabled,true);assert.equal(q("redo").disabled,true);
  q("undo").onclick();q("redo").onclick();await f.tick();
  assert.deepEqual(store.data.live,timedDraft());
  assert.equal(store.data.offline.cues[0].text,"[Sample] A new branch");
  assert.equal(f.calls.length,0);
});

test("undo keeps its history entry when the player rejects a cue and drops it when the source changes",async()=>{
  const store=localDrafts(timedDraft()),f=fixture({draft:store.draft});await f.tick();
  const q=f.node,track=f.tracks[0],add=track.addCue;
  const input=f.rows()[0].children[1];
  input.value="Save this";input.onchange();await f.tick();
  track.addCue=()=>{throw Error("player failed");};
  q("undo").onclick();await f.tick();
  assert.match(q("status").textContent,/previous text was kept/);
  assert.match(await exportSrt(f),/Save this/);
  assert.equal(q("undo").disabled,false);assert.equal(q("redo").disabled,true);
  track.addCue=add;q("undo").onclick();await f.tick();
  assert.deepEqual(store.data.live,timedDraft());assert.equal(q("redo").disabled,false);
  f.player.currentSrc="https://site.test/b.mp4";f.player.dispatchEvent(new Event("emptied"));
  q("redo").onclick();await f.tick();
  assert.equal(q("redo").disabled,true);
  assert.deepEqual(store.data.live,timedDraft());
});

async function finishClip(f,result={ok:true,segments:[]}){
  await f.capture();
  const sending=f.node("send").onclick({isTrusted:true});await f.tick();
  f.finish(result);await sending;
}
test("an empty translation offers local writing with the captured bounds and no draft until Apply",async()=>{
  const store=localDrafts(),f=fixture({draft:store.draft}),q=f.node;
  await finishClip(f);
  assert.equal(q("missed-clip").hidden,false);assert.equal(q("draft-panel").hidden,false);
  assert.equal(q("empty-draft").hidden,true);assert.equal(q("write-missing").disabled,false);
  assert.equal(q("missed-time").textContent,"No captions for 0:12.000 – 0:18.000");
  assert.equal(q("preview").src,undefined);assert.equal(q("send").disabled,true);
  assert.equal(q("segments").children.length,0);assert.equal(f.tracks.length,0);
  assert.equal(store.data.live,null);
  q("write-missing").onclick();
  let fields=form(f);
  assert.equal(fields.start.value,"0:12.000");assert.equal(fields.end.value,"0:18.000");
  assert.equal(f.focused(),fields.text);assert.equal(q("capture").disabled,true);
  assert.equal(q("missed-offer").hidden,true);
  click(f,"Add caption");assert.match(fields.error.textContent,/Enter caption text/);
  fields.text.value="Do not save this";click(f,"Cancel");
  assert.equal(q("missed-offer").hidden,false);assert.equal(store.data.live,null);
  assert.equal(f.focused(),q("write-missing"));
  q("write-missing").onclick();fields=form(f);
  fields.text.value="A local caption";fields.start.value="11";
  click(f,"Add caption");assert.match(fields.error.textContent,/within this clip/);
  fields.start.value="13.2";fields.end.value="15";
  click(f,"Add caption");await f.tick();
  assert.equal(q("manual-form").children.length,0);
  assert.equal(q("missed-clip").hidden,true);assert.equal(f.focused(),f.rows()[0].children[1]);
  assert.equal(f.tracks.length,1);assert.equal(q("segments").children.length,1);
  assert.deepEqual(store.data.live,{ranges:[{start:12,end:18}],cues:[{start:13.2,end:15,text:"A local caption"}]});
  assert.equal(store.data.offline,null);
  assert.match(await exportSrt(f),/00:00:13,200 --> 00:00:15,000\nA local caption/);
  f.player.currentTime=16;
  click(f,"Add caption to clip 1");fields=form(f);
  assert.equal(fields.start.value,"0:15.000");fields.text.value="Last phrase";click(f,"Add caption");await f.tick();
  assert.equal(f.calls.filter(m=>m.type==="recognize").length,1);
  assert.equal(f.stopped(),1);assert.equal(store.data.live.cues.length,2);
  const reopened=fixture({draft:store.draft});await reopened.tick();
  assert.equal(await exportSrt(reopened),await exportSrt(f));
});

test("a manual caption survives closing the panel or forgetting the key without becoming a sample",async()=>{
  const store=localDrafts(),f=fixture({draft:store.draft}),q=f.node;
  await finishClip(f,{ok:true,segments:[{start:5,end:3,text:"Wrong times"},{start:2,end:3,text:" "}]});
  q("write-missing").onclick();
  const fields=form(f);
  fields.text.value="Keep the full thought";
  f.toggle();await f.changeKey(false);f.toggle();await f.tick();
  assert.equal(q("switch-draft").disabled,true);assert.equal(q("missed-clip").hidden,false);
  assert.equal(form(f).text.value,fields.text.value);
  click(f,"Add caption");await f.tick();
  assert.equal(store.data.live.cues[0].text,fields.text.value);
  assert.equal(store.data.offline,null);
  assert.equal(q("capture").disabled,true);
  await q("switch-draft").onclick();
  assert.equal(q("capture").disabled,false);
  assert.equal(q("missed-clip").hidden,true);
  assert.equal(q("segments").children.length,0);
  assert.equal(f.calls.filter(m=>m.type==="recognize").length,1);
});

test("writing a missing clip preserves existing captions and history on both sides",async()=>{
  const store=localDrafts(timedDraft()),f=fixture({draft:store.draft}),q=f.node;await f.tick();
  const first=f.rows()[0].children[1];
  first.value="Earlier change";first.onchange();await f.tick();
  f.player.currentTime=20;q("custom-duration").value="3";await finishClip(f);
  const srt=await exportSrt(f);
  assert.match(srt,/Earlier change/);assert.equal(f.rows().length,3);
  q("write-missing").onclick();
  form(f).text.value="Inserted clip";click(f,"Add caption");await f.tick();
  assert.deepEqual(store.data.live.cues.map(c=>c.text),["Earlier change","First three seconds","Inserted clip","Later edit"]);
  assert.deepEqual(store.data.live.ranges[2],{start:20,end:23});
  assert.equal(f.focused(),f.rows()[2].children[1]);
  q("undo").onclick();await f.tick();
  assert.deepEqual(store.data.live.cues.map(c=>c.text),["Earlier edit","First three seconds","Inserted clip","Later edit"]);
  assert.equal(f.calls.filter(m=>m.type==="recognize").length,1);
});

test("dismissal, source change, a failed request or a failed replacement cannot create a spurious clip",async()=>{
  const store=localDrafts(),f=fixture({draft:store.draft}),q=f.node;
  await finishClip(f,{ok:false,error:"No credits"});
  assert.equal(q("missed-clip").hidden,true);
  await finishClip(f);q("dismiss-missing").onclick();q("write-missing").onclick();
  assert.equal(q("missed-clip").hidden,true);assert.equal(q("manual-form").children.length,0);
  assert.equal(q("capture-panel").hidden,false);assert.equal(store.data.live,null);
  await finishClip(f);q("write-missing").onclick();form(f).text.value="Unavailable";
  f.player.duration=26;f.player.dispatchEvent(new Event("durationchange"));
  click(f,"Add caption");assert.match(form(f).error.textContent,/changed/);
  const oldButton=f.action("Add caption");
  f.player.currentSrc="https://site.test/b.mp4";f.player.dispatchEvent(new Event("emptied"));
  oldButton.onclick();assert.equal(q("manual-form").children.length,0);
  assert.equal(q("missed-clip").hidden,true);assert.equal(store.data.live,null);
  const second=fixture({draft:localDrafts(timedDraft()).draft});await second.tick();
  await previewSecond(second);
  const send=second.node("send").onclick({isTrusted:true});await second.tick();
  second.finish({ok:true,segments:[]});await send;
  assert.equal(second.node("missed-clip").hidden,true);
  assert.equal(second.rows().length,3);
});

test("Play range overlays only the proposal and restores the exact native or overlay draft at its end",async()=>{
  for(const choice of ["native","overlay"]){
    const store=localDrafts(timedDraft()),f=fixture({draft:store.draft,duration:55.123}),q=f.node;await f.tick();
    const original=await exportSrt(f),track=f.tracks[0],cues=track.cues.slice();
    q("caption-display").value=choice;q("caption-display").onchange();
    click(f,"Add caption to clip 2");
    assert.equal(q("total").textContent,"/ 0:55.123");
    assert.equal(q("seek").attributes["aria-valuetext"],"0:12.000 of 0:55.123");
    const fields=form(f);
    fields.text.value="New text <signed> & intact";
    fields.start.value="11";click(f,"Play range");
    assert.match(fields.error.textContent,/overlaps/);assert.equal(f.player.paused,true);
    fields.start.value="14";fields.end.value="17.75";
    await click(f,"Play range");
    const overlay=f.appended[1];
    assert.equal(overlay.shadow.children[0].textContent,fields.text.value);
    assert.equal(overlay.style.display,"block");assert.equal(track.mode,"hidden");
    assert.equal(f.player.currentTime,14);assert.equal(f.player.paused,false);
    assert(f.action("Stop range"));assert.equal(f.frames.size,1);
    f.player.currentTime=17.9;f.frame();
    assert.equal(f.player.paused,true);assert(f.player.currentTime<17.75);
    assert.equal(overlay.style.display,"none");assert.equal(track.mode,choice==="native"?"showing":"hidden");
    assert(f.action("Play range"));assert.equal(f.frames.size,0);
    assert(cues.every((c,i)=>c===track.cues[i]));
    click(f,"Cancel");
    assert.equal(q("total").textContent,"/ 0:55");
    assert.equal(await exportSrt(f),original);assert.equal(q("undo").disabled,true);
    assert.equal(f.draftCalls.length,1);assert.equal(f.calls.length,0);
  }
});

test("preview stops on user input, timestamp nudges, seeking, cancellation, close and Apply",async()=>{
  for(const stop of ["Stop range","input","Move end of caption 1 0.1 seconds earlier","seek","Cancel","close","Apply timing"]){
    const store=localDrafts(timedDraft()),f=fixture({draft:store.draft}),q=f.node;await f.tick();
    click(f,"Edit timing for caption 1");
    const fields=form(f);fields.end.value="4.75";
    await click(f,"Play range");
    assert.equal(f.player.paused,false);
    if(stop==="seek"){q("seek").value="10";q("seek").oninput();}
    else if(stop==="input")fields.box.oninput();
    else if(stop==="close")f.toggle();
    else click(f,stop);
    await f.tick();
    assert.equal(f.player.paused,true,stop);assert.equal(f.frames.size,0,stop);
    assert.equal(f.tracks[0].mode,"showing",stop);assert.equal(f.appended[1].style.display,"none",stop);
    assert.equal(store.data.live.cues[0].end,stop==="Apply timing"?4.75:6,stop);
    assert.equal(f.draftCalls.length,stop==="Apply timing"?2:1,stop);
    if(stop==="close"){f.toggle();await f.tick();assert.equal(form(f).end.value,"4.75");}
  }
});

test("preview of a first missing phrase needs no installed track and handles playback errors inline",async()=>{
  const store=localDrafts(),f=fixture({draft:store.draft}),q=f.node;
  await finishClip(f);q("write-missing").onclick();
  const fields=form(f);
  await click(f,"Play range");
  assert.equal(f.player.currentTime,12);assert.equal(f.player.paused,false);
  assert.equal(f.tracks.length,0);
  click(f,"Stop range");
  fields.text.value="My first draft";
  await click(f,"Play range");
  assert.equal(f.appended[1].shadow.children[0].textContent,fields.text.value);
  f.player.pause();assert.equal(f.appended[1].style.display,"none");
  f.player.play=async()=>{throw Error("Video unavailable");};
  await click(f,"Play range");assert.match(fields.error.textContent,/Video unavailable/);
  assert(f.action("Play range"));assert.equal(f.frames.size,0);
  assert.equal(f.appended[1].style.display,"none");assert.equal(f.tracks.length,0);
  assert.equal(store.data.live,null);
  assert.equal(f.calls.filter(m=>m.type==="recognize").length,1);
  click(f,"Cancel");
});

test("splitting 603 characters previews both pieces, persists exact bounds and undoes in one step",async()=>{
  const text="word ".repeat(120)+"END";
  const draft=timedDraft();draft.cues[1]={start:10.00037,end:19.99894,text};
  const store=localDrafts(draft),f=fixture({draft:store.draft}),q=f.node;await f.tick();
  const original=await exportSrt(f);
  f.rows()[1].children[1].selectionStart=500;f.player.currentTime=18.2;
  click(f,"Split caption 2");
  const {start,box,error}=form(f);
  const [left,right]=f.elements().filter(e=>e.tagName==="TEXTAREA"&&!e.id);
  assert.equal(start.value,"0:18.200");
  assert.equal(left.value.length,499);assert.equal(left.value+" "+right.value,text);
  start.value="20";click(f,"Apply split");assert.match(error.textContent,/Choose a split time/);
  assert.equal(q("export").disabled,true);assert.equal(q("undo").disabled,true);
  start.value="0:17.020";const keep=right.value;
  right.value="";click(f,"Apply split");assert.match(error.textContent,/both captions/);
  right.value=keep;box.oninput();
  await click(f,"Play range");assert.equal(f.player.currentTime,10.00037);
  const overlay=f.appended[1].shadow.children[0];assert.equal(overlay.textContent,left.value);
  f.player.currentTime=17.021;f.frame();assert.equal(overlay.textContent,right.value);
  assert.equal(f.draftCalls.length,1);assert.equal(f.tracks[0].cues.length,3);
  click(f,"Apply split");await f.tick();
  assert.equal(f.player.paused,true);assert.equal(f.frames.size,0);
  assert.equal(f.focused(),f.rows()[2].children[1]);
  assert.deepEqual(store.data.live.cues,[draft.cues[0],
    {start:10.00037,end:17.02,text:left.value},{start:17.02,end:19.99894,text:keep},draft.cues[2]]);
  assert.deepEqual(store.data.live.ranges,draft.ranges);
  const result=await exportSrt(f);assert.match(result,/00:00:17,020 --> 00:00:19,999/);
  q("undo").onclick();await f.tick();
  assert.deepEqual(store.data.live,draft);assert.equal(await exportSrt(f),original);
  q("redo").onclick();await f.tick();
  const reopened=fixture({draft:store.draft});await reopened.tick();
  assert.equal(await exportSrt(reopened),result);assert.equal(f.calls.length,0);
});

test("offline split labels both lines once and preserves adjacent timestamps after cancellation or a keyboard split",async()=>{
  const store=localDrafts(),f=fixture({keyAvailable:false,draft:store.draft});await f.capture();
  const original=await exportSrt(f);
  click(f,"Split caption 2");form(f).text.value="Cancel this";click(f,"Cancel");
  assert.equal(await exportSrt(f),original);
  click(f,"Split caption 2");
  const {start}=form(f);
  f.player.currentTime=14.82;click(f,"Use playhead for split time of caption 2");
  assert.equal(start.value,"0:14.820");
  click(f,"Move split time of caption 2 0.1 seconds later");
  assert.equal(start.value,"0:14.920");
  const [left,right]=f.elements().filter(e=>e.tagName==="TEXTAREA"&&!e.id);
  assert.equal(left.value,"Second");assert.equal(right.value,"caption");
  left.value="👋";right.value="[Sample] Next topic";
  start.onkeydown({key:"Enter",preventDefault(){}});await f.tick();
  assert.deepEqual(store.data.offline.cues.slice(1,3),[
    {start:14,end:14.92,text:"[Sample] 👋"},{start:14.92,end:16,text:"[Sample] Next topic"}
  ]);
  assert.equal((await exportSrt(f)).match(/\[Sample\]/g).length,4);
  assert.equal(f.calls.length,0);
});

test("moving the panel avoids covering the signer and preserves a pending edit and video position",async()=>{
  const f=fixture({keyAvailable:false});await f.capture();
  const host=f.appended[0],move=f.node("move-panel");
  click(f,"Edit timing for caption 1");
  form(f).end.value="13.246";
  const position=f.player.currentTime;
  move.onclick();
  assert.equal(host.style.left,"16px");assert.equal(host.style.right,"auto");
  assert.equal(move.attributes["aria-label"],"Move panel right");
  assert.equal(f.player.currentTime,position);assert.equal(form(f).end.value,"13.246");
  f.toggle();f.toggle();await f.tick();
  assert.equal(host.style.left,"16px");assert.equal(form(f).end.value,"13.246");
  move.onclick();assert.equal(host.style.right,"16px");assert.equal(host.style.left,"auto");
  assert.equal(move.attributes["aria-label"],"Move panel left");
  assert.equal(f.calls.length,0);
});

test("cuechange displays a short overlay caption entirely between two timeupdate events",async()=>{
  const draft={ranges:[{start:0,end:5}],cues:[{start:.064,end:.166,text:"A brief sign"}]};
  const store=localDrafts(draft),f=fixture({draft:store.draft});
  f.setOpacity("0");f.player.currentTime=0;await f.tick();
  const track=f.tracks[0];
  assert.equal(track.mode,"hidden");
  f.player.currentTime=.065;track.dispatchEvent(new Event("cuechange"));
  const overlay=f.appended[1];
  assert.equal(overlay.style.display,"block");
  assert.equal(overlay.shadow.children[0].textContent,"A brief sign");
  assert.equal(f.rows()[0].children[1].attributes["aria-current"],"time");
  f.player.currentTime=.167;track.dispatchEvent(new Event("cuechange"));
  assert.equal(overlay.style.display,"none");
  assert.equal(f.rows()[0].children[1].attributes["aria-current"],undefined);
  assert.equal(f.draftCalls.length,1);assert.equal(f.calls.length,0);
  f.player.dispatchEvent(new Event("emptied"));
  f.player.currentTime=.065;track.dispatchEvent(new Event("cuechange"));
  assert.equal(overlay.removed,true);assert.equal(f.appended.length,2);
});

test("typing pauses save full text without touching the selection and undo the whole edit once",async t=>{
  t.mock.timers.enable({apis:["setTimeout"]});
  const store=localDrafts(),f=fixture({keyAvailable:false,draft:store.draft});await f.capture();
  const original=structuredClone(store.data.offline),input=f.rows()[0].children[1];
  input.value="A";input.oninput();t.mock.timers.tick(350);
  input.value="A new ";input.selectionStart=3;input.selectionEnd=6;input.oninput();
  t.mock.timers.tick(499);await f.tick();
  assert.deepEqual(store.data.offline,original);
  t.mock.timers.tick(1);await f.tick();
  assert.equal(store.data.offline.cues[0].text,"[Sample] A new");
  assert.equal(input.value,"A new ");assert.equal(input.selectionStart,3);assert.equal(input.selectionEnd,6);
  const long="A new "+"🌻".repeat(340)+" last word";
  input.value=long;input.oninput();t.mock.timers.tick(500);await f.tick();
  assert.equal(f.tracks[0].cues[0].text,"[Sample] "+long);
  input.onchange();input.onblur();await f.tick();
  assert.equal(input.value,"[Sample] "+long);
  assert.equal(f.draftCalls.filter(m=>m.type==="draft-save").length,3);
  f.node("undo").onclick();await f.tick();
  assert.deepEqual(store.data.offline,original);assert.equal(f.node("undo").disabled,true);
  f.node("redo").onclick();await f.tick();
  assert.equal(store.data.offline.cues[0].text,"[Sample] "+long);
  assert.equal(f.calls.length,0);
});

test("viewport changes keep a focused timing or wording field in view without committing the form",async()=>{
  const store=localDrafts(timedDraft()),f=fixture({draft:store.draft});
  await f.tick();
  const root=f.appended[0].shadow;
  const seen=[];
  function resize(field){
    root.activeElement=field;
    if(field)field.scrollIntoView=options=>seen.push([field,options.block]);
    f.window.dispatchEvent(new Event("resize"));
  }
  const wording=f.rows()[0].children[1];
  resize(wording);resize(null);
  click(f,"Edit timing for caption 2");
  const end=form(f).end;
  end.value="15.123";resize(end);
  assert.deepEqual(seen,[[wording,"nearest"],[end,"nearest"]]);
  assert.equal(form(f).end.value,"15.123");
  assert.equal(f.draftCalls.filter(m=>m.type==="draft-save").length,0);
  assert.deepEqual(store.data.live,timedDraft());
});
test("cancelled wording and incomplete composition never leave provisional content in a saved draft",async t=>{
  t.mock.timers.enable({apis:["setTimeout"]});
  const store=localDrafts(timedDraft()),f=fixture({draft:store.draft});await f.tick();
  const input=f.rows()[0].children[1];
  input.value="Provisional";input.oninput();t.mock.timers.tick(500);await f.tick();
  assert.equal(store.data.live.cues[0].text,"Provisional");
  input.value="Earlier edit";input.oninput();input.onblur();await f.tick();
  assert.deepEqual(store.data.live,timedDraft());assert.equal(f.node("undo").disabled,true);
  input.dispatchEvent(new Event("compositionstart"));input.value="組";input.oninput({isComposing:true});
  t.mock.timers.tick(1200);await f.tick();
  assert.deepEqual(store.data.live,timedDraft());
  input.value="組み立てる";input.dispatchEvent(new Event("compositionend"));t.mock.timers.tick(500);await f.tick();
  assert.equal(store.data.live.cues[0].text,"組み立てる");
  input.value=" ";input.oninput();t.mock.timers.tick(1000);await f.tick();
  assert.equal(input.value," ");assert.equal(store.data.live.cues[0].text,"組み立てる");
  input.onblur();assert.equal(input.value,"組み立てる");
});

test("a final composing input followed only by compositionend survives immediate reload without blur",async t=>{
  t.mock.timers.enable({apis:["setTimeout"]});
  const store=localDrafts(),f=fixture({keyAvailable:false,draft:store.draft});
  await f.capture();
  const input=f.rows()[1].children[1];
  input.dispatchEvent(new Event("compositionstart"));
  input.value="とうき";input.oninput({isComposing:true});
  t.mock.timers.tick(750);await f.tick();
  assert.equal(store.data.offline.cues[1].text,"[Sample] Second caption");
  input.value="東京で🤟🏻";input.oninput({isComposing:true});
  input.dispatchEvent(new Event("compositionend"));
  f.window.dispatchEvent(new Event("pagehide"));await f.tick();
  const restored=fixture({keyAvailable:false,draft:store.draft});await restored.tick();
  assert.equal(restored.rows()[1].children[1].value,"[Sample] 東京で🤟🏻");
  assert.equal(f.draftCalls.filter(m=>m.type==="draft-save").length,2);
  assert.equal(f.calls.length,0);
});
test("pagehide hands the worker the latest wording when an earlier save is still in flight",async()=>{
  let release;
  const first=new Promise(resolve=>{release=resolve;});
  const f=fixture({draft:m=>m.type==="draft-load"?{ok:true,supported:true,draft:timedDraft(),revision:"base"}:
    m.afterWrite?{ok:true,supported:true,revision:"last"}:first});
  await f.tick();
  const saves=()=>f.draftCalls.filter(m=>m.type==="draft-save");
  const [a,b,c]=f.rows().map(row=>row.children[1]);
  a.value="First change";a.onchange();
  b.value="Second change";b.onchange();
  c.value="Still typing 🤟🏼";c.oninput();
  assert.equal(saves().length,1);
  f.window.dispatchEvent(new Event("pagehide"));
  const writes=saves();
  assert.equal(writes.length,2);
  assert.ok(writes[0].writeId>0);
  assert.equal(writes[1].afterWrite,writes[0].writeId);
  assert.equal(writes[1].revision,"base");
  assert.deepEqual(Array.from(writes[1].draft.cues,c=>c.text),["First change","Second change","Still typing 🤟🏼"]);
  release({ok:true,supported:true,revision:"first"});await f.tick();
  assert.equal(saves().length,2);
});
test("close, a hidden tab and pagehide flush pending wording while source replacement discards stale input",async t=>{
  t.mock.timers.enable({apis:["setTimeout"]});
  for(const event of ["close","visibilitychange","pagehide","emptied"]){
    const store=localDrafts(timedDraft()),f=fixture({draft:store.draft});await f.tick();
    const input=f.rows()[0].children[1];
    input.value="Last correction";input.oninput();
    if(event==="close")f.toggle();
    if(event==="visibilitychange"){f.document.hidden=true;f.document.dispatchEvent(new Event(event));}
    if(event==="pagehide")f.window.dispatchEvent(new Event(event));
    if(event==="emptied"){f.player.currentSrc="https://site.test/b.mp4";f.player.dispatchEvent(new Event(event));}
    await f.tick();
    assert.equal(store.data.live.cues[0].text,event==="emptied"?"Earlier edit":"Last correction",event);
    t.mock.timers.tick(2000);await f.tick();
    assert.equal(f.draftCalls.filter(m=>m.type==="draft-save").length,event==="emptied"?0:1,event);
    assert.equal(f.calls.length,0);
  }
});

test("only wording is autosaved, closing a timing or split form never approves it",async t=>{
  t.mock.timers.enable({apis:["setTimeout"]});
  const store=localDrafts(timedDraft()),f=fixture({draft:store.draft});await f.tick();
  for(const action of ["Edit timing for caption 2","Split caption 2","Add caption to clip 2"]){
    click(f,action);
    const fields=form(f);
    fields.start.value="11.25";
    if(fields.text)fields.text.value="Unapproved";
    fields.box.oninput();f.toggle();t.mock.timers.tick(1500);f.toggle();await f.tick();
    assert.equal(form(f).start.value,"11.25");click(f,"Cancel");
  }
  assert.deepEqual(store.data.live,timedDraft());
  assert.equal(f.draftCalls.length,1);assert.equal(f.calls.length,0);
});

test("adding a sample label preserves the user's chosen word break and cursor direction",async()=>{
  const f=fixture({keyAvailable:false});await f.capture();
  const input=f.rows()[0].children[1];
  input.value="  Hello everyone and welcome to this morning’s signing workshop.  ";
  input.selectionStart=7;input.selectionEnd=16;input.selectionDirection="forward";
  input.setSelectionRange=function(start,end,direction){
    this.selectionStart=start;this.selectionEnd=end;this.selectionDirection=direction;
  };
  input.oninput();input.onchange();
  assert.equal(input.value.slice(0,input.selectionStart),"[Sample] Hello");
  assert.equal(input.value.slice(input.selectionStart,input.selectionEnd)," everyone");
  assert.equal(input.selectionDirection,"forward");
  click(f,"Split caption 1");
  assert.equal(form(f).text.value,"Hello");
  click(f,"Cancel");
  assert.match(await exportSrt(f),/Hello everyone and welcome/);
});

test("saving wording on blur leaves the action banner stable for the next click",async()=>{
  const store=localDrafts(),f=fixture({keyAvailable:false,draft:store.draft});await f.capture();
  const banner=f.node("status"),input=f.rows()[0].children[1];
  const expected=[banner.dataset.tone,banner.textContent];
  input.value="Here is a new line.";input.oninput();input.onchange();
  assert.deepEqual([banner.dataset.tone,banner.textContent],expected);
  click(f,"Split caption 1");await f.tick();
  assert.match(f.node("storage-status").textContent,/saved locally/);
  assert.equal(store.data.offline.cues[0].text,"[Sample] Here is a new line.");
  assert.equal(form(f).box.attributes["aria-label"],"Split caption 1");
});

test("only overflowing fields offer expansion and their count respects emoji and excludes sample labels",async()=>{
  const store=localDrafts(),f=fixture({keyAvailable:false,draft:store.draft});await f.capture();
  const input=f.rows()[0].children[1];
  const content="a".repeat(600)+"🧑🏽‍🦻e\u0301!";
  input.value=content;input.onchange();await f.tick();
  const before=await exportSrt(f),calls=f.draftCalls.length;
  const measure=(visible,full)=>{
    input.clientHeight=visible;input.offsetHeight=visible+2;input.scrollHeight=full;f.mutate([{target:input}]);
  };
  measure(450,450);
  assert.equal(f.action("Expand text for caption 1"),undefined);
  measure(200,450);
  const expand=f.action("Expand text for caption 1");
  assert.equal(expand.attributes["aria-expanded"],"false");
  assert.equal(expand.attributes["aria-controls"],input.id);
  assert.ok(f.elements().some(e=>e.textContent==="603 characters"));
  input.style.height="117px";
  click(f,"Expand text for caption 1");measure(450,450);
  assert.equal(input.style.minHeight,"452px","without field-sizing, include the two borders");
  measure(450,650);assert.equal(input.style.minHeight,"652px","remeasure when wrapping changes");
  measure(380,380);assert.equal(input.style.minHeight,"382px","shorter text can shrink");
  assert.equal(input.dataset.expanded,"true");
  assert.equal(expand.attributes["aria-expanded"],"true");
  click(f,"Collapse text for caption 1");measure(200,450);
  assert.equal(input.style.minHeight,"");
  assert.equal(input.style.height,"117px");
  assert.equal(input.dataset.expanded,"false");
  assert.equal(f.focused(),input);
  assert.equal(f.draftCalls.length,calls);assert.equal(await exportSrt(f),before);
  assert.ok(before.includes("[Sample] "+content));
  measure(180,180);assert.equal(f.elements().find(e=>e.className==="text-size").hidden,true);
});

test("undo follows a retimed or removed caption back to its own position, even after it changes order",async()=>{
  const initial=timedDraft();
  initial.cues.splice(2,0,{start:16,end:17,text:"Another line"});
  const f=fixture({draft:localDrafts(initial).draft}),q=f.node;await f.tick();
  click(f,"Edit timing for caption 2");
  const fields=form(f);fields.start.value="18";fields.end.value="19";
  click(f,"Apply timing");
  assert.equal(f.focused().value,"First three seconds");
  q("undo").onclick();
  assert.equal(f.focused().value,"First three seconds");
  assert.equal(f.focused(),f.rows()[1].children[1]);
  q("redo").onclick();assert.equal(f.focused(),f.rows()[2].children[1]);
  click(f,"Edit timing for caption 2");click(f,"Remove caption 2");
  click(f,"Confirm removal of caption 2");
  assert.equal(f.focused().value,"First three seconds");
  q("undo").onclick();assert.equal(f.focused().value,"Another line");
  q("redo").onclick();assert.equal(f.focused().value,"First three seconds");
  assert.equal(f.player.currentTime,12);assert.equal(f.calls.length,0);
});

test("history retains exactly the latest thirty edits across a panel close and clears on draft deletion",async()=>{
  const store=localDrafts(timedDraft()),f=fixture({draft:store.draft}),q=f.node;await f.tick();
  const input=f.rows()[0].children[1];
  for(let i=1;i<=35;i++){input.value="Change "+i;input.onchange();}
  await f.tick();f.toggle();f.toggle();await f.tick();
  for(let i=0;i<30;i++){assert.equal(q("undo").disabled,false);q("undo").onclick();}
  assert.equal(q("undo").disabled,true);
  assert.equal(f.rows()[0].children[1].value,"Change 5");
  for(let i=0;i<30;i++){assert.equal(q("redo").disabled,false);q("redo").onclick();}
  await f.tick();
  assert.equal(q("redo").disabled,true);
  assert.equal(store.data.live.cues[0].text,"Change 35");
  await q("clear").onclick();await q("clear").onclick();
  assert.equal(q("undo").disabled,true);assert.equal(q("redo").disabled,true);
  assert.equal(store.data.live,null);
});

test("a failed offline save keeps recovery export available without another write or uncommitted changes",async()=>{
  const store=localDrafts(),f=fixture({keyAvailable:false,draft:m=>m.type==="draft-save"?
    {ok:false,error:"No local storage."}:store.draft(m)});
  await f.capture();
  const recovery=f.node("export-unsaved");
  assert.equal(recovery.hidden,false);assert.equal(recovery.disabled,false);
  const calls=f.draftCalls.length;
  click(f,"Edit timing for caption 1");
  form(f).end.value="13";
  assert.equal(recovery.disabled,true);recovery.onclick();assert.equal(f.downloads.length,0);
  click(f,"Cancel");
  recovery.onclick();assert.equal(f.downloads.length,1);
  assert.equal(f.downloads[0].name,"signside-offline.srt");
  assert.equal(await f.downloads[0].blob.text(),await exportSrt(f));
  assert.equal(f.draftCalls.length,calls);assert.equal(f.calls.length,0);
  f.player.dispatchEvent(new Event("emptied"));assert.equal(recovery.hidden,true);
});

const myCaptions=(text="My first line",start=12,end=15,duration=55)=>({
  ranges:[{start:0,end:duration}],cues:[{start,end,text}]
});
const chooseSrt=async(f,text,name="My subtitles.srt")=>{
  f.node("import-srt").onclick();
  const input=f.node("srt-file");
  input.files=[{name,arrayBuffer:async()=>new TextEncoder().encode(text).buffer}];
  await input.onchange();
  assert.equal(input.value,"");
};
const testFile="1\r\n00:00:02,050 --> 00:00:05,675\r\nHello, world! 🤟🏽\r\n第二行\r\n\r\n2\r\n00:00:08,500 --> 00:00:12,000\r\n[cheering]\r\n";
const addedText=testFile.replaceAll("\r\n","\n");
test("handwriting uses the video clock, Add & next advances, and key changes preserve unpublished text",async()=>{
  const store=localDrafts();
  const f=fixture({keyAvailable:false,draft:store.draft}),q=f.node;
  await f.tick();
  assert.equal(q("author-tools").hidden,false);
  assert.equal(q("write-caption").textContent,"Write captions");
  await f.player.play();
  await q("write-caption").onclick();
  assert.equal(f.player.paused,true);
  assert.equal(q("draft-panel").hidden,false);
  assert.equal(q("capture").disabled,true);
  let box=form(f);
  assert.deepEqual([box.start.value,box.end.value],["0:12.000","0:15.000"]);
  assert.equal(f.focused(),box.text);
  box.text.value="Hello 🤟🏽\nMy name is Kim.";
  await f.notifyKey(true);
  assert.equal(form(f).text,box.text);
  assert.equal(q("subtitle").textContent,"My captions");
  click(f,"Add and write next caption");await f.tick();
  assert.deepEqual(store.data.manual,myCaptions(box.text.value));
  box=form(f);
  assert.deepEqual([box.start.value,box.end.value],["0:15.000","0:18.000"]);
  assert.equal(f.player.currentTime,15);
  box.text.value="My second line.";
  await f.notifyKey(false);
  box.text.onkeydown({isComposing:true,key:"Enter",ctrlKey:true});
  assert.equal(form(f).text,box.text);
  box.text.onkeydown({key:"Enter",metaKey:true,preventDefault(){},stopPropagation(){}});
  await f.tick();
  assert.equal(store.data.manual.cues.length,2);
  assert.equal(q("progress-label").textContent,"Captioned 6s of 55s");
  assert.equal(q("jump").hidden,true);
  assert.equal(q("write-caption").textContent,"+ Add caption");
  assert.equal(f.action("Recapture clip 1"),undefined);
  assert.equal(f.action("Retranslate clip 1"),undefined);
  assert.ok(f.tracks[0].cues[0].endTime<15&&f.tracks[0].cues[0].endTime>14.999);
  assert.equal(await exportSrt(f),"1\n00:00:12,000 --> 00:00:15,000\nHello 🤟🏽\nMy name is Kim.\n\n2\n00:00:15,000 --> 00:00:18,000\nMy second line.\n");
  assert.equal(f.downloads[0].name,"signside-captions.srt");
  assert.deepEqual(f.calls,[]);
  assert.equal(store.data.live,null);assert.equal(store.data.offline,null);
});
test("a sub-two-second video can be fully captioned by hand, including its last frame",async()=>{
  const store=localDrafts();
  const f=fixture({keyAvailable:false,draft:store.draft,duration:1.2514}),q=f.node;
  f.player.currentTime=0;await f.tick();
  assert.equal(q("capture").disabled,true);
  await q("write-caption").onclick();
  const a=form(f);
  assert.equal(a.end.value,"0:01.251");
  click(f,"Add caption");
  assert.match(a.error.textContent,/caption text/);
  assert.equal(f.tracks.length,0);
  a.text.value="🤟🏽".repeat(700)+"\nThis should all survive.";
  click(f,"Add and write next caption");await f.tick();
  assert.match(q("status").textContent,/No space/);
  assert.equal(store.data.manual.cues[0].end,1.2514);
  assert.equal(await exportSrt(f),"1\n00:00:00,000 --> 00:00:01,251\n"+a.text.value+"\n");
  assert.equal(f.calls.length,0);
  await q("write-caption").onclick();
  assert.ok(f.action("Shorten & add"));
  click(f,"Cancel");
  assert.equal(store.data.manual.cues.length,1);
});
test("undo and redo include the first written caption and removal of the final line",async()=>{
  const store=localDrafts();
  const f=fixture({keyAvailable:false,draft:store.draft}),q=f.node;
  await f.tick();
  await q("write-caption").onclick();form(f).text.value="My first line";
  click(f,"Add caption");await f.tick();
  assert.deepEqual(store.data.manual,myCaptions());
  for(const remove of [false,true]){
    if(remove){
      click(f,"Edit timing for caption 1");click(f,"Remove caption 1");
      assert.equal(f.rows().length,1);
      click(f,"Confirm removal of caption 1");
    }else q("undo").onclick();
    await f.tick();
    assert.equal(f.rows().length,0);
    assert.equal(q("results").hidden,true);
    assert.equal(q("export").disabled,true);
    assert.equal(q("write-caption").textContent,"Write caption");
    assert.equal(f.focused(),q("write-caption"));
    assert.equal(store.data.manual,null);
    const restore=q(remove?"undo":"redo");
    assert.equal(restore.disabled,false);
    restore.onclick();await f.tick();
    assert.equal(f.rows().length,1);assert.deepEqual(store.data.manual,myCaptions());
  }
  const reopened=fixture({draft:store.draft,keyAvailable:false});
  await reopened.tick();
  assert.equal(reopened.node("subtitle").textContent,"My captions");
  assert.equal(reopened.rows().length,1);
  assert.equal(reopened.node("undo").disabled,true);
});
test("removal save failures are visible and retryable even when no caption remains to export",async()=>{
  const store=localDrafts(null,null,myCaptions());
  let failed=true;
  const f=fixture({draft:m=>m.type==="draft-save"&&failed?{ok:false,error:"quota"}:store.draft(m)}),q=f.node;
  await f.tick();
  click(f,"Edit timing for caption 1");click(f,"Remove caption 1");click(f,"Confirm removal of caption 1");
  await f.tick();
  assert.match(q("storage-status").textContent,/Removal not saved/);
  assert.deepEqual(store.data.manual,myCaptions());
  assert.equal(q("export-unsaved").hidden,true);
  assert.equal(q("retry-save").hidden,false);
  failed=false;
  q("retry-save").onclick();await f.tick();
  assert.equal(q("retry-save").hidden,true);
  assert.equal(store.data.manual,null);
});
test("manual, sample and paid work stay separate through switches and key changes",async()=>{
  const offline=myCaptions("[Sample] Test only");
  const store=localDrafts(timedDraft(),offline,myCaptions());
  const f=fixture({draft:store.draft,keyAvailable:false}),q=f.node;
  await f.tick();
  assert.equal(q("write-caption").textContent,"Open my captions");
  assert.match(await exportSrt(f),/\[Sample\]/);
  await q("write-caption").onclick();
  assert.equal(f.rows().length,1);
  assert.equal(q("subtitle").textContent,"My captions");
  assert.equal(f.rows()[0].children[1].value,"My first line");
  const line=f.rows()[0].children[1];line.value="A\nB";line.onchange();await f.tick();
  assert.deepEqual(store.data.manual,myCaptions("A\nB"));
  await f.notifyKey(true);
  assert.match(await exportSrt(f),/\nA\nB\n$/);
  await q("switch-draft").onclick();
  assert.equal(f.rows().length,3);
  assert.match(await exportSrt(f),/Earlier edit/);
  await q("write-caption").onclick();
  await f.notifyKey(false);
  await q("switch-draft").onclick();
  assert.match(await exportSrt(f),/\[Sample\] Test only/);
  assert.deepEqual(store.data.live,timedDraft());
  assert.deepEqual(store.data.offline,offline);
  assert.equal(f.calls.length,0);
});
test("manual authoring needs no frame capture, service or stable URL, even in forced offline mode",async()=>{
  const f=fixture({debug:true}),q=f.node;
  await f.tick();
  await q("write-caption").onclick();
  form(f).text.value="Independent";click(f,"Add caption");await f.tick();
  assert.match(await exportSrt(f),/\nIndependent\n$/);
  assert.match(q("storage-status").textContent,/Export/);
  await q("switch-draft").onclick();
  assert.equal(q("subtitle").textContent,"Offline · Testing");
  assert.equal(q("write-caption").textContent,"Open my captions");
  await q("write-caption").onclick();
  assert.match(await exportSrt(f),/\nIndependent\n$/);
  assert.equal(f.calls.length,0);
  assert.equal(f.keyChecks.length,0);
  assert.ok(!f.draftCalls.some(m=>m.mode==="live"));
});

test("writing and import survive a seek with metadata but no decoded frame ready",async()=>{
  const store=localDrafts(null,null,myCaptions());
  const f=fixture({keyAvailable:false,draft:store.draft}),q=f.node;
  await f.tick();
  await q("switch-draft").onclick();
  f.player.readyState=1;f.player.seeking=true;
  f.player.dispatchEvent(new Event("seeking"));await f.notifyKey(false);
  assert.equal(q("capture").disabled,true);
  assert.equal(q("author-tools").hidden,false);
  assert.equal(q("write-caption").textContent,"Open my captions");
  f.player.seeking=false;f.player.readyState=4;
  f.player.dispatchEvent(new Event("seeked"));
  assert.equal(q("import-srt").disabled,false);
  await q("write-caption").onclick();
  assert.equal(f.rows().length,1);
  f.player.readyState=0;f.player.dispatchEvent(new Event("progress"));
  assert.equal(q("author-tools").hidden,true);
  f.player.readyState=4;f.player.dispatchEvent(new Event("loadeddata"));
  assert.equal(q("author-tools").hidden,false);
});
test("SRT review, cancel, import and undo are atomic and independent of sample and live captions",async()=>{
  const offline=myCaptions("[Sample] Test only");
  const store=localDrafts(timedDraft(),offline);
  const f=fixture({keyAvailable:false,draft:store.draft}),q=f.node;
  await f.tick();
  const original=await exportSrt(f),track=f.tracks[0],sample=track.cues[0];
  await chooseSrt(f,testFile);
  assert.equal(q("draft-panel").hidden,false);
  assert.equal(f.focused().textContent,"Review SRT");
  assert.equal(f.action("Merge captions"),undefined);
  assert.equal(f.action("Replace my captions"),undefined);
  assert.equal(q("export").disabled,true);
  assert.equal(track.cues[0],sample);
  click(f,"Cancel");
  assert.equal(f.focused(),q("import-srt"));
  assert.equal(await exportSrt(f),original);
  assert.equal(store.data.manual,undefined);
  await chooseSrt(f,testFile);
  click(f,"Import captions");await f.tick();
  assert.equal(await exportSrt(f),addedText);
  assert.equal(f.rows()[0].children[1].value,"Hello, world! 🤟🏽\n第二行");
  assert.deepEqual(track.cues.map(c=>[c.startTime,c.endTime]),[[2.05,5.675],[8.5,12]]);
  assert.equal(q("undo").title,"Undo SRT import");
  q("undo").onclick();await f.tick();
  assert.equal(store.data.manual,null);
  assert.equal(track.cues.length,0);
  q("redo").onclick();await f.tick();
  assert.equal(await exportSrt(f),addedText);
  assert.deepEqual(store.data.live,timedDraft());assert.deepEqual(store.data.offline,offline);
  assert.equal(f.calls.length,0);
});
test("SRT merge is available only when earlier lines are safe, replace is explicit, and each is reversible",async()=>{
  const store=localDrafts(timedDraft(),null,myCaptions());
  const f=fixture({draft:store.draft}),q=f.node;
  await f.tick();
  assert.match(await exportSrt(f),/Earlier edit/);
  await chooseSrt(f,testFile,"captions.SRT");
  assert.equal(f.action("Import captions"),undefined);
  click(f,"Merge captions");await f.tick();
  const merged=await exportSrt(f);
  assert.equal(merged,addedText+"\n3\n00:00:12,000 --> 00:00:15,000\nMy first line\n");
  q("undo").onclick();await f.tick();
  assert.deepEqual(store.data.manual,myCaptions());
  q("redo").onclick();await f.tick();
  assert.equal(await exportSrt(f),merged);
  await chooseSrt(f,testFile);
  assert.equal(f.action("Merge captions"),undefined);
  click(f,"Replace my captions");await f.tick();
  assert.equal(await exportSrt(f),addedText);
  q("undo").onclick();await f.tick();
  assert.equal(await exportSrt(f),merged);
  assert.deepEqual(store.data.live,timedDraft());
});
test("malformed, late, unreadable and non-SRT files leave the track, text and undo history untouched",async()=>{
  const store=localDrafts(null,null,myCaptions());
  const f=fixture({draft:store.draft}),q=f.node;await f.tick();
  const line=f.rows()[0].children[1];
  line.value="Before import";line.onchange();await f.tick();
  const original=await exportSrt(f),cue=f.tracks[0].cues[0];
  for(const [text,name,reason] of [["","empty.srt",/empty/],[testFile,"bad.vtt",/ending in \.srt/],
    [testFile+"\n3\n00:00:27,000 --> 00:00:56,000\nLater","late.srt",/Caption 3.*after this video/],
    ["WEBVTT\n\n"+testFile,"wrong.srt",/Caption 1.*timing/]]){
    await chooseSrt(f,text,name);
    assert.match(q("status").textContent,reason);
    assert.equal(f.action("Import captions"),undefined);
    assert.equal(f.tracks[0].cues[0],cue);
    assert.equal(await exportSrt(f),original);
  }
  q("import-srt").onclick();
  q("srt-file").files=[{name:"missing.srt",arrayBuffer:async()=>{throw Error("File unavailable");}}];
  await q("srt-file").onchange();
  assert.match(q("status").textContent,/File unavailable/);
  assert.equal(f.draftCalls.filter(m=>m.type==="draft-save").length,1);
  q("undo").onclick();await f.tick();
  assert.deepEqual(store.data.manual,myCaptions());
});
test("SRT treats markup literally and preserves sample labels without treating the draft as a sample",async()=>{
  const store=localDrafts();
  const f=fixture({draft:store.draft,keyAvailable:false});await f.tick();
  const words="[Sample] <b>Jo</b> & <img src='nothing'>\n🤟🏿";
  const text="1\n00:00:01,000 --> 00:00:04,000\n"+words+"\n";
  await chooseSrt(f,text);
  assert.ok(f.elements().some(e=>e.textContent===words));
  assert.ok(f.elements().some(e=>/Sample labels/.test(e.textContent)));
  click(f,"Import captions");await f.tick();
  assert.equal(await exportSrt(f),text);
  assert.equal(f.tracks[0].cues[0].text,"[Sample] &lt;b&gt;Jo&lt;/b&gt; &amp; &lt;img src='nothing'&gt;\n🤟🏿");
  assert.equal(store.data.offline,null);
  assert.equal(f.calls.length,0);
});
test("changing the source, closing the panel or changing duration midway through a read cancels import",async()=>{
  for(const reason of ["source","close","duration"]){
    const store=localDrafts(timedDraft());
    const f=fixture({draft:store.draft}),q=f.node;await f.tick();
    let read;
    q("import-srt").onclick();
    q("srt-file").files=[{name:"late.srt",arrayBuffer:()=>new Promise(resolve=>{read=resolve;})}];
    const work=q("srt-file").onchange();
    assert.equal(q("write-caption").disabled,true);
    if(reason==="source"){f.player.currentSrc="https://site.test/other.mp4";f.player.dispatchEvent(new Event("emptied"));}
    if(reason==="close"){f.toggle();f.toggle();}
    if(reason==="duration"){f.player.duration=30;f.player.dispatchEvent(new Event("durationchange"));}
    read(new TextEncoder().encode(testFile).buffer);await work;await f.tick();
    assert.equal(f.action("Import captions"),undefined);
    assert.deepEqual(store.data.live,timedDraft());
    assert.equal(store.data.manual,undefined);
    assert.equal(f.draftCalls.some(m=>m.type==="draft-save"),false);
  }
});
test("a failed install in the native player rolls back import and leaves the current draft usable",async()=>{
  const store=localDrafts(timedDraft());
  const f=fixture({draft:store.draft});await f.tick();
  const previous=await exportSrt(f),track=f.tracks[0],add=track.addCue;
  const original=track.cues.slice();
  track.addCue=function(cue){if(cue.startTime===8.5)throw Error("Failed to attach");add.call(this,cue);};
  await chooseSrt(f,testFile);click(f,"Import captions");
  assert.match(form(f).error.textContent,/previous text was kept/);
  assert.deepEqual(track.cues,original);assert.equal(store.data.manual,undefined);
  click(f,"Cancel");
  assert.equal(await exportSrt(f),previous);
  track.addCue=add;await chooseSrt(f,testFile);click(f,"Import captions");await f.tick();
  assert.equal(await exportSrt(f),addedText);
});

test("a long import keeps every cue playable and exportable, with explicit navigation across editor pages",async()=>{
  const store=localDrafts(),duration=1000;
  const f=fixture({draft:store.draft,keyAvailable:false,duration}),q=f.node;
  const stamp=t=>new Date(t*1000).toISOString().slice(11,23).replace(".",",");
  const data=Array.from({length:205},(_,i)=>(i+1)+"\n"+stamp(4*i)+" --> "+stamp(4*i+3)+"\nLine "+(i+1)+" 🤟🏿\n").join("\n");
  await f.tick();await chooseSrt(f,data);click(f,"Import captions");await f.tick();
  assert.equal(f.tracks[0].cues.length,205);
  assert.equal(f.rows().length,100);assert.equal(f.rows()[0].children[0].dataset.number,"1");
  assert.equal(await exportSrt(f),data);
  click(f,"Show captions 101 to 200");
  assert.equal(f.focused().value,"Line 101 🤟🏿");
  f.player.currentTime=816.5;f.player.dispatchEvent(new Event("timeupdate"));
  assert.equal(f.focused().value,"Line 101 🤟🏿");
  assert.equal(f.rows()[0].children[0].dataset.number,"101");
  q("find-caption").onclick();
  assert.equal(f.focused().value,"Line 205 🤟🏿");
  assert.equal(f.rows().length,5);
  const input=f.focused();input.value="Edited final caption";input.onchange();await f.tick();
  assert.equal(store.data.manual.cues.at(-1).text,"Edited final caption");
  click(f,"Show captions 101 to 200");click(f,"Show captions 1 to 100");
  q("undo").onclick();await f.tick();
  assert.equal(f.focused().value,"Line 205 🤟🏿");
  assert.equal(await exportSrt(f),data);
  click(f,"Edit timing for caption 205");form(f).start.value="2";form(f).end.value="4";
  click(f,"Apply timing");assert.match(form(f).error.textContent,/overlaps/);
  form(f).start.value="3";click(f,"Apply timing");await f.tick();
  assert.equal(f.rows()[1].children[1].value,"Line 205 🤟🏿");
  assert.equal(f.focused(),f.rows()[1].children[1]);
  q("undo").onclick();await f.tick();
  assert.equal(await exportSrt(f),data);
  assert.equal(f.focused().value,"Line 205 🤟🏿");
});
test("a merge warning uses the combined saved size and cancel leaves the prior caption intact",async()=>{
  const previous=myCaptions("a".repeat(510000)),store=localDrafts(null,null,previous);
  const f=fixture({draft:store.draft});await f.tick();
  await chooseSrt(f,"1\n00:00:00,000 --> 00:00:09,000\n"+"b".repeat(500000));
  assert.ok(f.elements().some(el=>el.textContent?.includes("Merging exceeds")));
  assert.equal(f.elements().some(el=>el.textContent?.includes("This draft exceeds")),false);
  assert.ok(f.action("Merge captions"));
  click(f,"Cancel");await f.tick();
  assert.deepEqual(store.data.manual,previous);
  assert.equal(f.draftCalls.some(m=>m.type==="draft-save"),false);
});

test("importing the same SRT again does not create a spurious save or claim an unrelated Undo",async()=>{
  const store=localDrafts();
  const f=fixture({draft:store.draft}),q=f.node;await f.tick();
  await chooseSrt(f,testFile);click(f,"Import captions");await f.tick();
  const last=f.rows()[1].children[1];
  last.value="Updated ending";last.onchange();await f.tick();
  const updated=await exportSrt(f);
  await chooseSrt(f,updated);
  assert.equal(f.action("Replace my captions"),undefined);
  assert.match(q("status").textContent,/matches My captions.*No changes/);
  assert.equal(q("undo").title,"Undo wording change");
  assert.equal(f.draftCalls.filter(m=>m.type==="draft-save").length,2);
  await q("switch-draft").onclick();await chooseSrt(f,updated);
  assert.match(q("status").textContent,/Open my captions/);
  assert.equal(f.rows().length,0);
  await q("write-caption").onclick();
  assert.equal(await exportSrt(f),updated);
});
test("the local player protects a typed proposal on exit and never stores source URLs or filenames",async()=>{
  const store=localDrafts();
  const f=fixture({localVideo:true,href:"chrome-extension://fixture/local.html",draft:store.draft,keyAvailable:false}),q=f.node;
  const mayLeave=()=>f.window.dispatchEvent(new Event("beforeunload",{cancelable:true}));
  await f.tick();assert.equal(q("panel").dataset.local,"true");
  assert.equal(mayLeave(),true);
  await q("write-caption").onclick();
  const edit=form(f);edit.text.value="Keep my work";edit.box.oninput();
  assert.equal(mayLeave(),false);
  assert.throws(()=>f.panel.releaseLocal(),/Finish or cancel/);
  assert.equal(f.panel.importSrt({name:"no.srt"}),false);
  click(f,"Add caption");await f.tick();
  assert.equal(mayLeave(),true);
  assert.ok(f.draftCalls.every(m=>m.fileId==="c".repeat(64)&&!("source" in m)&&!("name" in m)));
  assert.deepEqual(store.data.manual,myCaptions("Keep my work"));
  assert.equal(f.panel.releaseLocal(),true);
  assert.equal(f.tracks[0].mode,"disabled");
});
test("dropping an SRT on the local player requires explicit approval and blocks video changes during review",async()=>{
  const store=localDrafts();
  const f=fixture({localVideo:true,draft:store.draft,keyAvailable:false});await f.tick();
  const file={name:"signed.srt",arrayBuffer:async()=>new TextEncoder().encode(testFile).buffer};
  assert.equal(f.panel.importSrt(file),true);await f.tick();
  assert.equal(store.data.manual,undefined);assert.equal(f.calls.length,0);
  assert.throws(()=>f.panel.releaseLocal(),/Finish or cancel/);
  assert.equal(f.panel.importSrt(file),false);
  click(f,"Import captions");await f.tick();
  assert.equal(await exportSrt(f),addedText);
  assert.equal(f.calls.length,0);
});
test("a local save failure warns before leaving, without registering a leave prompt on web players",async()=>{
  for(const localVideo of [true,false]){
    const store=localDrafts(null,null,myCaptions());let fail=true;
    const f=fixture({localVideo,draft:m=>fail&&m.type==="draft-save"?{ok:false,error:"Local storage error"}:store.draft(m)});
    await f.tick();
    const line=f.rows()[0].children[1];line.value="Revised first line";line.onchange();await f.tick();
    const leave=()=>f.window.dispatchEvent(new Event("beforeunload",{cancelable:true}));
    assert.equal(leave(),!localVideo);
    fail=false;f.node("retry-save").onclick();await f.tick();assert.equal(leave(),true);
  }
});

test("unavailable key and draft settings allow manual export but never capture, upload or overwrite",async()=>{
  for(const localVideo of [true,false]){
    const f=fixture({localVideo,getKey(){throw Error("storage unavailable");},
      draft:()=>({ok:false,error:"storage unavailable"})}),q=f.node;
    await f.tick();
    assert.equal(q("capture").disabled,true);
    assert.equal(q("write-caption").disabled,false);
    assert.equal(q("import-srt").disabled,false);
    await q("write-caption").onclick();
    form(f).text.value="Keep this";
    click(f,"Add caption");await f.tick();
    assert.match(q("storage-status").textContent,/could not check saved captions.*export/i);
    assert.equal(await exportSrt(f),"1\n00:00:12,000 --> 00:00:15,000\nKeep this\n");
    await chooseSrt(f,testFile);
    assert.ok(f.elements().some(el=>/import will stay in this tab/.test(el.textContent)));
    click(f,"Merge captions");await f.tick();
    assert.match(await exportSrt(f),/Keep this\n$/);
    assert.equal(q("capture").disabled,true);
    assert.equal(f.draftCalls.some(m=>m.type!=="draft-load"),false);
    assert.equal(f.calls.length,0);
  }
});
test("a failed manual lookup leaves an unreadable stored draft alone and parks a temporary import safely",async()=>{
  const store=localDrafts(timedDraft(),null,myCaptions());
  let blocked=true;
  const f=fixture({draft:m=>blocked&&m.mode==="manual"?{ok:false,error:"Unreadable draft"}:store.draft(m)}),q=f.node;
  await f.tick();await chooseSrt(f,testFile);
  assert.ok(f.elements().some(el=>/import will stay in this tab/.test(el.textContent)));
  click(f,"Import captions");await f.tick();
  assert.equal(await exportSrt(f),addedText);
  assert.match(q("storage-status").textContent,/this tab/);
  blocked=false;await q("switch-draft").onclick();assert.match(await exportSrt(f),/Earlier edit/);
  await q("write-caption").onclick();assert.equal(await exportSrt(f),addedText);
  assert.deepEqual(store.data.manual,myCaptions());
  assert.equal(f.draftCalls.some(m=>m.type==="draft-save"),false);
});

test("clearing a temporary import never deletes a stored draft, including after parking and reimporting",async()=>{
  const f=fixture({keyAvailable:false}),q=f.node;
  await f.tick();await chooseSrt(f,testFile);click(f,"Import captions");await f.tick();
  assert.equal(q("clear").textContent,"Clear captions");
  await q("switch-draft").onclick();
  await chooseSrt(f,"00:00:15,000 --> 00:00:25,000\nAdditional text");
  click(f,"Merge captions");await f.tick();
  assert.equal(f.rows().length,3);
  assert.equal(q("clear").textContent,"Clear captions");
  await q("clear").onclick();
  assert.equal(q("clear").textContent,"Confirm clear");
  assert.equal(f.rows().length,3);
  assert.match(q("status").textContent,/My captions/);
  const line=f.rows()[0].children[1];
  line.value="A last change";line.onchange();
  assert.equal(q("clear").textContent,"Clear captions");
  await q("clear").onclick();
  assert.equal(f.rows().length,3);
  await q("clear").onclick();
  assert.equal(f.rows().length,0);
  assert.equal(f.draftCalls.some(m=>m.type!=="draft-load"),false);
});
test("local translation progress belongs only to the originating tab, and no file identity goes to recognition",async()=>{
  const f=fixture({localVideo:true}),q=f.node;
  await f.capture();
  assert.equal(q("send").disabled,false);
  assert.throws(()=>f.panel.releaseLocal(),/Finish or cancel/);
  await q("send").onclick({isTrusted:false});assert.equal(f.pendingReply(),undefined);
  const work=q("send").onclick({isTrusted:true});await f.tick();
  const message=f.calls.find(m=>m.type==="recognize");
  assert.equal(message.recipient,"fixture-tab");
  assert.ok(!("fileId" in message)&&!("source" in message)&&!("href" in message));
  const update={stage:"queued",sequence:1,requestId:message.requestId};
  const before=q("job-phase").textContent;
  f.progress({...update,recipient:"other-tab"});f.progress(update);
  assert.equal(q("job-phase").textContent,before);
  f.progress({...update,recipient:"fixture-tab"});
  assert.equal(q("job-phase").textContent,"Waiting in queue…");
  f.finish({ok:true,segments:[{start:0,end:2,text:"A translation"}]});await work;
  assert.match(await exportSrt(f),/A translation/);
});
test("SRT approval is invalidated if the duration changes after review opens",async()=>{
  const store=localDrafts(null,null,myCaptions());
  const f=fixture({draft:store.draft});await f.tick();
  await chooseSrt(f,testFile);
  f.player.duration=54.5;f.player.dispatchEvent(new Event("durationchange"));
  click(f,"Replace my captions");
  assert.match(form(f).error.textContent,/video changed/);
  assert.deepEqual(store.data.manual,myCaptions());
  click(f,"Cancel");assert.equal(f.rows().length,1);
  assert.equal(f.draftCalls.some(m=>m.type==="draft-save"),false);
});
test("a file chosen for a previous video cannot be offered for a replacement player",async()=>{
  const f=fixture({keyAvailable:false}),q=f.node;
  await f.tick();q("import-srt").onclick();
  f.player.currentSrc="https://site.test/new.mp4";
  f.player.dispatchEvent(new Event("emptied"));
  f.document.dispatchEvent(new Event("loadeddata"));await f.tick();
  let read=false;q("srt-file").files=[{name:"old.srt",arrayBuffer(){read=true;}}];
  await q("srt-file").onchange();
  assert.match(q("status").textContent,/video changed/i);assert.equal(read,false);
  assert.equal(f.action("Import captions"),undefined);
});

test("reopening an empty web panel while a canceled SRT read finishes reconnects to its player",async()=>{
  const f=fixture({keyAvailable:false,draft:localDrafts().draft}),q=f.node;
  await f.tick();
  let finish;
  q("import-srt").onclick();
  q("srt-file").files=[{name:"canceled.srt",arrayBuffer:()=>new Promise(resolve=>{finish=resolve;})}];
  const reading=q("srt-file").onchange();
  f.toggle();f.toggle();await f.tick();
  finish(new TextEncoder().encode(testFile).buffer);await reading;await f.tick();
  assert.equal(f.action("Import captions"),undefined);
  assert.equal(q("author-tools").hidden,false);
  assert.equal(q("capture").disabled,false);
  assert.equal(q("write-caption").disabled,false);
  assert.equal(q("find-video").hidden,true);
});

test("SRT review stays visible when Capture was selected during a delayed file read",async()=>{
  const f=fixture({keyAvailable:false,draft:localDrafts().draft}),q=f.node;
  await f.tick();
  let finish;
  q("import-srt").onclick();
  q("srt-file").files=[{name:"slow.srt",arrayBuffer:()=>new Promise(resolve=>{finish=resolve;})}];
  const reading=q("srt-file").onchange();
  q("tab-capture").onclick();
  assert.equal(q("capture-panel").hidden,false);
  finish(new TextEncoder().encode(testFile).buffer);await reading;await f.tick();
  assert.equal(q("draft-panel").hidden,false);
  assert.equal(q("tab-capture").disabled,true);
  click(f,"Import captions");await f.tick();
  assert.equal(await exportSrt(f),addedText);
  assert.equal(q("tab-capture").disabled,false);
});
test("Capture offers a retry while a key check is unavailable in My captions",async()=>{
  let blocked=true;
  const f=fixture({draft:localDrafts().draft,getKey(){if(blocked)throw Error("Storage offline");return false;}}),q=f.node;
  await f.tick();await chooseSrt(f,testFile);click(f,"Import captions");await f.tick();
  q("tab-capture").onclick();
  assert.equal(q("draft-access").hidden,false);
  assert.equal(q("switch-draft").textContent,"Check again");
  await q("switch-draft").onclick();
  assert.equal(q("capture").disabled,true);
  assert.match(q("status").textContent,/Could not check/);
  blocked=false;await q("switch-draft").onclick();
  assert.doesNotMatch(q("status").textContent,/Could not check/);
  assert.equal(q("switch-draft").textContent,"Open sample captions");
  assert.equal(await exportSrt(f),addedText);
  await q("switch-draft").onclick();
  assert.equal(q("capture").disabled,false);
  assert.equal(f.calls.length,0);
});

test("accepting unchanged timing keeps simultaneous speakers in file order without adding undo or writes",async()=>{
  const f=fixture({keyAvailable:false,draft:localDrafts().draft}),q=f.node;
  const srt="1\n00:00:01,000 --> 00:00:04,000\nAlex: Welcome!\n\n2\n00:00:01,000 --> 00:00:04,000\nLee: Hello!\n";
  await f.tick();await chooseSrt(f,srt);click(f,"Import captions");await f.tick();
  assert.equal(await exportSrt(f),srt);
  for(const index of [1,2]){
    click(f,"Edit timing for caption "+index);click(f,"Apply timing");await f.tick();
    assert.equal(await exportSrt(f),srt);
    assert.equal(f.focused(),f.rows()[index-1].children[1]);
    assert.equal(q("undo").title,"Undo SRT import");
    assert.equal(f.draftCalls.filter(m=>m.type==="draft-save").length,1);
  }
});

test("undo and redo keep the editor on the speaker who was changed even if their times overlap",async()=>{
  const f=fixture({draft:localDrafts().draft,keyAvailable:false}),q=f.node;
  const srt="1\n00:00:02,000 --> 00:00:06,000\nA\n\n2\n00:00:02,000 --> 00:00:06,000\nB\n";
  await f.tick();await chooseSrt(f,srt);click(f,"Import captions");await f.tick();
  const field=f.rows()[1].children[1];
  field.value="Corrected B";field.onchange();
  q("undo").onclick();assert.equal(f.focused(),f.rows()[1].children[1]);
  assert.equal(f.focused().value,"B");
  q("redo").onclick();assert.equal(f.focused().value,"Corrected B");
  click(f,"Edit timing for caption 2");form(f).start.value="3";click(f,"Apply timing");
  assert.equal(f.focused().value,"Corrected B");
  q("undo").onclick();assert.equal(f.focused().value,"Corrected B");
  q("redo").onclick();assert.equal(f.focused().value,"Corrected B");
  click(f,"Edit timing for caption 2");click(f,"Remove caption 2");
  click(f,"Confirm removal of caption 2");assert.equal(f.focused().value,"A");
  q("undo").onclick();assert.equal(f.focused().value,"Corrected B");
  await f.tick();
  assert.equal(await exportSrt(f),srt.replace(/\n2\n00:00:02/,"\n2\n00:00:03").replace("\nB\n","\nCorrected B\n"));
});

test("a manual draft follows a compatible video duration correction without retiming any words",async()=>{
  for(const updated of [55.25,54.75])for(const onRestore of [true,false]){
    const original=myCaptions(),store=localDrafts(null,null,original);
    const f=fixture({duration:onRestore?updated:55,draft:store.draft,keyAvailable:false}),q=f.node;
    await f.tick();
    if(!onRestore){
      f.player.duration=updated;
      f.player.dispatchEvent(new Event("durationchange"));await f.tick();
    }
    assert.equal(f.draftCalls.filter(m=>m.type==="draft-save").length,0);
    const end=updated>55?"00:00:55,250":"00:00:54,750";
    f.player.currentTime=54;await q("write-caption").onclick();
    assert.equal(form(f).end.value,updated>55?"0:55.250":"0:54.750");
    click(f,"Cancel");
    await chooseSrt(f,"00:00:54,000 --> "+end+"\nLast words");click(f,"Merge captions");await f.tick();
    assert.deepEqual(store.data.manual,{ranges:[{start:0,end:updated}],
      cues:[...original.cues,{start:54,end:updated,text:"Last words"}]});
    q("undo").onclick();await f.tick();assert.deepEqual(store.data.manual.cues,original.cues);
    q("redo").onclick();await f.tick();assert.equal(store.data.manual.cues[1].end,updated);
    assert.ok((await exportSrt(f)).endsWith(" --> "+end+"\nLast words\n"));
  }
});

test("shorter metadata never trims an existing last word or makes a prior timing impossible to undo",async()=>{
  const original=myCaptions("Last line",50,55),store=localDrafts(null,null,original);
  const f=fixture({draft:store.draft,keyAvailable:false}),q=f.node;
  await f.tick();
  const saved=await exportSrt(f);
  click(f,"Edit timing for caption 1");form(f).end.value="54";click(f,"Apply timing");await f.tick();
  f.player.duration=54.8;f.player.dispatchEvent(new Event("durationchange"));await f.tick();
  q("undo").onclick();await f.tick();
  assert.equal(await exportSrt(f),saved);
  assert.deepEqual(store.data.manual,original);
  q("redo").onclick();await f.tick();assert.equal(store.data.manual.cues[0].end,54);
});

test("the deletion notice identifies the active draft, and deleting My captions leaves both recorded drafts intact",async()=>{
  const samples=myCaptions("[Sample] First caption"),translation=timedDraft();
  const store=localDrafts(translation,samples,myCaptions());
  const f=fixture({draft:store.draft}),q=f.node;
  await f.tick();
  assert.match(q("clear-notice").textContent,/translation draft/i);
  await q("clear").onclick();assert.equal(q("clear").textContent,"Confirm delete");
  await q("write-caption").onclick();
  assert.match(q("clear-notice").textContent,/My captions/);
  assert.equal(q("clear").textContent,"Delete saved captions");
  await q("clear").onclick();
  assert.match(q("status").textContent,/My captions/);
  assert.deepEqual(store.data.manual,myCaptions());
  await q("clear").onclick();
  assert.deepEqual(store.data,{live:translation,offline:samples,manual:null});
  assert.deepEqual(f.draftCalls.filter(m=>m.type==="draft-delete").map(m=>m.mode),["manual"]);
  assert.equal(q("write-caption").textContent,"Write captions");
  await f.changeKey(false);await f.tick();
  assert.match(q("clear-notice").textContent,/sample draft/i);
  assert.match(await exportSrt(f),/\[Sample\] First caption/);
});

test("an old worker injecting the previous script list offers reload instructions and leaves stored exports available",async()=>{
  const store=localDrafts(null,myCaptions("[Sample] My original edit"));
  for(const staleWorker of [true,false]){
    const f=fixture({staleWorker,draft:store.draft,keyAvailable:false}),q=f.node;
    await f.tick();
    assert.equal(q("reload-note").hidden,!staleWorker);
    assert.equal(q("open-local").hidden,staleWorker);
    assert.equal(q("author-tools").hidden,staleWorker);
    assert.equal(q("write-caption").disabled,staleWorker);
    assert.equal(q("import-srt").disabled,staleWorker);
    assert.match(await exportSrt(f),/\[Sample\] My original edit/);
    if(staleWorker){
      await q("write-caption").onclick();
      assert.equal(f.draftCalls.some(m=>m.mode==="manual"),false);
    }
  }
  assert.match(panel,/chrome:\/\/extensions.*Reload.*refresh/);
});
