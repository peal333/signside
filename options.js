const b=id=>document.getElementById(id),show=t=>b("status").textContent=t;
async function call(m){const r=await chrome.runtime.sendMessage(m);if(!r?.ok)throw Error(r?.error||"Extension could not respond.");return r;}
async function status(){const r=await call({type:"has-key"});b("remember").checked=r.remember;show(r.available?(r.remember?"API key remembered on this device.":"API key set for this session."):"No API key configured. Add a publishable key to translate clips.");}
b("save").onclick=async()=>{try{await call({type:"set-key",key:b("key").value,remember:b("remember").checked});b("key").value="";await status();}catch(e){show(e.message)}};
b("clear").onclick=async()=>{try{await call({type:"clear-key"});b("key").value="";await status();}catch(e){show(e.message)}};
b("debug-note").hidden=!globalThis.SignSideCore.debugOffline;
status().catch(e=>show(e.message));