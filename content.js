(()=>{
"use strict";
if(globalThis.SignSidePanel){globalThis.SignSidePanel.toggle();return;}
const core=globalThis.SignSideCore,debug=core.debugOffline===true,host=document.createElement("section");
host.style.cssText="all:initial;position:fixed;right:16px;top:16px;z-index:2147483647;";
const root=host.attachShadow({mode:"closed"});
root.innerHTML=`<style>
* {box-sizing:border-box} #panel {width:min(360px,calc(100vw - 32px));max-height:calc(100dvh - 32px);overflow:auto;background:#102228;color:#effaf7;border:1px solid #52757b;border-radius:14px;box-shadow:0 12px 36px #0019;padding:16px;font:15px/1.45 system-ui,sans-serif;color-scheme:dark}
h2 {font-size:22px;margin:0;letter-spacing:-.04em} .brand{display:flex;align-items:center;gap:10px}.brandmark{width:36px;height:36px;flex:none}.eyebrow{font-size:11px;text-transform:uppercase;letter-spacing:.10em;color:#a3eddc;font-weight:700}.section-title{font-size:14px;font-weight:700;color:#effaf7;margin:10px 0 4px}.key-status{font-size:12px;color:#c1d8d5;margin:0}.pill{display:inline-flex;align-items:center;gap:5px;border:1px solid #52757b;border-radius:50px;padding:2px 8px;font-size:11px;color:#c1d8d5}.primary:not(:disabled):hover{background:#c6f9eb} button:not(:disabled):hover:not(.primary){border-color:#a3eddc} #review{border:1px solid #52757b;padding:10px;border-radius:10px;background:#0e1e23;margin:12px 0} #review .row{margin-top:5px} #intro{font-size:14px} #status:empty,#storage-status:empty{display:none} #status{font-size:13px} #close{min-width:34px;padding:4px 10px;font-size:19px;line-height:1} #debug-row{padding:8px;border:1px dashed #876750;border-radius:8px;margin:8px 0} .debug-label{color:#ffcf8b;font-size:12px} #capture-tools{display:flex;gap:8px;align-items:end} #capture-tools label{flex:1} #capture-tools button{white-space:nowrap} header {display:flex;align-items:center;justify-content:space-between} p {margin:10px 0} .dim{color:#c1d8d5} button,select,input,textarea {font:inherit;min-height:38px;border-radius:8px;border:1px solid #52757b;padding:6px 10px;color:inherit;background:#173138} button:disabled{opacity:.55} button:not(:disabled){cursor:pointer} button:focus-visible, input:focus-visible, select:focus-visible{outline:2px solid #ffcf8b;outline-offset:2px} .primary{background:#a3eddc;color:#062924;border-color:#a3eddc;font-weight:700} .row{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px;align-items:center} .row label{flex:1;min-width:110px} .row .primary{flex:1} #results{margin-top:12px;padding-top:10px;border-top:1px solid #52757b} #display-settings{display:flex;gap:8px;align-items:flex-start} #storage-status{font-size:13px;color:#a3eddc;margin:6px 0} .warning{color:#ffddad!important} #clear{color:#ffcfbc;background:transparent;border-color:#876750} #cancel{background:transparent} textarea:focus-visible{outline:2px solid #ffcf8b;outline-offset:2px} label{display:block} label select,label input{display:block;width:100%;margin-top:4px} [hidden]{display:none!important} #status{color:#ffddad;min-height:1.4em} #preview{width:100%;max-height:150px;margin-top:8px;background:#041419} small{display:block;margin-top:8px}
#cue-list {margin-top:14px;border-top:1px solid #52757b;padding-top:10px}
.cue-editor {margin-top:10px;padding-bottom:10px;border-bottom:1px solid #35535a}
.cue-editor label {font-size:12px;color:#c1d8d5;margin-bottom:4px}
.cue-editor textarea {width:100%;min-height:54px;resize:vertical;background:#173138;color:inherit;border:1px solid #52757b;border-radius:8px;padding:8px;line-height:1.35}
.cue-editor button {min-height:30px;margin-top:4px;font-size:13px}
#summary {margin:8px 0;font-weight:600} #editors {padding-right:4px} header{position:sticky;top:-16px;background:#102228;margin:-16px -16px 0;padding:16px 16px 8px;z-index:1} #panel:has(#results:not([hidden])) #intro,#panel:has(#results:not([hidden])) #restore-row{display:none} #results .row{margin-top:7px} #status{margin:7px 0} #storage-status{margin:6px 0} #panel{scrollbar-gutter:stable;scroll-padding-top:84px}
</style><div id="panel" aria-label="SignSide caption controls">
<header><div class="brand"><svg class="brandmark" viewBox="0 0 40 40" aria-hidden="true"><rect width="40" height="40" rx="11" fill="#a3eddc"/><path d="M10 11h20v15H19l-6 4v-4h-3z" fill="#102228"/><path d="M14 16h12m-12 5h9" stroke="#a3eddc" stroke-width="2.5" stroke-linecap="round"/></svg><div><h2>SignSide</h2><span class="eyebrow">ASL → English</span></div></div><button id="close" type="button" aria-label="Close SignSide" title="Close SignSide">×</button></header>
<p class="dim" id="intro">Turn a segment of an ASL video into editable English captions. Powered by Sign-Speak IRIS 5.</p>
<div class="row" id="key-row"><span class="pill" id="key-status" role="status">Checking API key…</span><button id="settings">API key</button></div>
<p class="section-title">1 · Capture a segment</p><div class="row"><label>Segment length<select id="duration"><option value="5">5 seconds</option><option value="10" selected>10 seconds</option><option value="15">15 seconds</option><option value="30">30 seconds</option><option value="60">60 seconds</option><option value="custom">Custom</option></select></label><div id="debug-row" hidden><label class="debug-label">Debug mode<select id="mode"><option value="live" selected>Sign-Speak IRIS 5</option><option value="demo">Offline demo (sample)</option></select></label></div></div>
<div id="custom-row" hidden><label>Custom duration (seconds)<input id="custom-duration" type="number" min="2" max="120" step="1" value="20"></label></div><small class="dim">Start at the current playhead. Up to 120 s / 20 MB; longer clips may cost more credits.</small>
<div class="row"><button class="primary" id="capture">Capture segment</button><button id="cancel" hidden>Cancel capture</button></div><div class="row" id="restore-row"><button id="restore">Restore saved captions</button></div><p id="storage-status" role="status"></p><button id="retry-save" hidden>Retry local save</button>
<div id="review" hidden><p class="section-title">2 · Review &amp; translate</p><video id="preview" controls muted playsinline aria-label="Temporary captured clip preview"></video><p class="dim" id="send-notice">Only send clips you have permission to share. This sends the video-only preview to Sign-Speak and may use credits. Provider retention terms apply.</p><div class="row"><button class="primary" id="send" aria-describedby="send-notice" disabled>Send clip to Sign-Speak</button><button id="discard">Discard</button></div></div>
<p id="status" role="status"></p><div id="results" hidden><p class="section-title">3 · Review &amp; export captions</p><div class="row"><button class="primary" id="replay">Replay captions</button><button id="export">Export SRT</button></div><div class="row" id="display-settings"><label>Caption position<select id="caption-position"><option value="bottom" selected>Bottom</option><option value="top">Top</option></select></label><label>Caption display<select id="caption-display"><option value="auto" selected>Auto</option><option value="native">Native</option><option value="overlay">Overlay</option></select></label></div><div class="row"><button id="clear">Clear captions</button></div></div>
<div id="cue-list" hidden><p class="dim" id="summary"></p><small class="dim">Edit wording to correct a draft, then leave the field to save it. Review signing and timing before publishing.</small><div id="editors"></div></div><small class="dim" id="hint">Offline demo captions are sample text, not a translation.</small>
</div>`;
const q=id=>root.getElementById(id);
q("debug-row").hidden=!debug;
if(!debug)q("mode").value="live";
document.documentElement.append(host);
let prepared=null,url=null,captureAbort=null,busy=false,active=null,track=null,installed=[],detach=null,replayEnd=null;
let stopWatching=null,session=null,ranges=[],isDemo=false,editControls=[],sending=false;
let captionHost=null,captionText=null,keyConfigured=null;
const say=s=>q("status").textContent=s;
function storageStatus(text,warning=false){q("storage-status").textContent=text;q("storage-status").className=warning?"warning":"";}
function mode(){return debug&&q("mode").value==="demo"?"demo":"live";}
function hint(){q("hint").textContent=mode()==="live"?"Video-only capture. Exported SRT preserves the original video timing.":"DEBUG · Offline demo captions are labeled sample text, not a translation.";}
async function refreshKeyStatus(){
  if(debug){q("key-status").textContent="Debug build · sample mode available";return;}
  try{
    const {available}=await request({type:"has-key"});keyConfigured=available===true;
    q("key-status").textContent=keyConfigured?"● API key configured":"API key required for translation";
    q("settings").textContent=keyConfigured?"Manage key":"Set API key";
    q("settings").className=keyConfigured?"":"primary";
    q("capture").disabled=busy||!keyConfigured;
    if(!keyConfigured&&!installed.length)say("Set your API key to begin. Saved captions can be reviewed without a key.");
    else if(keyConfigured&&q("status").textContent?.startsWith("Set your API key to begin"))say("Ready. Seek to the signing you want to caption.");
  }catch(e){keyConfigured=null;q("key-status").textContent="Could not check API key";q("capture").disabled=busy;}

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
  const r=await request(draftMessage(state,"draft-load",mode));
  if(!stillOriginal(state))return false;
  state.draft={supported:r.supported===true,incompatible:r.incompatible===true,revision:r.revision??null,mode,saved:!!r.draft,generation:0,savedGeneration:r.draft?0:null,pending:0,tail:Promise.resolve()};
  if(r.draft){
    q("mode").value=mode;hint();
    for(const range of r.draft.ranges){
      const cues=r.draft.cues.filter(c=>c.start>=range.start-.001&&c.end<=range.end+.001);
      if(cues.length)add({video:state.video,source:state.source,offset:range.start,duration:range.end-range.start},cues,mode==="demo");
    }
    say("Saved captions restored. No API request made.");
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
  if(busy||installed.length)return;
  lock(true);
  try{
    const v=findVideo();
    if(!session||session.video!==v||!stillOriginal(session)){stopSession();dispose();clear();watchSource(v);}
    const state=session;
    if(debug&&searchBoth&&preferred==="demo"&&await loadDraft(state,"live"))return;
    if(stillOriginal(state))await loadDraft(state,preferred);
  }catch(e){if(!installed.length)storageStatus("Could not load local captions. "+(e.message||"Try Restore saved captions again."),true);}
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
function dispose(){prepared=null;q("review").hidden=true;q("send").disabled=true;q("preview").removeAttribute("src");q("preview").load();if(url){URL.revokeObjectURL(url);url=null}}
function clear(){
  if(detach)detach();detach=null;replayEnd=null;
  captionHost?.remove();captionHost=null;captionText=null;
  if(track){for(const cue of Array.from(track.cues??[]))track.removeCue(cue);track.mode="disabled"}
  installed=[];ranges=[];editControls=[];active=null;track=null;
  q("results").hidden=true;q("cue-list").hidden=true;q("editors").replaceChildren();q("clear").dataset.confirm="";q("clear").textContent="Clear captions";q("retry-save").hidden=true;storageStatus("");
}
function stopSession(){
  if(captureAbort)captureAbort.abort();
  stopWatching?.();stopWatching=null;session=null;
}
function close(){
  captureAbort?.abort();dispose();
  if(!installed.length&&!sending)stopSession();
  host.style.display="none";
}
function destroy(){stopSession();dispose();clear();host.style.display="none";}
function stillOriginal(state){
  const {video,source,srcObject,href}=state;
  return session===state&&video.isConnected&&location.href===href&&video.currentSrc===source&&video.srcObject===srcObject;
}
function watchSource(video){
  const state={video,source:video.currentSrc,srcObject:video.srcObject,href:location.href,duration:video.duration,draft:null};
  session=state;
  function invalidate(){
    if(session!==state)return;
    stopSession();dispose();clear();
    say("Video changed. Any unsent clip was discarded. Restore saved captions or capture the new video.");
  }
  function check(){if(!stillOriginal(state))invalidate();}
  const obs=new MutationObserver(records=>{
    if(records.some(({target,type,addedNodes,removedNodes})=>
      type==="attributes" ? (target===video||video.contains(target)) :
      (target===video&&[...addedNodes,...removedNodes].some(node=>node.nodeName==="SOURCE"))
    ))invalidate();else check();
  });
  // Avoid scanning the whole DOM on every frame. DOM removal or direct source edits
  // invalidate the clip immediately; the submit and result gates recheck identity.
  obs.observe(document,{childList:true,subtree:true});
  obs.observe(video,{attributes:true,attributeFilter:["src"],subtree:true,childList:true});
  const events=["emptied","loadstart","loadedmetadata","timeupdate"];
  for(const e of events)video.addEventListener(e,e==="timeupdate"?check:invalidate);
  window.addEventListener("popstate",check);
  stopWatching=()=>{
    obs.disconnect();
    for(const e of events)video.removeEventListener(e,e==="timeupdate"?check:invalidate);
    window.removeEventListener("popstate",check);
  };
  return state;
}
globalThis.SignSidePanel={toggle(){if(host.style.display==="none"){host.style.display="block";void refreshKeyStatus();if(!busy&&!installed.length){say("Ready. Restore saved captions or capture a segment.");void restoreCurrent(mode(),true);}}else close();}};
function lock(on){
  busy=on;q("capture").disabled=on||(!debug&&keyConfigured===false);q("mode").disabled=on;q("duration").disabled=on;q("custom-duration").disabled=on;
  q("send").disabled=on||!prepared;q("discard").disabled=on;
  q("replay").disabled=on||!installed.length;q("export").disabled=on||!installed.length;
  q("clear").disabled=on;q("retry-save").disabled=on;q("restore").disabled=on||!!installed.length;q("caption-position").disabled=on;q("caption-display").disabled=on;
  for(const el of editControls)el.disabled=on;
}
function findVideo(){
  const available=[...document.querySelectorAll("video")].filter(v=>{
    const b=v.getBoundingClientRect();return b.width>40&&b.height>40&&b.right>0&&b.left<innerWidth&&b.bottom>0&&b.top<innerHeight&&v.readyState>=2&&v.videoWidth>0;
  }).sort((a,b)=>Number(a.paused)-Number(b.paused)||b.clientWidth*b.clientHeight-a.clientWidth*a.clientHeight);
  if(!available.length)throw Error("No visible loaded HTML5 video found in this page. Embedded or protected players may not be supported.");
  const v=available[0];if(!Number.isFinite(v.duration))throw Error("Live or indefinite video is not supported.");return v;
}
function pickVideo(){
  const v=findVideo();if(v.duration-v.currentTime<2)throw Error("Seek to a spot with at least 2 seconds left in a prerecorded video.");
  if(v.playbackRate!==1||v.seeking)throw Error("Set playback to normal speed and wait for seeking to finish.");return v;
}
function mimeFor(live){
  const mp4=["video/mp4;codecs=avc1.42001f","video/mp4;codecs=avc1.4d0029","video/mp4;codecs=avc1"];
  const candidates=live?mp4:[...mp4,"video/webm;codecs=vp8","video/webm"];
  const found=candidates.find(t=>MediaRecorder.isTypeSupported(t));
  if(!found)throw Error(live?"This Chrome build lacks H.264 MP4 recording. Choose another Chrome build with H.264 MP4 support.":"No supported video recorder found.");return found;
}
async function record(v,seconds,live,signal,progress){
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
        if(v.currentTime-start>=seconds||v.ended){stop();return;}
        const second=Math.floor(Math.max(0,v.currentTime-start));if(second!==lastSecond){lastSecond=second;progress?.(second,Math.ceil(Math.min(seconds,v.duration-start)));}
        if(performance.now()-wall>1000&&(performance.now()-wall)/1000-(v.currentTime-start)>.55){stop("Playback stalled. No clip was kept.");return;}
        try{ctx.drawImage(v,0,0,canvas.width,canvas.height);}catch{stop("Video frames became unavailable.");return;}
        frame=requestAnimationFrame(loop);
      }
      recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};
      recorder.onerror=()=>stop("Video recording failed.");
      recorder.onstop=()=>{
        const length=stopAt-start;
        if(bad||length<1.5||Math.abs((performance.now()-wall)/1000-length)>1.2){reject(Error(bad||"Clip timing could not be aligned. Try again without seeking or pausing."));return;}
        const blob=new Blob(chunks,{type:recorder.mimeType});
        if(blob.size<100||blob.size>core.maxClipBytes){reject(Error("Capture was empty or exceeded the 20 MB limit. Try a shorter segment."));return;}
        resolve({blob,offset:start,duration:length,video:v,source});
      };
      signal.addEventListener("abort",abort,{once:true});document.addEventListener("visibilitychange",visibility);
      for(const [k,fn] of Object.entries(events))v.addEventListener(k,fn);
      timer=setTimeout(()=>stop("Recording timed out."),(seconds+4)*1000);
      v.play().then(()=>{
        if(done)return;
        ctx.drawImage(v,0,0,canvas.width,canvas.height);
        start=v.currentTime;wall=performance.now();started=true;recorder.start();loop();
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
    input.onchange=()=>{
      const next=core.editedText(input.value,isDemo);
      if(!next){input.value=item.text;say("Caption text cannot be empty. Previous wording kept.");return;}
      item.text=next;item.native.text=escapeCue(next);input.value=next;syncCaptionDisplay();
      say("Caption text updated. Original timing unchanged.");void persistDraft(session);
    };
    const play=document.createElement("button");play.type="button";play.textContent="Replay cue";
    play.onclick=()=>replayRange(item.start,item.end);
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
  if(!track){
    active=clip.video;
    track=byVideo.get(active)||active.addTextTrack("subtitles","SignSide draft","en");
    byVideo.set(active,track);isDemo=demo;
    const original=active;
    const stopOnEnd=()=>{
      if(q("results").dataset.replaying==="yes"&&original.currentTime>=replayEnd){
        original.pause();q("results").dataset.replaying="no";
      }
    };
    original.addEventListener("timeupdate",stopOnEnd);
    const displayEvents=["timeupdate","seeking","seeked","pause","play"];
    for(const event of displayEvents)original.addEventListener(event,syncCaptionDisplay);
    window.addEventListener("scroll",syncCaptionDisplay,true);
    window.addEventListener("resize",syncCaptionDisplay);
    document.addEventListener("fullscreenchange",syncCaptionDisplay);
    const resize=new ResizeObserver(syncCaptionDisplay);resize.observe(original);
    detach=()=>{
      original.removeEventListener("timeupdate",stopOnEnd);
      for(const event of displayEvents)original.removeEventListener(event,syncCaptionDisplay);
      window.removeEventListener("scroll",syncCaptionDisplay,true);
      window.removeEventListener("resize",syncCaptionDisplay);
      document.removeEventListener("fullscreenchange",syncCaptionDisplay);
      resize.disconnect();q("results").dataset.replaying="no";
    };
  }
  const newItems=list.map(item=>{
    const native=new VTTCue(item.start,item.end,escapeCue(item.text));
    positionCue(native);return {...item,native};
  });
  track.mode="hidden";
  for(const item of newItems)track.addCue(item.native);
  installed.push(...newItems);installed.sort((a,b)=>a.start-b.start||a.end-b.end);
  ranges.push({start:clip.offset,end});ranges.sort((a,b)=>a.start-b.start);
  q("results").hidden=false;q("clear").dataset.confirm="";
  q("export").textContent=demo?"Export demo SRT":"Export SRT";
  renderEditors();syncCaptionDisplay();
  say(demo?"Offline demo: sample captions added. Edit, replay, or capture more.":newItems.length+" draft phrases added. Edit, replay, or capture more.");
}
async function replayRange(start,end){
  if(busy||!active||!session||!stillOriginal(session))return;
  try{active.currentTime=start;replayEnd=end;q("results").dataset.replaying="yes";await active.play();}
  catch(e){q("results").dataset.replaying="no";say("Could not replay: "+e.message)}
}
function base64(blob){return new Promise((resolve,reject)=>{const r=new FileReader();r.onerror=()=>reject(Error("Could not encode the clip."));r.onload=()=>resolve(String(r.result).split(",")[1]);r.readAsDataURL(blob)})}
q("capture").onclick=async()=>{
  if(busy)return;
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
    if(!state.draft||state.draft.mode!==(live?"live":"demo")){
      try{await loadDraft(state,live?"live":"demo");}catch(e){storageStatus("Local captions could not be loaded. Export this draft before leaving.",true);state.draft={supported:false,mode:live?"live":"demo"};}
    }
    if(!stillOriginal(state)||controller.signal.aborted)return;
    if(core.overlaps(ranges,v.currentTime,Math.min(v.currentTime+duration,v.duration)))
      throw Error("This selection overlaps an earlier capture. Seek to an uncaptured part; your captions are kept.");
    if(live&&!(await request({type:"has-key"})).available)throw Error("Add your own Sign-Speak API key to capture more. Saved captions can be replayed and exported without a key.");
    if(!stillOriginal(state)||controller.signal.aborted)return;
    q("results").dataset.replaying="no";q("cancel").hidden=false;
    const clip=await record(v,duration,live,controller.signal,(done,total)=>say(`Capturing ${done}/${total}s · Keep this tab visible.`));
    if(controller.signal.aborted||!stillOriginal(state))return;
    if(core.overlaps(ranges,clip.offset,clip.offset+clip.duration))
      throw Error("Capture overlapped an earlier segment. Nothing was sent; your captions are kept.");
    if(live){prepared=clip;url=URL.createObjectURL(clip.blob);q("preview").src=url;q("review").hidden=false;say("Nothing has been sent. Review the temporary clip before choosing Send.");q("review").scrollIntoView?.({block:"nearest",inline:"nearest",behavior:"smooth"});}
    else {const {blob,...meta}=clip;add(meta,core.fixture(meta.offset,meta.duration),true);q("results").scrollIntoView?.({block:"nearest",inline:"nearest",behavior:"smooth"});await persistDraft(state);}
  }catch(e){say(e.message||"Capture could not start.")}
  finally{captureAbort=null;q("cancel").hidden=true;lock(false)}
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
  try{core.durationSeconds(q("duration").value,q("custom-duration").value);say("Ready to capture another segment.");}
  catch(e){say(e.message);}
}
q("duration").onchange=durationChanged;
q("custom-duration").onchange=durationChanged;
q("send").onclick=async event=>{
  if(event?.isTrusted!==true||busy||!prepared||q("send").disabled)return;
  const state=session;
  if(!state||!stillOriginal(state)){stopSession();dispose();say("The original video changed. Nothing was sent.");return;}
  sending=true;lock(true);q("send").disabled=true;
  let {blob,...meta}=prepared;
  dispose();
  try{
    let data=await base64(blob);
    blob=null;
    if(!stillOriginal(state))return;
    say("Waiting for Sign-Speak’s timed captions. No automatic resubmission.");
    const pending=request({type:"recognize",data,confirmed:true});
    data=null;
    const result=await pending;
    if(!stillOriginal(state))return;
    add(meta,core.cues(result,meta.offset,meta.duration),false);q("results").scrollIntoView?.({block:"nearest",inline:"nearest",behavior:"smooth"});await persistDraft(state);
  }catch(e){if(stillOriginal(state))say(e.message||"Sign-Speak request failed.");}finally{sending=false;lock(false)}
};
q("caption-position").onchange=()=>{if(track)for(const cue of Array.from(track.cues??[]))positionCue(cue);syncCaptionDisplay();};
q("caption-display").onchange=syncCaptionDisplay;
q("replay").onclick=()=>{if(installed.length)replayRange(installed[0].start,ranges[ranges.length-1].end)};
q("export").onclick=()=>{if(!installed.length||q("export").disabled||!session||!stillOriginal(session))return;const address=URL.createObjectURL(new Blob([core.srt(installed)],{type:"text/plain;charset=utf-8"}));const a=document.createElement("a");a.href=address;a.download=isDemo?"signside-demo.srt":"signside-draft.srt";a.click();setTimeout(()=>URL.revokeObjectURL(address),3000)};
q("discard").onclick=()=>{if(busy)return;dispose();if(!installed.length)stopSession();say("Temporary clip discarded. Nothing was sent; earlier captions are kept.")};
q("clear").onclick=async()=>{
  if(busy)return;const state=session,d=state?.draft;
  if(d?.saved||d?.pending){
    if(q("clear").dataset.confirm!=="yes"){q("clear").dataset.confirm="yes";q("clear").textContent="Confirm delete";say("Click Confirm delete to remove the locally saved captions for this video. Downloaded SRT files are unaffected.");return;}
    lock(true);
    try{await d.tail;if(!stillOriginal(state))return;await request(draftMessage(state,"draft-delete",d.mode,{revision:d.revision}));}
    catch(e){storageStatus("Could not delete saved captions. "+e.message,true);q("clear").dataset.confirm="";q("clear").textContent="Delete saved captions";return;}
    finally{lock(false);}
    if(!stillOriginal(state))return;
  }
  stopSession();dispose();clear();lock(false);say("Caption draft cleared.");
};
q("restore").onclick=()=>restoreCurrent(mode(),true);
q("retry-save").onclick=()=>{const d=session?.draft;if(!busy&&d?.supported&&!d.pending&&d.generation!==d.savedGeneration)void persistDraft(session);};
q("cancel").onclick=()=>captureAbort?.abort();
q("close").onclick=close;
q("settings").onclick=()=>request({type:"options"}).catch(e=>say(e.message));
window.addEventListener("pagehide",destroy);
hint();void refreshKeyStatus();
window.addEventListener("focus",()=>{if(host.style.display!=="none")void refreshKeyStatus();});
document.addEventListener("visibilitychange",()=>{if(!document.hidden&&host.style.display!=="none")void refreshKeyStatus();});
say("Ready. Seek to the signing you want to caption.");void restoreCurrent(mode(),true);
})();