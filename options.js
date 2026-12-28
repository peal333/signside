const b=id=>document.getElementById(id),show=t=>b("status").textContent=t;
async function call(m){const r=await chrome.runtime.sendMessage(m);if(!r?.ok)throw Error(r?.error||"Extension could not respond.");return r;}
const keyInput=b("key"),remember=b("remember"),save=b("save"),forget=b("clear");
let preferenceLoaded=false;
async function syncKeySettings(change){
  // Never submit the checkbox's initial state or overwrite edits with a late reply.
  keyInput.disabled=remember.disabled=save.disabled=forget.disabled=true;
  try{
    if(change){
      await call(change);
      keyInput.value="";
      preferenceLoaded=false;
    }
    const r=await call({type:"has-key"});
    if(typeof r.remember!=="boolean")throw Error("Could not load the key storage preference.");
    remember.checked=r.remember;
    preferenceLoaded=true;
    show(r.available?(r.remember?"API key remembered on this device.":"API key set for this session."):"Offline · Write or import your own captions. Capture uses samples. No clips are sent.");
  }catch(e){
    show(preferenceLoaded?e.message:e.message+" Reopen Settings to try again.");
  }finally{
    keyInput.disabled=remember.disabled=save.disabled=!preferenceLoaded;
    forget.disabled=false;
  }
}
save.onclick=()=>{
  if(!save.disabled)return syncKeySettings({type:"set-key",key:keyInput.value,remember:remember.checked});
};
forget.onclick=()=>{
  if(!forget.disabled)return syncKeySettings({type:"clear-key"});
};
b("debug-note").hidden=!globalThis.SignSideCore.debugOffline;
void syncKeySettings();

// A model-only change never reads, writes, or moves a key.
const {recognitionModels,defaultModel,isRecognitionModel}=globalThis.SignSideCore;
const model=b("model");
const guidance={
  "iris.5.glimpse":"Fastest of the four models in Sign-Speak’s benchmarks.",
  "iris.5.glance":"Balances speed and accuracy for everyday clips.",
  "iris.5.view":"Highest score for meaning in Sign-Speak’s short-utterance benchmark.",
  "iris.5.gaze":"Highest score in Sign-Speak’s long-form video benchmark."
};
for(const [value,name] of Object.entries(recognitionModels)){
  model.add(new Option("IRIS 5 "+name+(value===defaultModel?" (default)":""),value));
}
model.selectedIndex=-1;
let savedModel;
function showModel(value,message,error=false){
  model.value=value;
  b("model-help").textContent=guidance[value]||"";
  b("model-status").dataset.error=String(error);
  b("model-status").textContent=message;
}
async function loadModel(){
  try{
    const reply=await call({type:"get-model"});
    if(!isRecognitionModel(reply.model))throw Error();
    savedModel=reply.model;
    showModel(savedModel,"Changes save on this device and apply to your next capture.");
    model.disabled=false;
  }catch{
    showModel("","Could not load the model. Reopen Settings to try again.",true);
  }
}
// Keep native keyboard focus during a save. A later selection takes
// precedence in the UI, even if an earlier storage write is still pending.
let writes=Promise.resolve();
model.onchange=()=>{
  if(model.disabled)return;
  const value=model.value;
  showModel(value,"Saving model…");
  const pending=writes.then(async()=>{
    try{
      if(!isRecognitionModel(value))throw Error();
      await call({type:"set-model",model:value});
      savedModel=value;
      if(writes===pending)showModel(value,recognitionModels[value]+" saved on this device for your next capture.");
    }catch{
      if(writes===pending)showModel(savedModel,"Could not save the model. Check your selection and try again.",true);
    }
  });
  writes=pending;
  return pending;
};
void loadModel();
