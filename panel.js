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
  .muted,small,.note,#hint {font-size:13px;color:var(--muted)}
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
  #key-tools {gap:6px;margin-left:auto}
  #settings,#close {font-size:12px;min-height:33px;padding:6px 9px}
  #close {width:33px;padding:4px;color:var(--muted)}
  #close,#settings:not(.primary) {background:transparent;border-color:transparent}
  #close:hover,#settings:not(.primary):hover {background:var(--raised);border-color:#456269;color:var(--white)}
  #panel[data-key="ready"] #settings::before {content:"";width:7px;height:7px;background:var(--mint);border-radius:50%}
  #tabs {display:grid;grid-template-columns:1fr 1fr;border-bottom:1px solid var(--line);padding-inline:var(--pad);gap:12px}
  #tabs button {position:relative;min-height:41px;padding:4px 2px 9px;background:none;
    border:0;color:var(--muted);font-size:14px;border-radius:0}
  #tabs button:hover:enabled {color:var(--white)}
  #tabs [aria-selected=true] {color:var(--mint)}
  #tabs [aria-selected=true]::after {content:"";position:absolute;bottom:-1px;inset-inline:0;background:currentColor;height:3px;border-radius:3px 3px 0 0}
  #tabs button:focus-visible {outline-offset:-2px}
  #count {min-width:20px;padding:2px 6px;background:#29434a;border-radius:6px;font-size:12px;line-height:1.25}
  #tab-draft[aria-selected=true] #count {background:#20463f;color:var(--mint)}

  /* The track shows source time. The input's full height is a hit target. */
  #player {--draft-green:#58e498;--clip-orange:#ffad54;background:var(--deep);
    border-bottom:1px solid var(--line);padding:14px var(--pad)}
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
  #gap-note {font-size:12px;color:var(--muted);flex:1 1 126px}
  #jump {min-height:33px;background:transparent;border-color:#456c69;
    color:var(--mint);padding:6px 9px;font-size:13px}
  #jump:enabled:hover {background:#153935;border-color:var(--mint)}

  #work {padding:0 var(--pad) 16px}
  #status,#storage-status {font-size:13px;margin-top:10px}
  #status {color:#d5e5e5}
  #status[data-tone=error],#storage-status.warning {color:var(--amber);border-left:3px solid var(--amber);
    border-radius:2px 7px 7px 2px;background:#302c26;padding:8px 10px}
  #storage-status {color:var(--mint);font-size:12px}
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
  #retry-save {margin-top:8px}
  h3 {font-size:17px;font-weight:680;letter-spacing:-.025em}
  label {display:block;font-size:13px;font-weight:600}
  select,input {display:block;margin-top:5px;width:100%;font-weight:480;font-size:14px}
  #capture-view,#review,#results,#empty-draft {padding-top:15px}
  #intro {font-size:14px;line-height:1.5;margin-bottom:14px}
  #debug-row {padding:9px 11px;border:1px dashed #8e7656;color:var(--amber);border-radius:9px;margin-bottom:12px}
  #mode {color:var(--white)}
  .settings {display:grid;grid-template-columns:repeat(auto-fit,minmax(min(114px,100%),1fr));gap:10px}
  #capture-tools {display:flex;flex-wrap:wrap;align-items:end;gap:9px}
  #capture-tools .settings {flex:1 1 127px}
  #capture-tools:has(#custom-row:not([hidden])) .settings {flex-basis:100%}
  #capture,#cancel {flex:1 1 155px;min-height:40px}
  #capture-tools:has(#cancel:not([hidden])) #capture {display:none}
  #cancel {border-color:#eead94;color:#ffceba;background:#352b29}
  .note {align-items:flex-start;gap:7px;margin-top:12px}
  .note .icon {width:16px;height:16px;margin-top:1px;color:var(--mint)}
  #hint {font-size:12px;margin-top:12px;color:var(--muted)}
  #clip-heading {justify-content:space-between;gap:5px}
  #clip-heading h3 {display:flex;gap:7px;align-items:center}
  #clip-heading .icon {color:var(--mint)}
  #clip-info {font-size:13px;font-variant-numeric:tabular-nums;color:var(--muted)}
  #preview {display:block;width:100%;max-height:min(220px,34dvh);border-radius:10px;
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
  #restore {width:100%}
  #summary {font-weight:630;margin-bottom:10px}
  #replay {flex:auto}
  details {border-top:1px solid var(--line)}
  #appearance {margin-top:14px}
  summary {color:var(--muted);font-size:13px;font-weight:600;padding:10px 4px}
  details[open] summary {color:var(--white)}
  details[open] .settings {margin:0 0 12px}
  #cue-list {padding-top:12px;border-top:1px solid var(--line)}
  #editors {counter-reset:cue}
  .cue-editor {display:grid;align-items:center;grid-template-columns:1fr auto;gap:5px 8px;
    padding:10px 0 13px;counter-increment:cue}
  .cue-editor + .cue-editor {border-top:1px solid var(--line)}
  .cue-editor label {display:flex;align-items:center;gap:7px;font-size:12px;color:#c8dcdc;
    font-variant-numeric:tabular-nums;font-weight:510;letter-spacing:-.01em}
  .cue-editor label::before {content:counter(cue);font-size:12px;color:var(--mint);font-weight:700}
  .cue-editor textarea {width:100%;grid-column:1/-1;resize:vertical;min-height:58px;
    background:var(--deep);border-color:#4e6e75;line-height:1.45}
  .cue-editor button {grid-row:1;grid-column:2;min-height:31px;padding:5px 4px;
    font-size:12px;color:var(--mint);background:transparent;border-color:transparent}
  .cue-editor button:enabled:hover {background:var(--raised)}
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
    .cue-editor {display:flex;flex-direction:column;align-items:stretch}
    .cue-editor button {align-self:flex-start}
  }
  @media (max-height:320px) {
    #panel {display:block;overflow:auto;overscroll-behavior:contain}
    #body {overflow:visible}
  }
  @media (forced-colors:active) {
    #tabs [aria-selected=true] {border-bottom:3px solid Highlight}
    #rail {outline:1px solid CanvasText}
    #pending-range {forced-color-adjust:none;background:repeating-linear-gradient(120deg,CanvasText 0 3px,Canvas 3px 6px)}
    #segments span {forced-color-adjust:none;background:Highlight}
    #playhead {forced-color-adjust:none;background:CanvasText;outline:1px solid Canvas}
  }
</style>
<div id="panel" role="region" aria-label="SignSide caption controls" lang="en">
  <header>
    <div class="brand">
      <svg class="brandmark" viewBox="0 0 40 40" aria-hidden="true">
        <rect width="40" height="40" rx="11" fill="#a3eddc"/>
        <path d="M10 11h20v15H19l-6 4v-4h-3z" fill="#102228"/>
        <path d="M14 16h12m-12 5h9" stroke="#a3eddc" stroke-width="2.5" stroke-linecap="round"/>
      </svg>
      <div><h2>SignSide</h2><span class="subtitle">ASL → English</span></div>
    </div>
    <div id="key-tools">
      <div id="key-row">
        <span class="sr" id="key-status" role="status">Checking API key…</span>
        <button id="settings" aria-describedby="key-status">API key</button>
      </div>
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
      <p id="status" role="status" aria-atomic="true"></p>
      <p id="storage-status" role="status" aria-atomic="true"></p>
      <button id="retry-save" hidden>Retry local save</button>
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
          <div id="debug-row" hidden>
            <label>Debug mode<select id="mode"><option value="live" selected>Sign-Speak IRIS 5</option><option value="demo">Offline demo (sample)</option></select></label>
          </div>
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
          <div class="note" id="limits">${lockIcon}<span>Video only, up to 120 s or 20 MB. Longer clips may use more credits.</span></div>
        </div>
        <section id="review" hidden aria-labelledby="preview-title">
          <div id="clip-heading">
            <h3 id="preview-title" tabindex="-1" aria-describedby="clip-info clip-model">${lockIcon}Private preview</h3>
            <span id="clip-info"></span>
          </div>
          <video id="preview" controls muted playsinline aria-label="Temporary captured clip preview"></video>
          <p id="send-notice">Sign-Speak will use <span id="clip-model"></span> for this video-only clip. Only send it with permission. <strong>Sending may use credits.</strong> Provider retention terms apply.</p>
          <div class="actions">
            <button class="primary" id="send" aria-describedby="send-notice clip-info" disabled>Send clip to Sign-Speak</button>
            <button id="discard">Discard</button>
          </div>
        </section>
      </div>

      <div id="draft-panel" role="tabpanel" aria-labelledby="tab-draft" hidden>
        <section id="empty-draft">
          <h3>No subtitles yet</h3>
          <p>Start with a short segment in Capture. You can edit the wording here, replay each caption and export an SRT.</p>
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
          <p class="muted">Leave a text box to save. Check wording and timing against the signing. SRT uses the original timestamps.</p>
          <div id="editors"></div>
          <details id="remove-draft">
            <summary>Remove draft</summary>
            <p class="muted" id="clear-notice">This removes all draft captions for this video. Export an SRT first to keep a copy.</p>
            <button id="clear" aria-describedby="clear-notice">Clear captions</button>
          </details>
        </div>
      </div>
      <p id="hint"></p>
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
    for (const name of tabs) {
      const current = name === selected;
      tab(name).setAttribute?.("aria-selected", String(current));
      tab(name).tabIndex = current ? 0 : -1;
      q(name + "-panel").hidden = !current;
    }
    q("hint").hidden = !state.debug;
  }

  // Navigation never simulates a click on Capture, Send, or a draft control.
  function show(stage) {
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
    const {recording, sending, prepared, hasDraft, count, keyConfigured, debug} = state;
    const panel = q("panel");
    panel.dataset.draft = String(hasDraft);
    panel.dataset.key = keyConfigured ? "ready" : "unset";
    q("settings").title = "Recognition model and API key · " + q("key-status").textContent;
    q("close").title = sending ? "Close panel and keep waiting for translation" : prepared ? "Close and discard private preview" : "Close SignSide";
    q("close").setAttribute?.("aria-label", q("close").title);
    q("count").hidden = !hasDraft;
    q("count").textContent = String(count);
    tab("draft").setAttribute?.("aria-label", hasDraft ?
      "Subtitles, " + count + (count === 1 ? " draft caption" : " draft captions") : "Subtitles");
    q("empty-draft").hidden = hasDraft;
    const needsKey = !debug && keyConfigured === false;
    q("intro").hidden = (hasDraft && !needsKey) || recording || (debug && q("mode").value === "demo");
    q("intro").textContent = needsKey
      ? "Set your API key to capture a clip and preview it privately before sending. You can review saved drafts without a key."
      : "Move the video to the first sign. Capture a short clip, then check the private preview before sending.";
    q("capture-title").textContent = sending ? "Translation" : prepared ? "Preview" : "Capture";
    q("capture-view").hidden = !!previewing();
    q("player").hidden = false;
    tab("draft").disabled = !!(recording || previewing());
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
  root.addEventListener?.("keydown", event => {
    // Keep ordinary player shortcuts from interfering with editing and Tab.
    if (!event.metaKey && !event.ctrlKey && !event.altKey) event.stopPropagation();
    if (event.key !== "Escape" || event.defaultPrevented || event.isComposing ||
        /^(SELECT|INPUT|TEXTAREA|VIDEO)$/.test(event.target.tagName)) return;
    if (q("remove-draft").open) cancelDelete();
    else if (!state.recording && !previewing()) q("close").click();
  });

  function open() {
    previousFocus = document.activeElement;
    focus("tab-" + selected);
  }
  function close() {
    cancelDelete();
    if (root.activeElement && previousFocus?.isConnected) previousFocus.focus?.({preventScroll:true});
    previousFocus = null;
  }
  return {sync, show, open, close};
};
