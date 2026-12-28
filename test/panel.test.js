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
test("player shortcuts stay inside the panel through key release without blocking native input",()=>{
  const {root}=mount();
  for(const type of ["keydown","keypress","keyup"]){
    for(const key of [" ","j","k","1","Tab","ArrowLeft"]){
      let stopped=false;
      const event=Object.assign(new Event(type,{cancelable:true}),{key,stopPropagation(){stopped=true;}});
      root.dispatchEvent(event);
      assert.equal(stopped,true,type+" "+key);
      assert.equal(event.defaultPrevented,false,type+" "+key);
    }
  }
});
test("pages can recognize typing through the closed shadow root only while an editable field has focus",()=>{
  const {root,ui}=mount();
  const attrs=new Map();
  root.host={setAttribute:(key,value)=>attrs.set(key,value),removeAttribute:key=>attrs.delete(key)};
  assert.match(root.innerHTML,/id="panel"[^>]*contenteditable="false"/);
  for(const [tagName,type] of [["TEXTAREA","textarea"],["INPUT","text"],["INPUT","number"]]){
    Object.assign(root,{tagName,type});
    root.dispatchEvent(new Event("focusin"));
    assert.equal(attrs.get("contenteditable"),"true");
    root.dispatchEvent(new Event("focusout"));
    assert.equal(attrs.has("contenteditable"),false);
  }
  Object.assign(root,{tagName:"INPUT",type:"range"});root.dispatchEvent(new Event("focusin"));
  assert.equal(attrs.has("contenteditable"),false);
  root.tagName="TEXTAREA";root.dispatchEvent(new Event("focusin"));ui.close();
  assert.equal(attrs.has("contenteditable"),false);
});
test("expanding a caption overrides a dragged textarea height without removing its collapsed size",()=>{
  const {root}=mount();
  // Chrome writes a normal inline height when a user drags the resize handle.
  const expanded=root.innerHTML.match(/#draft-panel textarea\[data-expanded=true\]\s*\{([^}]+)\}/)?.[1];
  assert.match(expanded,/height:\s*auto\s*!important/);
  assert.match(expanded,/max-height:\s*none/);
  assert.match(expanded,/resize:\s*none/);
  assert.match(root.innerHTML,/#draft-panel textarea\s*\{[^}]*resize:\s*vertical/);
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
  assert.match(html,/#preview\s*\{[^}]*position:static/,"the standalone MP4 player must not float the preview over Send or Close");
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

test("local player mode keeps the embedded controls available on Escape and identifies the active draft",()=>{
  const {root,sync,q,ui}=mount();
  let closes=0;q("close").onclick=()=>closes++;
  const escape=()=>root.dispatchEvent(Object.assign(new Event("keydown",{cancelable:true}),{key:"Escape"}));
  sync({local:true,hasVideo:true,canAuthor:true,manual:true,hasDraft:true,count:3});
  assert.equal(q("panel-title").textContent,"My captions");
  assert.equal(q("write-caption").textContent,"+ Add caption");
  assert.equal(q("import-srt").disabled,false);
  assert.equal(q("open-local").hidden,true);
  ui.show("draft");escape();assert.equal(closes,0);
  sync({local:true,hasVideo:true,canAuthor:true,manual:true,editing:true,importing:true});
  assert.equal(q("panel-title").textContent,"Import SRT");
  assert.equal(q("author-tools").hidden,true);assert.equal(q("tab-capture").disabled,true);
  sync({hasVideo:false,canAuthor:false});
  assert.equal(q("panel-title").textContent,"SignSide");
  assert.equal(q("open-local").className,"primary");
  assert.equal(q("open-local").hidden,false);
  assert.equal(q("author-tools").hidden,true);
  escape();assert.equal(closes,1);
});
test("writing and import controls never compete with a pending capture, review or send",()=>{
  const {sync,q,root}=mount();
  assert.match(root.innerHTML,/id="srt-file" type="file" accept="\.srt,application\/x-subrip" hidden/);
  for(const next of [{recording:true},{prepared:true},{sending:true},{editing:true},{missed:true}]){
    sync({canAuthor:true,hasVideo:true,...next});
    assert.equal(q("author-tools").hidden,true);
  }
  sync({canAuthor:true,hasVideo:true,hasManual:true});
  assert.equal(q("author-tools").hidden,false);
  assert.equal(q("write-caption").textContent,"Open my captions");
  assert.equal(q("import-srt").disabled,false);
});
