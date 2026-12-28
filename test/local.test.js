import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import vm from "node:vm";

const script=readFileSync(new URL("../local.js",import.meta.url),"utf8");
const video=(data="frame",name="creator.mp4")=>new File([data],name,{type:"video/mp4"});
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function setup(){
  const nodes=new Map(),videos=[],files=new Map(),revoked=[],opened=[],imported=[],timers=new Set();
  const q=id=>{
    if(!nodes.has(id))nodes.set(id,{classList:{add(){},toggle(){}},click(){this.clicked=true;},
      replaceChildren(...entries){this.children=entries;}});
    return nodes.get(id);
  };
  const window=new EventTarget();
  const document=Object.assign(new EventTarget(),{getElementById:q,body:q("body"),createElement(tag){
    assert.equal(tag,"video");
    const v=Object.assign(new EventTarget(),{videoWidth:640,videoHeight:360,duration:12.25,
      pause(){this.paused=true;},load(){this.loaded=true;},setAttribute(k,v){this[k]=v;},removeAttribute(k){delete this[k];}});
    videos.push(v);
    return v;
  }});
  let counter=0;
  const URL={createObjectURL(file){const name="blob:temporary-"+(++counter);files.set(name,file);return name;},
    revokeObjectURL(name){revoked.push(name);files.delete(name);}};
  const chunks=[];
  const crypto={randomUUID:()=>"recipient-1",subtle:{async digest(method,bytes){
    assert.equal(method,"SHA-256");chunks.push(bytes.byteLength);
    return createHash("sha256").update(new Uint8Array(bytes)).digest();
  }}};
  const panel={openLocal(){opened.push(context.SignSideLocal.fileId);},releaseLocal:()=>true,
    importSrt(file){imported.push(file);return true;}};
  const context=vm.createContext({window,document,URL,crypto,AbortController,SignSidePanel:panel,
    setTimeout(fn){timers.add(fn);return fn;},clearTimeout(fn){timers.delete(fn);}});
  vm.runInContext(script,context);
  const local=context.SignSideLocal;
  const choose=file=>{
    q("file").value="private";q("file").files=file?[file]:[];q("file").onchange();
    assert.equal(q("file").value,"");
    return videos.at(-1);
  };
  const load=async file=>{
    const next=choose(file);
    next.dispatchEvent(new Event("loadeddata"));await tick();
    return next;
  };
  const drag=(type,files)=>{
    const e=Object.assign(new Event(type,{cancelable:true}),{dataTransfer:{types:["Files"],files}});
    document.dispatchEvent(e);assert.equal(e.defaultPrevented,true);
    return e;
  };
  const drop=(...files)=>drag("drop",files);
  return {local,panel,q,window,files,revoked,opened,imported,choose,load,drag,drop,videos,timers,chunks};
}
test("the file button and drop use the same player, with a stable ID derived only from file bytes",async()=>{
  const f=setup();
  f.q("choose").onclick();assert.equal(f.q("file").clicked,true);
  const first=await f.load(video());
  assert.equal(f.local.video,first);assert.equal(first.controls,true);
  assert.equal(f.q("workspace").hidden,false);
  assert.match(f.local.fileId,/^[0-9a-f]{64}$/);
  const drag=f.drag("dragover",[video()]);assert.equal(drag.dataTransfer.dropEffect,"copy");
  assert.equal(f.q("drop-hint").hidden,false);
  f.drop(video("frame","renamed 🤟🏾.mp4"));assert.equal(f.q("drop-hint").hidden,true);
  f.videos.at(-1).dispatchEvent(new Event("loadeddata"));await tick();
  assert.equal(f.local.fileId,f.opened[0]);
  assert.equal(f.q("file-name").textContent,"renamed 🤟🏾.mp4");
  assert.equal(first.paused,true);assert.equal(first.src,undefined);assert.equal(first.loaded,true);
  await f.load(video("other","renamed 🤟🏾.mp4"));
  assert.notEqual(f.opened[2],f.opened[0]);
  assert.equal(f.files.size,1);assert.equal(f.revoked.length,2);
  assert.equal(f.timers.size,0);
});
test("video identity reads bounded chunks, including a difference after the first eight MiB",async()=>{
  const f=setup(),n=8*1024*1024,bytes=new Uint8Array(n+3);
  await f.load(video(bytes));const first=f.local.fileId;
  assert.deepEqual(f.chunks,[n,3,64]);
  bytes[n+1]=42;await f.load(video(bytes));
  assert.notEqual(f.local.fileId,first);
});
test("invalid files, missing frames, timeouts and declined replacements preserve the active player",async()=>{
  const f=setup(),original=await f.load(video()),fileId=f.local.fileId;
  f.choose(null);f.choose(video(""));
  assert.match(f.q("feedback").textContent,/empty/);
  f.choose(new File(["bad"],"bad.txt",{type:"text/plain"}));
  assert.match(f.q("feedback").textContent,/video file/);
  const sound=f.choose(video());sound.videoWidth=0;sound.dispatchEvent(new Event("loadeddata"));await tick();
  assert.match(f.q("feedback").textContent,/visible frames/);
  const broken=f.choose(video());broken.dispatchEvent(new Event("error"));await tick();
  assert.match(f.q("feedback").textContent,/couldn’t play/);
  f.choose(video());[...f.timers][0]();await tick();
  assert.match(f.q("feedback").textContent,/too long/);
  f.panel.releaseLocal=()=>false;
  await f.load(video("replacement"));
  assert.equal(f.q("notice").hidden,true);
  f.panel.releaseLocal=()=>{throw Error("Finish editing first.");};
  await f.load(video("replacement"));
  assert.match(f.q("feedback").textContent,/Finish editing/);
  assert.equal(f.local.video,original);assert.equal(f.local.fileId,fileId);
  assert.equal(f.opened.length,1);assert.equal(f.files.size,1);assert.equal(f.timers.size,0);
  assert.equal(f.revoked.length,5);
});
test("canceling or superseding an in-flight file read cannot overwrite a newer selection",async()=>{
  const f=setup();let finish;
  const stalled=video();
  stalled.slice=()=>({arrayBuffer:()=>new Promise(resolve=>{finish=resolve;})});
  const old=await f.load(stalled);
  assert.equal(f.q("cancel-loading").hidden,false);
  const latest=await f.load(video("latest"));
  finish(new Uint8Array([1]).buffer);await tick();
  assert.equal(f.local.video,latest);assert.equal(f.opened.length,1);
  assert.equal(old.paused,true);assert.equal(f.files.size,1);
  const canceled=f.choose(video("cancel this"));
  f.q("cancel-loading").onclick();
  canceled.dispatchEvent(new Event("loadeddata"));await tick();
  assert.equal(f.local.video,latest);assert.equal(f.files.size,1);
  assert.equal(f.timers.size,0);assert.equal(f.q("notice").hidden,true);
});
test("drop handles a single SRT only after video selection and respects an active edit",async()=>{
  const f=setup(),file=new File(["captions"],"creator.SRT");
  f.drop(file);assert.match(f.q("feedback").textContent,/video first/);
  f.drop(video(),file);assert.match(f.q("feedback").textContent,/one file/);
  assert.equal(f.imported.length,0);
  const active=await f.load(video());
  f.drop(file);assert.deepEqual(f.imported,[file]);
  f.panel.importSrt=()=>false;
  f.drop(file);assert.match(f.q("feedback").textContent,/Finish/);
  assert.equal(f.local.video,active);assert.equal(f.files.size,1);
});
test("pagehide cancels pending video loads and retires object URLs unless the page was cached",async()=>{
  const f=setup();await f.load(video());f.choose(video("pending"));
  const pageEvent=(type,persisted)=>f.window.dispatchEvent(Object.assign(new Event(type),{persisted}));
  pageEvent("pagehide",true);await tick();
  assert.equal(f.files.size,1);assert.equal(f.timers.size,0);
  pageEvent("pageshow",true);assert.equal(f.opened.length,2);
  pageEvent("pagehide",false);assert.equal(f.files.size,0);assert.equal(f.revoked.length,2);
});

test("a replacement that fails after the first frame during file identification cannot discard the open video",async()=>{
  const f=setup(),original=await f.load(video()),initial=f.local.fileId;
  const stalled=video("frame saved but the rest cannot play");
  let finish,releases=0;
  stalled.slice=()=>({arrayBuffer:()=>new Promise(resolve=>{finish=resolve;})});
  f.panel.releaseLocal=()=>{releases++;return true;};
  const next=await f.load(stalled);
  next.error={code:3};next.dispatchEvent(new Event("error"));
  finish(Uint8Array.of(8,1).buffer);await tick();
  assert.equal(releases,0);assert.equal(f.local.fileId,initial);
  assert.equal(f.local.video,original);assert.equal(f.files.size,1);
  assert.match(f.q("feedback").textContent,/couldn’t play/i);
});
