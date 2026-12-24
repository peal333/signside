import test from "node:test";
import assert from "node:assert/strict";
import "../core.js";
import {recognize,endpoint,isPublishableKey} from "../api.js";
const c=globalThis.SignSideCore;
const job=(status,extra={})=>({id:"slrtx_123",object:"sign.translation",status,...extra});
const json=(data,status=200)=>new Response(JSON.stringify(data),{status});
test("map clip times to original player and clamp out-of-range data",()=>{
  assert.deepEqual(c.cues({segments:[
    {start:4,end:5,text:" later "},{start:1.25,end:2.75,text:"Earlier"},
    {start:null,end:2,text:"Malformed"},{start:5,end:20,text:"Clipped"},
    {start:9,end:12,text:"Out of range"}]},12,6),
    [{start:13.25,end:14.75,text:"Earlier"},{start:16,end:17,text:"later"},{start:17,end:18,text:"Clipped"}]);
  assert.throws(()=>c.cues({},0,10),/segments array/);
});
test("sample captions stay labeled and SRT uses original time",()=>{
  assert.deepEqual(c.fixture(6,3).map(x=>[x.start,x.end]),[[6,7],[7,8],[8,9]]);
  assert(c.fixture(6,3).every(x=>x.text.startsWith("[Demo]")));
  assert.equal(c.srt([{start:3601.5,end:3602.125,text:"Hello\nworld"}]),"1\n01:00:01,500 --> 01:00:02,125\nHello world\n");
});
test("one versioned inline upload, then poll same ID until timed result",async()=>{
  const calls=[];
  const q=await recognize({key:"s8k_pk_fixture",payload:"AAAB",wait:async()=>{},request:async (url,options)=>{
    calls.push(options.method);
    assert.equal(options.headers.Authorization,"Bearer s8k_pk_fixture");
    assert.equal(options.redirect,"error");
    assert.equal(options.credentials,"omit");
    if(options.method==="POST"){
      assert.equal(url,endpoint);
      assert.match(options.headers["Idempotency-Key"],/^[\da-f-]{36}$/);
      assert.deepEqual(JSON.parse(options.body),{model:"iris.5.glance",input:{data:"AAAB",mime_type:"video/mp4"},response_format:"json"});
      return json(job("queued"),202);
    }
    assert.equal(url,endpoint+"/slrtx_123");
    assert.equal(options.body,undefined);
    return calls.length===2?json(job("in_progress")):json(job("completed",{segments:[{id:"x",start:0,end:1,text:"Hello"}],usage:{}}));
  }});
  assert.deepEqual(calls,["POST","GET","GET"]);
  assert.deepEqual(q,{segments:[{start:0,end:1,text:"Hello"}]});
});
test("no second upload on any initial HTTP failure",async()=>{
  for(const [status,match] of [[401,/did not accept/],[402,/credit/],[403,/did not accept/],[429,/rate limit/],[503,/HTTP 503/]]){
    let calls=0;
    await assert.rejects(recognize({key:"x",payload:"x",request:async()=>{calls++;return json({},status);}}),match);
    assert.equal(calls,1);
  }
});
test("never follow an arbitrary job ID, and never accept a different returned job",async()=>{
  await assert.rejects(recognize({key:"x",payload:"x",request:async()=>json(job("queued",{id:"https://another.test"}),202)}),/Unexpected .*job ID/);
  await assert.rejects(recognize({key:"x",payload:"x",wait:async()=>{},request:async(u,o)=>o.method==="POST"?json(job("queued"),202):json(job("completed",{id:"slrtx_other",segments:[]}))}),/different job/);
});
test("bounded polling; no retry on failed job; no key types other than publishable",async()=>{
  const calls=[];
  await assert.rejects(recognize({key:"x",payload:"x",wait:async()=>{},pollLimit:2,request:async(u,o)=>{calls.push(o.method);return json(job("queued"),o.method==="POST"?202:200);}}),/still pending/);
  assert.deepEqual(calls,["POST","GET","GET"]);
  await assert.rejects(recognize({key:"x",payload:"x",wait:async()=>{},request:async(u,o)=>o.method==="POST"?json(job("queued"),202):json(job("failed"))}),/was failed/);
  assert(isPublishableKey("s8k_pk_example-1"));
  for(const key of ["s8k_sk_x","s8k_admin_x","s8k_pk_a\nb","legacy"])assert.equal(isPublishableKey(key),false);
});

test("validate allowed capture presets and bound custom duration",()=>{
  for(const n of [5,10,15,30,60])assert.equal(c.durationSeconds(String(n),""),n);
  for(const n of [2,6,17,90,120])assert.equal(c.durationSeconds("custom",String(n)),n);
  for(const n of ["","1","121","1.5","NaN","Infinity"])assert.throws(()=>c.durationSeconds("custom",n),/whole-number duration/);
  assert.throws(()=>c.durationSeconds("6",""),/supported capture duration/);
  assert.equal(c.maxClipBytes,20000000);
});
