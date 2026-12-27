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
  assert.equal((await reopened.call('draft-load',{mode:'demo'})).draft,null);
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
test('reject malformed, mislabeled demo and wrong-page messages; failed protection does not read drafts',async()=>{
  const h=harness();await assert.rejects(h.call('draft-save',{revision:null,draft:{...sample,cues:[{start:5,end:7,text:'outside capture'}]}}),/Invalid caption/);
  await assert.rejects(h.call('draft-save',{mode:'demo',revision:null,draft:sample}),/must be labeled/);
  await assert.rejects(h.call('draft-load',{href:'https://evil.test'}),/video changed/);
  const broken=createDraftStore({local:{get(){throw Error('must not read');}}},async()=>{throw Error('restriction failed');});
  await assert.rejects(broken({type:'draft-load',mode:'live',href:youtube,duration:90},sender),/restriction failed/);
});
