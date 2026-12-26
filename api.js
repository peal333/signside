import "./core.js";
const {defaultModel,isRecognitionModel}=globalThis.SignSideCore;
export const endpoint="https://api.sign-speak.com/v1/sign/translations";
const pending=new Set(["queued","in_progress"]);
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
export function isPublishableKey(key){return typeof key==="string"&&/^s8k_pk_[A-Za-z0-9_-]{1,500}$/.test(key);}

export async function recognize({key,payload,model=defaultModel,request=fetch,wait=sleep,pollLimit=64,signal,onStage}){
  if(!isRecognitionModel(model))throw Error("Unsupported recognition model. Nothing was sent.");
  let lastStage;
  function report(stage){
    if(stage===lastStage)return;
    lastStage=stage;
    // A closed tab or unavailable listener cannot change the provider flow.
    try{onStage?.(stage);}catch{}
  }
  // Advice about a possible charge must survive a lost progress message.
  const jobError=message=>Error(message+" Check usage before sending again.");
  async function json(url, options, phase){
    let res;
    try{
      const timeout=AbortSignal.timeout(options.method==="POST"?25000:8000);
      if(options.method==="POST")report("sending");
      res=await request(url,{
        ...options,redirect:"error",credentials:"omit",cache:"no-store",
        headers:{Authorization:"Bearer "+key,...options.headers},
        signal:signal?AbortSignal.any([signal,timeout]):timeout
      });
    }catch{throw Error("Sign-Speak did not answer while "+phase+". The job may still use quota. No automatic resubmission.");}
    if(res.status===401||res.status===403)throw Error("Sign-Speak did not accept the publishable key or grant it access to this model.");
    if(res.status===402||res.status===429)throw Error("Sign-Speak reported a credit, quota, or rate limit. No automatic resubmission.");
    if(!res.ok)throw jobError("Sign-Speak returned HTTP "+res.status+" while "+phase+". No automatic resubmission.");
    if(phase==="starting translation"&&res.status!==202)throw jobError("Unexpected Sign-Speak job response. No automatic resubmission.");
    try{return await res.json();}catch{throw jobError("Sign-Speak returned invalid JSON. No captions were added.");}
  }
  let job=await json(endpoint,{
    method:"POST",
    headers:{"Content-Type":"application/json","Idempotency-Key":crypto.randomUUID()},
    body:JSON.stringify({model,input:{data:payload,mime_type:"video/mp4"},response_format:"json"})
  },"starting translation");
  payload=null;
  if(job?.object!=="sign.translation"||!/^slrtx_[A-Za-z0-9_-]{1,120}$/.test(job?.id??""))throw jobError("Unexpected Sign-Speak job ID. No captions were added.");
  const id=job.id;
  for(let i=0;;i++){
    if(job?.id!==id||job?.object!=="sign.translation")throw jobError("Sign-Speak returned a different job. No captions were added.");
    if(job.status==="completed"){
      if(!Array.isArray(job.segments))throw jobError("Sign-Speak returned no documented segments array.");
      return {segments:job.segments.filter(p=>p&&typeof p==="object").slice(0,80).map(({start,end,text})=>({start,end,text}))};
    }
    if(job.status==="failed"||job.status==="canceled")throw jobError("Sign-Speak reported that the translation "+(job.status==="failed"?"failed":"was canceled")+". No subtitles were added.");
    if(!pending.has(job.status))throw jobError("Sign-Speak returned an unknown job status. No captions were added.");
    report(job.status);
    if(i>=pollLimit||signal?.aborted)throw Error("The translation is still pending. It may still complete and use quota. No automatic resubmission.");
    await wait(2400);
    if(signal?.aborted)throw Error("Stopped waiting for translation. It may still complete and use quota.");
    job=await json(endpoint+"/"+id,{method:"GET"},"checking translation");
  }
}
