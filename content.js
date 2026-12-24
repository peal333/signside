(()=>{
"use strict";
if(globalThis.SignSidePanel){globalThis.SignSidePanel.toggle();return;}
const core=globalThis.SignSideCore,host=document.createElement("section");
host.style.cssText="all:initial;position:fixed;right:16px;top:16px;z-index:2147483647;";
const root=host.attachShadow({mode:"closed"});
root.innerHTML=`<style>
* {box-sizing:border-box} #panel {width:min(360px,calc(100vw - 32px));max-height:calc(100dvh - 32px);overflow:auto;background:#102228;color:#effaf7;border:1px solid #52757b;border-radius:14px;box-shadow:0 12px 36px #0019;padding:16px;font:15px/1.45 system-ui,sans-serif;color-scheme:dark}
h2 {font-size:22px;margin:0;letter-spacing:-.04em} header {display:flex;align-items:center;justify-content:space-between} p {margin:10px 0} .dim{color:#c1d8d5} button,select,input,textarea {font:inherit;min-height:38px;border-radius:8px;border:1px solid #52757b;padding:6px 10px;color:inherit;background:#173138} button:disabled{opacity:.55} button:not(:disabled){cursor:pointer} button:focus-visible, input:focus-visible, select:focus-visible{outline:2px solid #ffcf8b;outline-offset:2px} .primary{background:#a3eddc;color:#062924;border-color:#a3eddc;font-weight:700} .row{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px} .row label{flex:1} label{display:block} label select,label input{display:block;width:100%;margin-top:4px} [hidden]{display:none!important} #status{color:#ffddad;min-height:1.4em} #preview{width:100%;max-height:150px;margin-top:8px;background:#041419} small{display:block;margin-top:8px}
#cue-list {margin-top:14px;border-top:1px solid #52757b;padding-top:10px}
.cue-editor {margin-top:10px;padding-bottom:10px;border-bottom:1px solid #35535a}
.cue-editor label {font-size:12px;color:#c1d8d5;margin-bottom:4px}
.cue-editor textarea {width:100%;min-height:54px;resize:vertical;background:#173138;color:inherit;border:1px solid #52757b;border-radius:8px;padding:8px;line-height:1.35}
.cue-editor button {min-height:30px;margin-top:4px;font-size:13px}
#summary {margin:8px 0} #editors {max-height:220px;overflow:auto;padding-right:4px}
</style><div id="panel" aria-label="SignSide caption controls">
<header><h2>SignSide</h2><button id="close" type="button" aria-label="Close SignSide">Close</button></header>
<p class="dim">Build a timed English caption draft from short ASL segments. Capture starts at the player's current time. Audio is never recorded.</p>
<div class="row"><label>Segment length<select id="duration"><option value="5">5 seconds</option><option value="10" selected>10 seconds</option><option value="15">15 seconds</option><option value="30">30 seconds</option><option value="60">60 seconds</option><option value="custom">Custom</option></select></label><label>Mode<select id="mode"><option value="demo">Offline demo</option><option value="live">Sign-Speak IRIS 5</option></select></label></div>
<div id="custom-row" hidden><label>Custom duration (seconds)<input id="custom-duration" type="number" min="2" max="120" step="1" value="20"></label></div><small class="dim">Longer clips use more credits. Capture is limited to 120 seconds and 20 MB; playback ending earlier stops the capture.</small>
<div class="row"><button class="primary" id="capture">Capture segment</button><button id="settings">API key</button></div>
<div id="review" hidden><video id="preview" controls muted playsinline aria-label="Temporary captured clip preview"></video><p class="dim" id="send-notice">Only send clips you have permission to process and share. Clicking Send uploads this preview to Sign-Speak and may use credits. The provider has separate retention terms.</p><div class="row"><button class="primary" id="send" aria-describedby="send-notice" disabled>Send clip to Sign-Speak</button><button id="discard">Discard</button></div></div>
<p id="status" role="status"></p><div class="row" id="results" hidden><button class="primary" id="replay">Replay on player</button><button id="export">Export SRT</button><button id="clear">Clear captions</button><label>Caption position<select id="caption-position"><option value="bottom" selected>Bottom</option><option value="top">Top</option></select></label><label>Caption display<select id="caption-display"><option value="auto" selected>Auto</option><option value="native">Native</option><option value="overlay">Overlay</option></select></label></div>
<div id="cue-list" hidden><p class="dim" id="summary"></p><small class="dim">Edit a caption and leave the text box to save. Export before clearing or leaving this video.</small><div id="editors"></div></div><small class="dim" id="hint">Offline demo captions are sample text, not a translation.</small>
</div>`;
const q=id=>root.getElementById(id);document.documentElement.append(host);
let prepared=null,url=null,captureAbort=null,busy=false,active=null,track=null,installed=[],detach=null,replayEnd=null;
let stopWatching=null,session=null,ranges=[],isDemo=false,editControls=[],sending=false;
let captionHost=null,captionText=null;
const say=s=>q("status").textContent=s;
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
  q("results").hidden=true;q("cue-list").hidden=true;q("editors").replaceChildren();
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
  const state={video,source:video.currentSrc,srcObject:video.srcObject,href:location.href};
  session=state;
  function invalidate(){
    if(session!==state)return;
    stopSession();dispose();clear();
    say("The original video changed. Any unsent clip was discarded.");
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
globalThis.SignSidePanel={toggle(){if(host.style.display==="none"){host.style.display="block";if(!busy&&!installed.length)say("Ready. Choose a mode and capture a short segment.");}else close();}};
function lock(on){
  busy=on;q("capture").disabled=on;q("mode").disabled=on;q("duration").disabled=on;q("custom-duration").disabled=on;
  q("send").disabled=on||!prepared;q("discard").disabled=on;
  q("replay").disabled=on||!installed.length;q("export").disabled=on||!installed.length;
  q("clear").disabled=on;q("caption-position").disabled=on;q("caption-display").disabled=on;
  for(const el of editControls)el.disabled=on;
}
function pickVideo(){
  const available=[...document.querySelectorAll("video")].filter(v=>{
    const b=v.getBoundingClientRect();return b.width>40&&b.height>40&&b.right>0&&b.left<innerWidth&&b.bottom>0&&b.top<innerHeight&&v.readyState>=2&&v.videoWidth>0;
  }).sort((a,b)=>Number(a.paused)-Number(b.paused)||b.clientWidth*b.clientHeight-a.clientWidth*a.clientHeight);
  if(!available.length)throw Error("No visible loaded HTML5 video found in this page. Embedded or protected players may not be supported.");
  const v=available[0];if(!Number.isFinite(v.duration)||v.duration-v.currentTime<2)throw Error("Seek to a spot with at least 2 seconds left in a prerecorded video.");
  if(v.playbackRate!==1||v.seeking)throw Error("Set playback to normal speed and wait for seeking to finish.");return v;
}
function mimeFor(live){
  const mp4=["video/mp4;codecs=avc1.42001f","video/mp4;codecs=avc1.4d0029","video/mp4;codecs=avc1"];
  const candidates=live?mp4:[...mp4,"video/webm;codecs=vp8","video/webm"];
  const found=candidates.find(t=>MediaRecorder.isTypeSupported(t));
  if(!found)throw Error(live?"This Chrome build lacks H.264 MP4 recording. Offline demo can still use WebM.":"No supported video recorder found.");return found;
}
async function record(v,seconds,live,signal){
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
      const chunks=[];let frame=0,timer=0,done=false,stopAt=0,start=0,wall=0,started=false,bad=null;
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
      say("Caption text saved. Original timing unchanged.");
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
  q("results").hidden=false;
  q("export").textContent=demo?"Export demo SRT":"Export SRT";
  renderEditors();syncCaptionDisplay();
  say(demo?"Offline demo: labeled samples added. Capture another non-overlapping segment or replay.":newItems.length+" draft phrases added. Review text and timing, then capture another segment or export.");
}
async function replayRange(start,end){
  if(busy||!active||!session||!stillOriginal(session))return;
  try{active.currentTime=start;replayEnd=end;q("results").dataset.replaying="yes";await active.play();}
  catch(e){q("results").dataset.replaying="no";say("Could not replay: "+e.message)}
}
function base64(blob){return new Promise((resolve,reject)=>{const r=new FileReader();r.onerror=()=>reject(Error("Could not encode the clip."));r.onload=()=>resolve(String(r.result).split(",")[1]);r.readAsDataURL(blob)})}
q("capture").onclick=async()=>{
  if(busy)return;
  dispose();const live=q("mode").value==="live";lock(true);
  const controller=new AbortController();captureAbort=controller;
  try{
    const duration=core.durationSeconds(q("duration").value,q("custom-duration").value);
    if(live&&!(await request({type:"has-key"})).available)throw Error("Add your own Sign-Speak API key or switch to Offline demo.");
    if(controller.signal.aborted)return;
    const v=pickVideo();
    if(!session||session.video!==v||!stillOriginal(session)){
      stopWatching?.();stopWatching=null;session=null;clear();watchSource(v);
    }
    const state=session;
    if(core.overlaps(ranges,v.currentTime,Math.min(v.currentTime+duration,v.duration)))
      throw Error("This selection overlaps an earlier capture. Seek to an uncaptured part; your captions are kept.");
    q("results").dataset.replaying="no";
    say("Capturing the video pixels only. Stay in this tab; closing this panel cancels capture.");
    const clip=await record(v,duration,live,controller.signal);
    if(controller.signal.aborted||!stillOriginal(state))return;
    if(core.overlaps(ranges,clip.offset,clip.offset+clip.duration))
      throw Error("Capture overlapped an earlier segment. Nothing was sent; your captions are kept.");
    if(live){prepared=clip;url=URL.createObjectURL(clip.blob);q("preview").src=url;q("review").hidden=false;say("Nothing has been sent. Review the temporary clip before choosing Send.");}
    else {const {blob,...meta}=clip;add(meta,core.fixture(meta.offset,meta.duration),true);}
  }catch(e){say(e.message||"Capture could not start.")}
  finally{captureAbort=null;lock(false)}
};
q("mode").onchange=()=>{
  if(installed.length){q("mode").value=isDemo?"demo":"live";say("Export or clear the current draft before switching modes.");return;}
  stopSession();dispose();clear();
  q("hint").textContent=q("mode").value==="live"?"Only the selected video clip goes to Sign-Speak after you confirm. A live request may consume quota.":"Offline demo captions are sample text, not a translation.";say("Ready.")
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
    add(meta,core.cues(result,meta.offset,meta.duration),false);
  }catch(e){if(stillOriginal(state))say(e.message||"Sign-Speak request failed.");}finally{sending=false;lock(false)}
};
q("caption-position").onchange=()=>{if(track)for(const cue of Array.from(track.cues??[]))positionCue(cue);syncCaptionDisplay();};
q("caption-display").onchange=syncCaptionDisplay;
q("replay").onclick=()=>{if(installed.length)replayRange(installed[0].start,ranges[ranges.length-1].end)};
q("export").onclick=()=>{if(!installed.length||q("export").disabled||!session||!stillOriginal(session))return;const address=URL.createObjectURL(new Blob([core.srt(installed)],{type:"text/plain;charset=utf-8"}));const a=document.createElement("a");a.href=address;a.download=isDemo?"signside-demo.srt":"signside-draft.srt";a.click();setTimeout(()=>URL.revokeObjectURL(address),3000)};
q("discard").onclick=()=>{if(busy)return;dispose();if(!installed.length)stopSession();say("Temporary clip discarded. Nothing was sent; earlier captions are kept.")};
q("clear").onclick=()=>{if(busy)return;stopSession();dispose();clear();say("Caption draft cleared.")};
q("close").onclick=close;
q("settings").onclick=()=>request({type:"options"}).catch(e=>say(e.message));
window.addEventListener("pagehide",destroy);
say("Ready. Start with an authorized, ordinary HTML5 video.");
})();