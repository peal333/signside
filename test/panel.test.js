import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import {readFileSync} from "node:fs";

const source=readFileSync(new URL("../panel.js",import.meta.url),"utf8");
function mount(){
  const elements=new Map(),root=new EventTarget();
  const previous={isConnected:true,focus(){root.activeElement=null;}};
  const document={activeElement:previous,body:{}};
  root.getElementById=id=>{
    if(!elements.has(id))elements.set(id,Object.assign(new EventTarget(),{
      id,dataset:{},attributes:{},hidden:false,disabled:false,
      setAttribute(name,value){this.attributes[name]=value;},
      focus(){root.activeElement=this;},
      click(){this.dispatchEvent(new Event("click"));this.onclick?.();}
    }));
    return elements.get(id);
  };
  const context=vm.createContext({document});
  vm.runInContext(source,context);
  const ui=context.SignSidePanelUI(root);
  const q=root.getElementById;
  const sync=next=>ui.sync({busy:false,recording:false,sending:false,prepared:false,
    hasDraft:false,count:0,keyConfigured:false,debug:false,...next});
  function press(key){
    const event=Object.assign(new Event("keydown",{cancelable:true}),{key});
    root.activeElement.dispatchEvent(event);
    return event.defaultPrevented;
  }
  sync({});ui.open();
  return {root,ui,q,press,sync};
}

test("tabs have one keyboard stop, return focus, and keep navigation separate from capture",()=>{
  const {root,ui,q,press,sync}=mount();
  q("capture").onclick=q("send").onclick=()=>assert.fail("Navigation triggered a capture or send.");
  assert.equal(root.activeElement.id,"tab-capture");
  assert.equal(press("ArrowRight"),true);
  assert.equal(root.activeElement.id,"tab-draft");
  assert.equal(q("tab-draft").tabIndex,0);assert.equal(q("tab-capture").tabIndex,-1);
  assert.equal(q("draft-panel").hidden,false);assert.equal(q("empty-draft").hidden,false);
  sync({hasDraft:true,count:8});
  assert.equal(q("tab-draft").attributes["aria-label"],"Subtitles, 8 draft captions");
  assert.equal(q("empty-draft").hidden,true);
  press("Home");assert.equal(root.activeElement.id,"tab-capture");
  press("End");assert.equal(root.activeElement.id,"tab-draft");
  press("ArrowLeft");assert.equal(root.activeElement.id,"tab-capture");
  ui.close();assert.equal(root.activeElement,null);
});
test("record and preview focus cancel or the preview heading, never the paid action",()=>{
  const {root,ui,q,sync,press}=mount();
  sync({busy:true,recording:true});assert.equal(root.activeElement.id,"cancel");
  sync({prepared:true});ui.show("preview");
  assert.equal(root.activeElement.id,"preview-title");
  assert.equal(q("tab-draft").disabled,true);assert.equal(q("capture-view").hidden,true);
  q("tab-capture").focus();press("ArrowRight");
  assert.equal(root.activeElement.id,"tab-capture");
  sync({busy:true,sending:true});assert.equal(q("tab-draft").disabled,true);
  sync({hasDraft:true,count:1});ui.show("draft");assert.equal(root.activeElement.id,"tab-draft");
});
test("a pending delete confirmation cannot survive switching tabs",()=>{
  const {ui,q,sync}=mount();
  sync({hasDraft:true,count:1});ui.show("draft");
  q("remove-draft").open=true;q("clear").textContent="Delete saved captions";
  q("clear").click();q("clear").dataset.confirm="yes";q("clear").textContent="Confirm delete";
  ui.show("capture");
  assert.equal(q("remove-draft").open,false);assert.equal(q("clear").dataset.confirm,"");
  assert.equal(q("clear").textContent,"Delete saved captions");
});
test("panel markup has unique IDs and accessible names reference real elements",()=>{
  const html=mount().root.innerHTML;
  const ids=[...html.matchAll(/\sid="([^"]+)"/g)].map(m=>m[1]);
  assert.equal(ids.length,new Set(ids).size);
  for(const [,names] of html.matchAll(/aria-(?:labelledby|describedby|controls)="([^"]+)"/g)){
    for(const name of names.split(" "))assert.ok(ids.includes(name),"Missing referenced element "+name);
  }
  assert.match(html,/id="segments" role="img"/);
  assert.match(html,/id="seek" type="range"/);
  assert.match(html,/aria-label="Seek video" aria-describedby="seek-help segments clip-state"/);
  assert.match(html,/id="preview-title"[^>]*aria-describedby="clip-info clip-model"/);
  assert.match(html,/id="send-notice"[^>]*>[^<]*<span id="clip-model"/);
  assert.match(html,/id="send" aria-describedby="send-notice clip-info" disabled/);
});

test("translation announces stages without timer ticks and keeps keyboard focus on a safe tab",()=>{
  const {q,root,sync,press}=mount();
  assert.equal(q("tab-draft").attributes["aria-label"],"Subtitles");
  assert.match(root.innerHTML,/id="job-phase" role="status" aria-live="polite" aria-atomic="true"/);
  assert.match(root.innerHTML,/id="job-elapsed" role="timer" aria-label="Elapsed time" aria-live="off"/);
  assert.match(root.innerHTML,/prefers-reduced-motion:reduce[^}]+animation:none/);
  q("send").focus();sync({busy:true,sending:true});
  assert.equal(q("capture-title").textContent,"Translation");
  assert.equal(root.activeElement.id,"tab-capture");
  assert.match(q("close").attributes["aria-label"],/keep waiting/);
  press("End");assert.equal(root.activeElement.id,"tab-capture");
  sync({hasDraft:true,count:1});press("ArrowRight");
  assert.equal(root.activeElement.id,"tab-draft");
  assert.equal(q("tab-draft").attributes["aria-label"],"Subtitles, 1 draft caption");
});
