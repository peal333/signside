import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
const source=readFileSync(new URL("../content.js",import.meta.url),"utf8");
const core=readFileSync(new URL("../core.js",import.meta.url),"utf8");
function fixture({draft=null,mode="live",href="https://site.test/a",duration=55,debug=true,keyAvailable=true}={}){
  const nodes=new Map(),frames=new Map(),calls=[],draftCalls=[],tracks=[],observers=[];
  let i=0,now=0,finish,fail,opacity="1",blobSize=256;
  const appended=[];
  const downloads=[],objects=new Map();let urlCounter=0;
  const mockURL={createObjectURL(blob){const key="blob:mock-"+(++urlCounter);objects.set(key,blob);return key;},revokeObjectURL(key){objects.delete(key)}};
  const element=id=>({value:id==="mode"?mode:id==="caption-display"?"auto":id==="duration"?"custom":"6",style:{},hidden:true,dataset:{},children:[],remove(){this.removed=true;},removeAttribute(n){delete this[n];},load(){},append(...children){this.children.push(...children)},replaceChildren(...children){this.children=children},click(){if(this.download)downloads.push({name:this.download,blob:objects.get(this.href)})}});
  const player=Object.assign(new EventTarget(),{clientWidth:720,clientHeight:400,readyState:4,videoWidth:720,videoHeight:400,playbackRate:1,paused:true,isConnected:true,currentSrc:"https://site.test/a.mp4",currentTime:12,duration,ended:false,muted:false,
    getBoundingClientRect(){return {width:720,height:400,left:0,top:0,right:720,bottom:400};},
    play(){this.paused=false;return Promise.resolve();},pause(){this.paused=true;this.dispatchEvent(new Event("pause"));},contains(){return false;},
    addTextTrack(){const t={cues:[],addCue(c){this.cues.push(c)},removeCue(c){this.cues=this.cues.filter(x=>x!==c)}};tracks.push(t);return t;}
  });
  const node=id=>{if(!nodes.has(id))nodes.set(id,element(id));return nodes.get(id);};
  const ctx={drawImage(){},getImageData(){}};
  let stopped=0;
  const document=Object.assign(new EventTarget(),{hidden:false,documentElement:{append(el){appended.push(el)}},querySelectorAll(){return [player];},createElement(tag){
    if(tag==="canvas")return {getContext:()=>ctx,captureStream:()=>({getTracks:()=>[{stop:()=>stopped++}]})};
    return Object.assign(element(tag),{attachShadow(){return this.shadow={getElementById:node,children:[],append(el){this.children.push(el)}}}});
  }});
  const window=new EventTarget(),location={href};
  class MediaRecorder{static isTypeSupported(){return true;} constructor(){this.state="inactive";this.mimeType="video/mp4";}start(){this.state="recording";}stop(){this.state="inactive";queueMicrotask(()=>{this.ondataavailable({data:new Blob([new Uint8Array(blobSize)])});this.onstop();});}}
  class FileReader{readAsDataURL(){queueMicrotask(()=>{this.result="data:video/mp4;base64,AAAB";this.onload();});}}
  class Observer{constructor(cb){this.cb=cb;observers.push(this);}observe(){}disconnect(){this.disconnected=true;}}
  const s=vm.createContext({chrome:{runtime:{async sendMessage(m){
    if(m.type.startsWith("draft-")){draftCalls.push(m);return draft?draft(m):{ok:true,supported:false};}calls.push(m);if(m.type==="has-key")return {ok:true,available:keyAvailable};if(m.type==="recognize")return new Promise((resolve,reject)=>{finish=resolve;fail=reject;});
  }}},document,window,location,innerWidth:1200,innerHeight:900,AbortController,Blob,URL:mockURL,MediaRecorder,FileReader,MutationObserver:Observer,ResizeObserver:Observer,getComputedStyle:()=>({opacity}),VTTCue:class{constructor(startTime,endTime,text){Object.assign(this,{startTime,endTime,text});}},performance:{now:()=>now},setTimeout,clearTimeout,requestAnimationFrame(fn){frames.set(++i,fn);return i;},cancelAnimationFrame(id){frames.delete(id);}});
  vm.runInContext(core,s);if(debug)s.SignSideCore.debugOffline=true;vm.runInContext(source,s);
  const tick=()=>new Promise(resolve=>setImmediate(resolve));
  async function capture(finishNormally=true){
    await tick();const start=player.currentTime,work=node("capture").onclick();
    await tick();
    if(finishNormally){const seconds=Number(node("duration").value==="custom"?node("custom-duration").value:node("duration").value);player.currentTime=start+seconds;now+=seconds*1000;for(const fn of frames.values())fn();await work;}return {work};
  }
  return {node,player,tracks,calls,draftCalls,window,location,downloads,appended,setOpacity:v=>{opacity=v;},setBlobSize:n=>{blobSize=n;},finish:(...a)=>finish(...a),fail:(...a)=>fail(...a),capture,tick,setElapsed:ms=>{now=ms;},stopped:()=>stopped,mutate:records=>observers.filter(x=>!x.disconnected).forEach(x=>x.cb(records))};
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
  assert.equal(f.tracks[0].cues.length,0);assert.equal(f.node("results").hidden,true);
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
