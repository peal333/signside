import test from "node:test";
import assert from "node:assert/strict";
import {createKeyStore} from "../key-store.js";
const dummy="s8k_pk_fixture";
const mock=(initial={})=>{
  function area(name,data){
    return {data,restricted:false,async setAccessLevel(opts){assert.equal(opts.accessLevel,"TRUSTED_CONTEXTS");this.restricted=true;},
      async get(keys){assert(this.restricted);return Object.fromEntries([].concat(keys).filter(k=>k in data).map(k=>[k,data[k]]));},
      async set(values){assert(this.restricted);Object.assign(data,values);},
      async remove(key){delete data[key];}};
  }
  return {local:area("local",initial),session:area("session",{})};
};
test("default remembered key survives new worker/browser and forget preserves preference",async()=>{
  const storage=mock();let keys=createKeyStore(storage);
  assert.deepEqual(await keys.get(),{key:null,remember:true});
  await keys.set(dummy,true);
  assert.equal(storage.local.data.apiKey,dummy);
  assert.equal(storage.session.data.apiKey,undefined);
  storage.session.data={}; // no session key was written
  keys=createKeyStore(storage);
  assert.deepEqual(await keys.get(),{key:dummy,remember:true});
  await keys.clear();
  assert.deepEqual(await keys.get(),{key:null,remember:true});
});
test("unchecked preference survives restart, clears persisted copy; blank saves move the existing key",async()=>{
  const storage=mock();let keys=createKeyStore(storage);
  await keys.set(dummy,true);
  await keys.set("",false);
  assert.equal(storage.local.data.apiKey,undefined);assert.equal(storage.local.data.rememberKey,false);
  assert.equal(storage.session.data.apiKey,dummy);
  assert.deepEqual(await keys.get(),{key:dummy,remember:false});
  const restarted=mock({...storage.local.data});keys=createKeyStore(restarted);
  assert.deepEqual(await keys.get(),{key:null,remember:false});
  await keys.set(dummy,false);await keys.set("",true);
  assert.deepEqual(await keys.get(),{key:dummy,remember:true});
  assert.equal(restarted.session.data.apiKey,undefined);
});
test("a failed move to remembered storage preserves the session key and can be retried",async()=>{
  const storage=mock(),keys=createKeyStore(storage);
  await keys.set(dummy,false);
  const write=storage.local.set;
  storage.local.set=async()=>{throw Error("Local storage full");};
  await assert.rejects(keys.set("",true),/Local storage full/);
  assert.equal(storage.session.data.apiKey,dummy);
  assert.deepEqual(storage.local.data,{rememberKey:false});
  assert.deepEqual(await keys.get(),{key:dummy,remember:false});
  storage.local.set=write;
  await keys.set("",true);
  assert.equal(storage.session.data.apiKey,undefined);
  assert.deepEqual(storage.local.data,{apiKey:dummy,rememberKey:true});
});
test("a failed move to session storage preserves the remembered key until the move succeeds",async()=>{
  const storage=mock(),keys=createKeyStore(storage);
  await keys.set(dummy,true);
  const write=storage.session.set;
  storage.session.set=async()=>{throw Error("Session storage unavailable");};
  await assert.rejects(keys.set("",false),/Session storage unavailable/);
  assert.deepEqual(await keys.get(),{key:dummy,remember:true});
  assert.equal(storage.session.data.apiKey,undefined);
  storage.session.set=write;
  await keys.set("",false);
  assert.equal(storage.local.data.apiKey,undefined);
  assert.deepEqual(await keys.get(),{key:dummy,remember:false});
});
test("forget clears both stores even if stale copies exist, and preserves unchecked preference",async()=>{
  const storage=mock({rememberKey:false,apiKey:dummy});storage.session.data.apiKey=dummy;
  const keys=createKeyStore(storage);await keys.clear();
  assert.deepEqual(await keys.get(),{key:null,remember:false});
  assert.equal(storage.local.data.apiKey,undefined);assert.equal(storage.session.data.apiKey,undefined);
});
test("reject invalid keys and fail closed if access cannot be restricted",async()=>{
  const storage=mock();const keys=createKeyStore(storage);
  await assert.rejects(keys.set("s8k_sk_fixture",true),/publishable key/);
  assert.equal(storage.local.data.apiKey,undefined);
  const bad=mock({apiKey:dummy});bad.local.setAccessLevel=async()=>{throw Error("denied")};
  await assert.rejects(createKeyStore(bad).get(),/restrict API key storage/);
});

test("worker accepts key changes only from options and returns no key to content",async()=>{
  const storage=mock();
  let listener;
  const notices=[];
  globalThis.chrome={
    tabs:{async sendMessage(tabId,message,options){
      notices.push({tabId,message,options});throw Error("Document closed");
    }},
    storage,
    action:{onClicked:{addListener(){}}},
    runtime:{id:"fake-extension",getURL:path=>"chrome-extension://fake-extension/"+path,
      onMessage:{addListener(fn){listener=fn;}}}
  };
  await import("../worker.js");
  const options={id:"fake-extension",url:"chrome-extension://fake-extension/options.html"};
  const page={id:"fake-extension",tab:{id:7},documentId:"doc-A",frameId:0,url:"http://127.0.0.1/"};
  const call=(m,s)=>new Promise((resolve,reject)=>{if(!listener(m,s,resolve))reject(Error("Not accepted"));});
  assert.equal(listener({type:"set-key",key:dummy,remember:true},page,()=>{}),false);
  assert.deepEqual(await call({type:"has-key"},options),{ok:true,available:false,remember:true});
  assert.deepEqual(await call({type:"set-key",key:dummy,remember:true},options),{ok:true});
  assert.deepEqual(await call({type:"has-key"},page),{ok:true,available:true});
  const originalFetch=globalThis.fetch;let requestCount=0;
  globalThis.fetch=async(url,options)=>{
    requestCount++;
    assert.equal(options.method,"POST");
    assert.equal(JSON.parse(options.body).input.data.length,12000000);
    return new Response(JSON.stringify({id:"slrtx_fixture",object:"sign.translation",status:"completed",segments:[{start:0,end:1,text:"test"}]}),{status:202});
  };
  try{
    assert.equal((await call({type:"recognize",confirmed:true,model:"iris.5.glance",requestId:17,data:"A".repeat(12000000)},page)).ok,true);
    assert.equal((await call({type:"recognize",confirmed:true,model:"iris.5.glance",data:"A".repeat(26666672)},page)).ok,false);
    assert.equal(requestCount,1);
    assert.deepEqual(notices,[{tabId:7,options:{documentId:"doc-A"},
      message:{type:"translation-progress",requestId:17,stage:"sending",sequence:1}}]);
  }finally{globalThis.fetch=originalFetch;}

  assert.deepEqual(await call({type:"set-key",key:"",remember:false},options),{ok:true});
  assert.deepEqual(await call({type:"has-key"},options),{ok:true,available:true,remember:false});
  assert.equal(storage.local.data.apiKey,undefined);
  assert.deepEqual(await call({type:"clear-key"},options),{ok:true});
  assert.deepEqual(await call({type:"has-key"},options),{ok:true,available:false,remember:false});
  const videoPage={...page,url:"https://www.youtube.com/watch?v=TwwryRXeJ5I"};
  const args={href:videoPage.url,source:"blob:https://www.youtube.com/example",duration:90,mode:"live"};
  const draft={ranges:[{start:0,end:4}],cues:[{start:0,end:4,text:"already paid"}]};
  assert.equal((await call({type:"draft-load",...args,mode:"offline"},videoPage)).ok,true);
  assert.equal((await call({type:"draft-load",...args,mode:"demo"},videoPage)).ok,false);
  const saved=await call({type:"draft-save",...args,revision:null,draft},videoPage);
  assert.equal(saved.ok,true);
  assert.deepEqual((await call({type:"draft-load",...args},videoPage)).draft,draft);
  assert.equal((await call({type:"draft-delete",...args,revision:saved.revision},videoPage)).ok,true);
  assert.equal((await call({type:"draft-load",...args},videoPage)).draft,null);
  assert.equal(listener({type:"draft-load",...args},{...videoPage,frameId:1},()=>{}),false);
  delete globalThis.chrome;
});

test("only Settings may update a model, with a local Glance default and no key or draft changes",async()=>{
  const options={id:"isolated",url:"chrome-extension://isolated/options.html"};
  const page={id:"isolated",tab:{id:9},frameId:0,url:"https://example.test/lesson"};
  let listener;
  const boot=async (name,storage)=>{
    globalThis.chrome={storage,action:{onClicked:{addListener(){}}},runtime:{
      id:"isolated",getURL:path=>"chrome-extension://isolated/"+path,onMessage:{addListener(fn){listener=fn;}}
    }};
    await import("../worker.js?test="+name);
  };
  const send=(m,s=options)=>new Promise(resolve=>{
    if(!listener(m,s,resolve))resolve("rejected");
  });
  const originalFetch=globalThis.fetch;
  const previous={rememberKey:false,unrelatedDraft:{cues:[{start:0,end:1,text:"draft"}]}};
  const posted=[];
  globalThis.fetch=async (_,options)=>{
    assert.equal(options.method,"POST");
    posted.push(JSON.parse(options.body).model);
    return new Response(JSON.stringify({id:"slrtx_fixture",object:"sign.translation",status:"completed",segments:[]}),{status:202});
  };
  try{
    const s=mock(structuredClone(previous));
    s.session.data.apiKey=dummy;
    await boot("legacy",s);
    const read={type:"get-model"},write={type:"set-model",model:"iris.5.gaze"};
    assert.deepEqual(await send(read),{ok:true,model:"iris.5.glance"});
    assert.deepEqual(s.local.data,previous);
    assert.equal(await send(write,page),"rejected");
    assert.equal(await send(write,{...options,id:"another"}),"rejected");
    assert.equal(await send(read,{...page,frameId:1}),"rejected");
    const confirmed={type:"recognize",confirmed:true,data:"A".repeat(40)};
    for(const bad of ["iris.5.new","toString","__proto__","",false,null,[],{},undefined]){
      s.local.data.recognitionModel=bad;
      assert.deepEqual(await send(read,page),{ok:true,model:"iris.5.glance"});
      assert.equal((await send({...write,model:bad})).ok,false);
      assert.equal((await send({...confirmed,model:bad},page)).ok,false);
    }
    assert.equal(posted.length,0);
    const models=["iris.5.glimpse","iris.5.glance","iris.5.view","iris.5.gaze"];
    for(const model of models){
      assert.deepEqual(await send({...write,model}),{ok:true});
      const snapshot=await send(read,page);
      assert.deepEqual(snapshot,{ok:true,model});
      await send({...write,model:model===models[3]?models[0]:models[3]});
      assert.equal((await send({...confirmed,model:snapshot.model},page)).ok,true);
    }
    assert.deepEqual(posted,models);
    assert.deepEqual(s.session.data,{apiKey:dummy});
    assert.deepEqual(s.local.data,{...previous,recognitionModel:models[0]});
    const restarted=mock(structuredClone(s.local.data));
    await boot("restarted",restarted);
    assert.deepEqual(await send(read),{ok:true,model:models[0]});
    assert.deepEqual(await send({type:"has-key"}),{ok:true,available:false,remember:false});
    await send({type:"clear-key"});
    assert.deepEqual(await send(read),{ok:true,model:models[0]});
    restarted.local.set=async()=>{throw Error("storage unavailable")};
    assert.equal((await send(write)).ok,false);
    assert.equal((await send(read)).model,models[0]);
    assert.deepEqual(posted,models);
  }finally{globalThis.fetch=originalFetch;delete globalThis.chrome;}
});

test("Settings notifies open tabs without sharing key material, and a forced offline worker never submits",async()=>{
  const storage=mock();let listener,openPanel,injected;
  const options={id:"notification",url:"chrome-extension://notification/options.html"};
  const video={id:"notification",tab:{id:1},frameId:0,url:"https://site.test/clip"};
  const notices=[];
  globalThis.chrome={
    storage,action:{onClicked:{addListener(fn){openPanel=fn;}},async setBadgeText(){}},
    scripting:{async executeScript(args){injected=args;}},
    tabs:{async query(){return [{id:1},{id:2},{}];},async sendMessage(id,message,options){
      notices.push({id,message,options});if(id===2)throw Error("No panel");
    }},
    runtime:{id:"notification",getURL:path=>"chrome-extension://notification/"+path,
      onMessage:{addListener(fn){listener=fn;}}}
  };
  await import("../worker.js?test=announce");
  const call=(m,s=options)=>new Promise((resolve,reject)=>{if(!listener(m,s,resolve))reject(Error("Not accepted"));});
  const originalFetch=globalThis.fetch,core=globalThis.SignSideCore,originalForce=core.debugOffline;
  let calls=0;
  try{
    await openPanel({id:1});
    assert.deepEqual(injected,{target:{tabId:1},files:["core.js","subtitles.js","panel.js","editor.js","content.js"]});
    assert.equal((await call({type:"set-key",key:dummy,remember:true})).ok,true);
    core.debugOffline=true;
    globalThis.fetch=async()=>{calls++;throw Error("must stay offline");};
    const response=await call({type:"recognize",model:core.defaultModel,confirmed:true,data:"A".repeat(64)},video);
    assert.equal(response.ok,false);assert.match(response.error,/Offline testing is forced/);
    assert.equal(calls,0);
    assert.equal((await call({type:"clear-key"})).ok,true);
    await new Promise(resolve=>setImmediate(resolve));
    assert.deepEqual(notices,[1,2,1,2].map(id=>({id,message:{type:"key-settings-changed"},options:{frameId:0}})));
    assert.doesNotMatch(JSON.stringify(notices),/s8k_pk_/);
  }finally{
    core.debugOffline=originalForce;globalThis.fetch=originalFetch;delete globalThis.chrome;
  }
});

test("the toolbar and Open local video launch the packaged player, without changing extension permissions",async()=>{
  const created=[],injected=[],badges=[];
  const id="local-player",url="chrome-extension://"+id+"/local.html";
  let listen,action;
  globalThis.chrome={
    storage:mock(),
    action:{onClicked:{addListener(fn){action=fn;}},async setBadgeText(x){badges.push(x);}},
    scripting:{async executeScript({target}){injected.push(target.tabId);if(target.tabId===9)throw Error("Restricted page");}},
    tabs:{async create(tab){created.push(tab);}},
    runtime:{id,getURL:name=>"chrome-extension://"+id+"/"+name,onMessage:{addListener(fn){listen=fn;}}}
  };
  try{
    await import("../worker.js?test=launchLocal");
    const page={id,frameId:0,tab:{id:8},url:"https://example.test"};
    const player={...page,url};
    const call=(m,s)=>new Promise(resolve=>assert.equal(listen(m,s,resolve),true));
    await action({id:8,url:page.url});
    assert.deepEqual(created,[]);
    await action({id:9,url:"chrome://newtab/"});
    assert.deepEqual(created,[{url}]);
    await action({id:10,url});
    await action({id:11,url:"file:///projects/creator.mp4"});
    await action({id:9,url:page.url});
    assert.deepEqual(injected,[8,9]);
    assert.deepEqual(badges,[{tabId:8,text:""}]);
    assert.deepEqual(await call({type:"open-local"},page),{ok:true});
    assert.deepEqual(created,[{url},{url},{url},{url}]);
    assert.deepEqual(await call({type:"has-key"},player),{ok:true,available:false});
    for(const type of ["set-key","clear-key","set-model"])
      assert.equal(listen({type},player,()=>{}),false);
    for(const invalid of [{id:"other"},{frameId:1},{url:url+"?tab=1"},{url:"file:///home/clip.mp4"},{tab:undefined}])
      assert.equal(listen({type:"draft-load"},{...player,...invalid},()=>{}),false);
    const fields={href:url,fileId:"4".repeat(64),mode:"manual",duration:90};
    const draft={ranges:[{start:0,end:90}],cues:[{start:0,end:2,text:"My words"}]};
    const saved=await call({...fields,type:"draft-save",draft,revision:null},player);
    assert.equal(saved.ok,true);
    assert.deepEqual((await call({...fields,type:"draft-load"},player)).draft,draft);
    assert.equal((await call({...fields,type:"recognize"},player)).ok,false);
  }finally{delete globalThis.chrome;}
});
test("local progress and settings notifications carry no media, name, text or key",async()=>{
  const notices=[],requests=[];
  const id="local-progress",url="chrome-extension://"+id+"/";
  let listen;
  const original=globalThis.fetch;
  globalThis.chrome={
    storage:mock(),action:{onClicked:{addListener(){}}},
    tabs:{async query(){return [];},async sendMessage(){assert.fail("Local progress uses the extension channel.");}},
    runtime:{id,getURL:name=>url+name,onMessage:{addListener(fn){listen=fn;}},async sendMessage(m){notices.push(m);}}
  };
  try{
    await import("../worker.js?test=localProgress");
    const player={id,url:url+"local.html",tab:{id:2},frameId:0,documentId:"local-document"};
    const call=(m,s=player)=>new Promise(resolve=>assert.equal(listen(m,s,resolve),true));
    globalThis.fetch=async(_url,options)=>{
      requests.push(JSON.parse(options.body));
      return new Response(JSON.stringify({id:"slrtx_fixture",object:"sign.translation",status:"completed",
        segments:[{start:0,end:1,text:"Mock transcription"}]}),{status:202});
    };
    const m={type:"recognize",data:"A".repeat(48),model:"iris.5.glance",requestId:1,recipient:"tab-a"};
    await call({type:"set-key",key:dummy,remember:false},{id,url:url+"options.html"});
    assert.equal((await call({...m})).ok,false);
    assert.equal(requests.length,0);
    assert.equal((await call({...m,confirmed:true})).ok,true);
    assert.equal(requests.length,1);
    assert.equal(requests[0].input.data,m.data);
    assert.deepEqual(notices,[{type:"key-settings-changed"},
      {type:"translation-progress",requestId:1,stage:"sending",sequence:1,recipient:"tab-a"}]);
  }finally{globalThis.fetch=original;delete globalThis.chrome;}
});
