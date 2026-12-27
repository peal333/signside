(()=>{
"use strict";
if(globalThis.SignSidePanel){globalThis.SignSidePanel.toggle();return;}
const core=globalThis.SignSideCore,debug=core.debugOffline===true,host=document.createElement("section");
host.style.cssText="all:initial;position:fixed;right:16px;top:16px;z-index:2147483647;";
const root=host.attachShadow({mode:"closed"});
const ui=globalThis.SignSidePanelUI(root);
const q=id=>root.getElementById(id);
q("debug-row").hidden=!debug;
if(!debug)q("mode").value="live";
document.documentElement.append(host);
let prepared=null,url=null,captureAbort=null,busy=false,active=null,track=null,installed=[],detach=null,replay=null;
let stopWatching=null,session=null,ranges=[],isDemo=false,editControls=[],sending=null;
let captionHost=null,captionText=null,keyConfigured=null,awaitingVideo=false;
function say(text,tone=""){
  q("status").dataset.tone=tone;
  q("status").textContent=text;
}
// The playhead is always read from media time. Only a draft or duration change rebuilds the green markers.
function playable(v){
  return v&&v.readyState>=2&&v.videoWidth>0&&Number.isFinite(v.duration)&&v.duration>0;
}
function paintRanges(state){
  const t=state?.timeline;
  q("timeline").hidden=!t;
  q("total").hidden=!t;
  q("total").textContent=t?"/ "+core.clock(t.duration):"";
  const covered=t&&core.span(t.covered),duration=t&&core.span(t.duration);
  const almost=t?.gaps.length&&covered===duration;
  q("progress-label").textContent=t?"Drafts for "+covered+(almost?" · gaps remain":" of "+duration):"";
  q("segments").replaceChildren(...(t?.segments??[]).map(r=>{
    const mark=document.createElement("span");
    mark.style.left=r.start/t.duration*100+"%";
    mark.style.width=(r.end-r.start)/t.duration*100+"%";
    return mark;
  }));
  q("segments").setAttribute?.("aria-label",t?.segments.length?
    "Draft capture ranges: "+t.segments.map(r=>core.clock(r.start)+" to "+core.clock(r.end)).join(", "):
    "No draft segments yet");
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
  if(event.key==="Escape"){cancelSeek();return;}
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
    const end=recording?Math.min(v.currentTime,recording.end):start+clip.duration;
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
      status="Seek to "+core.clock(hover);
    }
    if(lock)status="Locked for "+lock;
    const value=drag?hover:actual;
    const valueText=core.clock(value)+" of "+core.clock(t.duration);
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
    state.timeline=core.draftTimeline(ranges,v.duration);
    rebuild=true;
  }
  const t=state?.timeline,time=v?.currentTime;
  if(rebuild||!state)paintRanges(state);
  const clock=core.clock(time);
  if(q("elapsed").textContent!==clock)q("elapsed").textContent=clock;
  const status=!v?"No video":v.duration===Infinity?"Live / indefinite":!t?"Loading":
    v.seeking?"Seeking":v.ended?"Ended":v.paused?"Paused":"Playing";
  paintSeek(state,status);
  const gap=core.nextGap(t,v?.seekable);
  const jump=q("jump");
  jump.hidden=!t||!ranges.length;
  q("find-video").hidden=!!v||busy;
  const tooShort=t&&!gap&&t.gaps.every(g=>g.end-g.start<core.minCapture);
  jump.disabled=!gap||!playable(v)||v.seeking||busy||!!prepared;
  q("capture").disabled=busy||!!prepared||(!debug&&!keyConfigured)||!playable(v)||!!v.seeking||!!tooShort||v.duration-time<core.minCapture;
  let note="";
  if(!v)note="Keep the video in view and try again.";
  else if(!t)note=v.duration===Infinity?"Capture needs a prerecorded video with a known length.":"Waiting for video duration…";
  else if(!playable(v))note="Waiting for video frames…";
  else if(state.landing)note="Seeking to "+core.clock(state.landing.start)+"…";
  else if(!t.gaps.length)note="Every segment has a draft. Check wording and timing.";
  else if(tooShort)note="Remaining gaps are under 2s, too short to capture.";
  else if(!gap&&ranges.length)note="No seekable gap of at least 2s right now.";
  else if(state.limit&&v.paused&&state.limit.start===time)
    note="Capture up to "+core.span(state.limit.end-time)+" here.";
  else if(ranges.length&&gap)note="First gap at "+core.clock(gap.start)+" · "+core.span(gap.end-gap.start)+" available";
  else if(t.duration-time<core.minCapture)note="Seek back to leave at least 2s to capture.";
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
    time<target.start||Math.min(target.end,gap.end)-time<core.minCapture){
    say("The player could not pause in that gap with 2s available. Check the playhead and try again.","error");
  }else{
    state.limit={start:time,end:gap.end};
    say("Paused at "+core.clock(time)+". Nothing captured.","jump");
  }
  refreshTimeline();
}
q("jump").onclick=()=>{
  const state=session,v=state?.video;
  if(busy||prepared||!state||!stillOriginal(state)||!playable(v)||v.seeking||!ranges.length)return;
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
  ui.sync({busy,recording:!!captureAbort&&!q("cancel").hidden,sending:!!sending,prepared:!!prepared,
    hasDraft:!!installed.length,count:installed.length,keyConfigured,debug});
  refreshTimeline();
}

function storageStatus(text,warning=false){q("storage-status").textContent=text;q("storage-status").className=warning?"warning":"";}
function mode(){return debug&&q("mode").value==="demo"?"demo":"live";}
function hint(){q("hint").textContent=mode()==="live"?"":"DEBUG · Offline demo captions are labeled sample text, not a translation.";}
async function refreshKeyStatus(){
  if(debug){q("key-status").textContent="Debug build · sample mode available";syncUI();return;}
  try{
    const {available}=await request({type:"has-key"});keyConfigured=available===true;
    q("key-status").textContent=keyConfigured?"Key configured":"API key required";
    q("settings").textContent=keyConfigured?"Settings":"Set API key";
    q("settings").className=keyConfigured?"":"primary";
  }catch{
    keyConfigured=null;
    q("key-status").textContent="Could not check API key";
    q("settings").textContent="Check key";
    say("Could not check the API key. Reopen SignSide or check settings.","error");
  }
  syncUI();
}
function draftMessage(state,type,mode,extra={}){return {type,mode,href:state.href,source:state.source,duration:state.duration,...extra};}
function updateStorageLabel(state){
  const d=state?.draft;
  q("clear").dataset.confirm="";
  q("clear").textContent=d?.saved?"Delete saved captions":"Clear captions";
  q("retry-save").hidden=true;
  if(!d?.supported){storageStatus(d?.incompatible?"Saved captions have a different video duration. This draft stays in this tab.":"This video has no stable supported ID. Export captions before leaving.",true);return;}
  if(d.pending){storageStatus("Saving captions locally…");return;}
  if(installed.length&&d.generation!==d.savedGeneration){
    storageStatus("Not saved: "+(d.saveError||"Latest changes are not saved")+" Retry local save or export SRT before leaving.",true);
    q("retry-save").hidden=false;return;
  }
  storageStatus(d.saved?(isDemo?"Demo draft saved locally on this device.":"Captions saved locally on this device."):"New captions will be saved locally on this device.");
}
async function loadDraft(state,mode){
  if(mode==="demo"&&!debug)return false;
  const duration=state.duration;
  const r=await request(draftMessage(state,"draft-load",mode));
  if(!stillOriginal(state))return false;
  if(duration!==state.video.duration){
    state.duration=state.video.duration;state.needsRestore=true;state.draft=null;
    return false;
  }
  state.draft={supported:r.supported===true,incompatible:r.incompatible===true,revision:r.revision??null,mode,saved:!!r.draft,generation:0,savedGeneration:r.draft?0:null,pending:0,tail:Promise.resolve()};
  if(r.draft){
    q("mode").value=mode;hint();
    // The store validates the entire sorted snapshot. Install once so long
    // drafts do not rebuild hundreds of editors for each restored segment.
    install(state.video,r.draft.ranges,r.draft.cues,mode==="demo");
    say("Saved captions restored. No API request made.");
    syncUI();ui.show("draft");
  }
  updateStorageLabel(state);return !!r.draft;
}
function persistDraft(state){
  const d=state?.draft;
  if(!d?.supported||!installed.length||!stillOriginal(state))return Promise.resolve();
  const snapshot={ranges:ranges.map(r=>({...r})),cues:installed.map(({start,end,text})=>({start,end,text}))};
  const generation=++d.generation;
  d.pending++;updateStorageLabel(state);
  const save=d.tail.then(async()=>{
    if(!stillOriginal(state))return;
    const r=await request(draftMessage(state,"draft-save",d.mode,{revision:d.revision,draft:snapshot}));
    if(!r.supported)throw Error("This video can no longer be identified.");
    d.revision=r.revision;d.saved=true;d.savedGeneration=generation;d.saveError=null;
  });
  d.tail=save.then(()=>{
    d.pending--;if(stillOriginal(state))updateStorageLabel(state);
  },e=>{
    d.saveError=e.message||"Local storage unavailable";
    d.pending--;if(stillOriginal(state))updateStorageLabel(state);
  });
  return d.tail;
}
async function restoreCurrent(preferred=mode(),searchBoth=false){
  if(!debug)preferred="live";
  if(busy||installed.length||prepared)return;
  lock(true);
  try{
    const v=findVideo();
    if(!session||session.video!==v||!stillOriginal(session)){stopSession();dispose();clear();watchSource(v);}
    const state=session;
    if(!playable(v)){state.needsRestore=true;return;}
    state.needsRestore=false;
    if(debug&&searchBoth&&preferred==="demo"&&await loadDraft(state,"live"))return;
    if(stillOriginal(state))await loadDraft(state,preferred);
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
  if(!r?.ok)throw Error(r?.error||"Extension could not respond.");
  return r;
}
function dispose(){prepared=null;q("review").hidden=true;q("send").disabled=true;q("preview").removeAttribute("src");q("preview").load();if(url){URL.revokeObjectURL(url);url=null}syncUI();}
function clear(){
  cancelReplay();
  if(detach)detach();detach=null;
  captionHost?.remove();captionHost=null;captionText=null;
  if(track){
    // Disabled tracks retain their cues but Chrome returns null for track.cues.
    // Expose the list without rendering it before this player reuses the track.
    track.mode="hidden";
    for(const cue of Array.from(track.cues??[]))track.removeCue(cue);
    track.mode="disabled";
  }
  installed=[];ranges=[];editControls=[];active=null;track=null;
  if(session){session.limit=null;session.landing=null;}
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
  resetPointer();ui.close();captureAbort?.abort();dispose();
  if(!installed.length&&!sending)stopSession();
  host.style.display="none";
}
function destroy(){stopSession();dispose();clear();host.style.display="none";}
function stillOriginal(state){
  const {video,source,srcObject,href}=state;
  return session===state&&video.isConnected&&location.href===href&&video.currentSrc===source&&video.srcObject===srcObject;
}
function watchSource(video){
  const state={video,source:video.currentSrc,srcObject:video.srcObject,href:location.href,
    duration:video.duration,draft:null,landing:null,limit:null,needsRestore:false,seeks:0};
  session=state;
  function invalidate(){
    if(session!==state)return;
    const submitted=sending?.submitted;
    stopSession();dispose();clear();
    if(submitted)say("Video changed. The previous translation may still finish and use credits. Check usage before sending again.","error");
    else say("Video changed. Any unsent clip was discarded. Restore saved captions or capture the new video.");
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
      resetPointer();state.limit=null;
      const changed=!playable(video)||Math.abs(was-state.duration)>=.5;
      if(changed){
        if(captureAbort)captureAbort.abort();
        if(prepared){dispose();say("Video duration changed. The unsent preview was discarded.","error");}
      }
      if(!installed.length&&!prepared&&(changed||(!sending&&!captureAbort))){
        if(!sending)state.draft=null;
        state.needsRestore=true;
      }
    }
    if(event.type==="seeking"){
      state.seeks++;
      if(replay&&!replay.seekingToStart)cancelReplay();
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
    if(host.style.display!=="none")refreshTimeline();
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
  if(session?.needsRestore&&playable(session.video)&&!busy&&!installed.length&&!prepared&&host.style.display!=="none"){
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
  host.style.display="block";ui.open();syncUI();void refreshKeyStatus();
  if(!busy&&!installed.length){
    // A first translation can fail while the panel is closed.
    if(!session||!stillOriginal(session))say("");
    void restoreCurrent(mode(),true);
  }
}};
function lock(on){
  busy=on;q("mode").disabled=on;q("duration").disabled=on;q("custom-duration").disabled=on;
  q("send").disabled=on||!prepared;q("discard").disabled=on;
  q("replay").disabled=on||!installed.length;q("export").disabled=on||!installed.length;
  q("clear").disabled=on;q("retry-save").disabled=on;q("restore").disabled=on||!!installed.length;q("caption-position").disabled=on;q("caption-display").disabled=on;
  for(const el of editControls)el.disabled=on;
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
  if(!Number.isFinite(v.currentTime)||v.currentTime<0||v.duration-v.currentTime<core.minCapture)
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
async function record(v,seconds,live,signal,progress,limit){
  const pausedStart=v.paused?v.currentTime:null,sourceDuration=v.duration;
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
  v.muted=true;
  try{
    let recorder;
    try{recorder=new MediaRecorder(stream,{mimeType:mimeFor(live),videoBitsPerSecond:1200000});}catch(e){throw Error(e.message||"Video recording unavailable.");}
    return await new Promise((resolve,reject)=>{
      const chunks=[];let frame=0,timer=0,done=false,stopAt=0,start=0,wall=0,started=false,bad=null,lastSecond=-1;
      const source=v.currentSrc;
      const events={seeking:()=>stop("Seeking interrupted capture. No clip was kept."),ratechange:()=>stop("Playback speed changed. No clip was kept."),waiting:()=>{if(started)stop("Playback buffered. No clip was kept; retry after loading.")},pause:()=>{if(started)stop(v.ended||v.currentTime>=v.duration?null:"Playback paused unexpectedly. No clip was kept.")},emptied:()=>stop("Video was replaced. No clip was kept."),ended:()=>stop()};
      const abort=()=>stop("Capture canceled.");
      const visibility=()=>{if(document.hidden)stop("Keep this tab visible while capturing. No clip was kept.")};
      function cleanup(){cancelAnimationFrame(frame);clearTimeout(timer);signal.removeEventListener("abort",abort);document.removeEventListener("visibilitychange",visibility);for(const [k,fn] of Object.entries(events))v.removeEventListener(k,fn);v.pause();}
      function stop(reason=null){
        if(done)return;done=true;bad=reason;stopAt=v.currentTime;cleanup();
        if(recorder.state!=="inactive")recorder.stop();else reject(Error(reason||"Recording did not start."));
      }
      function loop(){
        if(done)return;
        if(!v.isConnected||v.currentSrc!==source){stop("The original video changed.");return;}
        if(v.currentTime-start>=seconds||v.ended||(limit&&v.currentTime>=limit.end)){stop();return;}
        const second=Math.floor(Math.max(0,v.currentTime-start));if(second!==lastSecond){lastSecond=second;progress?.(second,Math.ceil(Math.min(seconds,v.duration-start)),start);}
        if(performance.now()-wall>1000&&(performance.now()-wall)/1000-(v.currentTime-start)>.55){stop("Playback stalled. No clip was kept.");return;}
        try{ctx.drawImage(v,0,0,canvas.width,canvas.height);}catch{stop("Video frames became unavailable.");return;}
        frame=requestAnimationFrame(loop);
      }
      recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};
      recorder.onerror=()=>stop("Video recording failed.");
      recorder.onstop=()=>{
        // For a jump into a short interior gap the last animation tick can
        // overshoot the boundary. No frame at or past it is drawn by loop().
        const length=(limit?Math.min(stopAt,limit.end):stopAt)-start;
        if(bad||length<1.5||Math.abs((performance.now()-wall)/1000-length)>1.2){reject(Error(bad||"Clip timing could not be aligned. Try again without seeking or pausing."));return;}
        const blob=new Blob(chunks,{type:recorder.mimeType});
        if(blob.size<100||blob.size>core.maxClipBytes){reject(Error("Capture was empty or exceeded the 20 MB limit. Try a shorter segment."));return;}
        resolve({blob,offset:start,duration:length,video:v,source,sourceDuration});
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
          v.currentTime<start||v.currentTime-start>.25||v.duration-start<core.minCapture||
          core.overlaps(ranges,start,Math.min(start+seconds,v.duration,limit?.end??Infinity))){
          stop("The playhead changed. Check the selected gap and try again.");return;
        }
        wall=performance.now();started=true;recorder.start();loop();
      }).catch(()=>stop("Chrome could not play the video. Try starting the player first."));
    });
  }finally{stream.getTracks().forEach(t=>t.stop());v.muted=wasMuted}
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
  if(!track||!active||!session||!stillOriginal(session))return;
  const choice=q("caption-display").value;
  const overlay=choice==="overlay"||(choice!=="native"&&Number(getComputedStyle(active).opacity)===0);
  const fullscreen=document.fullscreenElement;
  // The browser's fullscreen top layer cannot contain a sibling overlay.
  const useOverlay=overlay&&!fullscreen;
  const mode=useOverlay?"hidden":"showing";
  if(track.mode!==mode)track.mode=mode;
  if(!useOverlay){if(captionHost)captionHost.style.display="none";return;}
  const b=active.getBoundingClientRect();
  const left=Math.max(0,b.left),right=Math.min(innerWidth,b.right),top=Math.max(0,b.top),bottom=Math.min(innerHeight,b.bottom);
  const text=installed.filter(c=>active.currentTime>=c.start&&active.currentTime<c.end).map(c=>c.text).join("\n");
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
function renderEditors(){
  const container=q("editors");container.replaceChildren();editControls=[];
  installed.forEach((item,i)=>{
    const row=document.createElement("div");row.className="cue-editor";
    const label=document.createElement("label");label.textContent=core.timestamp(item.start)+" – "+core.timestamp(item.end);
    const input=document.createElement("textarea");input.id="caption-edit-"+i;input.value=item.text;input.rows=2;input.maxLength=600;
    label.htmlFor=input.id;
    input.setAttribute?.("aria-label","Caption "+(i+1)+", "+label.textContent);
    input.onchange=()=>{
      const next=core.editedText(input.value,isDemo);
      if(!next){input.value=item.text;say("Caption text cannot be empty. Previous wording kept.","error");return;}
      item.text=next;item.native.text=escapeCue(next);input.value=next;syncCaptionDisplay();
      say("Caption updated.");void persistDraft(session);
    };
    const play=document.createElement("button");play.type="button";play.textContent="Replay cue";
    play.setAttribute?.("aria-label","Replay cue "+(i+1)+" from "+core.clock(item.start));
    play.onclick=()=>replayRange(item.start,item.end,true);
    row.append(label,input,play);container.append(row);editControls.push(input,play);
  });
  q("summary").textContent=ranges.length+" captured "+(ranges.length===1?"segment":"segments")+" · "+installed.length+" draft "+(installed.length===1?"caption":"captions");
  q("cue-list").hidden=false;
}
function add(clip,list,demo){
  if(!list.length)throw Error("No usable timed phrases returned. No new captions were added.");
  if(!clip.video.isConnected||clip.video.currentSrc!==clip.source)throw Error("The original video changed before the captions returned.");
  const end=clip.offset+clip.duration;
  if(core.overlaps(ranges,clip.offset,end))throw Error("This clip overlaps an existing capture. Earlier captions were kept.");
  install(clip.video,[{start:clip.offset,end}],list,demo);
  say(demo?"Offline demo: sample captions added.":list.length+(list.length===1?" draft subtitle added.":" draft subtitles added."),"success");
}
function install(video,segments,list,demo){
  if(!track){
    active=video;
    track=byVideo.get(active)||active.addTextTrack("subtitles","SignSide draft","en");
    byVideo.set(active,track);isDemo=demo;
    const original=active;
    const displayEvents=["timeupdate","seeking","seeked","pause","play"];
    for(const event of displayEvents)original.addEventListener(event,syncCaptionDisplay);
    window.addEventListener("scroll",syncCaptionDisplay,true);
    window.addEventListener("resize",syncCaptionDisplay);
    document.addEventListener("fullscreenchange",syncCaptionDisplay);
    const resize=new ResizeObserver(syncCaptionDisplay);resize.observe(original);
    detach=()=>{
      for(const event of displayEvents)original.removeEventListener(event,syncCaptionDisplay);
      window.removeEventListener("scroll",syncCaptionDisplay,true);
      window.removeEventListener("resize",syncCaptionDisplay);
      document.removeEventListener("fullscreenchange",syncCaptionDisplay);
      resize.disconnect();
    };
  }
  const newItems=list.map(item=>{
    const native=new VTTCue(item.start,item.end,escapeCue(item.text));
    positionCue(native);return {...item,native};
  });
  track.mode="hidden";
  for(const item of newItems)track.addCue(item.native);
  installed.push(...newItems);installed.sort((a,b)=>a.start-b.start||a.end-b.end);
  ranges.push(...segments);ranges.sort((a,b)=>a.start-b.start);
  q("results").hidden=false;q("clear").dataset.confirm="";
  q("export").textContent=demo?"Export demo SRT":"Export SRT";
  renderEditors();syncCaptionDisplay();refreshTimeline(true);
}
function cancelReplay(){
  if(replay?.frame!=null)cancelAnimationFrame(replay.frame);
  replay=null;q("results").dataset.replaying="no";
}
function checkReplayEnd(){
  if(!session||!stillOriginal(session))return cancelReplay();
  const v=active,{start,end,single}=replay;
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
async function replayRange(start,end,single=false){
  if(busy||!active||!session||!stillOriginal(session))return;
  cancelReplay();
  const run=replay={start,end,single,seekingToStart:true};
  q("results").dataset.replaying="yes";
  try{
    // Seeking exactly to a shared boundary can leave both native cues active
    // in Chrome. Nudge only the replay seek, never the cue or SRT timestamps.
    const shared=single&&installed.some(c=>c.end===start);
    active.currentTime=shared?start+Math.min(.001,(end-start)/4):start;
    run.seekingToStart=active.seeking;
    await active.play();
    // timeupdate alone can arrive well into the following caption.
    function frame(){
      if(replay!==run)return;
      checkReplayEnd();
      if(replay===run)run.frame=requestAnimationFrame(frame);
    }
    if(single)frame();
  }catch(e){
    if(replay!==run)return;
    cancelReplay();say("Could not replay: "+e.message,"error");
  }
}
function base64(blob){return new Promise((resolve,reject)=>{const r=new FileReader();r.onerror=()=>reject(Error("Could not prepare this clip. Nothing was sent."));r.onload=()=>resolve(String(r.result).split(",")[1]);r.readAsDataURL(blob)})}
q("capture").onclick=async()=>{
  if(busy||prepared)return;
  dispose();const live=mode()==="live";lock(true);
  const controller=new AbortController();captureAbort=controller;
  try{
    const duration=core.durationSeconds(q("duration").value,q("custom-duration").value);
    if(controller.signal.aborted)return;
    const v=pickVideo();
    if(!session||session.video!==v||!stillOriginal(session)){
      stopWatching?.();stopWatching=null;session=null;clear();watchSource(v);
    }
    const state=session;
    // Remember the selection before the first lookup. A playing video can
    // advance normally, but an explicit seek invalidates either kind of start.
    const pausedAt=v.paused?v.currentTime:null,seeks=state.seeks;
    if(!state.draft||state.draft.mode!==(live?"live":"demo")){
      try{await loadDraft(state,live?"live":"demo");}catch(e){storageStatus("Local captions could not be loaded. Export this draft before leaving.",true);state.draft={supported:false,mode:live?"live":"demo"};}
    }
    if(!stillOriginal(state)||controller.signal.aborted)return;
    if(state.needsRestore)throw Error("Video length changed. Wait for the draft to reload, then capture again.");
    function selection(){
      if(state.seeks!==seeks||(pausedAt!==null&&(!v.paused||v.currentTime!==pausedAt)))
        throw Error("The playhead moved. Check the start time and capture again.");
      checkStart(v);
      const limit=v.paused&&state.limit?.start===v.currentTime?state.limit:null;
      const end=Math.min(v.currentTime+duration,v.duration,limit?.end??Infinity);
      if(end-v.currentTime<core.minCapture)throw Error("Choose a gap with at least 2 seconds available.");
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
      if(!keyStatus.available)throw Error("Add your own Sign-Speak API key to capture more. Saved captions can be replayed and exported without a key.");
      if(!core.isRecognitionModel(preference.model))throw Error("Check the recognition model in Settings before capturing.");
      model=preference.model;
    }
    if(!stillOriginal(state)||controller.signal.aborted)return;
    const {seconds,limit}=selection();
    cancelReplay();q("cancel").hidden=false;syncUI();
    const clip=await record(v,seconds,live,controller.signal,
      (done,total,start)=>{
        if(!state.recording){
          state.recording={start,end:Math.min(start+seconds,limit?.end??Infinity)};
          refreshTimeline();
        }
        say(`Capturing ${done}/${total}s · Keep this tab visible.`);
      },limit).finally(()=>{state.recording=null;});
    if(controller.signal.aborted||!stillOriginal(state))return;
    if(core.overlaps(ranges,clip.offset,clip.offset+clip.duration))
      throw Error("Capture overlapped an earlier segment. Nothing was sent; your captions are kept.");
    if(live){
      prepared={...clip,model};
      q("clip-model").textContent="IRIS 5 "+core.recognitionModels[model];
      url=URL.createObjectURL(clip.blob);q("preview").src=url;q("review").hidden=false;
      q("clip-info").textContent="Source "+core.clock(clip.offset)+" – "+core.clock(clip.offset+clip.duration);
      say("Nothing has been sent. Review this clip before choosing Send.");
      syncUI();ui.show("preview");
    }else{
      const {blob,...meta}=clip;
      add(meta,core.fixture(meta.offset,meta.duration),true);
      syncUI();ui.show("draft");await persistDraft(state);
    }
  }catch(e){say(e.message||"Capture could not start.","error");}
  finally{captureAbort=null;q("cancel").hidden=true;lock(false);}
};
q("mode").onchange=()=>{
  if(!debug){q("mode").value="live";return;}
  const d=session?.draft;
  if(installed.length&&(!d?.saved||d.pending||d.generation!==d.savedGeneration)){
    q("mode").value=isDemo?"demo":"live";
    say(d?.pending?"Captions are still saving. Try again in a moment.":d?.supported?"Latest captions are not saved. Retry local save or export and clear before switching modes.":"Export or clear the current draft before switching modes.");return;
  }
  stopSession();dispose();clear();
  hint();say("Ready.");void restoreCurrent()
};
function durationChanged(){
  if(prepared)dispose();
  q("custom-row").hidden=q("duration").value!=="custom";
  try{core.durationSeconds(q("duration").value,q("custom-duration").value);say("");}
  catch(e){say(e.message,"error");}
}
q("duration").onchange=durationChanged;
q("custom-duration").onchange=durationChanged;
function clipStillFits(clip){
  const {video,offset,duration,sourceDuration}=clip;
  return Number.isFinite(video.duration)&&Math.abs(video.duration-sourceDuration)<.5&&
    offset+duration<=video.duration+.001&&!core.overlaps(ranges,offset,offset+duration);
}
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
  const job=sending;
  if(sender.id!==chrome.runtime.id||sender.tab||message?.type!=="translation-progress"||
    !job?.submitted||job.settled||message.requestId!==job.id||!stillOriginal(job.state))return;
  if(!["sending","queued","in_progress"].includes(message.stage))return;
  if(!Number.isSafeInteger(message.sequence)||message.sequence<=job.sequence)return;
  job.sequence=message.sequence;
  showPhase(job,message.stage);
});
function startTranslation(state){
  const job={state,id:++requestSequence,sequence:0,started:performance.now(),
    offset:prepared.offset,duration:prepared.duration,model:prepared.model};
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
  if(event?.isTrusted!==true||busy||!prepared||q("send").disabled)return;
  const state=session;
  if(!state||!stillOriginal(state)){stopSession();dispose();say("The original video changed. Nothing was sent.");return;}
  if(!clipStillFits(prepared)){
    dispose();say("Video duration or draft ranges changed. Capture again. Nothing was sent.","error");return;
  }
  let added=false;
  const job=startTranslation(state);
  let {blob,...meta}=prepared;
  dispose();
  try{
    let data=await base64(blob);
    blob=null;
    if(sending!==job||!stillOriginal(state))return;
    if(!clipStillFits(meta))throw Error("The video changed while preparing the clip. Nothing was sent.");
    job.submitted=true;
    const pending=request({type:"recognize",requestId:job.id,model:job.model,data,confirmed:true});
    data=null;
    const result=await pending;
    if(sending!==job||!stillOriginal(state))return;
    stopActivity(job);
    if(!clipStillFits(meta))
      throw Error("The video length or draft changed during translation. The result could not be applied. Check usage before sending again.");
    const subtitles=core.cues(result,meta.offset,meta.duration);
    if(!subtitles.length)throw Error("Sign-Speak returned no usable timed subtitles. Check usage before sending again.");
    add(meta,subtitles,false);added=true;await persistDraft(state);
  }catch(e){
    if(sending!==job||!stillOriginal(state))return;
    const reason=e.message||"Sign-Speak request failed.";
    const kept=installed.length?" Earlier subtitles are unchanged.":"";
    say(reason+kept,"error");
  }finally{
    // A source change may already have started another request.
    if(sending===job){
      finishTranslation(job);
      if(added&&stillOriginal(state))ui.show("draft");
    }
  }
};
q("caption-position").onchange=()=>{if(track)for(const cue of Array.from(track.cues??[]))positionCue(cue);syncCaptionDisplay();};
q("caption-display").onchange=syncCaptionDisplay;
q("replay").onclick=()=>{if(installed.length)replayRange(installed[0].start,ranges[ranges.length-1].end)};
q("export").onclick=()=>{if(!installed.length||q("export").disabled||!session||!stillOriginal(session))return;const address=URL.createObjectURL(new Blob([core.srt(installed)],{type:"text/plain;charset=utf-8"}));const a=document.createElement("a");a.href=address;a.download=isDemo?"signside-demo.srt":"signside-draft.srt";a.click();setTimeout(()=>URL.revokeObjectURL(address),3000)};
q("discard").onclick=()=>{if(busy)return;dispose();ui.show("capture");say("Temporary clip discarded. Nothing was sent.")};
q("clear").onclick=async()=>{
  if(busy)return;const state=session,d=state?.draft;
  if(d?.saved||d?.pending){
    if(q("clear").dataset.confirm!=="yes"){q("clear").dataset.confirm="yes";q("clear").textContent="Confirm delete";say("Click Confirm delete to remove the locally saved captions for this video. Downloaded SRT files are unaffected.","confirm-delete");return;}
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
      say("");updateStorageLabel(state);
      storageStatus("Could not delete saved captions. "+e.message,true);
      return;
    }
    finally{lock(false);}
    if(!stillOriginal(state))return;
  }
  if(state)state.draft=null;
  dispose();clear();lock(false);say("Caption draft cleared.");
};
q("find-video").onclick=discoverVideo;
q("restore").onclick=()=>restoreCurrent(mode(),true);
q("retry-save").onclick=()=>{const d=session?.draft;if(!busy&&d?.supported&&!d.pending&&d.generation!==d.savedGeneration)void persistDraft(session);};
q("cancel").onclick=()=>captureAbort?.abort();
q("close").onclick=close;
q("settings").onclick=()=>request({type:"options"}).catch(e=>say(e.message,"error"));
window.addEventListener("pagehide",destroy);
ui.open();hint();void refreshKeyStatus();
window.addEventListener("focus",()=>{if(host.style.display!=="none")void refreshKeyStatus();});
document.addEventListener("visibilitychange",()=>{if(!document.hidden&&host.style.display!=="none")void refreshKeyStatus();});
for(const event of ["loadedmetadata","loadeddata"])document.addEventListener(event,discoverVideo,true);
void restoreCurrent(mode(),true);
})();
