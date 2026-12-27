import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import {readFileSync} from "node:fs";

const source=file=>readFileSync(new URL("../"+file,import.meta.url),"utf8");
const markup=source("options.html");
async function openSettings({
  load=()=>({ok:true,model:"iris.5.glance"}),save=()=>({ok:true}),
  loadKey=()=>({ok:true,available:false,remember:false}),saveKey=()=>({ok:true})
}={}){
  const elements=new Map();
  const q=id=>{
    if(!elements.has(id))elements.set(id,{id,dataset:{},value:"",textContent:""});
    return elements.get(id);
  };
  const model=q("model"),calls=[],options=[];
  model.disabled=true;
  model.add=option=>options.push(option);
  const runtime={async sendMessage(message){
    calls.push(message);
    if(message.type==="get-model")return load();
    if(message.type==="set-model")return save(message.model);
    if(message.type==="has-key")return loadKey();
    if(message.type==="set-key")return saveKey(message);
    throw Error("Unexpected message");
  }};
  const context=vm.createContext({chrome:{runtime},document:{getElementById:q},
    Option:class{constructor(text,value){Object.assign(this,{text,value});}}});
  vm.runInContext(source("core.js"),context);
  vm.runInContext(source("options.js"),context);
  await new Promise(resolve=>setImmediate(resolve));
  const select=value=>{model.value=value;return model.onchange();};
  return {q,model,select,calls,options,status:q("model-status")};
}

test("Settings cannot promote a session key while its saved preference is loading",async()=>{
  let finishLoad;
  const pending=new Promise(resolve=>{finishLoad=resolve;});
  const {q,calls,model}=await openSettings({loadKey:()=>pending});
  assert.equal(model.disabled,false);
  assert.equal(q("save").disabled,true);
  assert.equal(q("remember").disabled,true);
  await q("save").onclick();
  assert.equal(calls.some(m=>m.type==="set-key"),false);
  finishLoad({ok:true,available:true,remember:false});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(q("remember").checked,false);
  assert.equal(q("remember").disabled,false);
  assert.equal(q("save").disabled,false);
  await q("save").onclick();
  assert.deepEqual(calls.filter(m=>m.type==="set-key").map(m=>m.remember),[false]);
});

test("an unavailable key preference leaves saving disabled without blocking model settings",async()=>{
  for(const loadKey of [()=>({ok:true,available:true}),()=>{throw Error("Storage unavailable");}]){
    const {q,calls,model}=await openSettings({loadKey});
    assert.equal(q("save").disabled,true);
    assert.equal(q("remember").disabled,true);
    assert.equal(q("clear").disabled,false);
    assert.equal(model.disabled,false);
    assert.match(q("status").textContent,/reopen settings/i);
    await q("save").onclick();
    assert.equal(calls.some(m=>m.type==="set-key"),false);
  }
});

test("key changes cannot overlap and a failed save can be corrected and retried",async()=>{
  let complete;
  const {q,calls}=await openSettings({saveKey:()=>new Promise(resolve=>{complete=resolve;})});
  q("key").value="invalid";
  const work=q("save").onclick();
  assert.equal(q("save").disabled,true);
  assert.equal(q("clear").disabled,true);
  assert.equal(q("remember").disabled,true);
  await q("save").onclick();await q("clear").onclick();
  assert.deepEqual(calls.map(m=>m.type),["has-key","get-model","set-key"]);
  complete({ok:false,error:"Check the key"});
  await work;
  assert.equal(q("save").disabled,false);
  assert.equal(q("key").value,"invalid");
  assert.match(q("status").textContent,/Check the key/);
  q("key").value="s8k_pk_example";
  const retry=q("save").onclick();
  complete({ok:true});await retry;
  assert.equal(q("key").value,"");
  assert.equal(q("remember").checked,false);
});

test("Settings identifies four models, saves changes without a key and reopens with the saved choice",async()=>{
  assert.match(markup,/<label for="model"[^>]*>Recognition model<\/label>/);
  assert.match(markup,/<select id="model" aria-describedby="model-help model-status" disabled>/);
  assert.match(markup,/id="model-status" role="status" aria-atomic="true"/);
  let stored="iris.5.glance";
  const prefs={load:()=>({ok:true,model:stored}),save:value=>{stored=value;return {ok:true};}};
  const {model,select,options,calls,status,q}=await openSettings(prefs);
  assert.equal(model.disabled,false);
  assert.equal(model.value,"iris.5.glance");
  assert.deepEqual(options.map(o=>o.value),["iris.5.glimpse","iris.5.glance","iris.5.view","iris.5.gaze"]);
  assert.match(options[1].text,/Glance \(default\)/);
  for(const [index,match] of [/Fastest/,/Balances/,/short-utterance/,/long-form/].entries()){
    await select(options[index].value);
    assert.match(q("model-help").textContent,match);
    assert.match(status.textContent,/saved on this device for your next capture/);
  }
  assert.deepEqual(calls.map(c=>c.type),["has-key","get-model",...Array(4).fill("set-model")]);
  assert.equal((await openSettings(prefs)).model.value,"iris.5.gaze");
});

test("rapid keyboard changes keep the select enabled, serialize writes and roll back a failed save",async()=>{
  const writes=[];
  const {model,select,status}=await openSettings({save:value=>new Promise(done=>writes.push({value,done}))});
  const first=select("iris.5.view");
  const last=select("iris.5.gaze");
  await Promise.resolve();
  assert.equal(model.disabled,false);
  assert.equal(writes.length,1);
  assert.equal(writes[0].value,"iris.5.view");
  writes[0].done({ok:true});
  await first;
  assert.equal(model.value,"iris.5.gaze");
  assert.match(status.textContent,/Saving/);
  assert.equal(writes[1].value,"iris.5.gaze");
  writes[1].done({ok:false,error:"Private failure detail"});
  await last;
  assert.equal(model.value,"iris.5.view");
  assert.equal(status.dataset.error,"true");
  assert.doesNotMatch(status.textContent,/Private failure/);
  await select("unsupported");
  assert.equal(writes.length,2);
  assert.equal(model.value,"iris.5.view");
});

test("Settings leaves an unavailable model blank and disables changes",async()=>{
  for(const load of [()=>({ok:true,model:"untrusted"}),()=>{throw Error("offline");}]){
    const {model,status,calls}=await openSettings({load});
    assert.equal(model.disabled,true);
    assert.equal(model.value,"");
    assert.match(status.textContent,/Could not load/);
    assert.equal(calls.some(m=>m.type==="set-model"),false);
  }
});
