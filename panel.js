// All markup here is static extension UI. Player and caption text are added by
// content.js as text nodes, never interpolated into this closed shadow tree.
globalThis.SignSidePanelUI = function (root) {
  "use strict";
  const q = id => root.getElementById(id);
  const icon = path => `<svg class="icon" aria-hidden="true" viewBox="0 0 24 24"
    fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"
    stroke-linejoin="round"><path d="${path}"/></svg>`;
  const captureIcon = icon("M8 4H5a1 1 0 0 0-1 1v3m12-4h3a1 1 0 0 1 1 1v3M4 16v3a1 1 0 0 0 1 1h3m12-4v3a1 1 0 0 1-1 1h-3M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0Z");
  const captionIcon = icon("M5 5h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2ZM7 11h4m3 0h3M7 15h2m3 0h5");
  const lockIcon = icon("M6 10h12a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-8a1 1 0 0 1 1-1ZM8 10V7a4 4 0 1 1 8 0v3m-4 4v2");

  root.innerHTML = `
<style>
  * {box-sizing:border-box}
  [hidden] {display:none!important}
  h2,h3,p {margin:0}
  #panel {
    --mint:#a3eddc; --white:#f3fbf9; --muted:#b4cacc; --line:#30484d;
    --deep:#0b1b20; --raised:#1b353b; --amber:#ffd39e; --pad:18px;
    display:flex;flex-direction:column;
    width:min(382px,calc(100vw - 32px));max-height:calc(100dvh - 32px);
    overflow:hidden;background:#11252b;color:var(--white);border:1px solid #436066;
    border-radius:18px;box-shadow:0 16px 48px #03131559,0 3px 10px #00191c42;
    font:14px/1.45 system-ui,sans-serif;color-scheme:dark;
    overflow-wrap:anywhere;text-align:left;direction:ltr;
  }
  #body {min-height:0;overflow:auto;overscroll-behavior:contain;scroll-padding:10px;
    scrollbar-width:thin;scrollbar-color:#55757a transparent}
  #body:focus-visible {outline-offset:-3px}
  .sr {position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
  .icon {flex:none;width:18px;height:18px}
  .row,.brand,header,#clock,.time,.actions,#key-row,#key-tools,.note,#clip-heading {
    display:flex;align-items:center;gap:8px;
  }
  .row,.actions,#clock,#clip-heading {flex-wrap:wrap}
  .muted,small,.note {font-size:13px;color:var(--muted)}
  button,select,input,textarea {
    min-width:0;min-height:39px;max-width:100%;font:inherit;color:inherit;
    background:var(--raised);border:1px solid #56777d;border-radius:9px;padding:8px 11px;
  }
  button {display:inline-flex;align-items:center;justify-content:center;gap:7px;
    font-weight:620;line-height:1.3;text-wrap:balance}
  button,select,summary {cursor:pointer}
  button:disabled,input:disabled,select:disabled,textarea:disabled {cursor:default;opacity:.55}
  button:enabled:hover,select:enabled:hover,summary:hover {background:#22434a;border-color:var(--mint)}
  button.primary {background:var(--mint);border-color:var(--mint);color:#062924;font-weight:710}
  button.primary:enabled:hover {background:#c1f7eb}
  :focus-visible {outline:2px solid var(--amber);outline-offset:3px}
  header {justify-content:space-between;flex-wrap:wrap;padding:15px var(--pad) 12px}
  .brand {gap:10px}
  .brandmark {width:36px;height:36px}
  h2 {font-size:21px;letter-spacing:-.045em;line-height:1.08}
  .subtitle {display:block;font-size:12px;line-height:1.3;margin-top:2px;color:var(--muted)}
  #panel[data-key="offline"] .subtitle {color:var(--mint);font-weight:600}
  #key-tools {gap:6px;margin-left:auto}
  #settings,#close,#move-panel {font-size:12px;min-height:33px;padding:6px 9px}
  #close,#move-panel {width:33px;padding:4px;color:var(--muted)}
  #move-panel[data-side=left] .icon {transform:scaleX(-1)}
  @media (max-width:414px) {#move-panel {display:none}}
  #close,#move-panel,#settings:not(.primary) {background:transparent;border-color:transparent}
  #close:hover,#move-panel:hover,#settings:not(.primary):hover {background:var(--raised);border-color:#456269;color:var(--white)}
  #panel[data-key="ready"] #settings::before {content:"";width:7px;height:7px;background:var(--mint);border-radius:50%}
  #tabs {display:grid;grid-template-columns:1fr 1fr;border-bottom:1px solid var(--line);padding-inline:var(--pad);gap:12px}
  #tabs button {position:relative;min-height:41px;padding:4px 2px 9px;background:none;
    border:0;color:var(--muted);font-size:14px;border-radius:0}
  #tabs button:hover:enabled {color:var(--white)}
  #tabs [aria-selected=true] {color:var(--mint)}
  #tabs [aria-selected=true]::after {content:"";position:absolute;bottom:-1px;inset-inline:0;background:currentColor;height:3px;border-radius:3px 3px 0 0}
  #tabs button:focus-visible {outline-offset:-2px}
  #count {flex:none;white-space:nowrap;min-width:20px;padding:2px 6px;background:#29434a;border-radius:6px;font-size:12px;line-height:1.25}
  #tab-draft[aria-selected=true] #count {background:#20463f;color:var(--mint)}

  /* The track shows source time. The input's full height is a hit target. */
  #player {--draft-green:#58e498;--clip-orange:#ffad54;background:var(--deep);
    border-bottom:1px solid var(--line);padding:14px var(--pad)}
  #panel[data-timing=true] #player {padding-block:9px 6px}
  #panel[data-timing=true] .time {font-size:21px}
  #panel[data-timing=true] #total {font-size:15px}
  #panel[data-timing=true] #legend,#panel[data-timing=true] .gap {display:none}
  @media (min-height:520px) {
    #panel[data-timing=true] #player {position:sticky;top:0;z-index:1;box-shadow:0 4px 8px #04101335}
    #panel[data-timing=true] #body {scroll-padding-top:90px}
  }
  #clock {justify-content:space-between;flex-wrap:wrap}
  .time {font-size:27px;line-height:1.15;letter-spacing:-.04em;font-weight:650;
    font-variant-numeric:tabular-nums;align-items:baseline;gap:7px;flex-wrap:wrap}
  #total {font-size:18px;font-weight:500;letter-spacing:-.02em;color:var(--muted)}
  #playback-state {font-size:12px;font-weight:600;color:var(--muted);font-variant-numeric:tabular-nums}
  #player:has(#seek-target:not([hidden])) #playback-state {color:var(--mint)}
  #timeline {position:relative;height:36px;margin:0 2px;border-radius:6px}
  #rail {position:absolute;inset:12px 0;background:#3a535b;border-radius:5px;overflow:hidden}
  #segments {position:absolute;inset:0}
  #segments span,#pending-range {position:absolute;top:0;bottom:0}
  #segments span {background:var(--draft-green)}
  #pending-range,#clip-state::before {
    background:repeating-linear-gradient(120deg,var(--clip-orange) 0 4px,#df782e 4px 6px)}
  #playhead,#seek-target {position:absolute;left:0;top:50%;transform:translate(-50%,-50%);pointer-events:none}
  #playhead {width:12px;height:23px;background:#f7fffe;border:2px solid #102629;
    border-radius:5px;box-shadow:0 1px 4px #0006}
  #playhead::after {content:"";position:absolute;inset:5px 3px;background:#405c61;border-radius:2px}
  #seek-target {width:2px;height:20px;background:white;box-shadow:0 0 0 1px #102629;border-radius:2px}
  #seek-target::before {content:"";position:absolute;left:-3px;top:-4px;border:4px solid transparent;border-top-color:white}
  #seek {position:absolute;inset:0;width:100%;height:100%;min-height:0;
    margin:0;padding:0;border:0;opacity:0;cursor:pointer;touch-action:none}
  #seek:disabled {cursor:default;touch-action:auto}
  #timeline:has(#seek:focus-visible)::after {content:"";position:absolute;inset:3px -7px;
    border-radius:7px;outline:2px solid var(--mint);pointer-events:none}
  #timeline:has(#seek:enabled:hover) #rail {background:#4b656d}
  #timeline:has(#seek:enabled:hover) #playhead {box-shadow:0 0 0 3px #d6fff831}
  #legend {display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;
    gap:4px 10px;font-variant-numeric:tabular-nums}
  #progress-label {font-size:13px;color:#d2e4e3;font-weight:540}
  #clip-state,#seek-hint {font-size:12px;font-weight:540;color:var(--muted)}
  #clip-state {color:#ffbe7b}
  #progress-label,#clip-state {display:flex;align-items:center;gap:7px}
  #panel[data-draft=true] #progress-label {cursor:help}
  #panel[data-draft=true] #progress-label::before,#clip-state::before {
    content:"";flex:none;width:10px;height:10px;border-radius:3px}
  #panel[data-draft=true] #progress-label::before {background:var(--draft-green)}
  #progress-label:empty,#gap-note:empty,#status:empty,#storage-status:empty {display:none}
  #player[data-locked=true] .gap {display:none}
  #player[data-locked=true] #playhead {width:5px;border-width:1px}
  #player[data-locked=true] #playhead::after {display:none}
  .gap {display:flex;align-items:center;flex-wrap:wrap;gap:6px 10px}
  .gap:has(#jump:not([hidden]),#gap-note:not(:empty)) {margin-top:9px}
  #panel:has(#tab-draft[aria-selected=true]) .gap:has(#jump:disabled) {display:none}
  #gap-note {font-size:12px;color:var(--muted);flex:1 1 126px}
  #jump {min-height:33px;background:transparent;border-color:#456c69;
    color:var(--mint);padding:6px 9px;font-size:13px}
  #jump:enabled:hover {background:#153935;border-color:var(--mint)}

  #work {padding:0 var(--pad) 16px}
  #status,#storage-status,#reload-note {font-size:13px;margin-top:10px}
  #status {color:#d5e5e5}
  #status[data-tone=error],#storage-status.warning,#reload-note {color:var(--amber);border-left:3px solid var(--amber);
    border-radius:2px 7px 7px 2px;background:#302c26;padding:8px 10px}
  #storage-status {color:var(--mint);font-size:12px}
  @media (min-height:560px) {
    #panel:not([data-timing=true]) #body:has([data-unsaved=true]) {
      --warning-offset:var(--storage-height,135px)}
    #panel:not([data-timing=true]) #storage-area:has([data-unsaved=true]) {
      position:sticky;top:0;z-index:1;background:#11252b;padding-bottom:8px}
    #body:has([data-unsaved=true]) {scroll-padding-top:calc(var(--warning-offset,80px) + 10px)}
  }
  #work:has(#review:not([hidden])) #storage-status:not(.warning) {display:none}
  #translation {margin-top:15px;border:1px solid #37645e;border-radius:12px;
    background:var(--deep);padding:14px;display:grid;gap:12px}
  .job-meta,.job-status {display:flex;align-items:center;gap:10px}
  .job-meta {flex-wrap:wrap;justify-content:space-between;gap:4px 10px;
    color:var(--muted);font-size:12px;font-variant-numeric:tabular-nums}
  .job-meta strong {color:var(--mint);font-weight:640}
  .job-status {font-size:17px;font-weight:665;line-height:1.3;letter-spacing:-.02em}
  .spinner {flex:none;width:23px;height:23px;border:3px solid #345653;
    border-top-color:var(--mint);border-right-color:var(--mint);border-radius:50%;
    animation:turn .95s linear infinite}
  @keyframes turn {to {transform:rotate(1turn)}}
  @media (prefers-reduced-motion:reduce) {.spinner {animation:none}}
  @media (forced-colors:active) {.spinner {border-color:CanvasText;border-top-color:Highlight}}
  #job-elapsed {margin-left:auto;color:var(--mint);font-size:14px;font-weight:620;
    letter-spacing:0;font-variant-numeric:tabular-nums}
  #job-notice {border-top:1px solid var(--line);padding-top:10px;font-size:13px;color:var(--muted)}
  #work:has(#translation:not([hidden])) #storage-status:not(.warning) {display:none}
  #status[data-tone=success] {color:var(--mint);border-left:3px solid var(--mint);
    background:#163730;padding:8px 10px;border-radius:2px 7px 7px 2px;font-weight:590}
  #storage-area button {margin-top:7px;padding:6px 9px;min-height:34px;font-size:12px}
  h3 {font-size:17px;font-weight:680;letter-spacing:-.025em}
  label {display:block;font-size:13px;font-weight:600}
  select,input {display:block;margin-top:5px;width:100%;font-weight:480;font-size:14px}
  #capture-view,#review,#results,#empty-draft {padding-top:15px}
  #intro {font-size:14px;line-height:1.5;margin-bottom:14px}
  #draft-access {padding:10px 12px;border-radius:9px;margin-top:12px;background:var(--deep);font-size:13px}
  #switch-draft {margin-top:7px;min-height:34px;padding:5px 9px;color:var(--mint)}
  .settings {display:grid;grid-template-columns:repeat(auto-fit,minmax(min(114px,100%),1fr));gap:10px}
  #capture-tools {display:flex;flex-wrap:wrap;align-items:end;gap:9px}
  #capture-tools .settings {flex:1 1 127px}
  #capture-tools:has(#custom-row:not([hidden])) .settings {flex-basis:100%}
  #capture,#cancel {flex:1 1 155px;min-height:40px}
  #capture-tools:has(#cancel:not([hidden])) #capture {display:none}
  #cancel {border-color:#eead94;color:#ffceba;background:#352b29}
  .note {align-items:flex-start;gap:7px;margin-top:12px}
  .note .icon {width:16px;height:16px;margin-top:1px;color:var(--mint)}
  #replace-note {margin-bottom:8px;color:var(--amber);font-size:13px}
  #clip-heading {justify-content:space-between;gap:5px}
  #clip-heading h3 {display:flex;gap:7px;align-items:center}
  #clip-heading .icon {color:var(--mint)}
  #clip-info {font-size:13px;font-variant-numeric:tabular-nums;color:var(--muted)}
  /* Chrome's standalone media document absolutely positions video elements,
     including a preview in our shadow tree. Keep it inside the review card. */
  #preview {position:static;display:block;width:100%;height:auto;max-height:min(220px,34dvh);border-radius:10px;
    background:#040f13;margin:11px 0}
  #send-notice {font-size:13px;line-height:1.5;color:#d6e6e6}
  #clip-model {color:var(--mint);font-weight:680;white-space:nowrap}
  #send-notice strong {color:var(--amber);font-weight:620}
  .actions {margin-top:12px}
  .actions .primary {flex:auto}
  #discard {background:transparent}
  #discard:enabled:hover {background:var(--raised)}
  #empty-draft {display:grid;gap:10px}
  #empty-draft p {color:var(--muted)}
  #missed-clip {margin-top:12px}
  #missed-clip h3 {color:var(--mint);margin-bottom:5px}
  #missed-clip .edit-box {margin-inline:0}
  #restore {width:100%}
  #summary {font-weight:630;margin-bottom:10px}
  #replay {flex:auto}
  details {border-top:1px solid var(--line)}
  #appearance {margin-top:14px}
  summary {color:var(--muted);font-size:13px;font-weight:600;padding:10px 4px}
  details[open] summary {color:var(--white)}
  details[open] .settings {margin:0 0 12px}
  #cue-list {padding-top:12px;border-top:1px solid var(--line)}
  #caption-tools {display:flex;align-items:center;flex-wrap:wrap;gap:4px 5px;
    background:#11252b;padding:6px 0 5px}
  #caption-tools button {font-size:12px;min-height:34px;gap:5px;padding:6px 8px;
    background:transparent;color:var(--mint);border-color:#476368}
  #caption-tools button:enabled:hover {background:var(--raised);border-color:var(--mint)}
  #caption-tools .icon {width:15px;height:15px}
  #panel[data-editing=true] #caption-tools {display:none}
  #find-caption {margin-right:auto}
  @media(min-height:540px){
    #panel[data-editing=false] #caption-tools {
      position:sticky;top:var(--warning-offset,0px);z-index:1;box-shadow:0 5px 8px #11252bbb}
    #panel[data-editing=false] #body {scroll-padding-top:calc(55px + var(--warning-offset,0px))}
  }
  @media(max-width:360px){#caption-tools .icon {display:none}}
  .clip {margin:13px 0 15px;border:1px solid #406066;border-radius:12px;background:#102329}
  .clip-header,.cue-editor,.cue-actions,.clip-actions,.edit-actions {display:flex;align-items:center;flex-wrap:wrap;gap:5px}
  .clip-header {padding:9px 10px;background:#1a373b;border-radius:11px 11px 0 0;justify-content:space-between}
  .clip-header h4,.edit-box h4 {margin:0;font-size:14px;color:var(--mint)}
  .clip-time,.cue-time,.edit-box time {font-variant-numeric:tabular-nums;font-size:12px;color:#c8dcdc}
  .cue-editor {padding:7px 10px 10px;border-top:1px solid var(--line)}
  .cue-editor[data-current=true] {background:#173934;box-shadow:inset 3px 0 var(--mint)}
  .cue-editor[data-current=true] .cue-time {color:var(--mint)}
  .cue-warning {color:var(--amber);font-size:13px;flex-basis:100%;order:2}
  .cue-warning:empty {display:none}
  .cue-time {font-weight:510;letter-spacing:-.02em;margin-right:auto}
  .cue-time::before {content:attr(data-number);color:var(--mint);font-weight:700;margin-right:7px}
  #draft-panel textarea,#draft-panel input {width:100%;min-width:0;background:var(--deep);
    border-color:#587980;line-height:1.4;padding:7px 9px}
  #draft-panel textarea {display:block;resize:vertical;min-height:58px;flex:1 0 100%;order:1;
    field-sizing:content;max-height:200px;overflow-wrap:anywhere}
  /* Override the inline height from a manual drag only while expanded. */
  #draft-panel textarea[data-expanded=true] {max-height:none;height:auto!important;resize:none}
  .text-size {display:flex;align-items:center;justify-content:space-between;gap:5px;
    flex-wrap:wrap;flex-basis:100%;font-size:12px;color:var(--muted)}
  .text-size button {color:var(--mint);padding:5px 6px;font-size:12px;min-height:30px}
  #editors textarea:disabled {opacity:1;color:#d5e5e5;-webkit-text-fill-color:currentColor}
  .cue-editor button,.clip-actions button,.playhead-time {min-height:32px;padding:5px 6px;
    font-size:12px;color:var(--mint);background:transparent;border-color:transparent}
  .cue-editor button:enabled:hover,.clip-actions button:enabled:hover,.playhead-time:enabled:hover {background:var(--raised)}
  .cue-editor .timing,.cue-editor .split {border-color:#466b6e}
  .clip-actions {padding:3px 6px;justify-content:space-between}
  .clip-actions button {font-size:13px}
  .clip-actions .redo {color:#c8dcdc}
  .edit-box {display:grid;grid-template-columns:minmax(0,1fr);gap:11px;margin:8px;padding:11px;border-radius:10px;background:#1b383b;
    border:1px solid #69aaa1;scroll-margin:12px}
  .edit-box p {font-size:13px}
  .edit-heading {display:flex;align-items:center;flex-wrap:wrap;justify-content:space-between;gap:5px}
  .play-range {padding:6px 9px;min-height:32px;color:var(--white);font-size:12px}
  .play-range::before {content:"";border:5px solid transparent;border-left:8px solid var(--mint);border-right:0}
  .play-range[aria-label="Stop range"]::before {border:0;background:var(--mint);width:9px;height:9px}
  .edit-box .edit-fields {display:grid;grid-template-columns:repeat(auto-fit,minmax(min(115px,100%),1fr));gap:10px}
  .edit-box input {font-variant-numeric:tabular-nums}
  .split-time {display:grid;grid-template-columns:repeat(auto-fit,minmax(min(112px,100%),1fr));column-gap:10px}
  .split-time label {grid-row:span 2}
  .split-time .time-steps {margin-top:0}
  .time-steps {display:grid;grid-template-columns:1fr 1fr;gap:4px;margin:5px 0 1px}
  .time-steps button {padding:3px;min-height:29px;font-size:12px}
  .playhead-time {width:100%;padding:4px}
  .edit-box textarea {margin-top:5px}
  .edit-actions button {padding:7px 10px;min-height:36px;font-size:13px}
  .edit-actions .remove {margin-left:auto;color:#ffc5b1}
  .edit-box .error,.edit-box .caution {color:var(--amber)}
  .edit-box .error:empty {display:none}
  .proposal {background:var(--deep);padding:8px 10px;border-radius:8px;max-height:220px;overflow:auto}
  .proposal p + p {margin-top:8px;padding-top:8px;border-top:1px solid var(--line)}
  .proposal time {display:block;color:var(--mint)}
  #open-local {width:100%;margin-top:14px;gap:7px;font-size:14px}
  #author-tools {margin-top:14px;border-top:1px solid var(--line);padding-top:12px}
  #author-tools .actions {margin-top:0;display:grid;grid-template-columns:1.12fr 1fr;gap:7px}
  #author-tools button {font-size:14px;padding-inline:6px;gap:5px;line-height:1.25}
  #author-tools .icon {width:16px;height:16px}
  #author-help {color:var(--muted);font-size:12px;margin-top:6px}
  #author-form .edit-box {margin-inline:0}
  #author-form textarea {scroll-margin-bottom:54px}
  #author-form .proposal {max-height:144px}
  #author-form .proposal span {white-space:pre-wrap}
  #panel[data-tab=draft] #author-tools {border:0;padding-top:0;margin-top:10px}
  #panel[data-manual=true][data-draft=true] #author-help,
  #panel[data-draft=false] #cue-help {display:none}
  #results:has(#summary[hidden]) {padding-top:8px}
  #summary[hidden] + .actions {margin-top:0}
  #panel[data-manual=true] #results .actions {display:grid;grid-template-columns:1.12fr 1fr;gap:7px;margin-top:0}
  #panel[data-manual=true] #results button {padding-inline:4px}
  #panel[data-manual=true][data-tab=draft] #draft-access,
  #panel[data-video=false] :is(#capture-tools,#limits,#intro),
  #panel[data-manual=true] :is(#capture-tools,#limits,#intro) {display:none}
  #panel[data-manual=true] #empty-draft small {display:none}
  #panel[data-manual=true][data-tab=capture] #author-tools {display:none}
  #panel[data-local=true] {width:100%;max-height:var(--available);height:var(--available);container-type:size}
  #panel[data-local=true] :is(#move-panel,#close,#open-local,.brandmark,#subtitle) {display:none}
  #panel[data-local=true] header {padding-block:8px 5px}
  #panel[data-local=true] h2 {font-size:17px;letter-spacing:-.02em}
  @container (max-height:405px){
    #panel[data-local=true] :is(#player,#caption-tools,#storage-area) {position:static;box-shadow:none}
    #panel[data-local=true] #body {scroll-padding-top:12px}
  }
  @media(max-width:380px){#author-tools .icon {display:none}}
  #cue-help {font-size:12px}
  .page-nav {display:flex;align-items:center;gap:5px;justify-content:space-between;padding:8px 10px;
    background:var(--deep);color:var(--muted);font-size:12px;font-variant-numeric:tabular-nums}
  .page-nav button {min-height:32px;padding:5px 8px;color:var(--mint)}
  #remove-draft summary {font-weight:510}
  #clear {margin-top:9px;color:#ffc5b1;background:transparent;border-color:#94604d}
  #clear:enabled:hover,#clear[data-confirm=yes] {background:#4e302c;border-color:#ffc5b1}
  @media (max-width:390px), (max-height:560px) {
    #panel {--pad:12px;border-radius:14px}
    header {padding-block:10px 8px}
    .brand {gap:7px}
    .brandmark {width:30px;height:30px}
    h2 {font-size:19px}
    #key-tools {gap:3px}
    #settings {padding:6px}
    #player {padding-block:11px}
    #tabs button {min-height:36px}
    .time {font-size:24px}
    #total {font-size:16px}
    #capture-view,#review,#results,#empty-draft {padding-top:11px}
    #intro {margin-bottom:9px}
  }
  @media (max-width:370px) {
    #capture-tools .settings {flex-basis:100%}
    #results .actions {display:grid;grid-template-columns:1.2fr 1fr;gap:6px}
    #results .actions button {padding:7px 3px;font-size:13px}
    #replay .icon {display:none}
    #summary {font-size:13px}
    #jump {min-height:34px}
  }
  @media (max-width:355px) {
    .brandmark,#tabs .icon {display:none}
    #tabs {gap:6px}
    #tabs button {gap:4px;font-size:13px}
    #caption-tools {gap:3px}
    #caption-tools button {padding-inline:6px}
  }
  @media (max-height:320px) {
    #panel {display:block;overflow:auto;overscroll-behavior:contain}
    #body {overflow:visible}
  }
  @media (forced-colors:active) {
    #tabs [aria-selected=true] {border-bottom:3px solid Highlight}
    .play-range::before {forced-color-adjust:none;--mint:ButtonText}
    #rail {outline:1px solid CanvasText}
    #pending-range {forced-color-adjust:none;background:repeating-linear-gradient(120deg,CanvasText 0 3px,Canvas 3px 6px)}
    #segments span {forced-color-adjust:none;background:Highlight}
    #playhead {forced-color-adjust:none;background:CanvasText;outline:1px solid Canvas}
  }
</style>
<div id="panel" role="region" aria-label="SignSide caption controls" lang="en" contenteditable="false">
  <header>
    <div class="brand">
      <svg class="brandmark" viewBox="0 0 40 40" aria-hidden="true">
        <rect width="40" height="40" rx="11" fill="#a3eddc"/>
        <path d="M10 11h20v15H19l-6 4v-4h-3z" fill="#102228"/>
        <path d="M14 16h12m-12 5h9" stroke="#a3eddc" stroke-width="2.5" stroke-linecap="round"/>
      </svg>
      <div><h2 id="panel-title">SignSide</h2><span class="subtitle" id="subtitle">ASL → English</span></div>
    </div>
    <div id="key-tools">
      <div id="key-row">
        <span class="sr" id="key-status" role="status">Checking API key…</span>
        <button id="settings" aria-describedby="key-status">API key</button>
      </div>
      <button id="move-panel" type="button" aria-label="Move panel left" title="Move panel left">${icon("M3 4v16m10-14-6 6 6 6M7 12h14")}</button>
      <button id="close" type="button" aria-label="Close SignSide" title="Close SignSide">${icon("M6 6l12 12M6 18 18 6")}</button>
    </div>
  </header>
  <div id="tabs" role="tablist" aria-label="Caption workflow">
    <button id="tab-capture" role="tab" aria-selected="true" aria-controls="capture-panel">
      ${captureIcon}<span id="capture-title">Capture</span>
    </button>
    <button id="tab-draft" role="tab" aria-selected="false" aria-controls="draft-panel" tabindex="-1">
      ${captionIcon}Subtitles<span id="count" hidden></span>
    </button>
  </div>

  <div id="body">
    <section id="player" aria-label="Source video">
      <div id="clock">
        <div class="time"><span class="sr">Elapsed time</span><span id="elapsed">–:––</span><span id="total" hidden></span></div>
        <span id="playback-state">Looking for video</span>
      </div>
      <div id="timeline" hidden>
        <div id="rail">
          <div id="segments" role="img" aria-label="No draft segments yet"></div>
          <div id="pending-range" aria-hidden="true" hidden></div>
        </div>
        <div id="playhead" aria-hidden="true"></div>
        <div id="seek-target" aria-hidden="true" hidden></div>
        <input id="seek" type="range" min="0" max="1" step="any" disabled
          aria-label="Seek video" aria-describedby="seek-help segments clip-state">
      </div>
      <p class="sr" id="seek-help"></p>
      <div id="legend">
        <p id="progress-label" title="Time in clips with drafts. Check individual caption timings before publishing." aria-describedby="range-help"></p>
        <span id="clip-state" hidden></span>
        <span id="seek-hint" hidden></span>
      </div>
      <p class="sr" id="range-help">Drafted video segments can include time without a caption. Review wording and timing before publishing.</p>
      <div class="gap">
        <button id="find-video" aria-describedby="gap-note" hidden>Find video</button>
        <button id="jump" aria-describedby="gap-note" hidden>${icon("M5 5l10 7-10 7ZM19 5v14")}Jump to next gap</button>
        <p id="gap-note"></p>
      </div>
    </section>
    <div id="work">
      <p id="reload-note" role="status" hidden>SignSide needs a reload for local video, writing and SRT import. Export any edits first. Open chrome://extensions, click <strong>Reload</strong> for SignSide and refresh this tab.</p>
      <p id="status" role="status" aria-atomic="true"></p>
      <div id="storage-area">
        <p id="storage-status" role="status" aria-atomic="true"></p>
        <button id="retry-save" hidden>Retry local save</button>
        <button id="export-unsaved" class="primary" aria-describedby="storage-status" hidden>Export unsaved SRT</button>
      </div>
      <div id="draft-access" hidden>
        <p id="access-note"></p>
        <button id="switch-draft" aria-describedby="access-note"></button>
      </div>
      <div id="capture-panel" role="tabpanel" aria-labelledby="tab-capture">
        <section id="translation" aria-label="Translation progress" hidden>
          <div class="job-meta"><strong id="job-model">Sign-Speak IRIS 5</strong><span id="job-source"></span></div>
          <div class="job-status">
            <span class="spinner" aria-hidden="true"></span>
            <p id="job-phase" role="status" aria-live="polite" aria-atomic="true"></p>
            <span id="job-elapsed" role="timer" aria-label="Elapsed time" aria-live="off"></span>
          </div>
          <p id="job-notice">Closing this panel won’t cancel a submitted request. Credits may apply.</p>
        </section>
        <div id="capture-view">
          <p id="intro"></p>
          <div id="capture-tools">
            <div class="settings">
              <label>Segment length<select id="duration" aria-describedby="limits"><option value="5">5 seconds</option><option value="10" selected>10 seconds</option><option value="15">15 seconds</option><option value="30">30 seconds</option><option value="60">60 seconds</option><option value="custom">Custom</option></select></label>
              <div id="custom-row" hidden>
                <label>Seconds<input id="custom-duration" type="number" min="2" max="120" step="1" value="20" aria-describedby="limits"></label>
              </div>
            </div>
            <button class="primary" id="capture" aria-describedby="gap-note limits">${captureIcon}Capture segment</button>
            <button id="cancel" hidden>Cancel capture</button>
          </div>
          <div class="note" id="limits">${lockIcon}<span id="limits-text"></span></div>
          <button type="button" id="open-local">${icon("M3 6h7l2 3h9v11H3zM8 14h8M12 11v6")}Open local video</button>
        </div>
        <section id="review" hidden aria-labelledby="preview-title">
          <div id="clip-heading">
            <h3 id="preview-title" tabindex="-1" aria-describedby="clip-info clip-model">${lockIcon}Private preview</h3>
            <span id="clip-info"></span>
          </div>
          <video id="preview" controls muted playsinline aria-label="Temporary captured clip preview"></video>
          <p id="replace-note" hidden>Retranslating this clip keeps your original captions until you approve the new ones.</p>
          <p id="send-notice">Sign-Speak will use <span id="clip-model"></span> for this video-only clip. Only send it with permission. <strong>Sending may use credits.</strong> Provider retention terms apply.</p>
          <div class="actions">
            <button class="primary" id="send" aria-describedby="send-notice clip-info" disabled>Send clip to Sign-Speak</button>
            <button id="discard">Discard</button>
          </div>
        </section>
      </div>

      <section id="author-tools" aria-label="Your own captions" hidden>
        <div class="actions">
          <button type="button" id="write-caption" aria-describedby="author-help">Write captions</button>
          <button type="button" id="import-srt" aria-describedby="author-help">${icon("M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4")}Import SRT</button>
        </div>
        <input id="srt-file" type="file" accept=".srt,application/x-subrip" hidden>
        <p id="author-help"></p>
      </section>
      <div id="draft-panel" role="tabpanel" aria-labelledby="tab-draft" hidden>
        <div id="author-form"></div>
        <section id="missed-clip" hidden>
          <div id="missed-offer">
            <h3 id="missed-time"></h3>
            <p class="muted">Write a caption for this clip without uploading it again. You can add more lines afterward.</p>
            <div class="actions">
              <button class="primary" id="write-missing" aria-describedby="missed-time">Write caption</button>
              <button id="dismiss-missing">Dismiss</button>
            </div>
          </div>
          <div id="manual-form"></div>
        </section>
        <section id="empty-draft">
          <h3>No subtitles yet</h3>
          <p id="empty-help">Write captions, import an SRT or start with a short segment in Capture.</p>
          <div id="restore-row"><button id="restore">Restore saved captions</button></div>
          <small>You can open a saved draft without an API key.</small>
        </section>
        <div id="results" hidden>
          <p id="summary"></p>
          <div class="actions">
            <button id="replay">${icon("M6 4l13 8-13 8Z")}Replay captions</button>
            <button class="primary" id="export">Export SRT</button>
          </div>
          <details id="appearance">
            <summary>Caption display</summary>
            <div class="settings" id="display-settings">
              <label>Caption position<select id="caption-position"><option value="bottom" selected>Bottom</option><option value="top">Top</option></select></label>
              <label>Caption display<select id="caption-display"><option value="auto" selected>Auto</option><option value="native">Native</option><option value="overlay">Overlay</option></select></label>
            </div>
          </details>
        </div>
        <div id="cue-list" hidden>
          <p class="muted" id="cue-help">Pause typing to save. Ctrl or ⌘ + Enter to replay.</p>
          <div id="caption-tools" role="group" aria-label="Caption editing">
            <button id="find-caption" title="Find the current or closest caption without moving the video">
              ${icon("M12 2v4m0 12v4M2 12h4m12 0h4M4 12a8 8 0 1 1 16 0 8 8 0 1 1-16 0Zm6 0a2 2 0 1 1 4 0 2 2 0 1 1-4 0Z")}Find caption
            </button>
            <button id="undo" disabled>${icon("M9 5 3 11l6 6M3 11h11a6 6 0 0 1 6 6v2")}Undo</button>
            <button id="redo" disabled>${icon("m15 5 6 6-6 6m6-6H10a6 6 0 0 0-6 6v2")}Redo</button>
          </div>
          <div id="editors"></div>
          <details id="remove-draft">
            <summary>Remove draft</summary>
            <p class="muted" id="clear-notice">This clears the open draft. Export an SRT first to keep a copy.</p>
            <button id="clear" aria-describedby="clear-notice">Clear captions</button>
          </details>
        </div>
      </div>
    </div>
  </div>
</div>`;

  const tabs = ["capture", "draft"];
  let selected = "capture", previousFocus, clearLabel;
  let state = {};
  const previewing = () => state.prepared || state.sending;
  const tab = name => q("tab-" + name);
  const focus = id => q(id).focus?.({preventScroll:true});
  const focusInPanel = () => root.activeElement || document.activeElement === document.body;

  // A confirmation belongs to the open disclosure, never to a later visit.
  q("clear").addEventListener?.("click", () => {
    if (q("clear").dataset.confirm !== "yes") clearLabel = q("clear").textContent;
  });
  function cancelDelete() {
    q("remove-draft").open = false;
    if (q("status").dataset.tone === "confirm-delete") {
      q("status").textContent = "";
      q("status").dataset.tone = "";
    }
    if (clearLabel && q("clear").dataset.confirm === "yes") {
      q("clear").dataset.confirm = "";
      q("clear").textContent = clearLabel;
    }
  }
  q("remove-draft").addEventListener?.("toggle", () => {
    if (!q("remove-draft").open) cancelDelete();
  });

  function updateTabs() {
    q("panel").dataset.tab=selected;
    for (const name of tabs) {
      const current = name === selected;
      tab(name).setAttribute?.("aria-selected", String(current));
      tab(name).tabIndex = current ? 0 : -1;
      q(name + "-panel").hidden = !current;
    }
  }

  // Navigation never simulates a click on Capture, Send, or a draft control.
  function show(stage) {
    if(state.editing&&stage==="draft"){
      const heading=root.querySelector?.(".edit-box h4");
      heading?.focus({preventScroll:true});
      heading?.scrollIntoView({block:"center"});
      return;
    }
    selected = stage === "draft" ? "draft" : "capture";
    if (selected !== "draft") cancelDelete();
    updateTabs();
    q("body").scrollTop = 0;
    // A slow restore or request can finish after focus moved back to the page.
    if (focusInPanel()) {
      focus(stage === "preview" ? "preview-title" : "tab-" + selected);
    }
  }

  function sync(next) {
    const previous = state;
    state = next;
    const {recording, sending, prepared, hasDraft, count, keyConfigured, editing, forcedOffline} = state;
    const offline=keyConfigured===false;
    const panel = q("panel");
    panel.dataset.draft = String(hasDraft);
    panel.dataset.editing = String(!!editing);
    panel.dataset.timing = String(!!state.timing);
    panel.dataset.local=String(!!state.local);
    panel.dataset.video=String(state.hasVideo!==false);
    panel.dataset.manual=String(!!state.manual);
    panel.dataset.key = keyConfigured ? "ready" : offline ? "offline" : "unset";
    q("subtitle").textContent=state.importing?"Import SRT":state.manual?"My captions":forcedOffline?"Offline · Testing":
      (hasDraft&&state.draftOffline===false||state.missed)&&!keyConfigured?"Translation draft":
      offline||state.draftOffline?"Offline · Samples":"ASL → English";
    q("panel-title").textContent=state.local?q("subtitle").textContent:"SignSide";
    q("settings").title = "Recognition model and API key · " + q("key-status").textContent;
    q("close").title = sending ? "Close panel and keep waiting for translation" : prepared ? "Close and discard private preview" : "Close SignSide";
    q("close").setAttribute?.("aria-label", q("close").title);
    q("count").hidden = !hasDraft;
    q("count").textContent = String(count);
    tab("draft").setAttribute?.("aria-label", hasDraft ?
      "Subtitles, " + count + (count === 1 ? " draft caption" : " draft captions") : "Subtitles");
    q("empty-draft").hidden = hasDraft || !!state.missed || !!editing;
    q("empty-help").textContent=state.manual?"Pause on the first sign and choose Write caption, or import a subtitle file.":
      "Write captions, import an SRT or start with a short segment in Capture.";
    q("restore-row").hidden=!!state.manual;
    q("range-help").textContent=state.manual?"Green marks show where your captions appear in the video.":
      "Drafted video segments can include time without a caption. Review wording and timing before publishing.";
    q("reload-note").hidden=!state.needsReload;
    q("open-local").hidden=!!state.local||!!recording||!!state.needsReload;
    q("open-local").className=state.hasVideo===false?"primary":"";
    q("author-tools").hidden=!state.canAuthor||!!recording||!!previewing()||!!state.missed||!!editing;
    q("write-caption").disabled=q("import-srt").disabled=!state.canAuthor||!!state.busy||!!editing||!!previewing();
    q("write-caption").textContent=state.manual?(hasDraft?"+ Add caption":"Write caption"):
      state.hasManual?"Open my captions":"Write captions";
    q("author-help").textContent=state.manual?"Edit, replay and export on this device.":
      state.hasManual?"Your own captions stay separate from recorded clips.":
      hasDraft?"Write or import in a separate draft. These captions stay intact.":"Create a separate draft without a key or upload.";
    q("write-caption").className=state.manual?"primary":"";
    q("missed-clip").hidden = !state.missed;
    q("missed-offer").hidden = !!state.writing;
    q("write-missing").disabled = q("dismiss-missing").disabled =
      !!(state.busy || editing || previewing() || !state.missed);
    q("intro").hidden = hasDraft || recording || keyConfigured===null;
    q("intro").textContent = forcedOffline
      ? "Offline testing is forced. Captures use sample captions even when a key is saved."
      : offline
      ? "Try a short capture with sample captions. Edit the text and timing, replay, then export an SRT. Add a key for ASL translation."
      : "Move the video to the first sign. Capture a short clip, then check the private preview before sending.";
    q("limits-text").textContent=offline ? "Offline · No upload or translation. Video only, up to 120 s or 20 MB." :
      "Video only, up to 120 s or 20 MB. Longer clips may use more credits.";
    q("capture-title").textContent = sending ? "Translation" : prepared ? "Preview" : "Capture";
    q("capture-view").hidden = !!previewing();
    q("player").hidden = false;
    tab("draft").disabled = !!(recording || previewing());
    tab("capture").disabled=!!editing;
    if (tab("draft").disabled) selected = "capture";
    if (!hasDraft) cancelDelete();
    updateTabs();
    if (recording && !previous.recording && !q("cancel").hidden && focusInPanel()) {
      focus("cancel");
      q("cancel").scrollIntoView?.({block:"nearest"});
    }
    if (previous.recording && !recording && !previewing() && focusInPanel()) {
      focus("tab-" + selected);
    }
    if (sending && !previous.sending) {
      q("body").scrollTop = 0;
      focus("tab-capture");
    }
  }

  for (const name of tabs) {
    tab(name).onclick = () => show(name);
    tab(name).addEventListener?.("keydown", event => {
      if (event.altKey || event.metaKey || event.ctrlKey) return;
      const other = name === "draft" ? "capture" : "draft";
      const target = {ArrowLeft:other, ArrowRight:other, Home:"capture", End:"draft"}[event.key];
      if (!target) return;
      event.preventDefault();
      event.stopPropagation();
      if (!tab(target).disabled) show(target);
    });
  }
  // A page sees the shadow host as the target of a key event. Players such
  // as TikTok check its editable attribute before consuming shortcuts like C
  // in the capture phase, before a textarea can receive them. Mark only our
  // host while typing. The panel itself stays non-editable.
  function clearTypingHint(){root.host?.removeAttribute("contenteditable");}
  root.addEventListener?.("focusin",({target})=>{
    if(target.tagName==="TEXTAREA"||(target.tagName==="INPUT"&&target.type!=="range"))
      root.host?.setAttribute("contenteditable","true");
    else clearTypingHint();
  });
  root.addEventListener?.("focusout",clearTypingHint);
  // Some players toggle playback on Space release. Contain the whole key
  // sequence inside the panel, leaving native editing and Tab defaults intact.
  for(const type of ["keydown","keypress","keyup"])
    root.addEventListener?.(type,event=>event.stopPropagation());
  root.addEventListener?.("keydown", event => {
    if (event.key !== "Escape" || event.defaultPrevented || event.isComposing ||
        /^(SELECT|INPUT|TEXTAREA|VIDEO)$/.test(event.target.tagName)) return;
    if (q("remove-draft").open) cancelDelete();
    else if (!state.local && !state.recording && !previewing() && !state.editing) q("close").click();
  });

  function open() {
    previousFocus = document.activeElement;
    if(state.editing)show("draft");
    else focus("tab-" + selected);
  }
  function close() {
    clearTypingHint();
    cancelDelete();
    if (root.activeElement && previousFocus?.isConnected) previousFocus.focus?.({preventScroll:true});
    previousFocus = null;
  }
  return {sync, show, open, close};
};
