import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import {readFileSync} from "node:fs";

const source=file=>readFileSync(new URL("../"+file,import.meta.url),"utf8");
const markup=source("options.html");
async function openSettings({load=()=>({ok:true,model:"iris.5.glance"}),save=()=>({ok:true})}={}){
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
    if(message.type==="has-key")return {ok:true,available:false,remember:false};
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
