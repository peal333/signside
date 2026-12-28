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
  assert(c.fixture(6,3).every(x=>x.text.startsWith("[Sample]")));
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
test("a completed translation preserves every timed segment through SRT export beyond 80 cues",async()=>{
  const segments=Array.from({length:90},(_,i)=>({start:i,end:i+1,text:"Caption "+(i+1)}));
  const result=await recognize({key:"fake",payload:"AAAB",request:async()=>json(job("completed",{
    segments:[null,...segments.map(segment=>({...segment,extra:"ignored"}))]
  }),202)});
  assert.equal(result.segments.length,90);
  assert.deepEqual(result.segments,segments);
  const srt=c.srt(c.cues(result,12,90));
  assert.equal(srt.trim().split("\n\n").length,90);
  assert.match(srt,/90\n00:01:41,000 --> 00:01:42,000\nCaption 90\n$/);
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
  await assert.rejects(recognize({key:"x",payload:"x",wait:async()=>{},request:async(u,o)=>o.method==="POST"?json(job("queued"),202):json(job("failed"))}),/translation failed/);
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

test("clock and draft duration labels handle hours and unavailable times",()=>{
  assert.equal(c.clock(32.99),"0:32");assert.equal(c.clock(165),"2:45");
  assert.equal(c.clock(3601.22),"1:00:01");assert.equal(c.clock(0),"0:00");
  assert.equal(c.clock(NaN),"–:––");assert.equal(c.span(165),"2m 45s");
  assert.equal(c.span(.9),"<1s");assert.equal(c.span(7200),"2h");
});
test("draft timeline is a clipped union, never a sum of phrases or overlaps",()=>{
  const ranges=[{start:20,end:60},{start:8,end:15},{start:-2,end:4},{start:12,end:18},{start:8,end:9}];
  const t=c.draftTimeline(ranges,30);
  assert.equal(t.covered,24);
  assert.deepEqual(t.segments,[{start:0,end:4},{start:8,end:18},{start:20,end:30}]);
  assert.deepEqual(t.gaps,[{start:4,end:8},{start:18,end:20}]);
  assert.deepEqual(c.nextGap(t),{start:4,end:8});
  assert.equal(ranges[0].end,60);
  for(const duration of [NaN,Infinity,0,-1,undefined])assert.equal(c.draftTimeline(ranges,duration),null);
});
test("earliest usable gap respects tiny holes, seekable windows and the final two seconds",()=>{
  const t=c.draftTimeline([{start:1.999,end:9},{start:11,end:14},{start:18,end:20}],21.5);
  assert.deepEqual(c.nextGap(t),{start:9,end:11});
  const buffered={length:2,start:i=>[10,15][i],end:i=>[11,17.5][i]};
  assert.deepEqual(c.nextGap(t,buffered),{start:15,end:17.5});
  assert.equal(c.nextGap(t,{length:0}),null);
  assert.equal(c.nextGap(c.draftTimeline([{start:0,end:5}],6.999)),null);
  assert.deepEqual(c.nextGap(c.draftTimeline([{start:0,end:5}],7)),{start:5,end:7});
  assert.deepEqual(c.nextGap(c.draftTimeline([],90)),{start:0,end:90});
});

test("exact two-second gaps survive rounding in either direction without admitting a shorter gap",()=>{
  for(const [start,end] of [[2.1,4.1],[.131,2.131],[.137+5,7.137],[.005301,2.005301]]){
    assert.equal(c.hasCaptureTime(start,end),true);
    assert.equal(c.hasCaptureTime(start,end-.000001),false);
    const timeline=c.draftTimeline([{start:0,end:start},{start:end,end:end+3}],end+3);
    assert.deepEqual(c.nextGap(timeline),{start,end});
  }
});
test("the actual media endpoint bounds sample and provider captions without moving an interior phrase",()=>{
  const offset=.137,end=5.137,duration=end-offset;
  const first=1.234567890123;
  assert.notEqual(offset+duration,end);
  assert.equal(c.fixture(offset,duration,end).at(-1).end,end);
  const result=c.cues({segments:[
    {start:first,end:2,text:"Interior"},
    {start:2,end:6,text:"Tail"},
    {start:duration,end:6,text:"Outside"}
  ]},offset,duration,end);
  assert.deepEqual(result,[
    {start:offset+first,end:offset+2,text:"Interior"},
    {start:offset+2,end,text:"Tail"}
  ]);
});

test("report only confirmed stage changes, without additional polls or provider details",async()=>{
  const states=["queued","queued","in_progress","in_progress","completed"],events=[];
  const response=await recognize({key:"x",payload:"x",wait:async()=>{},
    onStage:stage=>events.push(stage),
    request:async(u,o)=>{
      events.push(o.method);
      return json(job(states.shift(),{segments:[],private_detail:"ignored"}),o.method==="POST"?202:200);
    }});
  assert.deepEqual(events,["sending","POST","queued","GET","GET","in_progress","GET","GET"]);
  assert.deepEqual(response,{segments:[]});
});
test("never report progress for a mismatched job or include response details on failure",async()=>{
  for(const [next,expected] of [
    [job("in_progress",{id:"slrtx_wrong"}),/different job/],
    [job("canceled"),/was canceled/],
    [job("failed"),/translation failed/],
    [job("unknown_private_status"),/unknown job status/]
  ]){
    const stages=[],methods=[];
    await assert.rejects(recognize({key:"x",payload:"x",wait:async()=>{},onStage:s=>stages.push(s),
      request:async(u,o)=>{
        methods.push(o.method);
        return o.method==="POST"?json(job("queued"),202):json({...next,error:"private_detail"});
      }}),error=>{
        assert.match(error.message,expected);
        assert.match(error.message,/Check usage/);
        assert.doesNotMatch(error.message,/slrtx_|private/);
        return true;
      });
    assert.deepEqual(stages,["sending","queued"]);
    assert.deepEqual(methods,["POST","GET"]);
  }
});
test("an unavailable listener cannot cause a resend, extra poll or false completion on timeout",async()=>{
  const controller=new AbortController(),methods=[],stages=[];
  await assert.rejects(recognize({key:"x",payload:"x",signal:controller.signal,
    onStage:stage=>{stages.push(stage);throw Error("listener closed");},
    wait:async()=>controller.abort(),
    request:async(u,o)=>{methods.push(o.method);return json(job("in_progress"),202);}
  }),/may still complete and use quota/);
  assert.deepEqual(methods,["POST"]);assert.deepEqual(stages,["sending","in_progress"]);
});

test("seek targets respect finite source bounds, holes, direction and unavailable windows",()=>{
  const windows={length:3,start:i=>[3,13,20][i],end:i=>[7,16,35][i]};
  const target=(t,d=0)=>c.seekTarget(windows,30,t,d);
  assert.equal(target(-50),3);assert.equal(target(99),30);
  assert.equal(target(5.75),5.75);assert.equal(target(7),7);
  assert.equal(target(8),7);assert.equal(target(12),13);
  assert.equal(target(8,1),13);assert.equal(target(12,-1),7);
  assert.equal(target(19,-1),16);assert.equal(target(18,1),20);
  for(const length of [NaN,Infinity,-2,0,2])assert.equal(c.seekTarget(windows,length,3),null);
  for(const unavailable of [undefined,{length:0},{length:1,start:()=>4,end:()=>4},
    {length:1,start:()=>NaN,end:()=>5}])assert.equal(c.seekTarget(unavailable,30,8),null);
  assert.equal(target(NaN),null);
});

test("translation accepts exactly the four documented IRIS model aliases before any network call",async()=>{
  const models=["iris.5.glimpse","iris.5.glance","iris.5.view","iris.5.gaze"];
  assert.equal(c.defaultModel,"iris.5.glance");
  assert.deepEqual(Object.keys(c.recognitionModels),models);
  const sent=[];
  const request=async(url,options)=>{
    assert.equal(url,endpoint);
    sent.push(JSON.parse(options.body).model);
    return json(job("completed",{segments:[]}),202);
  };
  for(const model of models)await recognize({key:"fake",payload:"AAAB",model,request});
  assert.deepEqual(sent,models);
  for(const model of [null,{},["iris.5.view"],"iris.5.glance ","IRIS.5.VIEW","constructor","slr.4.md"]){
    await assert.rejects(recognize({key:"fake",payload:"AAAB",model,request}),/Unsupported recognition model/);
  }
  assert.deepEqual(sent,models);
});

test("length is preserved across recognition, normalization, edits and SRT, including a split surrogate at index 600",async()=>{
  for(const text of ["word ".repeat(120)+"END","x".repeat(599)+"🌻 and a sentence at the end.","a".repeat(42000)+" Last."]){
    const result=await recognize({key:"fake",payload:"AAAB",request:async()=>json(job("completed",{
      segments:[{start:0,end:4,text}]}),202)});
    const [cue]=c.cues(result,7,4);
    assert.equal(cue.text,text);
    assert.equal(c.editedText(text,false),text);
    assert.equal(c.editedText(text,true),"[Sample] "+text);
    assert.equal(c.editedText("[Sample] "+text,true),"[Sample] "+text);
    assert.equal(c.srt([cue]),"1\n00:00:07,000 --> 00:00:11,000\n"+text+"\n");
  }
});

test("caption clocks accept video, SRT and seconds notation with millisecond precision",()=>{
  for(const [input,time] of [["0",0],[" 1.04 ",1.04],[".25",.25],["1:23.500",83.5],
    ["01:02:03,456",3723.456],["0:10.05",10.05],["120:45",7245],["0,001",.001]]){
    assert.equal(c.parseCueTime(input),time,input);
  }
  for(const input of [""," ","1e4","a","1:","-1","0:60","0:0:60","1:60:00","1:2:3:4",":0","1..0","1.0001","1:2.3.4","Infinity",null]){
    assert.equal(c.parseCueTime(input),null,String(input));
  }
  for(const value of [0,.001,59.999,60,3599.999,3600,600001.235]){
    assert.equal(c.parseCueTime(c.cueClock(value)),value);
  }
  assert.equal(c.cueClock(59.9998),"1:00.000");
});

test("timing validation rejects overlap, zero length and clip escapes, preserving exact fractional edges",()=>{
  const range={start:1.00023,end:10.0002};
  const left={start:1.00023,end:4.12345},right={start:7.9998,end:8.4};
  const others=[left,right];
  assert.deepEqual(c.cueTiming(range,others,"4.123","8"),{start:left.end,end:right.start});
  assert.deepEqual(c.cueTiming(range,others,"8.4","10"),{start:8.4,end:range.end});
  assert.deepEqual(c.cueTiming(range,[],"1","4.123",left),left);
  assert.throws(()=>c.cueTiming(range,others,"4","6"),/overlap/);
  assert.throws(()=>c.cueTiming(range,others,"8.1","9"),/overlap/);
  for(const [a,b] of [["x","6"],["4",""],["6","5"],["6","6"],["0","3"],["7","11"]]){
    assert.throws(()=>c.cueTiming(range,[],a,b));
  }
});

test("caption gaps use the playhead, then the earliest available time, ignoring invisible rounding gaps",()=>{
  const range={start:10,end:20};
  const cues=[{start:10,end:13}];
  assert.deepEqual(c.captionGap(range,cues,19),{start:13,end:20});
  cues.push({start:15,end:18});
  assert.deepEqual(c.captionGap(range,cues,19),{start:18,end:20});
  assert.deepEqual(c.captionGap(range,cues,10),{start:13,end:15});
  assert.equal(c.captionGap(range,[{start:10,end:14},{start:14.0001,end:20}],19),null);
});

test("split suggestions use the cursor and keep emoji, unbroken words and provider labels intact",()=>{
  const words="Welcome 🧑🏽‍🦻 today we’ll practice fingerspelling.";
  assert.deepEqual(c.splitText(words,false,8),["Welcome","🧑🏽‍🦻 today we’ll practice fingerspelling."]);
  assert.deepEqual(c.splitText("[Sample] "+words,true,17),["Welcome","🧑🏽‍🦻 today we’ll practice fingerspelling."]);
  assert.deepEqual(c.splitText("J-O-R-D-A-N",true,4),["J-O-R-D-A-N",""]);
  assert.deepEqual(c.splitText("A 🧑🏽‍🦻 B",false,4),["A","🧑🏽‍🦻 B"]);
  assert.deepEqual(c.splitText("🧑🏽‍🦻",false,2),["🧑🏽‍🦻",""]);
  assert.deepEqual(c.splitText("[Sample] offered as text",false,8),["[Sample]","offered as text"]);
  for(const text of ["word ".repeat(120)+"END","x".repeat(6000),"One two three four",words]){
    for(const pos of [0,11,599,text.length,undefined]){
      const parts=c.splitText(text,false,pos);
      assert.equal(parts.filter(Boolean).join(" "),text);
    }
  }
});
test("splits keep the exact outer boundaries and both lines must survive at SRT precision",()=>{
  const cue={start:3.000125,end:5.99989};
  assert.equal(c.splitPoint(cue,5.6),5.6);
  assert.equal(c.splitPoint(cue,5.95),4.5);
  assert.equal(c.splitPoint(cue,22),4.5);
  assert.equal(c.splitPoint({start:10,end:10.001},10.001),null);
  assert.equal(c.splitPoint({start:10,end:10.002},10.001),10.001);
  assert.deepEqual(c.splitCue(cue,"0:03.001","First","[Sample] Last",true),[
    {start:cue.start,end:3.001,text:"[Sample] First"},
    {start:3.001,end:cue.end,text:"[Sample] Last"}
  ]);
  for(const time of ["",3,6,6.1,2,"oops","3.0001"])
    assert.throws(()=>c.splitCue(cue,time,"a","b",false),/split time/);
  assert.throws(()=>c.splitCue(cue,"4","a","[Sample]",true),/both captions/);
  assert.throws(()=>c.splitCue(cue,"4","","b",false),/both captions/);
});

test("an exact two-second decimal gap is available while even a millisecond less is not",()=>{
  const timeline=c.draftTimeline([{start:0,end:2.1},{start:4.1,end:8}],8);
  assert(4.1-2.1<2);
  assert.equal(c.span(4.1-2.1),"2s");
  assert.equal(c.span(4.099-2.1),"1.9s");
  assert.deepEqual(c.nextGap(timeline,{length:1,start:()=>2.1,end:()=>4.1}),{start:2.1,end:4.1});
  assert.equal(c.nextGap(timeline,{length:1,start:()=>2.1,end:()=>4.099}),null);
});
test("opening and applying unchanged timing fields retains sub-millisecond precision across a range of clip lengths",()=>{
  for(let i=0;i<200;i++){
    const start=(i*3.2393)%2110,end=start+2+((i*17.5)%113);
    const r={start,end},cues=c.fixture(start,end-start);
    for(const item of cues){
      const others=cues.filter(v=>v!==item);
      const expected={start:item.start,end:item.end};
      assert.deepEqual(c.cueTiming(r,others,c.cueClock(item.start),c.cueClock(item.end),item),expected);
      assert.deepEqual(c.captionGap(r,others,start),expected);
    }
  }
});
