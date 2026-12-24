(()=>{
"use strict";
if(globalThis.SignSidePanel){globalThis.SignSidePanel.toggle();return;}
const core=globalThis.SignSideCore,host=document.createElement("section");
host.style.cssText="all:initial;position:fixed;right:16px;top:16px;z-index:2147483647;";
const root=host.attachShadow({mode:"closed"});
root.innerHTML=`<style>
* {box-sizing:border-box} #panel {width:min(360px,calc(100vw - 32px));max-height:calc(100dvh - 32px);overflow:auto;background:#102228;color:#effaf7;border:1px solid #52757b;border-radius:14px;box-shadow:0 12px 36px #0019;padding:16px;font:15px/1.45 system-ui,sans-serif;color-scheme:dark}
h2 {font-size:22px;margin:0;letter-spacing:-.04em} header {display:flex;align-items:center;justify-content:space-between} p {margin:10px 0} .dim{color:#c1d8d5} button,select {font:inherit;min-height:38px;border-radius:8px;border:1px solid #52757b;padding:6px 10px;color:inherit;background:#173138} button:disabled{opacity:.55} button:not(:disabled){cursor:pointer} button:focus-visible, input:focus-visible, select:focus-visible{outline:2px solid #ffcf8b;outline-offset:2px} .primary{background:#a3eddc;color:#062924;border-color:#a3eddc;font-weight:700} .row{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px} .row label{flex:1} label{display:block} label select{display:block;width:100%;margin-top:4px} [hidden]{display:none!important} #status{color:#ffddad;min-height:1.4em} #preview{width:100%;max-height:150px;margin-top:8px;background:#041419} small{display:block;margin-top:8px}
</style><div id="panel" aria-label="SignSide caption controls">
<header><h2>SignSide</h2><button id="close" type="button" aria-label="Close SignSide">Close</button></header>
<p class="dim">Make a timed English caption draft from a short ASL segment. Capture starts at the player's current time. Audio is never recorded.</p>
<div class="row"><label>Segment length<select id="duration"><option value="6">6 seconds</option><option value="10" selected>10 seconds</option><option value="15">15 seconds</option></select></label><label>Mode<select id="mode"><option value="demo">Offline demo</option><option value="live">Sign-Speak IRIS 5</option></select></label></div>
<div class="row"><button class="primary" id="capture">Capture segment</button><button id="settings">API key</button></div>
<div id="review" hidden><video id="preview" controls muted playsinline aria-label="Temporary captured clip preview"></video><p class="dim" id="send-notice">Only send clips you have permission to process and share. Clicking Send uploads this preview to Sign-Speak and may use credits. The provider has separate retention terms.</p><div class="row"><button class="primary" id="send" aria-describedby="send-notice" disabled>Send clip to Sign-Speak</button><button id="discard">Discard</button></div></div>
<div class="row" id="results" hidden><button class="primary" id="replay">Replay on player</button><button id="export">Export SRT</button><button id="clear">Clear captions</button><label>Caption position<select id="caption-position"><option value="bottom" selected>Bottom</option><option value="top">Top</option></select></label></div>
<p id="status" role="status"></p><small class="dim" id="hint">Offline demo captions are sample text, not a translation.</small>
</div>`;
const q=id=>root.getElementById(id);document.documentElement.append(host);
let prepared=null,url=null,captureAbort=null,busy=false,active=null,track=null,installed=[],detach=null,replayEnd=null;
let stopWatching=null,session=null;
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
  if(track){for(const cue of Array.from(track.cues??[]))track.removeCue(cue);track.mode="disabled"}
  installed=[];q("results").hidden=true;
}
function stopSession(){
  if(captureAbort)captureAbort.abort();
  stopWatching?.();stopWatching=null;session=null;
}
function close(){stopSession();dispose();clear();host.style.display="none"}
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
globalThis.SignSidePanel={toggle(){if(host.style.display==="none"){host.style.display="block";say("Ready. Choose a mode and capture a short segment.");}else close();}};
function lock(on){busy=on;q("capture").disabled=on;q("mode").disabled=on;q("duration").disabled=on;q("send").disabled=on||!prepared;}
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
        if(blob.size<100||blob.size>4000000){reject(Error("Capture was empty or exceeded the 4 MB limit."));return;}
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

function add(clip,list,demo){
  if(!list.length)throw Error("No usable timed phrases returned. Nothing was added to the player.");
  if(!clip.video.isConnected||clip.video.currentSrc!==clip.source)throw Error("The original video changed before the captions returned.");
  clear();
  active=clip.video;
  track=byVideo.get(active)||active.addTextTrack("subtitles","SignSide draft","en");
  byVideo.set(active,track);track.mode="hidden";
  for(const item of list){const cue=new VTTCue(item.start,item.end,item.text.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;"));positionCue(cue);track.addCue(cue)}
  track.mode="showing";installed=list;replayEnd=clip.offset+clip.duration;
  const original=active;
  const guard=()=>{clear();say("Player changed. Caption track cleared.")};
  const stopOnEnd=()=>{if(q("results").dataset.replaying==="yes"&&original.currentTime>=replayEnd){original.pause();q("results").dataset.replaying="no";}};
  original.addEventListener("emptied",guard,{once:true});original.addEventListener("loadedmetadata",guard,{once:true});original.addEventListener("timeupdate",stopOnEnd);
  detach=()=>{original.removeEventListener("emptied",guard);original.removeEventListener("loadedmetadata",guard);original.removeEventListener("timeupdate",stopOnEnd);q("results").dataset.replaying="no";};
  q("results").hidden=false; q("export").disabled=demo;
  say(demo?"Offline demo: sample captions added. Replay to see timing.":list.length+" draft phrases added. Verify wording and timing with a fluent ASL signer.");
}
function base64(blob){return new Promise((resolve,reject)=>{const r=new FileReader();r.onerror=()=>reject(Error("Could not encode the clip."));r.onload=()=>resolve(String(r.result).split(",")[1]);r.readAsDataURL(blob)})}
q("capture").onclick=async()=>{
  if(busy)return;
  stopSession();dispose();clear();const live=q("mode").value==="live";lock(true);
  const controller=new AbortController();captureAbort=controller;
  try{
    if(live&&!(await request({type:"has-key"})).available)throw Error("Add your own Sign-Speak API key or switch to Offline demo.");
    if(controller.signal.aborted)return;
    const v=pickVideo(),state=watchSource(v);
    say("Capturing the video pixels only. Stay in this tab; closing this panel cancels capture.");
    const clip=await record(v,Number(q("duration").value),live,controller.signal);
    if(controller.signal.aborted||!stillOriginal(state))return;
    if(live){prepared=clip;url=URL.createObjectURL(clip.blob);q("preview").src=url;q("review").hidden=false;say("Nothing has been sent. Review the temporary clip before choosing Send.");}
    else {const {blob,...meta}=clip;add(meta,core.fixture(meta.offset,meta.duration),true);}
  }catch(e){say(e.message||"Capture could not start.")}
  finally{captureAbort=null;lock(false)}
};
q("mode").onchange=()=>{stopSession();dispose();clear();q("hint").textContent=q("mode").value==="live"?"Only the selected video clip goes to Sign-Speak after you confirm. A live request may consume quota.":"Offline demo captions are sample text, not a translation.";say("Ready.")};
q("duration").onchange=()=>{if(prepared){stopSession();dispose();}say("Ready.")};
q("send").onclick=async event=>{
  if(event?.isTrusted!==true||busy||!prepared||q("send").disabled)return;
  const state=session;
  if(!state||!stillOriginal(state)){stopSession();dispose();say("The original video changed. Nothing was sent.");return;}
  lock(true);q("send").disabled=true;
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
    if(host.style.display==="none"||!stillOriginal(state))return;
    add(meta,core.cues(result,meta.offset,meta.duration),false);
  }catch(e){if(stillOriginal(state))say(e.message||"Sign-Speak request failed.");}finally{lock(false)}
};
q("caption-position").onchange=()=>{if(track)for(const cue of Array.from(track.cues??[]))positionCue(cue);};
q("replay").onclick=async()=>{try{active.currentTime=installed[0].start; q("results").dataset.replaying="yes";await active.play();}catch(e){say("Could not replay: "+e.message)}};
q("export").onclick=()=>{if(!installed.length||q("export").disabled)return;const address=URL.createObjectURL(new Blob([core.srt(installed)],{type:"text/plain;charset=utf-8"}));const a=document.createElement("a");a.href=address;a.download="signside-draft.srt";a.click();setTimeout(()=>URL.revokeObjectURL(address),3000)};
q("discard").onclick=()=>{stopSession();dispose();say("Temporary clip discarded. Nothing was sent.")};
q("clear").onclick=()=>{stopSession();clear();say("Caption track cleared.")};
q("close").onclick=close;
q("settings").onclick=()=>request({type:"options"}).catch(e=>say(e.message));
window.addEventListener("pagehide",close);
say("Ready. Start with an authorized, ordinary HTML5 video.");
})();