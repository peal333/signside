// Separate stable lookup identity from the strict in-tab capture/source guard.
// Do not store raw URLs, search parameters, credentials, video bytes or provider payloads.
export function videoIdentity(href, source) {
  try {
    const page=new URL(href);if(!['http:','https:'].includes(page.protocol)||page.username||page.password)return null;
    const host=page.hostname;
    const known=['www.youtube.com','youtube.com','m.youtube.com','www.tiktok.com','tiktok.com','vimeo.com','www.vimeo.com','player.vimeo.com'].includes(host);
    if(known&&(page.protocol!=='https:'||page.port))return null;
    if(['www.youtube.com','youtube.com','m.youtube.com'].includes(host)&&page.pathname==='/watch'){
      const id=page.searchParams.get('v');return /^[A-Za-z0-9_-]{11}$/.test(id??'')?`youtube:${id}`:null;
    }
    if(['www.tiktok.com','tiktok.com'].includes(host)){
      const id=page.pathname.match(/^\/@[^/]+\/video\/(\d+)\/?$/)?.[1];return id?`tiktok:${id}`:null;
    }
    if(['vimeo.com','www.vimeo.com','player.vimeo.com'].includes(host)){
      const id=page.pathname.match(/^\/(?:video\/)?(\d+)\/?$/)?.[1];
      return id&&!page.searchParams.has('h')?`vimeo:${id}`:null;
    }
    // Generic media must have a stable, query-free, same-origin HTTP(S) source.
    // Ambiguous streams and signed URLs remain session-only; we never persist URLs.
    const media=new URL(source);
    if(media.origin!==page.origin||!['http:','https:'].includes(media.protocol)||media.username||media.password||media.search||media.hash||page.search)return null;
    return `media:${media.href}`;
  } catch {return null;}
}
const validTime=n=>typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=604800;
const validDuration=n=>validTime(n)&&n>0;
const compatible=(a,b)=>Math.abs(a-b)<.5;
function validateDraft(value,duration,mode){
  if(!Array.isArray(value?.ranges)||!Array.isArray(value?.cues)||!value.ranges.length||!value.cues.length||value.ranges.length>1000||value.cues.length>2000)throw Error('Invalid or oversized caption draft. Export the SRT instead.');
  let last=0;
  const ranges=value.ranges.map((r,i)=>{
    if(!validTime(r?.start)||!validTime(r?.end)||r.end<=r.start||r.end>duration+.1||(i&&r.start<last))throw Error('Invalid capture range.');
    last=r.end;return {start:r.start,end:r.end};
  });
  let start=-1;
  const cues=value.cues.map(c=>{
    if(!validTime(c?.start)||!validTime(c?.end)||c.end<=c.start||c.start<start||typeof c.text!=='string'||!c.text.trim()||c.text.length>600||!ranges.some(r=>c.start>=r.start-.001&&c.end<=r.end+.001))throw Error('Invalid caption timing or text.');
    if(mode==='demo'&&!c.text.startsWith('[Demo] '))throw Error('Demo captions must be labeled.');
    start=c.start;return {start:c.start,end:c.end,text:c.text};
  });
  return {ranges,cues};
}
async function storageKey(identity,mode){
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(identity));
  return 'signside:draft:v1:'+mode+':'+Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
}
export function createDraftStore(storage,protect){
  let tail=Promise.resolve();
  function run(fn){const work=tail.then(fn);tail=work.catch(()=>{});return work;}
  return (message,sender)=>run(async()=>{
    if(!['live','demo'].includes(message.mode)||!validDuration(message.duration)||message.href!==sender.url)throw Error('The video changed or cannot be identified.');
    const identity=videoIdentity(sender.url,message.source);
    if(!identity)return {supported:false};
    await protect();
    const key=await storageKey(identity,message.mode);
    const saved=(await storage.local.get(key))[key]??null;
    const revision=saved?.revision??null;
    if(saved?.draft&&!compatible(saved.duration,message.duration))return {supported:false,incompatible:true};
    if(message.type==='draft-load'){
      // Validate data on read as well. A draft that cannot be trusted is never rendered.
      const draft=saved?.draft?validateDraft(saved.draft,saved.duration,message.mode):null;
      return {supported:true,revision,draft};
    }
    if(message.revision!==revision)throw Error('Saved captions changed in another tab. Export this draft, then reopen the video to load the current version.');
    const next=crypto.randomUUID();
    if(message.type==='draft-delete'){
      // A small tombstone prevents old, in-flight writes from resurrecting deleted text.
      await storage.local.set({[key]:{revision:next}});
      return {supported:true,revision:next};
    }
    if(message.type!=='draft-save')throw Error('Unknown draft operation.');
    // The final range determines the duration needed to validate a sorted draft.
    // Keep its original clock through text edits and captures in earlier gaps.
    // A different final range must fit the current video.
    const previous=saved?.draft?.ranges?.at(-1);
    const ranges=message.draft?.ranges;
    const last=Array.isArray(ranges)&&ranges.at(-1);
    const sameLast=previous&&last&&previous.start===last.start&&previous.end===last.end;
    const duration=sameLast?saved.duration:message.duration;
    const draft=validateDraft(message.draft,duration,message.mode);
    if(JSON.stringify(draft).length>1000000)throw Error('Saved captions are too large; export the SRT instead.');
    await storage.local.set({[key]:{revision:next,duration,draft}});
    return {supported:true,revision:next};
  });
}
