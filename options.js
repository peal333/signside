const b=id=>document.getElementById(id),show=t=>b("status").textContent=t;
async function call(m){const r=await chrome.runtime.sendMessage(m);if(!r?.ok)throw Error(r?.error||"Extension could not respond.");return r;}
async function status(){const r=await call({type:"has-key"});b("remember").checked=r.remember;show(r.available?(r.remember?"API key remembered on this device.":"API key set for this session."):"No API key configured. Add a publishable key to translate clips.");}
b("save").onclick=async()=>{try{await call({type:"set-key",key:b("key").value,remember:b("remember").checked});b("key").value="";await status();}catch(e){show(e.message)}};
b("clear").onclick=async()=>{try{await call({type:"clear-key"});b("key").value="";await status();}catch(e){show(e.message)}};
b("debug-note").hidden=!globalThis.SignSideCore.debugOffline;
status().catch(e=>show(e.message));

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
