// Runs only in the packaged extension tab. Neither the File nor its name or
// path is sent to the worker. Blob URLs live only as long as their player.
globalThis.SignSideLocal=(()=>{
  "use strict";
  const q=id=>document.getElementById(id);
  let current=null,pending=null;
  const player=()=>globalThis.SignSidePanel;
  const recipient=crypto.randomUUID();
  function notice(message,error=false){
    q("notice").hidden=!message;
    q("notice").classList.toggle("error",error);
    q("feedback").textContent=message;
    q("cancel-loading").hidden=!pending;
    q("dismiss").hidden=!!pending;
  }
  function release(entry){
    if(!entry)return;
    entry.video.pause();
    entry.video.removeAttribute("src");
    entry.video.load();
    URL.revokeObjectURL(entry.url);
  }
  function cancel(){
    if(pending){
      const old=pending;
      pending=null;
      old.controller.abort();
      release(old);
    }
    notice("");
  }
  // Hash fixed-size chunks, then the ordered list of digests. Reading one
  // chunk at a time bounds memory even when the original is a large movie.
  async function identify(file,signal){
    const size=8*1024*1024;
    const hashes=new Uint8Array(Math.ceil(file.size/size)*32);
    let previous=-1;
    for(let offset=0;offset<file.size;offset+=size){
      signal.throwIfAborted();
      const bytes=await file.slice(offset,offset+size).arrayBuffer();
      signal.throwIfAborted();
      const digest=await crypto.subtle.digest("SHA-256",bytes);
      signal.throwIfAborted();
      hashes.set(new Uint8Array(digest),offset/size*32);
      const percent=Math.floor((offset+bytes.byteLength)*100/file.size);
      if(Math.floor(percent/10)!==previous){
        previous=Math.floor(percent/10);
        notice("Checking for saved captions… "+percent+"%");
      }
    }
    const digest=await crypto.subtle.digest("SHA-256",hashes);
    return Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,"0")).join("");
  }
  const playbackError=()=>Error("Chrome couldn’t play that file. Try a playable MP4 or WebM video.");
  const usable=video=>video.videoWidth>0&&video.videoHeight>0&&Number.isFinite(video.duration)&&video.duration>0;
  function prepare({video,url,controller}){
    const {signal}=controller;
    return new Promise((resolve,reject)=>{
      function finish(error){
        clearTimeout(timer);
        video.removeEventListener("loadeddata",loaded);
        video.removeEventListener("error",failed);
        signal.removeEventListener("abort",abort);
        if(error)reject(error);else resolve();
      }
      function loaded(){
        if(!usable(video))
          finish(Error("Choose a video with visible frames and a known duration."));
        else finish();
      }
      function failed(){finish(playbackError());}
      const abort=()=>finish(signal.reason);
      const timer=setTimeout(()=>finish(Error("The video took too long to open. Check the file and try again.")),30000);
      video.addEventListener("loadeddata",loaded);
      video.addEventListener("error",failed);
      signal.addEventListener("abort",abort);
      video.src=url;
    });
  }
  async function open(file){
    cancel();
    if(!file?.size)return notice("This file is empty. Choose a video with visible frames.",true);
    if(!file.type.startsWith("video/")&&!/\.(mp4|webm|m4v|mov|ogv|mkv)$/i.test(file.name))
      return notice("Choose a video file such as MP4 or WebM.",true);
    const video=document.createElement("video");
    video.controls=true;video.playsInline=true;video.preload="auto";
    video.setAttribute("aria-label","Local video");
    const next=pending={video,url:URL.createObjectURL(file),controller:new AbortController()};
    notice("Opening video on this device…");
    try{
      await prepare(next);
      next.fileId=await identify(file,next.controller.signal);
      if(next!==pending)return;
      // Decoding can fail after loadeddata while a long file is being read.
      if(video.error||!usable(video))throw playbackError();
      if(current&&!player().releaseLocal()){cancel();return;}
    }catch(error){
      if(next!==pending)return;
      cancel();
      notice(error.message||"The file couldn’t be opened. Choose another video.",true);
      return;
    }
    // Keep the previous video, track and editor intact until a replacement
    // has loaded successfully and its draft can safely be left.
    const old=current;
    pending=null;current=next;
    q("media").replaceChildren(video);
    release(old);
    q("file-name").textContent=file.name;
    q("file-name").title=file.name;
    q("dimensions").textContent=video.videoWidth+" × "+video.videoHeight;
    q("start").hidden=q("settings-link").hidden=true;
    q("workspace").hidden=q("change").hidden=false;
    document.body.classList.add("loaded");
    notice("");
    video.addEventListener("error",()=>{
      if(current===next)notice("Playback failed. Export your captions before choosing another video.",true);
    });
    player().openLocal();
  }
  const choose=()=>q("file").click();
  q("choose").onclick=q("change").onclick=choose;
  q("dismiss").onclick=()=>notice("");
  q("cancel-loading").onclick=cancel;
  q("file").onchange=()=>{
    const file=q("file").files[0];
    q("file").value="";
    if(file)void open(file);
  };
  document.addEventListener("dragover",event=>{
    // Never let the browser navigate away with an open draft.
    if(!event.dataTransfer.types.includes("Files"))return;
    event.preventDefault();
    event.dataTransfer.dropEffect="copy";
    q("drop-hint").hidden=false;
    q("drop-hint").textContent=current?"Drop a video or SRT file":"Drop a video here";
  });
  document.addEventListener("dragleave",event=>{
    if(!event.relatedTarget)q("drop-hint").hidden=true;
  });
  document.addEventListener("drop",event=>{
    q("drop-hint").hidden=true;
    const files=event.dataTransfer.files;
    if(!files.length)return;
    event.preventDefault();
    cancel();
    if(files.length!==1)return notice("Drop one file at a time. Open your video first, then drop its SRT.",true);
    const file=files[0];
    if(/\.srt$/i.test(file.name)){
      if(!current)return notice("Open your video first, then drop its SRT.",true);
      if(!player().importSrt(file))notice("Finish the current action before importing subtitles.",true);
    }else void open(file);
  });
  // The content script flushes pending wording in its own pagehide handler.
  // Let it take the last snapshot before releasing this document's URL.
  window.addEventListener("pagehide",event=>{
    cancel();
    if(!event.persisted&&current)URL.revokeObjectURL(current.url);
  });
  window.addEventListener("pageshow",event=>{
    if(event.persisted&&current)player().openLocal();
  });
  return {mount:q("controls"),recipient,get fileId(){return current?.fileId;},get video(){return current?.video;}};
})();
