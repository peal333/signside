(()=>{
"use strict";
if(globalThis.SignSidePanel){globalThis.SignSidePanel.toggle();return;}
const core=globalThis.SignSideCore,forcedOffline=core.debugOffline===true,host=document.createElement("section");
const local=globalThis.SignSideLocal,subtitles=globalThis.SignSideSubtitles;
// Chrome can keep an unpacked extension's previous worker (and injection
// list) after files change on disk. Existing drafts must remain exportable.
const needsReload=!subtitles||!core.draftLimits;
host.style.cssText=local?"display:none;min-width:0;":"all:initial;position:fixed;right:16px;top:16px;z-index:2147483647;";
const root=host.attachShadow({mode:"closed"});
const ui=globalThis.SignSidePanelUI(root);
const q=id=>root.getElementById(id);
(local?.mount??document.documentElement).append(host);
let prepared=null,url=null,captureAbort=null,busy=false,active=null,track=null,installed=[],detach=null,replay=null;
let stopWatching=null,session=null,ranges=[],isOffline=false,isManual=false,sending=null;
let captionHost=null,captionText=null,keyConfigured=null,awaitingVideo=false,keyCheck=0;
const past=[],future=[];
const editor=globalThis.SignSideEditor(root,core,{
  play:item=>replayRange(item.start,item.end,true),
  preview:(cues,done)=>replayRange(cues[0].start,cues.at(-1).end,true,{cues,done}),
  stopPreview,
  playhead:()=>session?.video.currentTime,
  wording:updateWording,commit:commitClip,retry:range=>capture(range),
  next:nextCaption,
  keep:()=>say("Original captions kept."),
  changed:()=>{
    stopPreview();
    if(editor.editing&&replay){cancelReplay();active?.pause();}
    lock(busy);
  }
});
function say(text,tone=""){
  q("status").dataset.tone=tone;
  q("status").textContent=text;
}
// The playhead is always read from media time. Only a draft or duration change rebuilds the green markers.
function playable(v){
  return v&&v.readyState>=2&&v.videoWidth>0&&Number.isFinite(v.duration)&&v.duration>0;
}
// A seek (including the rewind at the end of a capture) can momentarily
// drop to HAVE_METADATA. Writing captions uses the clock, not a video frame.
function canUseTimeline(state){
  const v=state?.video;
  return !!v&&!state.needsRestore&&v.readyState>=1&&v.videoWidth>0&&Number.isFinite(v.duration)&&v.duration>0;
}
function paintRanges(state){
  const t=state?.timeline;
  q("timeline").hidden=!t;
  q("total").hidden=!t;
  const covered=t&&core.span(t.covered),duration=t&&core.span(t.duration);
  const almost=t?.gaps.length&&covered===duration;
  q("progress-label").textContent=t?(isManual?"Captioned ":"Drafts for ")+covered+(almost?" · gaps remain":" of "+duration):"";
  q("segments").replaceChildren(...(t?.segments??[]).map(r=>{
    const mark=document.createElement("span");
    mark.style.left=r.start/t.duration*100+"%";
    mark.style.width=(r.end-r.start)/t.duration*100+"%";
    return mark;
  }));
  const segments=t?.segments??[];
  const label=isManual?"Caption times: ":"Draft capture ranges: ";
  q("segments").setAttribute?.("aria-label",segments.length?
    (segments.length>12?segments.length+(isManual?" captioned intervals":" drafted intervals"):
      label+segments.map(r=>core.clock(r.start)+" to "+core.clock(r.end)).join(", ")):
    isManual?"No captions yet":"No draft segments yet");
}
const seek=q("seek");
let drag=null,hover=null;
function canSeek(state){
  if(!state||!stillOriginal(state)||busy||prepared||state.landing)return false;
  const v=state.video;
  return v.readyState>=1&&core.seekTarget(v.seekable,v.duration,v.currentTime)!==null;
}
function resetPointer(){
  const id=drag?.id;
  drag=hover=null;
  if(id!=null&&seek.hasPointerCapture?.(id))seek.releasePointerCapture(id);
}
function pointerTarget(event,state){
  const {left,width}=seek.getBoundingClientRect();
  if(!(width>0))return null;
  const v=state.video;
  return core.seekTarget(v.seekable,v.duration,(event.clientX-left)/width*v.duration);
}
function seekVideo(state,time,direction=0){
  resetPointer();
  if(!canSeek(state))return refreshTimeline();
  const v=state.video;
  const target=core.seekTarget(v.seekable,v.duration,time,direction);
  if(target===null)return refreshTimeline();
  // Even choosing the same time is a new manual selection. It must not
  // inherit a jump's short gap limit or a previous cue's replay stop.
  state.limit=null;
  if(q("status").dataset.tone==="jump")say("");
  stopPreview();
  cancelReplay();
  try{v.currentTime=target;}
  catch{say("The player could not seek there. Try its own controls.","error");}
  refreshTimeline();
}
// Keep playback untouched during a drag. The white handle follows media
// events, while only the small guide and time readout preview the target.
seek.onpointerdown=event=>{
  if(event.button!==0||event.isPrimary===false||drag||!canSeek(session))return;
  event.preventDefault();
  seek.focus({preventScroll:true});
  const state=session;
  const time=pointerTarget(event,state);
  if(time===null)return;
  seek.setPointerCapture(event.pointerId);
  drag={state,duration:state.video.duration,id:event.pointerId};
  hover=time;
  refreshTimeline();
};
seek.onpointermove=event=>{
  if((drag&&drag.id!==event.pointerId)||(!drag&&event.pointerType==="touch")||!canSeek(session))return;
  hover=pointerTarget(event,session);
  refreshTimeline();
};
seek.onpointerup=event=>{
  if(!drag||drag.id!==event.pointerId)return;
  const {state,duration}=drag;
  if(!canSeek(state)||duration!==state.video.duration)return cancelSeek();
  seekVideo(state,pointerTarget(event,state));
};
function cancelSeek(){
  if(!drag&&hover===null)return;
  resetPointer();refreshTimeline();
}
seek.onpointercancel=seek.onlostpointercapture=seek.onblur=cancelSeek;
seek.onpointerleave=()=>{if(!drag)cancelSeek();};
seek.onkeydown=event=>{
  if(event.key==="Escape"){
    const dragging=!!drag;
    cancelSeek();
    if(!dragging&&editor.editing&&!event.isComposing){event.preventDefault();editor.cancel();}
    return;
  }
  if(event.altKey||event.ctrlKey||event.metaKey||!canSeek(session))return;
  const v=session.video,step=event.shiftKey?5:1;
  const delta={ArrowLeft:-step,ArrowDown:-step,ArrowRight:step,ArrowUp:step,
    PageDown:-10,PageUp:10,Home:-v.duration,End:v.duration}[event.key];
  if(typeof delta!=="number")return;
  event.preventDefault();
  if(!drag)seekVideo(session,v.currentTime+delta,Math.sign(delta));
};
// Native range input also supports adjustments from assistive technology.
seek.oninput=()=>{if(!drag)seekVideo(session,Number(seek.value));};
function clockAt(time){
  return editor.timing&&Number.isFinite(time)?core.cueClock(time):core.clock(time);
}
function paintSeek(state,status){
  const v=state?.video,t=state?.timeline,recording=state?.recording;
  const clip=prepared||(sending&&!sending.settled?sending:null);
  const lock=recording?"capture":prepared?"preview":clip?"translation":"";
  const label=recording?"Recording":prepared?"Not sent":clip?"Processing":"";
  const orange=q("pending-range");
  orange.hidden=!t||!label;
  q("clip-state").hidden=orange.hidden;
  if(q("clip-state").textContent!==label)q("clip-state").textContent=label;
  if(!orange.hidden){
    const start=recording?recording.start:clip.offset;
    const end=recording?Math.min(v.currentTime,recording.end):clip.end;
    orange.style.left=start/t.duration*100+"%";
    orange.style.width=Math.max(0,Math.min(end,t.duration)-start)/t.duration*100+"%";
  }
  q("player").dataset.locked=String(!!lock);
  const disabled=!t||!canSeek(state);
  if(disabled||(drag&&(drag.state!==state||drag.duration!==v.duration)))resetPointer();
  if(hover!==null)hover=core.seekTarget(v.seekable,t.duration,hover);
  seek.disabled=disabled;
  const target=q("seek-target");
  target.hidden=hover===null;
  const hint=disabled?"Seeking unavailable":"Click or drag to seek";
  q("seek-hint").hidden=!t||!!lock;
  if(q("seek-hint").textContent!==hint)q("seek-hint").textContent=hint;
  const help=lock?"Seeking locked during "+lock+".":disabled?hint:
    "Click or drag to seek. Arrow keys move 1 second, Shift with arrows moves 5. Home and End jump to seekable limits.";
  if(q("seek-help").textContent!==help)q("seek-help").textContent=help;
  if(t){
    const actual=Math.min(t.duration,Math.max(0,v.currentTime||0));
    q("playhead").style.left=actual/t.duration*100+"%";
    if(hover!==null){
      target.style.left=hover/t.duration*100+"%";
      status="Seek to "+clockAt(hover);
    }
    if(lock)status="Locked for "+lock;
    const value=drag?hover:actual;
    const valueText=clockAt(value)+" of "+clockAt(t.duration);
    if(seek.max!==String(t.duration))seek.max=String(t.duration);
    if(seek.value!==String(value))seek.value=String(value);
    if(seek.getAttribute?.("aria-valuetext")!==valueText)seek.setAttribute?.("aria-valuetext",valueText);
  }
  if(q("playback-state").textContent!==status)q("playback-state").textContent=status;
}
function refreshTimeline(rebuild=false){
  const state=session,v=state?.video;
  if(state&&(rebuild||!Object.is(state.drawnDuration,v.duration))){
    state.drawnDuration=v.duration;
    state.timeline=core.draftTimeline(isManual?installed:ranges,v.duration);
    rebuild=true;
  }
  const t=state?.timeline,time=v?.currentTime;
  if(rebuild||!state)paintRanges(state);
  const clock=clockAt(time),total=t?"/ "+clockAt(t.duration):"";
  if(q("elapsed").textContent!==clock)q("elapsed").textContent=clock;
  if(q("total").textContent!==total)q("total").textContent=total;
  const status=!v?"No video":v.duration===Infinity?"Live / indefinite":!t?"Loading":
    v.seeking?"Seeking":v.ended?"Ended":v.paused?"Paused":"Playing";
  paintSeek(state,status);
  const gap=isManual?null:core.nextGap(t,v?.seekable);
  const jump=q("jump");
  jump.hidden=isManual||!t||!ranges.length;
  q("find-video").hidden=!!v||busy;
  const tooShort=!isManual&&t&&!gap&&t.gaps.every(g=>!core.hasCaptureTime(g.start,g.end));
  jump.disabled=isManual||!gap||!playable(v)||v.seeking||busy||!!prepared||editor.editing;
  q("capture").disabled=busy||!!prepared||editor.editing||keyConfigured===null||differentDraft()||
    !playable(v)||!!v.seeking||!!tooShort||!core.hasCaptureTime(time,v.duration);
  let note="";
  if(!v)note="Keep the video in view and try again.";
  else if(!t)note=v.duration===Infinity?"Capture needs a prerecorded video with a known length.":"Waiting for video duration…";
  else if(!playable(v))note="Waiting for video frames…";
  else if(isManual)note=editor.editing?"Seek to a frame, then choose Use playhead.":"Green marks show your caption times.";
  else if(state.landing)note="Seeking to "+core.clock(state.landing.start)+"…";
  else if(!t.gaps.length)note="Every segment has a draft. Check wording and timing.";
  else if(tooShort)note="Remaining gaps are under 2s, too short to capture.";
  else if(!gap&&ranges.length)note="No seekable gap of at least 2s right now.";
  else if(state.limit&&v.paused&&state.limit.start===time)
    note="Capture up to "+core.span(state.limit.end-time)+" here.";
  else if(ranges.length&&gap)note="First gap at "+core.clock(gap.start)+" · "+core.span(gap.end-gap.start)+" available";
  else if(!core.hasCaptureTime(time,t.duration))note="Seek back to leave at least 2s to capture.";
  if(q("gap-note").textContent!==note)q("gap-note").textContent=note;
}
function finishJump(state){
  const target=state.landing,v=state.video;
  if(!target||v.seeking)return;
  state.landing=null;
  const time=v.currentTime;
  // A player can clamp a seek or land on another keyframe. Trust its new
  // position, not the time requested, before allowing a bounded capture.
  const gap=core.nextGap(core.draftTimeline(ranges,v.duration),v.seekable);
  if(!playable(v)||!v.paused||!gap||!Number.isFinite(time)||time<gap.start||
    time<target.start||!core.hasCaptureTime(time,Math.min(target.end,gap.end))){
    say("The player could not pause in that gap with 2s available. Check the playhead and try again.","error");
  }else{
    state.limit={start:time,end:gap.end};
    say("Paused at "+core.clock(time)+". Nothing captured.","jump");
  }
  refreshTimeline();
}
q("jump").onclick=()=>{
  const state=session,v=state?.video;
  if(isManual||busy||prepared||editor.editing||!state||!stillOriginal(state)||!playable(v)||v.seeking||!ranges.length)return;
  const gap=core.nextGap(core.draftTimeline(ranges,v.duration),v.seekable);
  if(!gap){refreshTimeline(true);return;}
  cancelReplay();
  state.limit=null;
  ui.show("capture");
  try{
    v.pause();
    state.landing=gap;
    v.currentTime=gap.start;
    if(v.seeking)refreshTimeline();
    else finishJump(state);
  }catch{
    state.landing=null;refreshTimeline();
    say("This player could not seek to the gap. Try its own controls.","error");
  }
};
function syncUI(){
  if(session)session.canWrite=canUseTimeline(session);
  if(keyConfigured!==null)q("settings").textContent=keyConfigured||forcedOffline||isManual||editor.importing?"Settings":"Set API key";
  ui.sync({busy,recording:!!captureAbort&&!q("cancel").hidden,sending:!!sending,prepared:!!prepared,
    hasDraft:!!installed.length,count:installed.length,keyConfigured,forcedOffline,editing:editor.editing,
    local:!!local,manual:isManual,hasVideo:!!session,importing:editor.importing,
    hasManual:!!session?.hasManual,needsReload,canAuthor:!needsReload&&session?.canWrite,
    missed:!!session?.missed,writing:editor.writing,
    draftOffline:installed.length?isOffline:null,timing:editor.timing});
  editor.lock(busy||!!prepared,keyConfigured!==null&&!differentDraft());
  syncEditTools();
  syncDraftAccess();
  refreshTimeline();
}

// A wrapped save warning must never cover Undo in a long draft.
const storageSize=new ResizeObserver(entries=>{
  for(const entry of entries){
    if(entry.target!==q("storage-area"))continue;
    const height=entry.borderBoxSize?.[0]?.blockSize??entry.target.offsetHeight;
    q("body").style.setProperty("--storage-height",Math.ceil(height)+"px");
  }
});
storageSize.observe(q("storage-area"));
function storageStatus(text,warning=false,unsaved=false){
  q("storage-status").textContent=text;
  q("storage-status").className=warning?"warning":"";
  q("storage-status").dataset.unsaved=String(unsaved);
  q("export-unsaved").hidden=!unsaved;
}
function mode(){return keyConfigured?"live":"offline";}
function differentDraft(){return isManual||!!(installed.length||session?.missed)&&session?.draft?.mode!==mode();}
const keyCheckError=local?
  "Could not check the API key. If you just updated, export your edits, reload SignSide in chrome://extensions and refresh this tab.":
  "Could not check the API key. Reopen SignSide or check settings.";
function syncDraftAccess(){
  q("switch-draft").disabled=busy||editor.editing||!!session?.draft?.pending;
  if(keyConfigured===null){
    q("draft-access").hidden=!isManual;
    q("access-note").textContent="Check your key settings before switching to Capture. You can keep editing your captions.";
    q("switch-draft").textContent="Check again";
    return;
  }
  const other=differentDraft();
  const review=!keyConfigured&&(session?.hasTranslation||session?.reviewFailed)&&!other;
  q("draft-access").hidden=(!isManual&&forcedOffline)||(!other&&!review)||!!prepared||!!sending||!!captureAbort;
  q("access-note").textContent=isManual?"Your own captions stay separate. Switch drafts to "+(keyConfigured?"capture a clip for translation.":"try sample captions.") :
    review?(session.reviewFailed?"Could not check for saved translations.":"There’s also a translation for this video."):
    keyConfigured?"Your sample captions stay separate from translations.":
    "Reviewing a translation. Add a key to translate more, or capture sample captions separately.";
  q("switch-draft").textContent=review?(session.reviewFailed?"Check again":"Review translation"):
    keyConfigured?"Open translation draft":isManual?"Open sample captions":"Use offline captions";
}
async function refreshKeyStatus(opening=false){
  const check=++keyCheck;
  const previous=keyConfigured;
  try{
    const available=forcedOffline?false:(await request({type:"has-key"})).available;
    if(check!==keyCheck)return;
    if(typeof available!=="boolean")throw Error();
    keyConfigured=available;
    if(q("status").textContent===keyCheckError)say("");
    q("key-status").textContent=forcedOffline?"Offline testing forced":available?"Key configured":"Offline · No key needed for sample captions";
  }catch{
    if(check!==keyCheck)return;
    keyConfigured=null;
    q("key-status").textContent="Could not check API key";
    q("settings").textContent="Check key";
    say(keyCheckError,"error");
  }
  if(previous!==keyConfigured&&keyConfigured!==true){
    if(prepared){dispose();say("The key is unavailable. The unsent preview was discarded.");}
    if(captureAbort&&previous===true){
      // The recorder holds the panel lock until its tracks are released.
      // Restore the offline slot then, unless we are reviewing existing work.
      if(keyConfigured===false&&session&&!installed.length&&!session.missed)session.needsRestore=true;
      captureAbort.abort();
    }
  }
  syncUI();
  if(isManual||host.style.display==="none"||busy||prepared||editor.editing)return;
  // An unavailable key check must still leave the video usable for manual
  // authoring. Capture stays disabled until the worker can confirm the mode.
  if(keyConfigured===null){if(!session)await restoreCurrent();return;}
  if(keyConfigured&&differentDraft()&&cleanDraft(session.draft)&&!editor.typing)return switchDraft("live");
  if(!installed.length&&(opening||previous!==keyConfigured||!session))await restoreCurrent();
}
function draftMessage(state,type,mode,extra={}){
  const source=local?{fileId:state.fileId}:{source:state.source};
  return {type,mode,href:state.href,...source,duration:state.duration,...extra};
}
const draftName=()=>isManual?"My captions":isOffline?"the sample draft":"the translation draft";
function resetDelete(){
  q("clear").dataset.confirm="";
  q("clear").textContent=session?.draft?.saved?"Delete saved captions":"Clear captions";
  if(q("status").dataset.tone==="confirm-delete")say("");
}
function updateStorageLabel(state){
  const d=state?.draft;
  syncDraftAccess();
  resetDelete();
  q("retry-save").hidden=true;
  if(!d?.supported){
    const reason=d?.unavailable?"Could not check saved captions. This draft stays in this tab.":
      d?.incompatible?"Saved captions have a different video duration.":"This video has no stable supported ID.";
    storageStatus(reason+(d?.incompatible?" This draft stays in this tab.":" Export captions before leaving."),true);
    return;
  }
  if(d.pending){storageStatus("Saving captions locally…");return;}
  if(d.generation>0&&d.generation!==d.savedGeneration){
    const retry=d.saveCode!=="draft-conflict"&&d.saveCode!=="draft-limit";
    if(isManual&&!installed.length){
      storageStatus("Removal not saved. "+(retry?"Retry local save before leaving.":"Saved captions changed in another tab. Reopen the video to see them."),true);
      q("retry-save").hidden=!retry;return;
    }
    const help=retry?" Retry local save or export SRT before leaving.":"";
    const message=retry&&/quota/i.test(d.saveError)?
      "Local storage is full. Export your SRT before leaving, or free space and retry.":
      (d.saveError||"Latest changes are not saved.")+help;
    storageStatus("Not saved: "+message,true,true);
    q("retry-save").hidden=!retry;return;
  }
  storageStatus(d.saved?(isOffline?"Sample captions saved locally.":"Captions saved locally."):"New captions will be saved locally on this device.");
}
function cleanDraft(d){return d?.saved&&!d.pending&&d.generation===d.savedGeneration;}
function snapshot(){
  return {ranges:ranges.map(({start,end})=>({start,end})),cues:installed.map(({start,end,text})=>({start,end,text}))};
}
function readDraft(state,name,includeManual=false){
  const parked=state.parked.get(name);
  if(parked&&Math.abs(state.duration-parked.duration)>=.5)throw Error("The video duration changed. Return to the original clip.");
  return parked??request(draftMessage(state,"draft-load",name,{includeManual}));
}
async function readManual(state){
  try{return await readDraft(state,"manual");}
  catch(error){
    // An incompatible in-memory draft must stay available for its original
    // video. A storage outage can safely fall back to export-only editing.
    if(state.parked.has("manual"))throw error;
    return {supported:false,unavailable:true};
  }
}
async function loadDraft(state,preferred,reviewSaved=false,switching=false){
  const duration=state.duration;
  let name=preferred,r=name==="manual"?await readManual(state):await readDraft(state,name,reviewSaved);
  if(!stillOriginal(state))return false;
  if(reviewSaved&&r.hasManual)state.hasManual=true;
  // When a key expires, keep previously paid captions available for review.
  // Offline capture always gets its own slot, including for tab-only drafts.
  if(reviewSaved&&name==="offline"&&!forcedOffline&&(r.supported||state.parked.has("live"))){
    try{
      const live=await readDraft(state,"live");
      state.reviewFailed=false;state.hasTranslation=!!live.draft;
      if(!r.draft&&!state.hasManual&&live.draft){r=live;name="live";}
    }catch{
      // A damaged or unavailable translation must not hide an offline draft.
      state.reviewFailed=true;
    }
  }
  if(reviewSaved&&!r.draft&&state.hasManual&&stillOriginal(state)){
    const manual=await readDraft(state,"manual");
    if(manual.draft){r=manual;name="manual";}
    else state.hasManual=false;
  }
  if(!stillOriginal(state))return false;
  if(duration!==state.video.duration){
    if(switching)throw Error("The video length changed. Try again.");
    state.duration=state.video.duration;state.needsRestore=true;state.draft=null;
    return false;
  }
  return activateDraft(state,name,r,switching);
}
function activateDraft(state,name,r,switching){
  let leaving;
  if(switching){
    if(name==="offline"&&keyConfigured)return false;
    if(name==="live"&&!keyConfigured&&!r.draft){
      state.hasTranslation=false;state.reviewFailed=false;
      say("No saved translation is available for this video.");return false;
    }
    if(installed.length&&!cleanDraft(state.draft))
      leaving={local:state.draft,draft:snapshot(),duration:state.duration};
    if(installed.length&&state.draft?.mode==="live")state.hasTranslation=true;
    if(isManual)state.hasManual=!!installed.length;
    if(!r.draft){clear();say("");}
  }
  if(r.draft){
    // The player can reject a native cue even after storage validated the
    // draft. Keep the current track and editing history until it accepts all.
    install(state.video,r.draft.ranges,r.draft.cues,name==="offline",switching,name==="manual");
  }
  if(leaving)state.parked.set(leaving.local.mode,leaving);
  const saved=r.saved??!!r.draft;
  state.draft=r.local??{supported:r.supported===true,incompatible:r.incompatible===true,unavailable:r.unavailable===true,
    revision:r.revision??null,mode:name,saved,generation:0,savedGeneration:saved?0:null,pending:0,tail:Promise.resolve()};
  isManual=name==="manual";
  if(isManual){
    state.hasManual=!!r.draft;
    alignManualRange(state.duration);
    if(!r.draft)refreshTimeline(true);
  }
  if(name==="live"){state.hasTranslation=!!r.draft;state.reviewFailed=false;}
  if(r.draft){
    say(r.local?"Tab draft restored.":isManual?"Your captions restored.":name==="offline"?"Offline sample captions restored.":"Saved captions restored. No API request made.");
    syncUI();ui.show("draft");
  }
  state.parked.delete(name);
  updateStorageLabel(state);return !!r.draft;
}
async function switchDraft(name){
  const state=session;
  if(!state||!stillOriginal(state)||busy||editor.editing||prepared||state.draft?.pending)return;
  if(!playable(state.video)){say("Wait for the original video to load before opening another draft.","error");return;}
  lock(true);
  try{await loadDraft(state,name,false,true);}
  catch(e){if(stillOriginal(state))say("Could not open the other draft. "+e.message,"error");}
  finally{lock(false);}
}
q("switch-draft").onclick=()=>keyConfigured===null?refreshKeyStatus(true):switchDraft(differentDraft()?mode():"live");
q("open-local").onclick=()=>request({type:"open-local"}).catch(()=>say("Could not open the local player. Try Open local video in Settings.","error"));

// Handwritten and imported subtitles share one full-length draft. They do
// not need a recording, a key, or permission to read video frames.
function canAuthor(){
  return !needsReload&&!busy&&!editor.editing&&!prepared&&!sending&&!captureAbort&&session&&!session.missed&&
    stillOriginal(session)&&canUseTimeline(session)&&host.style.display!=="none";
}
function pauseForWriting(state){
  editor.flush();
  cancelReplay();
  state.video.pause();
  ui.show("draft");
}
function nextCaption(time){
  if(!canAuthor()||!isManual)return;
  const range=ranges[0]??{start:0,end:session.duration};
  if(time!==undefined){
    const next=subtitles.suggest(range,installed,time);
    if(!next||next.start<time){say("Caption added. No space remains after this line.","success");return;}
    seekVideo(session,next.start);
    time=next.start;
  }
  editor.author(range,installed,time??session.video.currentTime);
}
q("write-caption").onclick=async()=>{
  if(!canAuthor())return;
  const state=session;
  pauseForWriting(state);
  if(!isManual){
    lock(true);
    try{
      if(state.draft?.pending)await state.draft.tail;
      if(!stillOriginal(state)||host.style.display==="none")return;
      await loadDraft(state,"manual",false,true);
    }catch(e){
      if(stillOriginal(state))say("Could not open your captions. "+e.message,"error");
      return;
    }finally{lock(false);}
    if(!stillOriginal(state)||!isManual||installed.length)return;
    ui.show("draft");
  }
  nextCaption();
};
let fileTarget=null;
q("import-srt").onclick=()=>{
  if(!canAuthor())return;
  fileTarget=session;
  q("srt-file").click();
};
q("srt-file").oncancel=()=>{fileTarget=null;};
q("srt-file").onchange=()=>{
  const input=q("srt-file"),file=input.files?.[0],state=fileTarget;
  fileTarget=null;input.value="";
  if(!file)return;
  if(state&&state!==session){say("The video changed. Choose the SRT again.","error");return;}
  if(canAuthor())return importFile(file);
};
async function importFile(file){
  const state=session,duration=state.duration;
  const current=()=>stillOriginal(state)&&host.style.display!=="none"&&state.reading;
  pauseForWriting(state);
  state.reading=true;lock(true);
  let parsed,target;
  try{
    if(!/\.srt$/i.test(file.name))throw Error("Choose a SubRip subtitle file ending in .srt.");
    say("Checking subtitles…");
    const buffer=await file.arrayBuffer();
    if(!current())return;
    parsed=subtitles.parse(subtitles.decode(buffer),duration);
    if(state.draft?.pending)await state.draft.tail;
    if(!current())return;
    target=isManual?{local:state.draft,draft:installed.length?snapshot():null}:await readManual(state);
    if(!current())return;
    if(duration!==state.video.duration)throw Error("The video length changed. Choose the SRT again.");
    say("");
  }catch(e){
    if(current()){
      say("Could not import SRT. "+e.message,"error");
      q("body").scrollTop=0;
    }
    return;
  }finally{
    state.reading=false;lock(false);
  }
  const previous=target.draft?.cues??[];
  if(sameCues(previous,parsed.cues)){
    state.hasManual=true;syncUI();
    say(isManual?"This SRT matches My captions. No changes made.":
      "This SRT matches your existing draft. Choose Open my captions to review it.");
    q(isManual?"import-srt":"write-caption").focus?.({preventScroll:true});
    q("body").scrollTop=0;
    return;
  }
  const combined=previous.length?subtitles.merge(previous,parsed.cues):null;
  const exceedsLimit=cues=>cues.length>core.draftLimits.captions||
    JSON.stringify({ranges:[{start:0,end:duration}],cues}).length>core.draftLimits.characters;
  const large=exceedsLimit(parsed.cues),mergeLarge=combined&&exceedsLimit(combined);
  const temporary=(target.local??target).supported!==true;
  // File and draft reads can finish after the user switches to Capture.
  ui.show("draft");
  editor.reviewImport({...parsed,name:file.name,existing:previous.length,canMerge:!!combined,large,mergeLarge,temporary},merge=>{
    if(!stillOriginal(state)||!editor.importing||busy||duration!==state.video.duration)
      throw Error("The video changed. Cancel and choose the SRT again.");
    const cues=merge?combined:parsed.cues;
    const start=parsed.cues[0].start;
    const from={time:previous[0]?.start??start,index:0},to={time:start,index:cues.indexOf(parsed.cues[0])};
    if(isManual&&ranges.length){
      commitClip(ranges[0],cues,{operation:"import",from,to});
    }else{
      const range={start:0,end:duration};
      // Switch only after approval. A canceled or invalid file never
      // displaces a native track, a pending save, or the active edit history.
      activateDraft(state,"manual",{...target,saved:!!target.draft,draft:{ranges:[range],cues}},true);
      rememberEdit({range,operation:"import",from,to,cues:previous});
      lock(false);void persistDraft(state);
    }
    say(merge?"Captions merged.":"SRT imported. You can undo this change.","success");
    editor.find(start,ranges[0],to.index);
  });
}
let saveSequence=0;
function persistDraft(state){
  const d=state?.draft;
  if(!d?.supported||(!installed.length&&!isManual)||!stillOriginal(state))return Promise.resolve();
  const generation=++d.generation;
  if(d.saveCode==="draft-conflict"){updateStorageLabel(state);return Promise.resolve();}
  const draft=snapshot();
  d.pending++;updateStorageLabel(state);
  async function write(){
    if(!stillOriginal(state)||d.saveCode==="draft-conflict")return;
    d.dispatched=generation;d.writeId=++saveSequence;
    const r=await request(draftMessage(state,"draft-save",d.mode,{revision:d.revision,writeId:d.writeId,draft}));
    if(!r.supported)throw Error("This video can no longer be identified.");
    d.revision=r.revision;d.saved=!!draft.cues.length;d.savedGeneration=generation;d.saveError=d.saveCode=null;
  }
  // Dispatch the first write in the same task. On pagehide the document can
  // disappear before another microtask, while queued writes still serialize.
  const save=d.pending===1?write():d.tail.then(write);
  d.tail=save.then(()=>{
    d.pending--;if(stillOriginal(state))updateStorageLabel(state);
  },e=>{
    d.saveError=e.message||"Local storage unavailable";d.saveCode=e.code;
    d.pending--;if(stillOriginal(state))updateStorageLabel(state);
  });
  return d.tail;
}
function finishPendingSave(){
  const state=session,d=state?.draft;
  if(!d?.pending||d.dispatched===d.generation||d.saveCode==="draft-conflict"||(!installed.length&&!isManual)||!stillOriginal(state))return;
  // A page going away cannot wait for the previous revision. Hand the worker
  // just the latest queued snapshot while the document can still send it.
  void request(draftMessage(state,"draft-save",d.mode,{
    revision:d.revision,afterWrite:d.writeId,draft:snapshot()
  })).catch(()=>{});
}
async function restoreCurrent(preferred=mode(),reviewSaved=true){
  if(busy||installed.length||prepared||session?.missed||editor.editing||isManual)return;
  lock(true);
  try{
    const v=findVideo();
    if(!session||session.video!==v||!stillOriginal(session)){stopSession();dispose();clear();watchSource(v);}
    const state=session;
    if(!playable(v)){state.needsRestore=true;return;}
    state.needsRestore=false;
    if(keyConfigured!==null&&stillOriginal(state))await loadDraft(state,preferred,reviewSaved);
  }catch(e){
    if(!session)say(e.message,"error");
    else if(!installed.length)storageStatus("Could not load local captions. "+(e.message||"Try Restore saved captions again."),true);
  }
  finally{lock(false);}
}
async function request(m){
  const uncertain=()=>Error("The extension lost the translation response. Sign-Speak may still process the clip and use quota. No automatic retry was made. Check usage before sending again.");
  let r;
  try{r=await chrome.runtime.sendMessage(m);}
  catch(e){if(m.type==="recognize")throw uncertain();throw e;}
  if(!r&&m.type==="recognize")throw uncertain();
  if(!r?.ok)throw Object.assign(Error(r?.error||"Extension could not respond."),{code:r?.code});
  return r;
}
function dispose(){prepared=null;q("review").hidden=true;q("send").disabled=true;q("preview").removeAttribute("src");q("preview").load();if(url){URL.revokeObjectURL(url);url=null}syncUI();}
function clear(){
  cancelReplay();
  past.length=future.length=0;
  if(detach)detach();detach=null;
  captionHost?.remove();captionHost=null;captionText=null;
  if(track){
    // Disabled tracks retain their cues but Chrome returns null for track.cues.
    // Expose the list without rendering it before this player reuses the track.
    track.mode="hidden";
    for(const cue of Array.from(track.cues??[]))track.removeCue(cue);
    track.mode="disabled";
  }
  installed=[];ranges=[];editor.reset();active=null;track=null;isOffline=false;isManual=false;
  if(session){session.limit=null;session.landing=null;session.missed=null;}
  q("results").hidden=true;q("cue-list").hidden=true;q("editors").replaceChildren();q("clear").dataset.confirm="";q("clear").textContent="Clear captions";q("retry-save").hidden=true;storageStatus("");
  refreshTimeline(true);syncUI();ui.show("capture");
}
function stopSession(){
  resetPointer();
  if(captureAbort)captureAbort.abort();
  stopWatching?.();stopWatching=null;session=null;
  if(sending)finishTranslation(sending);
}
function close(){
  if(session)session.reading=false;
  editor.flush();resetPointer();stopPreview();ui.close();captureAbort?.abort();dispose();
  if(!isManual&&!editor.editing&&!installed.length&&!sending&&!session?.missed&&!session?.parked.size)stopSession();
  host.style.display="none";
}
function destroy(){stopSession();dispose();clear();host.style.display="none";}
function stillOriginal(state){
  const {video,source,srcObject,href}=state;
  return session===state&&video.isConnected&&location.href===href&&video.currentSrc===source&&video.srcObject===srcObject;
}
// Players sometimes refine their durations after metadata loads. Keep the
// editor on the full compatible timeline, without trimming a saved line or
// losing a caption that Undo or Redo can still bring back.
function alignManualRange(duration){
  const range=ranges[0];
  if(!isManual||!range||!Number.isFinite(duration)||duration<=0||range.end===duration||
    Math.abs(range.end-duration)>=.5)return;
  const fits=cue=>cue.end<=duration;
  if(range.end<duration||installed.every(fits)&&[...past,...future].every(edit=>edit.cues.every(fits)))
    range.end=duration;
}
function watchSource(video){
  const state={video,source:video.currentSrc,srcObject:video.srcObject,href:location.href,fileId:local?.fileId,
    duration:video.duration,draft:null,parked:new Map(),hasTranslation:false,landing:null,limit:null,needsRestore:false,seeks:0};
  session=state;
  function invalidate(){
    if(session!==state)return;
    const submitted=sending?.submitted,unsent=!!(prepared||captureAbort||sending);
    stopSession();dispose();clear();
    if(submitted)say("Video changed. The previous translation may still finish and use credits. Check usage before sending again.","error");
    else say("Video changed. "+(unsent?"The unsent clip was discarded. ":"")+"Choose Find video to check for saved captions.");
  }
  function check(){if(!stillOriginal(state))invalidate();}
  const obs=new MutationObserver(records=>{
    if(records.some(({target,type,addedNodes,removedNodes})=>
      type==="attributes" ? (target===video||video.contains(target)) :
      (target===video&&[...addedNodes,...removedNodes].some(node=>node.nodeName==="SOURCE"))
    ))invalidate();else check();
  });
  obs.observe(document,{childList:true,subtree:true});
  obs.observe(video,{attributes:true,attributeFilter:["src"],subtree:true,childList:true});
  const events=["loadedmetadata","loadeddata","durationchange","timeupdate","progress",
    "play","pause","ended","seeking","seeked"];
  function update(event){
    if(!stillOriginal(state)){
      invalidate();
      if(event.type==="loadedmetadata"||event.type==="loadeddata")discoverVideo();
      return;
    }
    if(!Object.is(video.duration,state.duration)){
      const was=state.duration;
      state.duration=video.duration;
      alignManualRange(state.duration);
      resetPointer();state.limit=null;
      const changed=!playable(video)||Math.abs(was-state.duration)>=.5;
      if(changed){
        stopPreview();
        if(captureAbort)captureAbort.abort();
        if(prepared){dispose();say("Video duration changed. The unsent preview was discarded.","error");}
      }
      if(!installed.length&&!isManual&&!state.missed&&!prepared&&(changed||(!sending&&!captureAbort))){
        if(!sending)state.draft=null;
        state.needsRestore=true;
      }
    }
    // Some sites restart playback in their own ended listener, even with
    // native looping off. Only handle a restart in this same end event.
    // A later play or seek belongs to the viewer.
    if((event.type==="timeupdate"||event.type==="pause")&&video.ended&&(state.recording||replay))
      state.rangeEnded=video.duration;
    if(event.type==="ended"&&state.rangeEnded!=null){
      const end=state.rangeEnded;
      state.rangeEnded=null;
      if(!video.paused&&video.currentTime<1&&Math.abs(video.duration-end)<.5){
        video.pause();
        // Seeking to the exact end would raise another ended event.
        try{video.currentTime=Math.max(0,Math.min(video.duration,end)-.001);}catch{}
      }
    }
    if(event.type==="play"||event.type==="seeking")state.rangeEnded=null;
    if(event.type==="seeking"){
      state.seeks++;
      if(replay&&!replay.seekingToStart){stopPreview();cancelReplay();}
    }
    if(event.type==="seeked"&&replay)replay.seekingToStart=false;
    if(replay&&(event.type==="timeupdate"||event.type==="pause")){
      checkReplayEnd();
      if(event.type==="pause"&&video.paused)cancelReplay();
    }
    if(event.type==="play"||event.type==="seeking"||state.limit?.start!==video.currentTime){
      state.limit=null;
      if(q("status").dataset.tone==="jump")say("");
    }
    if(event.type==="seeked"&&state.landing)finishJump(state);
    if(host.style.display!=="none"){
      if(state.canWrite!==canUseTimeline(state))syncUI();
      else refreshTimeline();
    }
    restoreWhenReady();
  }
  for(const event of events)video.addEventListener(event,update);
  video.addEventListener("emptied",invalidate);
  video.addEventListener("loadstart",invalidate);
  window.addEventListener("popstate",check);
  stopWatching=()=>{
    obs.disconnect();
    for(const event of events)video.removeEventListener(event,update);
    video.removeEventListener("emptied",invalidate);
    video.removeEventListener("loadstart",invalidate);
    window.removeEventListener("popstate",check);
  };
  refreshTimeline(true);
  return state;
}
function restoreWhenReady(){
  if(session?.needsRestore&&playable(session.video)&&!busy&&!installed.length&&!session.missed&&!prepared&&host.style.display!=="none"){
    session.needsRestore=false;
    void restoreCurrent(mode(),true);
  }
}
function discoverVideo(){
  if(!session&&!installed.length&&host.style.display!=="none"){
    if(busy){awaitingVideo=true;return;}
    say("");void restoreCurrent(mode(),true);
  }
}
globalThis.SignSidePanel={toggle(){
  if(host.style.display!=="none"){close();return;}
  host.style.display="block";ui.open();syncUI();
  // Closing an empty panel can detach its video before a canceled read ends.
  if(busy&&!session)awaitingVideo=true;
  if(!busy&&!installed.length){
    // A first translation can fail while the panel is closed.
    if(!session||!stillOriginal(session))say("");
  }
  void refreshKeyStatus(true);
}};
if(local){
  // Only the standalone player owns this tab. Never put a leave warning
  // on a third-party site. Ordinary inline edits flush on pagehide.
  const unsaved=()=>session?.parked.size||session?.missed||session?.draft?.saveError||
    installed.length&&!session?.draft?.supported;
  window.addEventListener("beforeunload",event=>{
    if(!editor.hasProposal&&!unsaved())return;
    event.preventDefault();event.returnValue=true;
  });
  globalThis.SignSidePanel.openLocal=()=>{
    host.style.display="block";ui.open();syncUI();void refreshKeyStatus(true);
  };
  globalThis.SignSidePanel.releaseLocal=()=>{
    editor.flush();
    if(busy||sending||captureAbort||session?.draft?.pending)throw Error("Wait for the current action to finish before opening another video.");
    if(prepared||editor.editing)throw Error("Finish or cancel the current edit or preview before opening another video.");
    if(unsaved()&&
      !window.confirm("Leave this video and discard unsaved changes? Cancel to export your captions first."))return false;
    destroy();return true;
  };
  globalThis.SignSidePanel.importSrt=file=>{
    if(!canAuthor())return false;
    void importFile(file);return true;
  };
}
function lock(on){
  busy=on;q("duration").disabled=on;q("custom-duration").disabled=on;
  q("send").disabled=on||!prepared;q("discard").disabled=on;
  q("replay").disabled=on||!installed.length||editor.editing;q("export").disabled=on||!installed.length||editor.editing;
  q("export-unsaved").disabled=q("export").disabled;
  q("clear").disabled=on||editor.editing;q("retry-save").disabled=on||editor.editing;q("restore").disabled=on||!!installed.length;q("caption-position").disabled=on;q("caption-display").disabled=on;
  syncUI();
  if(!on){
    if(awaitingVideo){awaitingVideo=false;discoverVideo();}
    else restoreWhenReady();
  }
}
function visible(v){
  const b=v.getBoundingClientRect();
  return b.width>40&&b.height>40&&b.right>0&&b.left<innerWidth&&b.bottom>0&&b.top<innerHeight;
}
function findVideo(){
  if(local?.video)return local.video;
  // Keep a paused jump on the exact player shown in the panel, even if
  // another visible player is now running.
  if(session&&stillOriginal(session)&&visible(session.video))return session.video;
  const available=[...document.querySelectorAll("video")].filter(visible).sort((a,b)=>
    Number(b.readyState>=2)-Number(a.readyState>=2)||Number(a.paused)-Number(b.paused)||b.clientWidth*b.clientHeight-a.clientWidth*a.clientHeight);
  if(!available.length)throw Error("No visible HTML5 video found. Embedded or protected players may not be supported.");
  return available[0];
}
function checkStart(v){
  if(!playable(v))throw Error("Wait for a prerecorded video with a known duration to load.");
  if(!Number.isFinite(v.currentTime)||v.currentTime<0||!core.hasCaptureTime(v.currentTime,v.duration))
    throw Error("Seek to a spot with at least 2 seconds left in a prerecorded video.");
  if(v.playbackRate!==1||v.seeking)throw Error("Set playback to normal speed and wait for seeking to finish.");
}
function pickVideo(){
  const v=findVideo();
  if(session&&session.video!==v&&installed.length)throw Error("Bring the original video back into view to add to this draft.");
  checkStart(v);
  return v;
}
function mimeFor(live){
  const mp4=["video/mp4;codecs=avc1.42001f","video/mp4;codecs=avc1.4d0029","video/mp4;codecs=avc1"];
  const candidates=live?mp4:[...mp4,"video/webm;codecs=vp8","video/webm"];
  const found=candidates.find(t=>MediaRecorder.isTypeSupported(t));
  if(!found)throw Error(live?"This Chrome build lacks H.264 MP4 recording. Choose another Chrome build with H.264 MP4 support.":"No supported video recorder found.");return found;
}
// A seek can round a media timestamp to the nearest microsecond.
const seekTolerance=.000001;
// A native loop seeks back to zero instead of reporting the end of media.
// Let a range that reaches the last frame finish, then return control.
function suspendLoop(video,end){
  if(!video.loop||end<video.duration-seekTolerance)return;
  video.loop=false;
  return ()=>{video.loop=true;};
}
function conflicts(start,end,replacing){
  if(!replacing)return core.overlaps(ranges,start,end);
  return !ranges.includes(replacing)||Math.abs(start-replacing.start)>seekTolerance||
    Math.abs(end-replacing.end)>seekTolerance||core.overlaps(ranges.filter(r=>r!==replacing),replacing.start,replacing.end);
}
async function seekForRetry(state,range,signal){
  const v=state.video;
  const length=range.end-range.start;
  if(!ranges.includes(range)||!stillOriginal(state)||!visible(v)||!playable(v)||v.playbackRate!==1||
    v.seeking||!core.hasCaptureTime(range.start,range.end)||length>core.maxDuration+.25||range.end>v.duration+seekTolerance)
    throw Error("Bring the original clip into view at normal speed and wait for the video to load.");
  let seekable=false;
  for(let i=0;i<v.seekable.length;i++){
    if(v.seekable.start(i)<=range.start&&v.seekable.end(i)>=range.end-seekTolerance)seekable=true;
  }
  if(!seekable)throw Error("This whole clip is not seekable yet. Wait for it to load and try again.");
  cancelReplay();state.limit=null;state.landing=null;
  v.pause();
  await new Promise((resolve,reject)=>{
    const finish=error=>{
      clearTimeout(timer);
      signal.removeEventListener("abort",cancel);
      v.removeEventListener("seeked",landed);
      if(error)reject(error);else resolve();
    };
    const landed=()=>finish();
    const cancel=()=>finish(Error("Capture canceled."));
    const timer=setTimeout(()=>finish(Error("The player could not seek back to this clip.")),8000);
    signal.addEventListener("abort",cancel,{once:true});
    v.addEventListener("seeked",landed);
    try{
      v.currentTime=range.start;
      if(!v.seeking)landed();
    }catch{finish(Error("The player could not seek back to this clip."));}
  });
  if(!stillOriginal(state)||signal.aborted||!v.paused||v.seeking||Math.abs(v.currentTime-range.start)>seekTolerance)
    throw Error("The player missed the start of this clip. Original captions kept.");
}
async function record(v,seconds,live,signal,progress,limit,replacing){
  const pausedStart=replacing?.start??(v.paused?v.currentTime:null),sourceDuration=v.duration;
  const canvas=document.createElement("canvas"),scale=Math.min(1,720/Math.max(v.videoWidth,v.videoHeight));
  canvas.width=Math.max(2,Math.floor(v.videoWidth*scale/2)*2);canvas.height=Math.max(2,Math.floor(v.videoHeight*scale/2)*2);
  const ctx=canvas.getContext("2d",{alpha:false,willReadFrequently:true});
  ctx.drawImage(v,0,0,canvas.width,canvas.height);
  try{ctx.getImageData(0,0,1,1)}catch{throw Error("This player does not allow access to its video frames. Try an authorized same-origin or CORS-enabled clip.")}
  if(v.mediaKeys)throw Error("Protected video is not supported.");
  if(!canvas.captureStream||typeof MediaRecorder==="undefined")throw Error("This browser does not support recording the video frames.");
  if(signal.aborted)throw Error("Capture canceled.");
  const stream=canvas.captureStream(24);
  const wasMuted=v.muted;
  let resumeLoop;
  v.muted=true;
  try{
    resumeLoop=suspendLoop(v,Math.min(v.currentTime+seconds,limit?.end??Infinity));
    let recorder;
    try{recorder=new MediaRecorder(stream,{mimeType:mimeFor(live),videoBitsPerSecond:1200000});}catch(e){throw Error(e.message||"Video recording unavailable.");}
    return await new Promise((resolve,reject)=>{
      const chunks=[];let frame=0,timer=0,done=false,stopAt=0,start=0,wall=0,started=false,bad=null,lastSecond=-1;
      const source=v.currentSrc;
      const events={seeking:()=>stop("Seeking interrupted capture. No clip was kept."),ratechange:()=>stop("Playback speed changed. No clip was kept."),waiting:()=>{if(started)stop("Playback buffered. No clip was kept; retry after loading.")},pause:()=>{if(started)stop(v.ended||v.currentTime>=v.duration?null:"Playback paused unexpectedly. No clip was kept.")},emptied:()=>stop("Video was replaced. No clip was kept."),ended:()=>stop()};
      const abort=()=>stop("Capture canceled.");
      const visibility=()=>{if(document.hidden)stop("Keep this tab visible while capturing. No clip was kept.")};
      function cleanup(){cancelAnimationFrame(frame);clearTimeout(timer);signal.removeEventListener("abort",abort);document.removeEventListener("visibilitychange",visibility);for(const [k,fn] of Object.entries(events))v.removeEventListener(k,fn);v.pause();}
      function stop(reason=null,boundary=Infinity){
        if(done)return;done=true;bad=reason;stopAt=Math.min(v.currentTime,boundary);cleanup();
        if(recorder.state!=="inactive")recorder.stop();else reject(Error(reason||"Recording did not start."));
        // Keep the next paused capture aligned with this one. Some players
        // refuse seeks, in which case Jump to next gap can still find the tail.
        if(v.paused&&!v.ended&&!v.seeking&&v.currentTime>boundary){
          try{v.currentTime=boundary;}catch{}
        }
      }
      function loop(){
        if(done)return;
        if(!v.isConnected||v.currentSrc!==source){stop("The original video changed.");return;}
        if(v.seeking){events.seeking();return;}
        // A late animation tick is not part of the clip. No frame at or
        // past this boundary reaches the canvas, even at the 120 s limit.
        const end=Math.min(core.mediaEnd(start,seconds),limit?.end??Infinity);
        if(v.currentTime>=end||v.ended){stop(null,end);return;}
        const second=Math.floor(Math.max(0,v.currentTime-start));if(second!==lastSecond){lastSecond=second;progress?.(second,Math.ceil(Math.min(seconds,v.duration-start)),start);}
        if(performance.now()-wall>1000&&(performance.now()-wall)/1000-(v.currentTime-start)>.55){stop("Playback stalled. No clip was kept.");return;}
        try{ctx.drawImage(v,0,0,canvas.width,canvas.height);}catch{stop("Video frames became unavailable.");return;}
        frame=requestAnimationFrame(loop);
      }
      recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};
      recorder.onerror=()=>stop("Video recording failed.");
      recorder.onstop=()=>{
        // Pauses and ended events can also finish a bounded gap capture.
        const end=Math.min(stopAt,limit?.end??Infinity),length=end-start;
        if(bad||length<1.5||Math.abs((performance.now()-wall)/1000-length)>1.2){reject(Error(bad||"Clip timing could not be aligned. Try again without seeking or pausing."));return;}
        const blob=new Blob(chunks,{type:recorder.mimeType});
        if(blob.size<100||blob.size>core.maxClipBytes){reject(Error("Capture was empty or exceeded the 20 MB limit. Try a shorter segment."));return;}
        resolve({blob,offset:start,end,video:v,source,sourceDuration});
      };
      signal.addEventListener("abort",abort,{once:true});document.addEventListener("visibilitychange",visibility);
      for(const [k,fn] of Object.entries(events))v.addEventListener(k,fn);
      timer=setTimeout(()=>stop("Recording timed out."),(seconds+4)*1000);
      v.play().then(()=>{
        if(done)return;
        // The first paused frame is on the canvas before play(). Chrome can
        // advance a few ms by the time play() resolves, even at an exact 2s tail.
        start=pausedStart??v.currentTime;
        if(!Number.isFinite(start)||v.seeking||v.playbackRate!==1||v.paused||
          v.currentTime<start-(replacing?seekTolerance:0)||v.currentTime-start>.25||!core.hasCaptureTime(start,v.duration)||
          conflicts(start,Math.min(core.mediaEnd(start,seconds),v.duration,limit?.end??Infinity),replacing)){
          stop("The playhead changed. Check the selected gap and try again.");return;
        }
        wall=performance.now();started=true;recorder.start();loop();
      }).catch(()=>stop("Chrome could not play the video. Try starting the player first."));
    });
  }finally{stream.getTracks().forEach(t=>t.stop());v.muted=wasMuted;resumeLoop?.();}
}
const byVideo=new WeakMap();
function positionCue(cue){
  const top=q("caption-position").value==="top";
  cue.snapToLines=true;
  cue.line=top?1:-2;
  cue.lineAlign=top?"start":"end";
  cue.position=50;
  cue.positionAlign="center";
  cue.align="center";
  cue.size=72;
}

// Some players (e.g. TikTok) set the backing video to opacity:0 and draw
// it through a separate layer. Native text tracks inherit that opacity.
// Keep the original timing/capture path; only change how our captions render.
function syncCaptionDisplay(){
  const preview=replay?.preview;
  if(!session||!stillOriginal(session)||(!track&&!preview)){
    if(captionHost)captionHost.style.display="none";
    return;
  }
  const video=session.video;
  editor.highlight(preview?NaN:video.currentTime);
  const choice=q("caption-display").value;
  const overlay=preview||choice==="overlay"||(choice!=="native"&&Number(getComputedStyle(video).opacity)===0);
  const fullscreen=document.fullscreenElement;
  // The browser's fullscreen top layer cannot contain a sibling overlay.
  const useOverlay=overlay&&!fullscreen;
  const mode=useOverlay?"hidden":"showing";
  if(track&&track.mode!==mode)track.mode=mode;
  if(!useOverlay){if(captionHost)captionHost.style.display="none";return;}
  const b=video.getBoundingClientRect();
  const left=Math.max(0,b.left),right=Math.min(innerWidth,b.right),top=Math.max(0,b.top),bottom=Math.min(innerHeight,b.bottom);
  // Preview only the proposed words. Keep every saved native cue untouched.
  if(preview)preview.current=preview.cues.find(c=>video.currentTime>=c.start&&video.currentTime<c.end);
  const text=preview?preview.current?.text:installed.filter(c=>video.currentTime>=c.start&&video.currentTime<c.end).map(c=>c.text).join("\n");
  if(!text||right-left<40||bottom-top<40){if(captionHost)captionHost.style.display="none";return;}
  if(!captionHost){
    captionHost=document.createElement("div");
    captionHost.style.cssText="all:initial;position:fixed;z-index:2147483646;pointer-events:none;text-align:center;";
    const shadow=captionHost.attachShadow({mode:"closed"});
    captionText=document.createElement("span");
    captionText.style.cssText="display:inline-block;box-sizing:border-box;max-width:100%;padding:4px 8px;border-radius:5px;background:rgba(0,0,0,.82);color:white;font:600 18px/1.35 system-ui,sans-serif;white-space:pre-wrap;overflow-wrap:anywhere;text-align:center;";
    shadow.append(captionText);document.documentElement.append(captionHost);
  }
  const atTop=q("caption-position").value==="top",height=bottom-top,width=right-left;
  captionHost.style.display="block";
  captionHost.style.left=(left+width/2)+"px";
  captionHost.style.width=(width*.72)+"px";
  captionHost.style.top=(atTop?top+height*.08:bottom-height*.16)+"px";
  captionHost.style.transform=atTop?"translateX(-50%)":"translate(-50%,-100%)";
  captionText.textContent=text;
}
const escapeCue=text=>text.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
// History holds only the changed clip's caption values. It never contains
// recorded bytes, credentials, native cues or provider responses. A later
// capture can be added without undoing or shifting any other clip.
const editNames={wording:"wording change",timing:"timing change",add:"added caption",
  split:"caption split",remove:"caption removal",replace:"clip replacement",import:"SRT import"};
function editDescription(change){
  return editNames[change.operation]+(isManual?"":" in clip "+(ranges.indexOf(change.range)+1));
}
function editSnapshot(range,operation,from,to=from){
  const cues=installed.filter(c=>c.range===range).map(({start,end,text})=>({start,end,text}));
  return {range,operation,from,to,cues};
}
function syncEditTools(){
  const blocked=busy||editor.editing||!!prepared||(!installed.length&&!isManual);
  q("find-caption").disabled=blocked||!installed.length;
  for(const [id,stack,label] of [["undo",past,"Undo"],["redo",future,"Redo"]]){
    const el=q(id),change=stack.at(-1);
    el.disabled=blocked||!change;
    el.title=label+(change?" "+editDescription(change):" last edit");
    el.setAttribute("aria-description",el.title);
  }
}
function rememberEdit(before){
  past.push(before);
  if(past.length>30)past.shift();
  future.length=0;
  syncEditTools();
}
function historyEdit(from,to){
  const previous=from.at(-1);
  if(!previous||busy||prepared||editor.editing||!session||!stillOriginal(session))return;
  const {range,operation,cues}=previous;
  if(!ranges.includes(range))return;
  // A timing change can move a caption past its neighbors. Keep the focus
  // position for each version instead of using the new time on the old list.
  const current=editSnapshot(range,operation,previous.to,previous.from);
  try{
    if(replay){cancelReplay();active.pause();}
    writeCues([range],cues,[range]);
  }catch(e){say(e.message,"error");return;}
  from.pop();to.push(current);
  renderEditors();syncCaptionDisplay();lock(false);
  say((from===past?"Undid ":"Redid ")+editDescription(previous)+".");
  void persistDraft(session);
  if(installed.length)editor.find(previous.from.time,range,previous.from.index);else q("write-caption").focus?.();
}
q("undo").onclick=()=>historyEdit(past,future);
q("redo").onclick=()=>historyEdit(future,past);
q("find-caption").onclick=()=>{
  if(!session||!stillOriginal(session)||q("find-caption").disabled)return;
  editor.find(session.video.currentTime);
};
function updateWording(item,next,edit,index){
  if(busy||editor.editing||!installed.includes(item)||!session||!stillOriginal(session))return;
  if(!next||next===item.text)return;
  const previous=past.at(-1);
  const continuing=edit&&previous?.edit===edit;
  const before=continuing?previous:editSnapshot(item.range,"wording",{time:item.start,index});
  item.native.text=escapeCue(next);
  item.text=next;syncCaptionDisplay();
  if(!continuing){before.edit=edit;rememberEdit(before);}
  else if(next===edit.initial){past.pop();syncEditTools();}
  // The storage line reports progress. Changing the action banner on blur can
  // move the button the user is pressing between pointerdown and click.
  resetDelete();
  void persistDraft(session);
}
function renderEditors(){
  editor.render(ranges,installed,isOffline,isManual);
  resetDelete();
  q("clear-notice").textContent="This clears only "+draftName()+" for this video, including unsaved changes. Export an SRT first to keep a copy.";
  q("summary").hidden=isManual||ranges.length===1;
  q("summary").textContent=isManual?"":ranges.length+" captured "+(ranges.length===1?"segment":"segments")+" · "+installed.length+" draft "+(installed.length===1?"caption":"captions");
  q("results").hidden=!installed.length;
  q("remove-draft").hidden=!installed.length;
  if(isManual){session.hasManual=!!installed.length;refreshTimeline(true);}
  q("cue-list").hidden=false;
}
function add(clip,list,offline){
  if(!list.length)throw Error("No usable timed phrases returned. No new captions were added.");
  if(!clip.video.isConnected||clip.video.currentSrc!==clip.source)throw Error("The original video changed before the captions returned.");
  if(clip.replacing){
    if(!ranges.includes(clip.replacing)||isOffline!==offline)throw Error("The original clip changed. Earlier captions were kept.");
    return {clip,cues:list};
  }
  const {end}=clip;
  if(core.overlaps(ranges,clip.offset,end))throw Error("This clip overlaps an existing capture. Earlier captions were kept.");
  install(clip.video,[{start:clip.offset,end}],list,offline);
  if(session?.missed&&core.overlaps([session.missed.range],clip.offset,end))session.missed=null;
  say(offline?"Offline · Sample captions added.":list.length+(list.length===1?" draft subtitle added.":" draft subtitles added."),"success");
  return null;
}
// Construct and attach all replacement cues before removing any originals.
// A failed native track operation must leave the previous draft intact.
function writeCues(segments,list,replacedRanges=[],manual=isManual){
  const replacing=new Set(replacedRanges);
  const starts=manual?new Set(list.map(c=>c.start)):null;
  const additions=list.map(({start,end,text})=>{
    const range=segments.find(r=>start>=r.start&&end<=r.end)??
      segments.find(r=>start>=r.start-.001&&end<=r.end+.001);
    if(!range||!Number.isFinite(start)||!Number.isFinite(end)||end<=start||!text.trim())
      throw Error("Check the caption text and its times within this clip.");
    // Chrome displays both sides of an exact shared endpoint when paused.
    // End only the native preview a microsecond early. Keep the source,
    // editor, saved draft and SRT on their exact millisecond boundaries.
    const displayEnd=starts?.has(end)?end-Math.min(.000001,(end-start)/2):end;
    const native=new VTTCue(start,displayEnd,escapeCue(text));
    positionCue(native);
    return {start,end,text,native,range};
  });
  const added=[],removed=[],previous=track.mode;
  track.mode="hidden";
  try{
    for(const item of additions){track.addCue(item.native);added.push(item);}
    for(const item of installed){
      if(replacing.has(item.range)){track.removeCue(item.native);removed.push(item);}
    }
  }catch{
    for(const item of added)track.removeCue(item.native);
    for(const item of removed)track.addCue(item.native);
    track.mode=previous;
    throw Error("The player could not update the captions. Your previous text was kept.");
  }
  installed=installed.filter(item=>!replacing.has(item.range)).concat(additions);
  installed.sort((a,b)=>a.start-b.start||a.end-b.end);
}
function sameCues(left,right){
  return left.length===right.length&&left.every(({start,end,text},i)=>
    start===right[i].start&&end===right[i].end&&text===right[i].text);
}
function commitClip(range,list,{operation,from,to,retry}){
  if(busy||prepared||!editor.editing||!session||!stillOriginal(session)||(!list.length&&!isManual))
    throw Error("This clip is no longer available.");
  if(isManual&&!ranges.length){
    if(operation!=="add"||range.end!==session.video.duration)throw Error("The video changed. Try adding the caption again.");
    install(session.video,[range],list,false,false,true);
    rememberEdit({range,operation,from,to,cues:[]});
    lock(false);say("Caption added.","success");void persistDraft(session);
    return;
  }
  if(operation==="create"){
    const missed=session.missed;
    if(!editor.writing||missed?.range!==range||session.draft?.mode!=="live"||
      !clipStillFits({...missed,video:session.video}))
      throw Error("The video or clip changed. Check the source before adding a caption.");
    install(session.video,[range],list,false);
    session.missed=null;
    lock(false);say("Caption added. No new upload.","success");
    void persistDraft(session);
    return;
  }
  if(!ranges.includes(range))throw Error("This clip is no longer available.");
  if(retry&&(!clipStillFits(retry)||retry.replacing!==range))
    throw Error("The video changed. Keep the original captions and check the source before retrying.");
  const before=editSnapshot(range,operation,from,to);
  list.sort((a,b)=>a.start-b.start||a.end-b.end);
  if(sameCues(list,before.cues)){
    renderEditors();syncCaptionDisplay();lock(false);say("No caption changes.");return;
  }
  cancelReplay();
  writeCues([range],list,[range]);
  rememberEdit(before);
  renderEditors();syncCaptionDisplay();lock(false);
  const messages={timing:"Timing updated.",add:"Caption added.",split:"Caption split.",remove:"Caption removed.",
    import:"SRT imported.",replace:"Clip "+(ranges.indexOf(range)+1)+" updated."};
  say(messages[operation],"success");
  void persistDraft(session);
}
function install(video,segments,list,offline,switching=false,manual=false){
  if(!track){
    active=video;
    track=byVideo.get(active)||active.addTextTrack("subtitles","SignSide draft","en");
    byVideo.set(active,track);
    const original=active;
    const displayEvents=["timeupdate","seeking","seeked","pause","play"];
    for(const event of displayEvents)original.addEventListener(event,syncCaptionDisplay);
    // An entire short caption can fall between successive timeupdate events.
    // A hidden TextTrack still announces the real cue boundaries.
    track.addEventListener("cuechange",syncCaptionDisplay);
    window.addEventListener("scroll",syncCaptionDisplay,true);
    window.addEventListener("resize",syncCaptionDisplay);
    document.addEventListener("fullscreenchange",syncCaptionDisplay);
    const resize=new ResizeObserver(syncCaptionDisplay);resize.observe(original);
    detach=()=>{
      for(const event of displayEvents)original.removeEventListener(event,syncCaptionDisplay);
      track.removeEventListener("cuechange",syncCaptionDisplay);
      window.removeEventListener("scroll",syncCaptionDisplay,true);
      window.removeEventListener("resize",syncCaptionDisplay);
      document.removeEventListener("fullscreenchange",syncCaptionDisplay);
      resize.disconnect();
    };
  }
  if(installed.length&&!switching&&offline!==isOffline)throw Error("Open the matching draft before adding a clip.");
  writeCues(segments,list,switching?ranges:[],manual);
  if(switching){
    cancelReplay();past.length=future.length=0;ranges=[];
    session.limit=null;session.landing=null;session.missed=null;
  }
  isOffline=offline;isManual=manual;
  ranges.push(...segments);ranges.sort((a,b)=>a.start-b.start);
  q("results").hidden=false;q("clear").dataset.confirm="";
  q("export").textContent=offline?"Export offline SRT":"Export SRT";
  renderEditors();syncCaptionDisplay();refreshTimeline(true);
}
function stopPreview(){
  if(!replay?.preview)return;
  const video=session?.video;
  cancelReplay();
  video?.pause();
}
function cancelReplay(message){
  const preview=replay?.preview;
  if(replay?.frame!=null)cancelAnimationFrame(replay.frame);
  replay?.resumeLoop?.();
  replay=null;q("results").dataset.replaying="no";
  if(preview){preview.done(message);syncCaptionDisplay();}
}
function checkReplayEnd(){
  if(!session||!stillOriginal(session))return cancelReplay();
  const v=session.video,{start,end,single}=replay;
  if(v.seeking)return;
  // Cue ends are exclusive. Leave about one frame of playback inside the
  // selected cue, capped at half its length for very short captions.
  const stop=single?end-Math.min((end-start)/2,.02*v.playbackRate):end;
  if(v.currentTime<stop)return;
  cancelReplay();
  v.pause();
  // A delayed frame or background timeupdate can skip the boundary entirely.
  if(single&&v.currentTime>=end){
    try{v.currentTime=stop;}
    catch{say("Paused, but the player could not return to the selected caption.","error");}
  }
}
async function replayRange(start,end,single=false,preview=null){
  if(busy||prepared||!session||!stillOriginal(session)||(!preview&&!active))
    return preview?.done("Wait for the original video to load.");
  const video=session.video;
  if(preview&&(!playable(video)||end>video.duration+.001||document.fullscreenElement))
    return preview.done("Check the original video and leave full screen to preview this range.");
  cancelReplay();
  const run=replay={start,end,single,preview,seekingToStart:true};
  q("results").dataset.replaying="yes";
  try{
    run.resumeLoop=suspendLoop(video,end);
    // Seeking exactly to a shared boundary can leave both native cues active
    // in Chrome. Nudge only the replay seek, never the cue or SRT timestamps.
    const shared=single&&!preview&&installed.some(c=>c.end===start);
    video.currentTime=shared?start+Math.min(.001,(end-start)/4):start;
    run.seekingToStart=video.seeking;
    if(preview)syncCaptionDisplay();
    await video.play();
    // timeupdate alone can arrive well into the following caption.
    function frame(){
      if(replay!==run)return;
      checkReplayEnd();
      if(replay===run&&preview&&!video.seeking&&(!preview.current||video.currentTime>=preview.current.end))
        syncCaptionDisplay();
      if(replay===run)run.frame=requestAnimationFrame(frame);
    }
    if(single)frame();
  }catch(e){
    if(replay!==run)return;
    const message="Could not replay: "+e.message;
    cancelReplay(message);
    if(!preview)say(message,"error");
  }
}
function base64(blob){return new Promise((resolve,reject)=>{const r=new FileReader();r.onerror=()=>reject(Error("Could not prepare this clip. Nothing was sent."));r.onload=()=>resolve(String(r.result).split(",")[1]);r.readAsDataURL(blob)})}
q("capture").onclick=()=>capture();
async function capture(replacing=null){
  if(busy||prepared||editor.editing||keyConfigured===null)return;
  if(differentDraft()){
    say(keyConfigured?"Open the translation draft before capturing.":"Set an API key to retranslate. You can still edit and export this translation.","error");return;
  }
  dispose();const live=mode()==="live";lock(true);
  const controller=new AbortController();captureAbort=controller;
  let proposal;
  try{
    const duration=replacing?replacing.end-replacing.start:core.durationSeconds(q("duration").value,q("custom-duration").value);
    if(replacing){
      ui.show("capture");q("cancel").hidden=false;syncUI();
      say("Returning to "+core.cueClock(replacing.start)+"…");
      await seekForRetry(session,replacing,controller.signal);
    }
    if(controller.signal.aborted)return;
    const v=pickVideo();
    if(!session||session.video!==v||!stillOriginal(session)){
      stopWatching?.();stopWatching=null;session=null;clear();watchSource(v);
    }
    const state=session;
    // Remember the selection before the first lookup. A playing video can
    // advance normally, but an explicit seek invalidates either kind of start.
    const pausedAt=v.paused?v.currentTime:null,seeks=state.seeks;
    const name=live?"live":"offline";
    if(!state.draft||state.draft.mode!==name){
      try{await loadDraft(state,name);}catch(e){storageStatus("Local captions could not be loaded. Export this draft before leaving.",true);state.draft={supported:false,mode:name};}
    }
    if(!stillOriginal(state)||controller.signal.aborted)return;
    if(state.needsRestore)throw Error("Video length changed. Wait for the draft to reload, then capture again.");
    function selection(){
      if(state.seeks!==seeks||(pausedAt!==null&&(!v.paused||v.currentTime!==pausedAt)))
        throw Error("The playhead moved. Check the start time and capture again.");
      checkStart(v);
      if(replacing){
        if(!ranges.includes(replacing)||!v.paused||Math.abs(v.currentTime-replacing.start)>seekTolerance||v.duration<replacing.end-seekTolerance)
          throw Error("The clip changed. Your previous captions were kept.");
        return {seconds:duration,limit:replacing};
      }
      const limit=v.paused&&state.limit?.start===v.currentTime?state.limit:null;
      const end=Math.min(core.mediaEnd(v.currentTime,duration),v.duration,limit?.end??Infinity);
      if(!core.hasCaptureTime(v.currentTime,end))throw Error("Choose a gap with at least 2 seconds available.");
      if(core.overlaps(ranges,v.currentTime,end))
        throw Error("This selection overlaps an earlier capture. Jump to the next gap or seek to uncaptured video.");
      return {seconds:end-v.currentTime,limit};
    }
    selection();
    // Pin the model once per live capture. Changing Settings while the
    // preview is open affects the next capture, even across tabs.
    let model;
    if(live){
      const [keyStatus,preference]=await Promise.all([request({type:"has-key"}),request({type:"get-model"})]);
      if(!keyStatus.available){
        await refreshKeyStatus();
        throw Error("The key is unavailable. Review offline settings before capturing again.");
      }
      if(!core.isRecognitionModel(preference.model))throw Error("Check the recognition model in Settings before capturing.");
      model=preference.model;
    }
    if(!stillOriginal(state)||controller.signal.aborted)return;
    const {seconds,limit}=selection();
    cancelReplay();q("cancel").hidden=false;syncUI();
    const clip=await record(v,seconds,live,controller.signal,
      (done,total,start)=>{
        if(!state.recording){
          state.recording={start,end:Math.min(core.mediaEnd(start,seconds),limit?.end??Infinity)};
          refreshTimeline();
        }
        say(`Capturing ${done}/${total}s · Keep this tab visible.`);
      },limit,replacing).finally(()=>{state.recording=null;});
    if(controller.signal.aborted||!stillOriginal(state))return;
    const {end}=clip;
    if(conflicts(clip.offset,end,replacing))
      throw Error("Capture overlapped an earlier segment. Nothing was sent; your captions are kept.");
    clip.replacing=replacing;
    if(live){
      prepared={...clip,model};
      q("replace-note").hidden=!replacing;
      q("preview-title").setAttribute("aria-describedby",replacing?"clip-info clip-model replace-note":"clip-info clip-model");
      q("send").setAttribute("aria-describedby",replacing?"send-notice clip-info replace-note":"send-notice clip-info");
      q("clip-model").textContent="IRIS 5 "+core.recognitionModels[model];
      url=URL.createObjectURL(clip.blob);q("preview").src=url;q("review").hidden=false;
      const format=!replacing&&Number.isInteger(clip.offset)&&Number.isInteger(end)?core.clock:core.cueClock;
      q("clip-info").textContent=replacing?"Replace "+format(replacing.start)+" – "+format(replacing.end):
        "Source "+format(clip.offset)+" – "+format(end);
      say("Nothing has been sent. Review this clip before choosing Send.");
      syncUI();ui.show("preview");
    }else{
      const {blob,...meta}=clip;
      proposal=add(meta,core.fixture(meta.offset,meta.end-meta.offset,meta.end),true);
      if(!proposal){syncUI();ui.show("draft");await persistDraft(state);}
    }
  }catch(e){say(e.message||"Capture could not start.","error");}
  finally{
    captureAbort=null;q("cancel").hidden=true;lock(false);
    if(replacing&&!prepared&&ranges.includes(replacing)){
      ui.show("draft");
      if(proposal){say("Review the new sample captions.");editor.compare(proposal.clip,proposal.cues);}
    }
  }
}
function durationChanged(){
  if(prepared)dispose();
  q("custom-row").hidden=q("duration").value!=="custom";
  try{core.durationSeconds(q("duration").value,q("custom-duration").value);say("");}
  catch(e){say(e.message,"error");}
}
q("duration").onchange=durationChanged;
q("custom-duration").onchange=durationChanged;
function clipStillFits(clip){
  const {video,offset,end,sourceDuration,replacing}=clip;
  return Number.isFinite(video.duration)&&Math.abs(video.duration-sourceDuration)<.5&&
    end<=video.duration+.001&&!conflicts(offset,end,replacing);
}
q("write-missing").onclick=()=>{
  if(!session?.missed||!stillOriginal(session)||q("write-missing").disabled)return;
  editor.write(session.missed.range);
};
q("dismiss-missing").onclick=()=>{
  if(!session?.missed||q("dismiss-missing").disabled)return;
  session.missed=null;say("");syncUI();
  ui.show(installed.length?"draft":"capture");
};
// Request numbers are scoped to this injected document. They never leave
// the extension or carry a provider job ID, clip, key or source URL.
let requestSequence=0;
const phases={
  preparing:"Preparing clip…",
  sending:"Sending to Sign-Speak…",
  queued:"Waiting in queue…",
  in_progress:"Translating clip…"
};
function showPhase(job,phase){
  if(job.phase===phase)return;
  job.phase=phase;
  q("job-phase").textContent=phases[phase];
}
chrome.runtime.onMessage.addListener((message,sender)=>{
  if(sender.id!==chrome.runtime.id||sender.tab)return;
  if(message?.type==="key-settings-changed"){
    if(!forcedOffline&&host.style.display!=="none")void refreshKeyStatus();
    return;
  }
  const job=sending;
  if(message?.type!=="translation-progress"||(local&&message.recipient!==local.recipient)||
    !job?.submitted||job.settled||message.requestId!==job.id||!stillOriginal(job.state))return;
  if(!["sending","queued","in_progress"].includes(message.stage))return;
  if(!Number.isSafeInteger(message.sequence)||message.sequence<=job.sequence)return;
  job.sequence=message.sequence;
  showPhase(job,message.stage);
});
function startTranslation(state){
  const job={state,id:++requestSequence,sequence:0,started:performance.now(),
    offset:prepared.offset,end:prepared.end,model:prepared.model};
  sending=job;
  say("");lock(true);
  q("job-model").textContent="Sign-Speak IRIS 5 "+core.recognitionModels[job.model];
  q("job-source").textContent=q("clip-info").textContent;
  q("translation").hidden=false;
  showPhase(job,"preparing");
  const tick=()=>{
    if(sending===job&&!job.settled&&host.style.display!=="none")
      q("job-elapsed").textContent=core.clock((performance.now()-job.started)/1000);
  };
  tick();job.timer=setInterval(tick,1000);
  return job;
}
function stopActivity(job){
  if(job.settled)return;
  job.settled=true;
  clearInterval(job.timer);
  q("translation").hidden=true;
  q("job-phase").textContent="";
}
function finishTranslation(job){
  if(sending!==job)return;
  stopActivity(job);
  sending=null;
  lock(false);
}
q("send").onclick=async event=>{
  if(event?.isTrusted!==true||busy||!prepared||q("send").disabled||forcedOffline||!keyConfigured)return;
  const state=session;
  if(!state||!stillOriginal(state)){stopSession();dispose();say("The original video changed. Nothing was sent.");return;}
  if(!clipStillFits(prepared)){
    dispose();say("Video duration or draft ranges changed. Capture again. Nothing was sent.","error");return;
  }
  let added=false,proposal;
  const job=startTranslation(state);
  let {blob,...meta}=prepared;
  dispose();
  try{
    let data=await base64(blob);
    blob=null;
    if(sending!==job||!stillOriginal(state))return;
    if(!clipStillFits(meta))throw Error("The video changed while preparing the clip. Nothing was sent.");
    job.submitted=true;
    const pending=request({type:"recognize",requestId:job.id,model:job.model,data,confirmed:true,
      ...(local?{recipient:local.recipient}:{})});
    data=null;
    const result=await pending;
    if(sending!==job||!stillOriginal(state))return;
    stopActivity(job);
    if(!clipStillFits(meta))
      throw Error("The video length or draft changed during translation. The result could not be applied. Check usage before sending again.");
    const subtitles=core.cues(result,meta.offset,meta.end-meta.offset,meta.end);
    if(!subtitles.length){
      // The clip has already been discarded. Only these source times are
      // needed to let the creator supply a caption without another upload.
      if(!meta.replacing){
        const {offset,end,sourceDuration}=meta;
        const range={start:offset,end};
        state.missed={offset,end,sourceDuration,range};
        q("missed-time").textContent="No captions for "+core.cueClock(range.start)+" – "+core.cueClock(range.end);
      }
      throw Error("Sign-Speak returned no usable timed subtitles. Check usage before sending again.");
    }
    proposal=add(meta,subtitles,false);added=true;
    if(!proposal)await persistDraft(state);
  }catch(e){
    if(sending!==job||!stillOriginal(state))return;
    const reason=e.message||"Sign-Speak request failed.";
    const kept=installed.length?" Earlier subtitles are unchanged.":"";
    say(reason+kept,"error");
  }finally{
    // A source change may already have started another request.
    if(sending===job){
      finishTranslation(job);
      if((added||meta.replacing||state.missed)&&stillOriginal(state)){
        ui.show("draft");
        if(proposal){say("Compare the new translation with your original captions.");editor.compare(proposal.clip,proposal.cues);}
      }
    }
  }
};
q("caption-position").onchange=()=>{if(track)for(const cue of Array.from(track.cues??[]))positionCue(cue);syncCaptionDisplay();};
q("caption-display").onchange=syncCaptionDisplay;
q("replay").onclick=()=>{if(installed.length)return replayRange(installed[0].start,isManual?
  installed.reduce((last,c)=>Math.max(last,c.end),0):ranges.at(-1).end);};
function exportDraft(){
  if(!installed.length||q("export").disabled||!session||!stillOriginal(session))return;
  const address=URL.createObjectURL(new Blob([core.srt(installed,isManual)],{type:"text/plain;charset=utf-8"}));
  const a=document.createElement("a");
  a.href=address;a.download=isOffline?"signside-offline.srt":isManual?"signside-captions.srt":"signside-draft.srt";
  a.click();setTimeout(()=>URL.revokeObjectURL(address),3000);
}
q("export").onclick=exportDraft;
q("export-unsaved").onclick=()=>{if(!q("export-unsaved").hidden)exportDraft();};
q("discard").onclick=()=>{if(busy)return;const retry=!!prepared?.replacing;dispose();ui.show(retry?"draft":"capture");say("Temporary clip discarded. Nothing was sent.")};
q("clear").onclick=async()=>{
  if(busy||editor.editing||!installed.length)return;
  const state=session,d=state?.draft;
  const saved=d?.saved||d?.pending;
  // A tab-only manual draft can be the creator's only copy of their work.
  if((saved||isManual)&&q("clear").dataset.confirm!=="yes"){
    q("clear").dataset.confirm="yes";
    q("clear").textContent=saved?"Confirm delete":"Confirm clear";
    say("Choose "+q("clear").textContent+" to remove only "+draftName()+" for this video. Downloaded SRT files are unaffected.","confirm-delete");
    return;
  }
  if(saved){
    lock(true);
    try{
      await d.tail;
      if(!stillOriginal(state))return;
      const result=await request(draftMessage(state,"draft-delete",d.mode,{revision:d.revision}));
      if(result.supported!==true)throw Error(result.incompatible?
        "The video duration changed. Return to the original video and try again.":
        "This video can no longer be identified.");
    }catch(e){
      if(!stillOriginal(state))return;
      if(e.code==="draft-conflict"){d.saveCode=e.code;d.saveError=e.message;}
      say("");updateStorageLabel(state);
      storageStatus("Could not delete saved captions. "+e.message,true,d.generation!==d.savedGeneration);
      return;
    }
    finally{lock(false);}
    if(!stillOriginal(state))return;
  }
  if(state){if(d?.mode==="live")state.hasTranslation=false;if(isManual)state.hasManual=false;state.draft=null;}
  dispose();clear();lock(false);say("Caption draft cleared.");
};
q("find-video").onclick=discoverVideo;
q("restore").onclick=()=>restoreCurrent(mode(),true);
q("retry-save").onclick=()=>{const d=session?.draft;if(!busy&&!q("retry-save").hidden&&d?.supported&&!d.pending&&d.generation!==d.savedGeneration)void persistDraft(session);};
q("cancel").onclick=()=>captureAbort?.abort();
// Keep the controls away from the signer without changing the page's player.
q("move-panel").onclick=()=>{
  const button=q("move-panel"),left=button.dataset.side!=="left";
  host.style.left=left?"16px":"auto";
  host.style.right=left?"auto":"16px";
  button.dataset.side=left?"left":"right";
  button.title=left?"Move panel right":"Move panel left";
  button.setAttribute("aria-label",button.title);
};
q("close").onclick=close;
q("settings").onclick=()=>request({type:"options"}).catch(e=>say(e.message,"error"));
window.addEventListener("pagehide",()=>{editor.flush();finishPendingSave();destroy();});
if(!local){ui.open();syncUI();void refreshKeyStatus(true);}
window.addEventListener("focus",()=>{if(host.style.display!=="none")void refreshKeyStatus();});
document.addEventListener("visibilitychange",()=>{
  if(document.hidden){editor.flush();stopPreview();}
  else if(host.style.display!=="none")void refreshKeyStatus();
});
for(const event of ["loadedmetadata","loadeddata"])document.addEventListener(event,discoverVideo,true);
})();
