// One editor at a time. A form holds a proposal until the user applies it.
// Media, storage, and the decision to send a clip belong to content.js.
globalThis.SignSideEditor=function(root,core,actions){
  "use strict";
  const container=root.getElementById("editors");
  let groups=[],controls=[],task=null,locked=false,offline=false,manual=false;
  let lines=[],current=null,pending=null;
  const measure=new WeakMap();
  const sizes=new ResizeObserver(entries=>{
    for(const {target} of entries)measure.get(target)?.();
  });
  const span=cue=>core.cueClock(cue.start)+" – "+core.cueClock(cue.end);
  function element(tag,cls,text){
    const el=document.createElement(tag);
    if(cls)el.className=cls;
    if(text!=null)el.textContent=text;
    return el;
  }
  function button(text,label,run,cls){
    const el=element("button",cls,text);
    el.type="button";
    el.setAttribute("aria-label",label);
    el.onclick=()=>{if(!el.disabled)return run();};
    return el;
  }
  function lock(busy,allowRetry=true){
    locked=busy;
    for(const control of controls)control.disabled=busy||!!task;
    if(!allowRetry)for(const group of groups)if(group.redo)group.redo.disabled=true;
  }
  function focus(el){
    el?.focus?.({preventScroll:true});
    el?.scrollIntoView?.({block:"nearest"});
  }
  // Resizing or zooming can stack the two timing fields vertically and
  // leave the focused one below the visible part of the panel.
  window.addEventListener("resize",()=>{
    const field=root.activeElement;
    if(field?.tagName==="TEXTAREA"||(field?.tagName==="INPUT"&&field.type==="text"))
      field.scrollIntoView({block:"nearest",inline:"nearest"});
  });
  function showError(error,message){
    error.textContent=message;
    error.scrollIntoView?.({block:"nearest"});
  }
  function cancelSave(){
    if(pending)clearTimeout(pending.timer);
    pending=null;
  }
  function flush(){
    const save=pending?.save;
    cancelSave();
    save?.();
  }
  function reset(){
    cancelSave();
    sizes.disconnect();
    task?.slot.replaceChildren();
    task=null;groups=[];controls=[];lines=[];current=null;manual=offline=false;container.replaceChildren();
  }
  // Following playback is visual only. Scroll and keyboard focus move only
  // on an explicit Find caption, history action or successful edit.
  function lineAt(time,nearest=false,range=null){
    let best=null,distance=Infinity;
    // Follow playback on the page being edited. Only an explicit Find
    // moves to another page, so playback can never displace the caret.
    const candidates=nearest&&manual?groups[0]?.index??lines:lines;
    for(const line of candidates){
      const item=line.item;
      if(range&&item.range!==range)continue;
      if(time>=item.start&&time<item.end)return line;
      const delta=Math.min(Math.abs(time-item.start),Math.abs(time-item.end));
      if(nearest&&delta<distance){best=line;distance=delta;}
      if(time<item.start)break;
    }
    return best;
  }
  function highlight(time){
    const next=lineAt(time);
    if(next===current)return;
    if(current){
      current.row.dataset.current="false";
      current.input.removeAttribute("aria-current");
    }
    current=next;
    if(next){
      next.row.dataset.current="true";
      next.input.setAttribute("aria-current","time");
    }
  }
  function find(time,range=null,index=-1){
    if(task||locked)return;
    // Two speakers can share an entire interval. History knows the exact
    // row within each clip, while a playhead search only knows the time.
    if(index>=0){
      const group=groups.find(g=>g.range===range);
      if(group?.cues[index]){
        focusCaption(group,index);
        return group.cues[index];
      }
    }
    const line=lineAt(time,true,range);
    if(!line)return;
    if(manual)focusCaption(groups[0],line.index);
    else focus(line.input);
    return line.item;
  }
  function focusCaption(group,index){
    if(!group||index<0)return;
    if(group.manual)showPage(group,index);
    focus(group.inputs[index]);
  }
  function close(restoreFocus=true){
    if(!task)return;
    for(const input of task.fields)sizes.unobserve?.(input);
    const {slot,trigger,review}=task;
    task=null;
    slot.replaceChildren();
    actions.changed();
    if(review)actions.keep();
    if(restoreFocus)focus(trigger);
  }
  function open(slot,trigger,title,{timing=false,writing=false,importing=false}={}){
    const box=element("div","edit-box");
    const heading=element("h4",null,title);
    heading.tabIndex=-1;
    box.setAttribute("role","group");
    box.setAttribute("aria-label",title);
    const buttons=element("div","edit-actions");
    const error=element("p","error");
    error.setAttribute("role","alert");
    const cancel=button("Cancel","Cancel",()=>close());
    box.onkeydown=event=>{
      if(event.isComposing)return;
      if(event.key==="Escape"){event.preventDefault();event.stopPropagation();close();}
    };
    const header=element("div","edit-heading");
    header.append(heading);box.append(header);
    slot.replaceChildren(box);
    task={slot,trigger,timing,writing,importing,fields:[]};
    actions.changed();
    return {box,header,heading,buttons,error,cancel};
  }
  function commit(group,next,operation,target,error,original=target,retry){
    try{
      const index=next.slice().sort((a,b)=>a.start-b.start||a.end-b.end).indexOf(target);
      const from={time:original.start,index:group.cues.indexOf(original)},to={time:target.start,index};
      actions.commit(group.range,next,{operation,from,to,retry});
      focusCaption(groups.find(g=>g.range===group.range),index);
      return true;
    }catch(e){showError(error,e.message);return false;}
  }
  function timeField(name,value,number,save){
    const wrap=element("div");
    const label=element("label",null,name);
    const field=element("input");
    field.type="text";field.spellcheck=false;field.autocomplete="off";
    field.value=core.cueClock(value);
    field.setAttribute("aria-describedby","time-help");
    label.append(field);
    function step(direction){
      actions.stopPreview();
      const time=core.parseCueTime(field.value);
      if(time===null){focus(field);return;}
      field.value=core.cueClock(Math.max(0,time+direction*.1));
      if(task)task.dirty=true;
    }
    field.onkeydown=e=>{
      if(e.isComposing||e.metaKey||e.altKey||e.ctrlKey)return;
      if(e.key==="Enter"){e.preventDefault();save();}
      if(e.key==="ArrowUp"||e.key==="ArrowDown"){e.preventDefault();step(e.key==="ArrowUp"?1:-1);}
    };
    const steps=element("div","time-steps");
    const labelText="Move "+name.toLowerCase()+" of caption "+number+" 0.1 seconds ";
    steps.append(button("−0.1 s",labelText+"earlier",()=>step(-1)),button("+0.1 s",labelText+"later",()=>step(1)));
    const use=button("Use playhead","Use playhead for "+name.toLowerCase()+" of caption "+number,()=>{
      const time=actions.playhead();
      actions.stopPreview();
      if(Number.isFinite(time)){
        field.value=core.cueClock(time);
        if(task)task.dirty=true;
      }
      focus(field);
    },"playhead-time");
    wrap.append(label,steps,use);
    return {wrap,field};
  }
  // Some systems hide scrollbars. Offer a full-height view exactly when the
  // rendered text overflows, regardless of language, font, or character count.
  const graphemes=new Intl.Segmenter(undefined,{granularity:"grapheme"});
  const growsWithText=globalThis.CSS?.supports?.("field-sizing","content");
  function expandable(input,parent,name,sample=false){
    let bar,count,toggle,expanded=false;
    function check(){
      if(!input.clientHeight)return;
      // Older versions of Chrome size a textarea from its row count. Include
      // the borders and remeasure on edits and width changes, even on shrink.
      if(expanded&&!growsWithText){
        input.style.minHeight="";
        const borders=input.offsetHeight-input.clientHeight;
        input.style.minHeight=(input.scrollHeight+borders)+"px";
      }
      const overflow=input.scrollHeight>input.clientHeight+1;
      if(!bar&&!overflow)return;
      if(!bar){
        bar=element("div","text-size");
        count=element("span");
        toggle=button("","",()=>{
          expanded=!expanded;
          input.dataset.expanded=String(expanded);
          if(!expanded)input.style.minHeight="";
          check();
          if(!input.disabled)focus(input);
        });
        if(input.id)toggle.setAttribute("aria-controls",input.id);
        bar.append(count,toggle);parent.append(bar);
      }
      bar.hidden=!overflow&&!expanded;
      if(bar.hidden)return;
      const wording=sample?input.value.replace(/^\[Sample\]\s*/,""):input.value;
      let length=wording.length;
      if(/[^\x00-\x7f]/.test(wording)){
        length=0;
        for(const part of graphemes.segment(wording))length++;
      }
      if(sample)count.title="Excludes the sample label";
      count.textContent=length+" characters";
      toggle.textContent=expanded?"Collapse text":"Expand text";
      toggle.setAttribute("aria-label",toggle.textContent+" for "+name);
      toggle.setAttribute("aria-expanded",String(expanded));
    }
    measure.set(input,check);
    sizes.observe(input);
    input.addEventListener?.("input",check);
  }
  function textField(box,name,value=""){
    const wrap=element("div");
    const label=element("label",null,name);
    const text=element("textarea");text.rows=2;text.value=value;
    label.append(text);wrap.append(label);box.append(wrap);
    task.fields.push(text);
    expandable(text,wrap,name.toLowerCase());
    return text;
  }
  function previewButton({box,header,error},proposal){
    const currentTask=task;
    let playing=false;
    const play=button("Play range","Play range",()=>{
      if(task!==currentTask)return;
      if(playing)return actions.stopPreview();
      try{
        const cues=proposal();
        error.textContent="";
        setPlaying(true);
        return actions.preview(cues,message=>{
          setPlaying(false);
          if(message)showError(error,message);
        });
      }catch(e){setPlaying(false);showError(error,e.message);}
    },"play-range");
    function setPlaying(value){
      playing=value;
      play.textContent=value?"Stop range":"Play range";
      play.setAttribute("aria-label",play.textContent);
      play.title=value?"Stop this preview":"Check your timing and text on the video without saving";
    }
    setPlaying(false);
    header.append(play);
    box.oninput=()=>{
      if(task)task.dirty=true;
      actions.stopPreview();error.textContent="";
    };
  }
  function divide(group,item,slot,trigger,number,caret){
    if(task||locked)return;
    const form=open(slot,trigger,"Split caption "+number,{timing:true});
    const {box,buttons,error,cancel}=form;
    const at=core.splitPoint(item,actions.playhead());
    if(at===null){
      box.append(element("p","caution","This caption needs at least two milliseconds to split. Use Timing to extend it first."),cancel);
      focus(cancel);return;
    }
    const help=element("p","muted",span(item)+". Choose when the second caption starts and check both lines.");
    help.id="time-help";
    const {field,wrap}=timeField("Split time",at,number,save);
    wrap.className="split-time";
    box.append(help,wrap);
    const [left,right]=core.splitText(item.text,offline,caret);
    const before=textField(box,"First caption",left);
    const after=textField(box,"Second caption",right);
    const proposal=()=>core.splitCue(item,field.value,before.value,after.value,offline,manual);
    previewButton(form,proposal);
    function save(){
      if(task?.slot!==slot)return;
      actions.stopPreview();
      try{
        const [a,b]=proposal();
        const list=group.cues.slice();
        list.splice(group.cues.indexOf(item),1,a,b);
        commit(group,list,"split",b,error,item);
      }catch(e){showError(error,e.message);}
    }
    buttons.append(button("Apply split","Apply split",save,"primary"),cancel);
    box.append(error,buttons);
    box.scrollIntoView?.({block:"nearest"});
    focus(right?field:after);
  }
  function edit(group,item,slot,trigger,at=actions.playhead()){
    if(task||locked)return;
    const {range,cues,first}=group;
    const number=first+cues.indexOf(item)+1;
    const title=item?"Timing for caption "+number:group.newClip||group.manual?"Write a caption":"Add caption to clip "+group.number;
    const form=open(slot,trigger,title,{timing:true,writing:group.newClip});
    const {box,heading,buttons,error,cancel}=form;
    let initial=item||(group.manual?globalThis.SignSideSubtitles.suggest(range,cues,at):core.captionGap(range,cues,at));
    // Fully captioned clips (including offline samples) have no empty time.
    // Offer an explicit split, never silently shorten the preceding caption.
    let split=null;
    if(!initial){
      split=cues.find(c=>at>=c.start&&at<c.end)??cues.at(-1);
      const start=split?core.splitPoint(split,at):null;
      if(start===null){
        box.append(element("p","caution","No room for another caption. Shorten one with Timing first."),cancel);
        focus(cancel);return;
      }
      initial={start,end:split.end};
      const index=first+cues.indexOf(split)+1;
      box.append(element("p","caution","No gap in this "+(group.manual?"video":"clip")+". Caption "+index+
        " will keep its words and end at the new start. To divide its words, cancel and choose Split."));
    }
    const bounds=split??range;
    const help=element("p","muted","Video time "+span(bounds)+". Enter seconds or m:ss.sss. ↑ ↓ adjust by 0.1 s.");
    help.id="time-help";
    const fields=element("div","edit-fields");
    const a=timeField("Start",initial.start,item?number:"being added",save);
    const b=timeField("End",initial.end,item?number:"being added",save);
    fields.append(a.wrap,b.wrap);
    box.append(help,fields);
    const text=item?null:textField(box,"Caption text");
    const others=cues.filter(c=>c!==item&&c!==split);
    function proposal(){
      const timing=core.cueTiming(bounds,others,a.field.value,b.field.value,item);
      if(split&&Math.round(timing.start*1000)<=Math.round(split.start*1000))
        throw Error("Leave time for the original caption before the new start.");
      return {...timing,text:item?item.text:core.editedText(text.value,!group.newClip&&offline,group.manual)};
    }
    previewButton(form,()=>[proposal()]);
    const applyLabel=item?"Apply timing":split?"Shorten & add":"Add caption";
    function save(another=false){
      if(task?.slot!==slot)return;
      actions.stopPreview();
      try{
        const next=proposal();
        if(!next.text){focus(text);throw Error("Enter caption text before adding it.");}
        // Keep file order when speakers share both endpoints. Moving an
        // unchanged line to the end would create a spurious edit on sort.
        const list=cues.slice();
        if(item)list[cues.indexOf(item)]=next;
        else if(split)list.splice(cues.indexOf(split),1,{start:split.start,end:next.start,text:split.text},next);
        else list.push(next);
        const committed=commit(group,list,group.newClip?"create":item?"timing":split?"split":"add",next,error,item??split??next);
        if(committed&&another)actions.next(next.end);
      }catch(e){showError(error,e.message);}
    }
    const apply=button(applyLabel,applyLabel,save,"primary");
    buttons.append(apply);
    if(group.manual&&!item){
      text.title="Ctrl or ⌘ + Enter to add this caption";
      text.setAttribute("aria-keyshortcuts","Control+Enter Meta+Enter");
      text.onkeydown=event=>{
        if(event.isComposing||event.key!=="Enter"||(!event.ctrlKey&&!event.metaKey))return;
        event.preventDefault();event.stopPropagation();save();
      };
      if(!split)buttons.append(button("Add & next","Add and write next caption",()=>save(true)));
    }
    buttons.append(cancel);
    if(item&&(cues.length>1||group.manual)){
      const remove=button("Remove","Remove caption "+number,()=>{
        actions.stopPreview();
        const remaining=cues.filter(c=>c!==item);
        const discard=button("Remove caption","Confirm removal of caption "+number,()=>{
          if(commit(group,remaining,"remove",remaining[Math.min(cues.indexOf(item),remaining.length-1)]??item,error,item)&&!remaining.length)
            focus(root.getElementById("write-caption"));
        },"remove");
        heading.textContent="Remove caption "+number+"?";
        box.setAttribute("aria-label",heading.textContent);
        error.textContent="";
        const original=element("p",null,item.text);
        original.id="remove-caption-text";
        box.setAttribute("aria-describedby",original.id);
        buttons.replaceChildren(cancel,discard);
        box.replaceChildren(heading,original,error,buttons);
        focus(cancel);
      },"remove");
      buttons.append(remove);
    }
    box.append(error,buttons);
    box.scrollIntoView?.({block:"nearest"});
    focus(text??a.field);
  }
  function retry(group,trigger){
    if(task||locked)return;
    const {box,buttons,cancel}=open(group.actionsSlot,trigger,
      (offline?"Recapture":"Retranslate")+" clip "+group.number+"?");
    box.append(element("p",null,"The video will replay "+span(group.range)+". "+
      (offline?"You can compare fresh sample captions with your edits. Nothing is sent.":
      "Review the clip before sending. A new translation may use credits. Your edits stay until you accept the result.")));
    const start=button("Capture again","Capture clip "+group.number+" again",()=>{
      if(task?.trigger!==trigger)return;
      close(false);
      return actions.retry(group.range);
    },"primary");
    buttons.append(start,cancel);box.append(buttons);
    focus(cancel);
  }
  function compare(clip,cues){
    const group=groups.find(g=>g.range===clip.replacing);
    if(!group||task)return;
    const {box,heading,buttons,error}=open(group.reviewSlot,group.redo,"New captions for clip "+group.number);
    task.review=true;
    box.append(element("p",null,"Compare with the originals below. Only this clip will change."));
    const list=element("div","proposal");
    list.setAttribute("role","region");
    list.tabIndex=0;list.setAttribute("aria-label","Proposed captions");
    for(const cue of cues){
      const line=element("p");
      line.append(element("time",null,span(cue)),element("span",null,cue.text));
      list.append(line);
    }
    const accept=button("Use new captions","Use new captions for clip "+group.number,()=>{
      if(task?.slot===group.reviewSlot)commit(group,cues,"replace",cues[0],error,group.cues[0],clip);
    },"primary");
    const keep=button("Keep original","Keep original captions for clip "+group.number,()=>close());
    buttons.append(accept,keep);box.append(list,error,buttons);
    if(root.activeElement||document.activeElement===document.body){
      box.scrollIntoView?.({block:"center"});
      focus(heading);
    }
  }
  function row(group,item,i){
    const number=group.first+i+1;
    const el=element("div","cue-editor");
    const slot=element("div");
    const label=element("label","cue-time",span(item));
    label.dataset.number=String(number);
    const input=element("textarea");
    input.id="caption-edit-"+(number-1);input.value=item.text;input.rows=2;
    label.htmlFor=input.id;
    input.setAttribute("aria-label","Caption "+number+", "+label.textContent);
    input.setAttribute("aria-keyshortcuts","Control+Enter Meta+Enter");
    input.title="Ctrl or ⌘ + Enter to save and replay this caption";
    const warning=element("p","cue-warning");
    warning.setAttribute("role","alert");
    // Save pauses in typing without rewriting the field or disturbing the
    // caret, composition, selection or native text undo. Finalize on blur.
    let change=null,composing=false;
    function save(final=false){
      if(input.disabled)return;
      const next=core.editedText(input.value,offline,manual);
      if(next)actions.wording(item,next,change,i);
      else if(final)showError(warning,group.cues.length>1||manual?
        "Empty caption. Previous text kept. To remove it, choose Timing → Remove.":
        "Previous text kept. This clip needs at least one caption.");
      if(final){
        if(input.value!==item.text){
          // Normalization can add the sample label and remove surrounding
          // whitespace. Keep the cursor on the same word for Split.
          const raw=input.value,{selectionStart,selectionEnd,selectionDirection}=input;
          const shift=item.text.length-core.captionText(raw,manual).trimEnd().length;
          const caret=i=>Math.max(0,core.captionText(raw.slice(0,i),manual).length+shift);
          input.value=item.text;
          if(next)input.setSelectionRange?.(caret(selectionStart),caret(selectionEnd),selectionDirection);
          measure.get(input)?.();
        }
        change=null;
      }
    }
    input.oninput=event=>{
      warning.textContent="";
      cancelSave();
      if(input.disabled||composing||event?.isComposing)return;
      change??={initial:item.text};
      pending={save,timer:setTimeout(flush,500)};
    };
    // Chrome can deliver the final input while isComposing is still true.
    // Listen for the commit itself, even if focus never leaves this field.
    input.addEventListener("compositionstart",()=>{composing=true;cancelSave();});
    input.addEventListener("compositionend",()=>{composing=false;input.oninput();});
    input.onchange=()=>{if(!composing){cancelSave();save(true);}};
    // Chrome can omit change when the final value equals the initial one.
    input.onblur=()=>{if(change)input.onchange();};
    input.onkeydown=event=>{
      if(input.disabled||composing||event.isComposing||event.key!=="Enter"||(!event.ctrlKey&&!event.metaKey))return;
      event.preventDefault();event.stopPropagation();
      input.onchange();
      if(!warning.textContent)return actions.play(item);
    };
    const play=button("Replay cue","Replay cue "+number+" from "+core.cueClock(item.start),()=>actions.play(item));
    const timing=button("Timing","Edit timing for caption "+number,()=>edit(group,item,slot,timing),"timing");
    const split=button("Split","Split caption "+number,()=>divide(group,item,slot,split,number,input.selectionStart),"split");
    split.title="Suggest a word break near your text cursor and review both captions";
    const tools=element("div","cue-actions");
    tools.append(play,timing,split);
    el.append(label,input,tools,warning);
    expandable(input,el,"caption "+number,offline);
    lines.push({row:el,input,item});
    group.inputs[i]=input;controls.push(input,play,timing,split);
    group.el.append(el,slot);
  }
  // Keep all the text, times and native cues. A large SRT only needs one
  // page of editable DOM fields and resize observers at a time.
  const pageSize=100;
  function showPage(group,index){
    const {cues,el}=group;
    const start=Math.floor(index/pageSize)*pageSize;
    const end=Math.min(start+pageSize,cues.length);
    if(start===group.pageStart||start>=end)return;
    if(group.pageStart!==undefined){
      flush();sizes.disconnect();
      controls=[];lines=[];current=null;group.inputs=[];
      el.replaceChildren();
    }
    group.pageStart=start;
    function navigation(){
      const nav=element("div","page-nav");
      function pageButton(name,offset){
        const enabled=offset>=0&&offset<cues.length;
        const label=enabled?"Show captions "+(offset+1)+" to "+Math.min(offset+pageSize,cues.length):name+" captions";
        const control=button(name,label,()=>{
          if(!task&&!locked)focusCaption(group,offset);
        });
        if(enabled)controls.push(control);else control.disabled=true;
        return control;
      }
      nav.append(pageButton("Previous",start-pageSize),element("span",null,(start+1)+"–"+end+" of "+cues.length),
        pageButton("Next",start+pageSize));
      el.append(nav);
    }
    if(cues.length>pageSize)navigation();
    for(let i=start;i<end;i++)row(group,cues[i],i);
    if(cues.length>pageSize)navigation();
    lock(locked);
    highlight(actions.playhead());
  }
  function render(ranges,items,isOffline,isManual=false){
    reset();offline=isOffline;manual=isManual;
    const byRange=new Map(ranges.map(range=>[range,[]]));
    for(const item of items)byRange.get(item.range).push(item);
    let first=0;
    for(const [range,cues] of byRange){
      const number=groups.length+1;
      const el=element("section","clip");
      el.setAttribute("aria-label","Clip "+number+", "+span(range));
      const group={el,range,cues,first,number,manual,inputs:[],actionsSlot:element("div"),reviewSlot:element("div")};
      groups.push(group);
      if(manual){
        el.setAttribute("aria-label","My captions");
        group.index=cues.map((item,index)=>({item,index}));
        showPage(group,0);
        if(cues.length)container.append(el);
        first+=cues.length;
        continue;
      }
      const header=element("div","clip-header");
      header.append(element("h4",null,"Clip "+number),element("span","clip-time",span(range)));
      const tools=element("div","clip-actions");
      const add=button("+ Add caption","Add caption to clip "+number,()=>edit(group,null,group.actionsSlot,add));
      const verb=offline?"Recapture":"Retranslate";
      const redo=button(verb,verb+" clip "+number,()=>retry(group,redo),"redo");
      group.redo=redo;
      tools.append(add,redo);el.append(header,tools,group.actionsSlot,group.reviewSlot);
      cues.forEach((item,i)=>row(group,item,i));
      controls.push(add,redo);
      container.append(el);first+=cues.length;
    }
    lock(locked);
  }
  function write(range){
    edit({newClip:true,range,cues:[],first:0},null,root.getElementById("manual-form"),root.getElementById("write-missing"));
  }
  function author(range,cues,at){
    edit({manual:true,range,cues,first:0},null,root.getElementById("author-form"),root.getElementById("write-caption"),at);
  }
  function reviewImport({name,cues,end,overlaps,samples,existing,canMerge,large,mergeLarge,temporary},apply){
    if(task||locked)return;
    const slot=root.getElementById("author-form");
    const {box,heading,buttons,error,cancel}=open(slot,root.getElementById("import-srt"),"Review SRT",{importing:true});
    const currentTask=task;
    const count=n=>n+(n===1?" caption":" captions");
    box.append(element("p",null,name),element("p","muted",count(cues.length)+" · "+core.cueClock(cues[0].start)+" – "+core.cueClock(end)));
    const list=element("div","proposal");
    list.tabIndex=0;list.setAttribute("role","region");list.setAttribute("aria-label","SRT preview");
    for(const cue of cues.slice(0,3)){
      const line=element("p");
      line.append(element("time",null,span(cue)),element("span",null,cue.text));list.append(line);
    }
    if(cues.length>3)list.append(element("p","muted","And "+(cues.length-3)+(cues.length===4?" more caption.":" more captions.")));
    box.append(list,element("p","muted","This file goes into My captions. Samples and translations stay separate."));
    if(overlaps)box.append(element("p","caution",count(overlaps)+(overlaps===1?" overlaps":" overlap")+" earlier lines. Original times will be kept."));
    if(samples)box.append(element("p","caution","Sample labels in this file will stay in the text."));
    if(temporary)box.append(element("p","caution","This import will stay in this tab. Export your SRT before leaving."));
    else if(large)box.append(element("p","caution","This draft exceeds the local save limit. Export the edited SRT before leaving."));
    else if(mergeLarge)box.append(element("p","caution","Merging exceeds the local save limit. Export the merged SRT before leaving."));
    if(existing)box.append(element("p","caution","You have "+count(existing)+" in My captions. "+
      (canMerge?"Merge to keep both sets, or replace your current lines.":"Times overlap. Replacing will remove your current lines.")));
    function submit(merge){
      if(task!==currentTask)return;
      try{apply(merge);}
      catch(e){showError(error,e.message);}
    }
    if(existing&&canMerge)buttons.append(button("Merge captions","Merge captions",()=>submit(true),"primary"));
    const verb=existing?"Replace my captions":"Import captions";
    buttons.append(button(verb,verb,()=>submit(false),existing?"remove":"primary"),cancel);
    box.append(error,buttons);
    box.scrollIntoView?.({block:"nearest"});focus(heading);
  }
  return {render,reset,lock,compare,find,highlight,write,author,reviewImport,flush,cancel:close,get editing(){return !!task;},
    get importing(){return !!task?.importing;},
    get hasProposal(){return !!task?.dirty;},
    get writing(){return !!task?.writing;},
    get timing(){return !!task?.timing;},
    get typing(){return root.activeElement?.tagName==="TEXTAREA";}};
};
