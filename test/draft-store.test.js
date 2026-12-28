import test from 'node:test';
import assert from 'node:assert/strict';
import {createDraftStore,videoIdentity} from '../draft-store.js';
const youtube='https://www.youtube.com/watch?v=TwwryRXeJ5I';
const sender={url:youtube,frameId:0,tab:{id:1}};
const sample={ranges:[{start:10,end:20}],cues:[{start:11,end:18,text:'A reviewed draft'}]};
function harness(initial={}){
  let protectedStorage=false;
  const data={...initial};
  const storage={local:{async get(key){assert(protectedStorage);return {[key]:data[key]};},async set(values){assert(protectedStorage);Object.assign(data,structuredClone(values));}}};
  const protect=async()=>{protectedStorage=true;};
  const store=createDraftStore(storage,protect);
  const call=(type,extra={},s=sender)=>store({type,mode:'live',href:s.url,source:'blob:https://www.youtube.com/ephemeral',duration:90,...extra},s);
  return {store,call,data,storage,protect};
}
test('stable recognized identities and conservative generic URLs',()=>{
  assert.equal(videoIdentity(youtube,'blob:1'),videoIdentity(youtube+'&t=24&list=abc','blob:2'));
  assert.notEqual(videoIdentity(youtube,''),videoIdentity('https://www.youtube.com/watch?v=FENCL9Nln6w',''));
  assert.equal(videoIdentity('https://www.tiktok.com/@creator/video/12345?x=abc',''),'tiktok:12345');
  assert.equal(videoIdentity('https://vimeo.com/12345',''),'vimeo:12345');
  assert.equal(videoIdentity('https://vimeo.com/12345?h=private',''),null);
  assert.equal(videoIdentity('https://evil.test/watch?v=TwwryRXeJ5I','blob:1'),null);
  assert.equal(videoIdentity('https://a.test/player','https://a.test/video.mp4'),'media:https://a.test/video.mp4');
  assert.equal(videoIdentity('https://a.test/player','https://a.test/video.mp4?token=abc'),null);
  assert.equal(videoIdentity('https://a.test/player','https://b.test/video.mp4'),null);
});
test('persist and reopen edited cues after a fresh worker with no credential; store contains only hashed identity and timed data',async()=>{
  const h=harness();const init=await h.call('draft-load');assert.equal(init.revision,null);
  const saved=await h.call('draft-save',{revision:init.revision,draft:sample});assert(saved.revision);
  const reopened=harness(h.data);const r=await reopened.call('draft-load',{}, {...sender,url:youtube+'&t=25'});
  assert.deepEqual(r.draft,sample);assert.equal(r.revision,saved.revision);
  assert.doesNotMatch(JSON.stringify(h.data),/TwwryRXeJ5I|youtube\.com|blob:|apiKey/);
  assert.equal((await reopened.call('draft-load',{mode:'offline'})).draft,null);
  assert.equal((await reopened.call('draft-load',{}, {...sender,url:'https://www.youtube.com/watch?v=FENCL9Nln6w'})).draft,null);
  assert.equal((await reopened.call('draft-load',{duration:91})).incompatible,true);
});
test('a restored clip reaching the original end remains editable after a small duration reduction',async()=>{
  const h=harness();
  const original={ranges:[{start:84,end:90}],cues:[{start:88,end:90,text:'At the end'}]};
  await h.call('draft-save',{revision:null,draft:original});
  const duration=89.75;
  const {draft,revision}=await h.call('draft-load',{duration});
  assert.deepEqual(draft,original);
  draft.cues[0].text='Corrected ending';
  const saved=await h.call('draft-save',{duration,revision,draft});
  assert.equal(saved.supported,true);
  const reopened=harness(h.data);
  for(const length of [duration,90]){
    const loaded=await reopened.call('draft-load',{duration:length});
    assert.deepEqual(loaded.draft,draft);
    assert.equal(loaded.revision,saved.revision);
  }
  assert.equal((await reopened.call('draft-load',{duration:89.5})).incompatible,true);
  await assert.rejects(reopened.call('draft-save',{duration,revision:saved.revision,
    draft:{ranges:[{start:84,end:89.95}],cues:[{start:88,end:89.95,text:'Changed range'}]}}),/Invalid capture range/);
});
test('text edits keep the original duration across longer and shorter readings, while new captures use the current clock',async()=>{
  const h=harness();
  const initial=await h.call('draft-save',{revision:null,draft:sample});
  const edited={...sample,cues:[{...sample.cues[0],text:'Edited caption'}]};
  const saved=await h.call('draft-save',{duration:90.25,revision:initial.revision,draft:edited});
  const shorter=await h.call('draft-load',{duration:89.75});
  assert.deepEqual(shorter.draft,edited);
  const extended={ranges:[...edited.ranges,{start:85,end:90.25}],cues:[...edited.cues,{start:86,end:90.25,text:'Final cue'}]};
  await h.call('draft-save',{duration:90.25,revision:saved.revision,draft:extended});
  assert.deepEqual((await h.call('draft-load',{duration:90.25})).draft,extended);
});
test('delete tombstone rejects competing or late writes and new explicit capture may save',async()=>{
  const h=harness();const a=await h.call('draft-save',{revision:null,draft:sample});
  const stale=await h.call('draft-load');assert.equal(stale.revision,a.revision);
  const b=await h.call('draft-delete',{revision:a.revision});assert.notEqual(b.revision,a.revision);
  await assert.rejects(h.call('draft-save',{revision:stale.revision,draft:sample}),/changed in another tab/);
  assert.equal((await h.call('draft-load')).draft,null);assert.doesNotMatch(JSON.stringify(h.data),/reviewed draft/);
  await h.call('draft-save',{revision:b.revision,draft:sample});assert.deepEqual((await h.call('draft-load')).draft,sample);
});
test('concurrent saves are serialized; stale writer cannot replace an edited draft',async()=>{
  const h=harness();const result=await Promise.allSettled([h.call('draft-save',{revision:null,draft:sample}),h.call('draft-save',{revision:null,draft:{...sample,cues:[{...sample.cues[0],text:'other tab'}]}})]);
  assert.deepEqual(result.map(x=>x.status),['fulfilled','rejected']);
  assert.equal((await h.call('draft-load')).draft.cues[0].text,'A reviewed draft');
});
test('a page closing during a save can finish the next edit only after its own exact write',async()=>{
  const h=harness(),author={...sender,documentId:'author'};
  const other={...sender,documentId:'other',tab:{id:2}};
  const final={...sample,cues:[{...sample.cues[0],text:'Last correction before refresh'}]};
  const exit={revision:null,afterWrite:1,draft:final};
  const saving=h.call('draft-save',{revision:null,writeId:1,draft:sample},author);
  const stale=h.call('draft-save',exit,other);
  const saved=await saving;
  await assert.rejects(stale,/another tab/);
  await assert.rejects(h.call('draft-delete',exit,author),/another tab/);
  await assert.rejects(h.call('draft-save',{...exit,afterWrite:2},author),/another tab/);
  await assert.rejects(h.call('draft-save',{...exit,revision:'wrong base'},author),/another tab/);
  await assert.rejects(h.call('draft-save',{revision:null,draft:sample},author),/another tab/);
  const next=await h.call('draft-save',exit,author);
  assert.notEqual(next.revision,saved.revision);
  assert.deepEqual((await h.call('draft-load')).draft,final);
  await assert.rejects(h.call('draft-save',exit,author),/another tab/);
  assert.deepEqual(Object.keys(Object.values(h.data)[0]).sort(),['draft','duration','revision']);
});
test('the queued snapshot can still save if storage failed before accepting the previous revision',async()=>{
  const h=harness(),author={...sender,documentId:'author'};
  const set=h.storage.local.set;
  let attempts=0;
  h.storage.local.set=async entry=>{
    if(++attempts===1)throw Error('Simulated storage failure');
    return set(entry);
  };
  const last={...sample,cues:[{...sample.cues[0],text:'Both edits recovered'}]};
  const prior=h.call('draft-save',{revision:null,writeId:7,draft:sample},author);
  const exit=h.call('draft-save',{revision:null,afterWrite:7,draft:last},author);
  await assert.rejects(prior,/storage failure/);
  await exit;
  assert.equal(attempts,2);
  assert.deepEqual((await h.call('draft-load')).draft,last);
});
test('without a matching document or after a worker restart a stale revision always conflicts',async()=>{
  for(const restart of [false,true]){
    const h=harness(),author=restart?{...sender,documentId:'author'}:sender;
    await h.call('draft-save',{revision:null,writeId:3,draft:sample},author);
    const active=restart?harness(h.data):h;
    await assert.rejects(active.call('draft-save',{revision:null,afterWrite:3,draft:sample},author),/another tab/);
  }
});
test('a late pagehide cannot undo a newer save or deletion, even if the write number matches',async()=>{
  for(const type of ['draft-save','draft-delete']){
    const h=harness(),author={...sender,documentId:'author'};
    const a=await h.call('draft-save',{revision:null,writeId:1,draft:sample},author);
    const b=await h.call(type,{revision:a.revision,writeId:1,draft:sample},{...sender,documentId:'other'});
    await assert.rejects(h.call('draft-save',{revision:null,afterWrite:1,draft:sample},author),/another tab/);
    const result=await h.call('draft-load');
    assert.equal(result.revision,b.revision);
    assert.deepEqual(result.draft,type==='draft-save'?sample:null);
  }
});
test('reject malformed, mislabeled offline and wrong-page messages; failed protection does not read drafts',async()=>{
  const h=harness();await assert.rejects(h.call('draft-save',{revision:null,draft:{...sample,cues:[{start:5,end:7,text:'outside capture'}]}}),/Invalid caption/);
  await assert.rejects(h.call('draft-save',{mode:'offline',revision:null,draft:sample}),/must be labeled/);
  await assert.rejects(h.call('draft-load',{href:'https://evil.test'}),/video changed/);
  const broken=createDraftStore({local:{get(){throw Error('must not read');}}},async()=>{throw Error('restriction failed');});
  await assert.rejects(broken({type:'draft-load',mode:'live',href:youtube,duration:90},sender),/restriction failed/);
});

test('long cues round-trip separately in live and offline drafts, and an oversized total never corrupts a previous save',async()=>{
  const h=harness();
  for(const mode of ['live','offline']){
    const text=(mode==='offline'?'[Sample] ':'')+'z'.repeat(9000)+'☀️ Last line';
    const draft={ranges:sample.ranges,cues:[{...sample.cues[0],text}]};
    const saved=await h.call('draft-save',{revision:null,mode,draft});
    assert.deepEqual((await h.call('draft-load',{mode})).draft,draft);
    const huge={ranges:sample.ranges,cues:[{...sample.cues[0],text:text.repeat(115)}]};
    await assert.rejects(h.call('draft-save',{mode,revision:saved.revision,draft:huge}),/too large.*export/i);
    assert.deepEqual((await h.call('draft-load',{mode})).draft,draft);
  }
});

test('legacy sample edits reopen in the offline slot without ever joining the live draft',async()=>{
  const h=harness();
  const draft={ranges:sample.ranges,cues:[{...sample.cues[0],text:'[Sample] Saved words'}]};
  const saved=await h.call('draft-save',{mode:'offline',revision:null,draft});
  const key=Object.keys(h.data)[0];
  assert.match(key,/^signside:draft:v1:demo:/);
  h.data[key].draft.cues[0].text='[Demo] Saved words';
  const loaded=await h.call('draft-load',{mode:'offline'});
  assert.deepEqual(loaded.draft,draft);
  assert.equal(loaded.revision,saved.revision);
  assert.equal((await h.call('draft-load')).draft,null);
  await assert.rejects(h.call('draft-save',{mode:'offline',revision:saved.revision,draft:h.data[key].draft}),/labeled/);
});

const handwritten={ranges:[{start:0,end:90}],cues:[
  {start:0,end:5,text:'Hello 🤟🏽\nWelcome.'},{start:4,end:90,text:'[music]'}]};
test('manual captions have their own discoverable slot, independent of both kinds of capture',async()=>{
  const h=harness();
  const live=await h.call('draft-save',{revision:null,draft:sample});
  const offline={ranges:sample.ranges,cues:[{...sample.cues[0],text:'[Sample] Hello'}]};
  await h.call('draft-save',{mode:'offline',revision:null,draft:offline});
  const write=await h.call('draft-save',{mode:'manual',revision:null,draft:handwritten});
  assert.equal(Object.keys(h.data).length,3);
  assert.deepEqual((await h.call('draft-load',{mode:'manual'})).draft,handwritten);
  assert.equal((await h.call('draft-load',{mode:'offline',includeManual:true})).hasManual,true);
  assert.deepEqual(await h.call('draft-load',{includeManual:true}),
    {supported:true,revision:live.revision,draft:sample,hasManual:true});
  assert.equal((await h.call('draft-load')).hasManual,undefined);
  await h.call('draft-delete',{mode:'manual',revision:write.revision});
  assert.equal((await h.call('draft-load',{includeManual:true})).hasManual,undefined);
  assert.deepEqual((await h.call('draft-load',{mode:'offline'})).draft,offline);
  assert.deepEqual((await h.call('draft-load')).draft,sample);
});
test('undo to an empty manual draft clears storage and advances the revision for redo',async()=>{
  const h=harness();
  const save=(draft,revision)=>h.call('draft-save',{mode:'manual',revision,draft});
  const a=await save(handwritten,null);
  const empty=await save({...handwritten,cues:[]},a.revision);
  assert.deepEqual(await h.call('draft-load',{mode:'manual'}),{supported:true,revision:empty.revision,draft:null});
  assert.doesNotMatch(JSON.stringify(h.data),/Hello|music/);
  await assert.rejects(save(handwritten,a.revision),{code:'draft-conflict'});
  await save(handwritten,empty.revision);
  assert.deepEqual((await h.call('draft-load',{mode:'manual'})).draft,handwritten);
  for(const mode of ['live','offline']){
    await assert.rejects(h.call('draft-save',{mode,revision:null,draft:{...handwritten,cues:[]}}),/Invalid caption/);
  }
});
test('manual drafts require a full, valid video timeline and retain long multiline text intact',async()=>{
  const h=harness();
  const save=draft=>h.call('draft-save',{mode:'manual',revision:null,draft});
  for(const ranges of [[{start:1,end:90}],[{start:0,end:89}],[{start:0,end:40},{start:40,end:90}]]){
    await assert.rejects(save({...handwritten,ranges}),/original video timeline/);
  }
  for(const bad of [{end:91},{end:90.0004},{end:.0001},{start:NaN},{text:' \n '}])
    await assert.rejects(save({...handwritten,cues:[{...handwritten.cues[0],...bad}]}),/Invalid caption/);
  const text='🤟🏾'.repeat(700)+'\nLast line';
  const draft={...handwritten,cues:[{start:0,end:90,text}]};
  await save(draft);
  assert.deepEqual((await h.call('draft-load',{mode:'manual'})).draft,draft);
  assert.equal((await h.call('draft-load',{includeManual:true,duration:89})).hasManual,undefined);
});
test('only the local extension player may use a content ID, never a filename, path or object URL',async()=>{
  const h=harness(),url='chrome-extension://test/local.html';
  const run=createDraftStore(h.storage,h.protect,url);
  const fileId='1fa0'.repeat(16);
  const call=(extra={},from=url)=>run({type:'draft-load',mode:'manual',duration:90,href:from,
    source:'blob:chrome-extension://test/random',fileId,...extra},{...sender,url:from});
  for(const invalid of [null,'','video.mp4','file:///private/clip.mp4','a'.repeat(63),'G'.repeat(64),fileId+'\n',{}])
    assert.deepEqual(await call({fileId:invalid}),{supported:false});
  await call({type:'draft-save',revision:null,draft:handwritten,filename:'private-file.mp4'});
  assert.deepEqual((await call({source:'blob:chrome-extension://test/other'})).draft,handwritten);
  assert.equal((await call({fileId:'a'.repeat(64)})).draft,null);
  assert.equal((await call({mode:'offline',includeManual:true})).hasManual,true);
  assert.deepEqual(await call({},url+'?file=1'),{supported:false});
  assert.deepEqual(await call({},'https://site.test/player'),{supported:false});
  assert.equal((await call({},youtube)).draft,null);
  await assert.rejects(call({href:url},youtube),/cannot be identified/);
  assert.doesNotMatch(JSON.stringify(h.data),/private-file|chrome-extension|1fa01fa01fa0|blob:/);
});
