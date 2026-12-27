import {isPublishableKey} from "./api.js";

// Persist only quota-capped publishable keys, never expose their values in replies.
export function createKeyStore(storage) {
  let access;
  let tail=Promise.resolve();
  function run(operation) {
    const next=tail.then(operation);
    tail=next.catch(()=>{});
    return next;
  }
  async function protect() {
    access??=Promise.all([
      storage.local.setAccessLevel({accessLevel:"TRUSTED_CONTEXTS"}),
      storage.session.setAccessLevel({accessLevel:"TRUSTED_CONTEXTS"})
    ]).then(()=>true,()=>false);
    if(!await access)throw Error("Could not restrict API key storage to extension-only access. No key used.");
  }
  async function current() {
    await protect();
    const local=await storage.local.get(["apiKey","rememberKey"]);
    const session=await storage.session.get("apiKey");
    const remember=local.rememberKey!==false;
    const selected=remember?(local.apiKey??session.apiKey):session.apiKey;
    return {key:isPublishableKey(selected)?selected:null,remember};
  }
  return {
    protect:()=>run(protect),
    get:()=>run(current),
    set:(input,remember)=>run(async()=>{
      const {key:existing}=await current();
      const key=input||existing;
      if(key&&!isPublishableKey(key))throw Error("Use a capped Sign-Speak publishable key (s8k_pk_…). Never enter a secret or admin key in the browser.");
      // A failed destination write must leave the original key available for retry.
      if(remember){
        if(key) await storage.local.set({apiKey:key,rememberKey:true});
        else {await storage.local.remove("apiKey");await storage.local.set({rememberKey:true});}
        await storage.session.remove("apiKey");
      }else{
        if(key)await storage.session.set({apiKey:key});
        else await storage.session.remove("apiKey");
        await storage.local.remove("apiKey");
        await storage.local.set({rememberKey:false});
      }
    }),
    clear:()=>run(async()=>{
      const results=await Promise.allSettled([storage.local.remove("apiKey"),storage.session.remove("apiKey")]);
      if(results.some(result=>result.status==="rejected"))throw Error("Could not completely forget the API key. Try again.");
    })
  };
}
