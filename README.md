# SignSide 0.2.3

A viewer-side Chrome extension prototype for **draft English subtitles on authorized American Sign Language videos**. Click once to open its controls. Choose a short segment from the current video clock, privately preview the resulting video-only clip, then explicitly approve transfer to Sign-Speak. Replay the original video with a browser-native caption track. No YouTube integration, extraction tools, Google account, or background recording.

## Install and try without a key
1. Unzip this project. In desktop Chrome, go to `chrome://extensions`, enable Developer mode, choose **Load unpacked**, and select the directory containing `manifest.json`.
2. For reproducible local test videos, first run `python3 demo/make-test-video.py` (requires FFmpeg). Serve the project with `python3 -m http.server 8123 --bind 127.0.0.1`. Open `http://127.0.0.1:8123/demo/player-a.html` and `/demo/player-b.html`; either page uses the same synthetic, silent video. No signer video is bundled.
3. Click the SignSide toolbar icon on either tab. Choose **Offline demo**, **Capture segment**, then **Replay on player**. The three clearly labeled demo cues are sample text, **not real ASL translation**. Pause or seek in the original player and confirm the captions follow the player clock. Close the panel or clear captions to remove the track.
4. To try a real clip, use footage you have permission to process. From the same local demo directory, serve an authorized MP4 named `authorized.mp4` and open Player B with `?authorized`, or serve it on another compatible site. Do not use unrelated people’s footage without authorization.

## Live IRIS 5
- Use **API key** to enter your own capped Sign-Speak **publishable** key (starts with `s8k_pk_`) in the extension options. Do not enter a secret or admin key. See [key types](https://docs.sign-speak.com/authentication.md). By default **Remember key on this device** is checked. Save settings stores the capped publishable key locally in this Chrome profile (not synced or encrypted by SignSide), restricted to trusted extension contexts. Uncheck and save to move the existing key to session storage instead. The preference persists even after **Forget key**, which removes the key from both areas. The key is never sent to the web page or bundled in this project. Don’t share the key with anyone.
- Choose **Sign-Speak IRIS 5** and capture a 6–15 second segment. Keep the tab visible and the player at 1×. The extension pauses to show the temporary, video-only clip. Check what was captured and review the permission notice, then explicitly click **Send clip to Sign-Speak** if authorized. This can consume your API quota.
- Use the **Caption position** selector to move the native caption box between the bottom (default) and top of the video. The narrower box allows native wrapping without changing text, cue timing, or issuing a new translation. The extension sends directly to the fixed Sign-Speak endpoint with an explicit video-only clip and adds only timed cues from a completed job that fall in the recorded span. **Export SRT** saves draft English text and timing, relative to the original video's clock. A fluent ASL reviewer should check wording and timing before publishing.
- This version targets the documented [versioned translation API](https://docs.sign-speak.com/api-reference/sign/translate-a-sign-language-video-to-text.md): one asynchronous job with a small [inline MP4](https://docs.sign-speak.com/guides/inputs.md) using the documented `iris.5.glance` alias. It polls by job ID, adds only timed text, and does not call the Files upload endpoint or download a provider caption file. There is no automatic resubmission. Leaving the source stops local use of the clip or result; it does not cancel a job already sent to the provider. A timed-out job can still use quota.
- v0.1.0 is kept as the pre-window offline baseline; this adapter and the source-change guards are new work. The owner reported a successful short live Chrome trial on v0.2.0; the persistence and streamlined send changes in v0.2.1–0.2.2 are mock-tested only. The included automated tests use fixtures, not real ASL output.

## Tested player compatibility

The following player types have been tested successfully by the project owner in desktop Chrome on macOS (December 25, 2026). These are specific successful trials, not blanket guarantees for every video or browser.

| Website / player | Status | Observed behavior |
| --- | --- | --- |
| Local HTML5 video player (localhost) | Confirmed | A short ASL sample was captured, translated by IRIS 5, and displayed as a caption on the original player. |
| [YouTube](https://www.youtube.com) (regular web video player) | Confirmed | A short trial displayed an English caption on the original YouTube player. No YouTube-specific integration or publishing access was required. |

SRT export and timing accuracy need further real-browser validation. Other websites, embedded cross-origin players, DRM/protected streams, live streams, other browsers, and other YouTube video layouts remain unverified. Always use authorized footage, follow each site's terms, and confirm permission to share the captured clip with Sign-Speak before sending. A successful technical test does not establish rights to use all videos from a site.

## What is and isn't captured
We draw only the HTML5 video element to a temporary canvas, not the tab, its audio, its comments, or the rest of the page. The extension does not write clips to disk. Unsent preview clips are discarded on source change, discard, send or close; an in-flight upload may briefly hold bytes in memory. Sign-Speak receives the selected clip only after explicit confirmation; its [customer terms](https://www.sign-speak.com/legal/customer) and your configured retention policy are separate from local behavior. This is not a promise of zero provider retention.

Uses `activeTab`, not permanent website access. Works on eligible top-level HTML5 video where Chrome permits reading frames (typically same-origin or properly CORS-enabled sources). Cross-origin iframes, DRM/protected media, live/indefinite streams, unsupported codecs, seeking during capture, and restrictive pages are out of scope; it will not work on every website or necessarily on YouTube. Live recording requires H.264 MP4 support. No special treatment or protection bypass for any site. Player pauses and audio is muted during local capture; audio setting is restored. Original video is never modified or published. This is a preview/replay workflow, **not real-time interpretation**.

## Development
`node --test` checks request shape, bounded polling, no automatic job resubmission, source-change handling, consent, timing, and SRT with mocked player/transport. No network calls.
    
Desktop Chrome acceptance check (no API key or quota needed for offline capture):
1. On Player A, start a 6-second capture, then navigate the same tab to Player B before it finishes. Verify no partial result appears. Repeat on the same page by changing the video source rather than the page.
2. Capture a segment beginning at 12 seconds in Offline demo, then replay at 2× and seek across cue boundaries. Check that the captions follow the player clock instead of time since capture.
3. Only for an authorized live test: review the selected clip before sending and use the sponsor’s integration sample or footage with permission. Confirm results never attach to a replacement video, and check the captions against the signer and exported SRT. Do not share a key or upload someone else’s YouTube clip. Two tiny HTML player layouts use the same programmatically generated video. Original source is MIT-licensed; no third-party video footage or API credentials included.

Browser references: [Chrome activeTab permission](https://developer.chrome.com/docs/extensions/develop/concepts/activeTab), [Chrome scripting](https://developer.chrome.com/docs/extensions/reference/api/scripting), [HTML canvas media capture specification](https://w3c.github.io/mediacapture-fromelement/). This prototype deliberately captures the authorized video element rather than using broader tabCapture.
