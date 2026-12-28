import "./core.js";
import {recognize} from "./api.js";
import {createKeyStore} from "./key-store.js";
import {createDraftStore} from "./draft-store.js";
const {isRecognitionModel,defaultModel}=globalThis.SignSideCore;
const keys=createKeyStore(chrome.storage);
const drafts=createDraftStore(chrome.storage,keys.protect);
// Restrict extension storage as the worker starts, even before a key is used.
void keys.protect().catch(()=>{});
chrome.action.onClicked.addListener(async tab=>{
  try{
    await chrome.scripting.executeScript({target:{tabId:tab.id},files:["core.js","panel.js","editor.js","content.js"]});
    await chrome.action.setBadgeText({tabId:tab.id,text:""});
  }catch{
    if(tab.id!=null) { await chrome.action.setBadgeText({tabId:tab.id,text:"!"}); await chrome.action.setTitle({tabId:tab.id,title:"SignSide cannot open on this page. Try an ordinary web page with an HTML5 video."}); }
  }
});
function trustedOptions(sender){return sender.url===chrome.runtime.getURL("options.html");}
function onPage(sender){return sender.tab?.id!=null&&sender.frameId===0&&/^https?:/.test(sender.url??"");}
// Settings can open in a separate window without generating a focus event
// on the video. Notify only our injected listeners, never pass a key value.
async function announceKeyChange(){
  try{
    const tabs=await chrome.tabs.query({});
    await Promise.allSettled(tabs.filter(tab=>tab.id!=null).map(tab=>
      chrome.tabs.sendMessage(tab.id,{type:"key-settings-changed"},{frameId:0})));
  }catch{/* Returning to a video also rechecks the current setting. */}
}
// A notification is best-effort. Navigating away must never interrupt or
// repeat the existing provider request. Target only the initiating document.
function reportStages(sender,requestId){
  if(!sender.documentId||!Number.isSafeInteger(requestId)||requestId<1)return;
  const tabId=sender.tab.id,documentId=sender.documentId;
  let sequence=0;
  return stage=>{
    const message={type:"translation-progress",requestId,stage,sequence:++sequence};
    chrome.tabs.sendMessage(tabId,message,{documentId}).catch(()=>{});
  };
}
chrome.runtime.onMessage.addListener((m,s,reply)=>{
  if(s.id!==chrome.runtime.id||!m?.type) return false;
  if(!((onPage(s)&&["has-key","get-model","options","recognize","draft-load","draft-save","draft-delete"].includes(m.type))||(trustedOptions(s)&&["has-key","get-model","set-model","set-key","clear-key"].includes(m.type)))) return false;
  (async()=>{
    if(m.type==="options"){await chrome.runtime.openOptionsPage();return {};}
    if(m.type==="get-model"){
      await keys.protect();
      const {recognitionModel}=await chrome.storage.local.get("recognitionModel");
      return {model:isRecognitionModel(recognitionModel)?recognitionModel:defaultModel};
    }
    if(m.type==="set-model"){
      if(!isRecognitionModel(m.model))throw Error("Choose a supported IRIS 5 model.");
      await keys.protect();
      await chrome.storage.local.set({recognitionModel:m.model});
      return {};
    }
    if(m.type==="set-key"){
      const key=typeof m.key==="string"?m.key.trim():"";
      if(typeof m.remember!=="boolean")throw Error("Choose whether to remember the key.");
      await keys.set(key,m.remember);void announceKeyChange();return {};
    }
    if(m.type==="clear-key"){await keys.clear();void announceKeyChange();return {};}
    if(m.type.startsWith("draft-"))return drafts(m,s);
    if(m.type==="recognize"&&globalThis.SignSideCore.debugOffline)throw Error("Offline testing is forced. Nothing was sent.");
    const {key:apiKey,remember}=await keys.get();
    if(m.type==="has-key")return trustedOptions(s)?{available:!!apiKey,remember}:{available:!!apiKey};
    if(!apiKey)throw Error("Set a publishable key in SignSide options before sending.");
    if(m.confirmed!==true||typeof m.data!=="string"||m.data.length<32||m.data.length>Math.ceil(globalThis.SignSideCore.maxClipBytes/3)*4||!/^[A-Za-z0-9+/]+={0,2}$/.test(m.data))throw Error("Invalid clip or missing confirmation.");
    // A settings change after capture must never switch the reviewed clip.
    if(!isRecognitionModel(m.model))throw Error("Invalid preview model. Capture again. Nothing was sent.");
    const payload=m.data; m.data=null;
    return await recognize({key:apiKey,payload,model:m.model,signal:AbortSignal.timeout(180000),onStage:reportStages(s,m.requestId)});
  })().then(result=>reply({ok:true,...result}), e=>{
    const failure={ok:false,error:e.message||"Unexpected extension error."};
    if(e.code==="draft-conflict"||e.code==="draft-limit")failure.code=e.code;
    reply(failure);
  });
  return true;
});
