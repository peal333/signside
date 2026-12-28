import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import "../core.js";
import "../subtitles.js";
const {parse,decode,merge,suggest}=globalThis.SignSideSubtitles;
const {srt,editedText,splitCue}=globalThis.SignSideCore;

test("SRT accepts BOM, comma or dot fractions, CRLF, optional indices and original multilingual lines",()=>{
  const text="\ufeff 7\r\n00:00:02,25 --> 00:00:03,5\r\nI sign 🤟🏽\r\n<Alex> & Zoë\r\n \t\r\n00:00:00.000-->00:00:02.250\r\nこんにちは\r\n";
  const result=parse(text,3.5);
  assert.deepEqual(result,{cues:[{start:0,end:2.25,text:"こんにちは"},{start:2.25,end:3.5,text:"I sign 🤟🏽\n<Alex> & Zoë"}],
    overlaps:0,samples:0,end:3.5});
  assert.deepEqual(parse(srt(result.cues,true),3.5),result);
});
test("decode reads UTF-8 and BOM-marked UTF-16 and reports invalid input instead of corrupting words",()=>{
  const text="A name 🤟🏽\n東京";
  const utf16=Buffer.from("\ufeff"+text,"utf16le");
  for(const data of [Buffer.from(text),Buffer.from("\ufeff"+text),utf16,Buffer.from(utf16).swap16()])
    assert.equal(decode(data),text);
  assert.throws(()=>decode(Uint8Array.of(0xc3,0x28)),/UTF-8/);
  assert.throws(()=>decode(Uint8Array.of(0xff,0xfe,0xc3)),/UTF-8/);
});
test("SRT keeps all the words, long timestamps and intact sample labels",()=>{
  const text="abc".repeat(3000)+"🤟🏻 end";
  const data="00:00:00,123 --> 00:00:03,456\n[Sample] Words\n\n101:01:01,123 --> 101:01:02,999\n"+text;
  const {cues,samples}=parse(data,400000);
  assert.equal(samples,1);assert.equal(cues[1].start,363661.123);
  assert.equal(cues[1].text,text);
  assert.equal(parse(srt(cues,true),400000).cues[0].text,"[Sample] Words");
});
test("SRT checks every block and reports the offending one before importing",()=>{
  assert.throws(()=>parse(" ",9),/empty/);
  assert.throws(()=>parse("bad",Infinity),/video/);
  assert.throws(()=>parse("a\0b",20),/UTF-8/);
  const first="9\n00:00:00,000 --> 00:00:01,000\nFirst";
  for(const [second,pattern] of [
    ["2\n00:00:00,250 --> 00:00:04,000",/Caption 2.*missing/],
    ["00:00:04,001 --> 00:00:05,001\nOther",/Caption 2.*after this video/],
    ["00:00:04,001 --> 00:00:04,001\nZero",/Caption 2.*after the start/],
    ["00:00:02,000 --> 00:00:01,000\nBackwards",/Caption 2.*after the start/],
    ...["00:60:00,000","00:00:61,099","0:00:01,0000","00:00:01","-1:00:00.5","101010101010101:00:00.0"].map(t=>[t+" --> 00:00:05,000\nbad",/Caption 2.*timing/]),
    ["2\nWEBVTT\n\nunknown",/Caption 2.*SRT timing/]
  ])assert.throws(()=>parse(first+"\n\n"+second,5),pattern);
  assert.throws(()=>parse(first+"\n2\n00:00:01,000 --> 00:00:02,000\nSecond",4),/blank line/);
});
test("SRT respects the last millisecond of a fractional video clock",()=>{
  const line="00:00:04,999 --> 00:00:05,000\nEnd";
  for(const end of [4.99951,5,5.00039]){
    const {cues}=parse(line,end);
    assert.equal(cues[0].end,end);assert.equal(srt(cues,true),"1\n"+line+"\n");
  }
  assert.throws(()=>parse(line,4.99949),/after this video/);
});
test("multi-speaker overlap is counted and preserved. Merging never replaces earlier work",()=>{
  const imported=parse("00:00:01,000 --> 00:00:03,000\nA\n\n00:00:02,500 --> 00:00:02,700\nB",5);
  assert.equal(imported.overlaps,1);assert.equal(imported.end,3);
  const outside=[{start:0,end:1,text:"Kept"},{start:3,end:4,text:"After"}];
  assert.deepEqual(merge(outside,imported.cues),[outside[0],...imported.cues,outside[1]]);
  assert.equal(merge(outside,[{start:0.999,end:2,text:"Conflict"}]),null);
  assert.equal(merge(imported.cues,[{start:2.8,end:2.9,text:"Nested"}]),null);
  assert.equal(merge(outside,outside),null);
  assert.equal(outside.length,2);
});
test("manual timing starts at a free playhead or the next gap, even for short videos",()=>{
  const range={start:0,end:30},list=[{start:3,end:8},{start:6,end:7},{start:8.2,end:12}];
  assert.deepEqual(suggest(range,[],13.0154),{start:13.015,end:16.015});
  assert.deepEqual(suggest(range,list,2.5),{start:2.5,end:3});
  assert.deepEqual(suggest(range,list,4),{start:8,end:8.2});
  assert.deepEqual(suggest(range,list,8.2),{start:12,end:15});
  assert.deepEqual(suggest(range,list,30),{start:0,end:3});
  assert.deepEqual(suggest({start:0,end:1.12},[],0),{start:0,end:1.12});
  assert.equal(suggest(range,[range],0),null);
});
test("multiline manual captions preserve intentional breaks and never form an empty SRT block",()=>{
  const text=editedText("  One\r\nTwo\n \t\nThree  ",false,true);
  assert.equal(text,"One\nTwo\nThree");
  const cues=splitCue({start:0,end:3},1.5,"One\nTwo","Three\nFour",false,true);
  assert.deepEqual(parse(srt(cues,true),3).cues,cues);
  assert.equal(editedText("A\nB",true),"[Sample] A B");
});

test("preview and narrow an existing two-speaker overlap without allowing new overlap",()=>{
  const range={start:0,end:20},old={start:2,end:6},others=[{start:1,end:3},{start:5,end:7}];
  const change=(a,b)=>globalThis.SignSideCore.cueTiming(range,others,a,b,old);
  assert.deepEqual(change("2","6"),old);
  assert.deepEqual(change("2.5","5.2"),{start:2.5,end:5.2});
  assert.deepEqual(change("3","5"),{start:3,end:5});
  assert.throws(()=>change("1.99","6"),/overlap/);
  assert.throws(()=>change("3","6.01"),/overlap/);
  assert.throws(()=>globalThis.SignSideCore.cueTiming(range,others,"2","6"),/overlap/);
});

test("the README flower SRT covers the local video and round-trips byte for byte",()=>{
  const file=readFileSync(new URL("../demo/flower.srt",import.meta.url));
  const example=parse(decode(file),5.055);
  assert.deepEqual(example.cues,[
    {start:0,end:2.2,text:"A red bud begins to open."},
    {start:2.2,end:5.055,text:"The petals unfold."}
  ]);
  assert.equal(example.overlaps,0);assert.equal(example.samples,0);
  assert.deepEqual(Buffer.from(srt(example.cues,true)),file);
});
