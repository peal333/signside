import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
const source=readFileSync(new URL("../content.js",import.meta.url),"utf8");
const core=readFileSync(new URL("../core.js",import.meta.url),"utf8");
function fixture(){
  const nodes=new Map(),frames=new Map(),calls=[],tracks=[],observers=[];
  let i=0,now=0,finish,fail;
  const flight=new Promise((resolve,reject)=>{finish=resolve;fail=reject;});
  const player=Object.assign(new EventTarget(),{clientWidth:720,clientHeight:400,readyState:4,videoWidth:720,videoHeight:400,playbackRate:1,paused:true,isConnected:true,currentSrc:"https://site.test/a.mp4",currentTime:12,duration:55,ended:false,muted:false,
    getBoundingClientRect(){return {width:720,height:400,left:0,top:0,right:720,bottom:400};},
    play(){this.paused=false;return Promise.resolve();},pause(){this.paused=true;this.dispatchEvent(new Event("pause"));},contains(){return false;},
    addTextTrack(){const t={cues:[],addCue(c){this.cues.push(c)},removeCue(c){this.cues=this.cues.filter(x=>x!==c)}};tracks.push(t);return t;}
  });
  const node=id=>{if(!nodes.has(id))nodes.set(id,{value:id==="mode"?"live":"6",style:{},hidden:true,dataset:{},removeAttribute(n){delete this[n];},load(){}});return nodes.get(id);};
  const ctx={drawImage(){},getImageData(){}};
  let stopped=0;
  const document=Object.assign(new EventTarget(),{hidden:false,documentElement:{append(){}},querySelectorAll(){return [player];},createElement(tag){
    if(tag==="canvas")return {getContext:()=>ctx,captureStream:()=>({getTracks:()=>[{stop:()=>stopped++}]})};
    return Object.assign(node(tag),{attachShadow:()=>({getElementById:node})});
  }});
  const window=new EventTarget(),location={href:"https://site.test/a"};
  class MediaRecorder{static isTypeSupported(){return true;} constructor(){this.state="inactive";this.mimeType="video/mp4";}start(){this.state="recording";}stop(){this.state="inactive";queueMicrotask(()=>{this.ondataavailable({data:new Blob([new Uint8Array(256)])});this.onstop();});}}
  class FileReader{readAsDataURL(){queueMicrotask(()=>{this.result="data:video/mp4;base64,AAAB";this.onload();});}}
  class Observer{constructor(cb){this.cb=cb;observers.push(this);}observe(){}disconnect(){this.disconnected=true;}}
  const s=vm.createContext({chrome:{runtime:{async sendMessage(m){
    calls.push(m);if(m.type==="has-key")return {ok:true,available:true};if(m.type==="recognize")return flight;
  }}},document,window,location,innerWidth:1200,innerHeight:900,AbortController,Blob,URL,MediaRecorder,FileReader,MutationObserver:Observer,VTTCue:class{constructor(startTime,endTime,text){Object.assign(this,{startTime,endTime,text});}},performance:{now:()=>now},setTimeout,clearTimeout,requestAnimationFrame(fn){frames.set(++i,fn);return i;},cancelAnimationFrame(id){frames.delete(id);}});
  vm.runInContext(core,s);vm.runInContext(source,s);
  const tick=()=>new Promise(resolve=>setImmediate(resolve));
  async function capture(finishNormally=true){
    const work=node("capture").onclick();
    await tick();
    if(finishNormally){player.currentTime=18;now=6000;for(const fn of frames.values())fn();await work;}return {work};
  }
  return {node,player,tracks,calls,window,location,finish,fail,capture,tick,setElapsed:ms=>{now=ms;},stopped:()=>stopped,mutate:records=>observers.filter(x=>!x.disconnected).forEach(x=>x.cb(records))};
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
  assert.equal(f.node("export").disabled,true);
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
