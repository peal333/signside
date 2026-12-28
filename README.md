# SignSide 0.6.6

<img src="icons/signside-128.png" width="68" align="right" alt="SignSide toolbar icon, a dark speech bubble on a mint square">

**Draft English subtitles for American Sign Language (ASL) videos in Chrome.**

A Deaf teacher can share a signed lesson with English readers without a voice-over.
Preview each clip before sending it to Sign-Speak IRIS 5, check the English against the signing, and export your corrections as a timed subtitle file (SRT).

**No key?** Open SignSide on a video and try the whole editing workflow offline with sample captions.

**[Download ZIP](https://github.com/peal333/signside/archive/refs/heads/main.zip)** · [Install](#install-in-chrome) · [Try without a key](#try-without-a-key) · [Edit captions](#fix-a-caption) · [Translate ASL](#translate-an-asl-clip) · [How it works](#how-signside-uses-iris-5) · [Run tests](#run-tests)

![The video is paused on “A flower opens.” The SignSide editor shows the same sample line, its original timestamps and the focused Replay cue button.](screenshots/signside-replay.jpg)

*Edited `[Sample]` captions on [MDN’s CC0 flower clip](https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4). The [live test notes](QA-NOTES.md#v050-release-ui-candidate) document a separate IRIS 5 trial with authorized ASL footage.*

## Install in Chrome

Use **desktop Chrome 121 or newer**. One installation covers offline editing and IRIS 5 translation. There’s no build step.

1. [Download the ZIP from GitHub](https://github.com/peal333/signside/archive/refs/heads/main.zip) and extract it.
   Keep the folder in place while SignSide is installed.
2. Enter `chrome://extensions` in Chrome’s address bar and enable **Developer mode**.
3. Click **Load unpacked** and select the extracted `signside-main` folder that contains `manifest.json`.
4. Open Chrome’s **Extensions** menu (puzzle piece) and pin **SignSide**.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="screenshots/chrome-extensions-dark.png">
  <img src="screenshots/chrome-extensions.png" alt="Chrome Extensions page with Developer mode on at the upper right and Load unpacked at the left.">
</picture>

## Try without a key

SignSide starts in **Offline · Samples** when no API key is saved.
Chrome needs a connection to load the example video. The extension makes no request to Sign-Speak and uses no credits.
The three sample lines let you try the editor. They do not describe or translate the video.

1. Open the [five-second flower MP4](https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4) in a new Chrome tab.
   Pause it and click **SignSide** in the toolbar.
2. Drag the timeline all the way left or focus it and press <kbd>Home</kbd> to reach `0:00`.
   Leave **10 seconds** selected.
3. Click **Capture segment** and keep the tab visible at 1×.
   When the video ends, **Subtitles** opens with three timed captions (cues).
4. Replace the first line with `A flower opens.`
   Press <kbd>Tab</kbd> to save, then <kbd>Enter</kbd> on **Replay cue**.
   The video pauses on your edit. **Replay captions** plays the whole draft.
5. Choose **Export offline SRT** and open `signside-offline.srt` in a text editor.
   The `[Sample]` label stays on every offline edit and export.

Compare the first entry with this example. Times can vary slightly.

    1
    00:00:00,000 --> 00:00:01,685
    [Sample] A flower opens.

<details>
<summary><strong>Check the starting screen</strong>, restore edits or start over</summary>

<p><img src="screenshots/offline.png" width="382" alt="SignSide opens in Offline · Samples with Capture segment ready and Set API key available."></p>

- **Already have a key?** In **Settings**, **Forget key** removes it from this Chrome profile. Keep your own copy if you need it again. You can also install SignSide in a fresh Chrome profile.
- **Reviewing a saved translation?** Select **Use offline captions** to try a separate set of samples. **Review translation** brings the translation back.
- **Check your edit.** Refresh the flower video and reopen SignSide. All three lines should return with your edit.
- **Start over.** Export first, then choose **Remove draft → Delete saved captions → Confirm delete**.

</details>

## Fix a caption

Use the same **Subtitles** controls for offline samples and translations. Each clip keeps its place on the original video timeline.

1. **Adjust the timing.** On the first flower caption, click **Timing**. Change **End** to `0:01.000`.
   Use **Play range** to check your change on the video before choosing **Apply timing**.
   You can also pause on a frame and choose **Use playhead** under Start or End. The ±0.1 s buttons and <kbd>↑</kbd> / <kbd>↓</kbd> make small adjustments.
2. **Fill a missing phrase.** Choose **+ Add caption** for that clip. SignSide fills in the open interval, here `0:01.000` to about `0:01.685`.
   Type `The petals unfold.` and choose **Add caption**. Replay the new line. The draft now has four captions.
3. **Check the result.** Export again. The first line ends when the second begins. Later lines keep their times.
   Edits, replay and export use no API credits.

<p align="center">
  <a href="screenshots/caption-timing.png"><img src="screenshots/caption-timing.png" width="46%" alt="Timing for caption 1 with the new end at one second, tenth-second adjustments and Use playhead buttons."></a>
  <a href="screenshots/caption-add.png"><img src="screenshots/caption-add.png" width="46%" alt="Add caption offers the new gap from 1.000 to 1.685 seconds with The petals unfold ready to add."></a>
</p>

The highlighted caption follows playback. **Find caption** jumps to the current or nearest line without moving the video.
Text saves after a short pause or when you leave the box.
Press <kbd>Ctrl</kbd> + <kbd>Enter</kbd> or <kbd>⌘</kbd> + <kbd>Enter</kbd> to save and replay one line.

<details>
<summary><strong>Split a long caption, remove a line or undo an edit</strong></summary>

- **Read the full caption.** If the words extend past the text box, choose **Expand text**.
  The count beside it excludes the offline label. **Collapse text** restores the previous box height.
- **Split one line into two.** Put the text cursor between phrases, then choose **Split**.
  Check the suggested words and set **Split time** where the next phrase starts.
  **Play range** previews both lines. **Apply split** keeps the start and end of the original caption.
- **Add when there’s no gap.** Seek inside the caption you want to shorten and choose **+ Add caption**.
  **Shorten & add** keeps the original wording and ends that caption at the start of the new line.
- **Remove a line.** Choose **Timing → Remove** and confirm. Each clip needs at least one caption.
- **Undo** and **Redo** cover the last 30 edits in this open draft, including accepted replacements.
  History clears when you reload the page, switch videos or drafts, or delete the draft. Export first if you need an earlier version.

</details>

<details>
<summary><strong>Retry one clip</strong> and compare it with your edits</summary>

Choose **Recapture** for fresh offline samples or **Retranslate** for a new IRIS 5 result.
**Capture again** returns to that clip’s original start and length.
With a key, review the private preview and choose **Send clip to Sign-Speak** only if you want to spend credits on another request.
Compare the proposed captions with your edits. **Use new captions** replaces just that clip. **Keep original** leaves it untouched.
If recording or translation fails, the existing draft stays in place. Undoing a replacement restores your words without a new request. It cannot refund credits.

</details>

<p align="center">
  <a href="screenshots/caption-split.png"><img src="screenshots/caption-split.png" width="46%" alt="Split caption 1 at one second, with A flower opens and The petals unfold in two editable fields."></a>
  <a href="screenshots/compare-captions.png"><img src="screenshots/compare-captions.png" width="46%" alt="A recaptured clip offers three sample captions above the original edit, with Use new captions and Keep original."></a>
</p>

## Translate an ASL clip

Use an authorized ASL recording and Chrome with H.264 MP4 recording support.
Confirm everyone in the clip agrees to share it with Sign-Speak.
No signer footage or real keys are bundled.

<details>
<summary><strong>Use a local MP4</strong></summary>

Use [Node.js](https://nodejs.org/en/download) with npm.
On first use, `npx` may ask to download [http-server](https://github.com/http-party/http-server), which supports the byte ranges Chrome needs for seeking.

1. Put your clip at `demo/authorized.mp4`. Keep private clips out of version control.
2. Open a terminal in `signside-main` and start the server.

   `npx http-server@14.1.1 demo -a 127.0.0.1 -p 8123 -c-1`

3. Open [Player B with your video](http://127.0.0.1:8123/player-b.html?authorized).
   Drafts on this `?authorized` page are temporary.
   **Export before refreshing or leaving.** Stop the server with <kbd>Ctrl</kbd> + <kbd>C</kbd> when finished.

</details>

1. Click **SignSide → Set API key**.
   Enter a [capped publishable key](https://docs.sign-speak.com/authentication) (`s8k_pk_`) from your [Sign-Speak account](https://client.sign-speak.com/).
   Never enter a secret or admin key.
2. Start with **Glance**. For a session-only key, uncheck **Remember key on this device**.
   Click **Save key settings**. Back on the video, **Settings** replaces **Set API key**.
   If sample edits are still open, finish or cancel them and choose **Open translation draft** when prompted.
3. Pause at the start of a complete phrase.
   Choose a length and click **Capture segment**.
   Keep the tab visible at 1× without seeking.
4. Watch the **Private preview** and check the range and model.
   **Not sent** means the clip is local.
   Choose **Discard** to start over or **Send clip to Sign-Speak** to translate.
   Sending may use credits.
5. Follow the translation status. When timed English captions arrive, **Subtitles** opens automatically.
   Check each line against the signing. Edits save when you pause typing or leave the box.
   If the panel covers the signer, use the arrow beside Settings to move it to the other side.
   If captions cover the signer’s hands, choose **Caption display → Caption position → Top**.
6. **Export SRT** saves the captions chronologically in `signside-draft.srt`.
   The video stays unchanged. Have a fluent ASL reviewer check meaning and timing before publishing.

**No usable captions for a new clip?** If the translation finishes without timed lines, choose **Write caption**.
Use **Play range** to review the signing, type the first line and set its times. **Add caption** keeps the original clip bounds so you can fill in more phrases locally.
No additional upload is needed. A pending or failed request may still use credits.

<p align="center">
  <a href="screenshots/settings.png"><img src="screenshots/settings.png" width="56%" alt="Open full-size Settings showing IRIS 5 Glance, a blank key field and Remember key on this device checked."></a>
  <a href="screenshots/private-preview.jpg"><img src="screenshots/private-preview.jpg" width="39%" alt="Open the full-size Private preview of an unsent clip with its source times, model, Send and Discard controls."></a>
</p>

*Settings and a private preview with a test key. The orange stripes mark a local clip awaiting your decision.
This flower clip was discarded without sending it.*

**Why review matters.** In a [two-clip ASL trial on 0.3.1](https://github.com/peal333/signside/commit/b12b825c1ef596b0d609e2856a80a3df77198b95), IRIS 5 returned usable timings but missed the meaning of the second phrase.
The reviewer corrected it and exported both lines together at no extra API cost.

## Caption in any order

On the 30-second test video, capture five seconds at `0:12`, then five at `0:02`.
The green spans show ten seconds of draft coverage.
**Jump to next gap** pauses at `0:00` without recording.
Click **Capture segment** to fill just the missing two seconds.
The next gap starts near `0:07`.

<p align="center">
  <a href="screenshots/gap-before.png"><img src="screenshots/gap-before.png" width="48%" alt="Before filling the gap, two clips cover 10 of 30 seconds. At 0:00, the next draft starts in two seconds."></a>
  <a href="screenshots/gap-after.png"><img src="screenshots/gap-after.png" width="48%" alt="After filling the first two seconds, drafts cover 12 seconds. The next gap starts at 0:07."></a>
</p>

<details>
<summary><strong>Try this timeline</strong> with the silent 30-second test video</summary>

Use [SignSide without a key](#try-without-a-key).
You’ll need [Python 3](https://www.python.org/downloads/), [FFmpeg](https://ffmpeg.org/download.html) with `libx264` and [Node.js](https://nodejs.org/en/download) with npm.
On first use, `npx` may download [http-server](https://github.com/http-party/http-server).

1. In `signside-main`, run `python3 demo/make-test-video.py` in a terminal.
   Start the server from the same folder.

   `npx http-server@14.1.1 demo -a 127.0.0.1 -p 8123 -c-1`

2. Open [Player B](http://127.0.0.1:8123/player-b.html), click **SignSide** and choose **5 seconds**.
3. Focus the **Seek video** timeline.
   Press <kbd>Home</kbd>, <kbd>Page Up</kbd>, then <kbd>Right Arrow</kbd> twice to reach `0:12`.
   Click **Capture segment**.
4. Return to **Capture**.
   Focus the timeline and press <kbd>Home</kbd> followed by <kbd>Right Arrow</kbd> twice to reach `0:02`.
   Capture again. Expect two spans and six cues.
5. Choose **Jump to next gap**, then **Capture segment**.
   Wait for the two-second capture to finish.
   Jump again.
6. In **Subtitles**, edit a line and export.
   Open [Player A](http://127.0.0.1:8123/player-a.html) and click **SignSide**.
   Verify all nine cues, including your edit and the original times.
   Stop the server with <kbd>Ctrl</kbd> + <kbd>C</kbd>.

</details>

<details>
<summary>Keyboard controls, capture limits and playback</summary>

- From **Capture** or **Subtitles**, press <kbd>Tab</kbd> once to focus **Seek video**.
  Use the left or right arrow on the tabs to switch views.
  During recording, focus moves to **Cancel capture**.
- On the timeline, arrows move one second, **Shift + arrow** five and **Page Up / Down** ten.
  **Home / End** jump to the seekable limits.
  **Esc** cancels a drag.
- Select 5, 10, 15, 30 or 60 seconds, or **Custom** for 2–120 whole seconds.
  Clips are limited to 20 MB. Striped orange shows recording, preview or processing.
  Seeking is locked during these steps.
- **Jump to next gap** finds the earliest seekable gap of at least two seconds.
  Seeking or resuming playback clears its limit.
  Overlaps are rejected. Green spans measure captured intervals, including pauses between cues.
- **Timing** accepts seconds, video times such as `1:23.500` and SRT times such as `00:01:23,500`.
  Keep each line inside its clip and clear of neighboring captions. **Esc** cancels an open edit form.
- **Auto** uses an overlay when the player sets the video element’s opacity to zero.
  Try **Native** or **Overlay** manually.
  Fullscreen uses the native track. Position and display choices do not change the SRT.

</details>

## How SignSide uses IRIS 5

The 0.1.0 prototype ran offline.
The [IRIS 5 Hackathon](https://www.sign-speak.com/hackathon) version adds translation for approved clips, a private preview, checks for video changes, a keyboard-accessible timeline, saved corrections and combined SRT export.

1. **Capture locally.** Clicking SignSide grants [temporary access to the tab](https://developer.chrome.com/docs/extensions/develop/concepts/activeTab).
   The [capture code](content.js) draws only video frames to a canvas.
   Audio, comments and the rest of the page stay out of the clip.
2. **Translate on approval.** The [worker](worker.js) sends one video-only MP4 inline to [`POST /v1/sign/translations`](https://docs.sign-speak.com/api-reference/sign/translate-a-sign-language-video-to-text).
   If the `202 Accepted` response reports a pending job, the [API adapter](api.js) polls `GET /v1/sign/translations/{id}` up to 64 times.
   SignSide never resubmits automatically. A late result can’t attach to a different video.
3. **Keep the original clock.** The [timing code](core.js) trims cues to the clip’s boundaries and adds its start time.
   In the [timing test](test/content.test.js), a phrase 1.25 seconds into a clip captured at `0:12` starts at `00:00:13,250`.

<details>
<summary>Model choice, credits and retention</summary>

Select **Recognition model** in **Settings**. [Sign-Speak’s model guide](https://docs.sign-speak.com/#choosing-a-recognition-model) describes **Glimpse** for speed, **Glance** for balance (default), **View** for short utterances and **Gaze** for longer video.
The choice saves locally. Each capture keeps the model it started with.

Closing the panel or changing videos discards an unsent preview.
Once submitted, a job may still run after you close the panel.
Check usage after a timeout before sending again. [Sign-Speak’s terms](https://www.sign-speak.com/legal/customer) and your provider retention settings apply to sent clips.

</details>

<details>
<summary>Saved drafts, keys and deletion</summary>

- **Saved locally.** [Drafts](draft-store.js) store text, timing, ranges, duration and revision under a hashed video ID.
  Clips, full API responses and raw URLs stay out of storage.
  Samples and translations use separate drafts for the same video.
- **Reopen a video.** Regular YouTube watch pages, standalone TikToks, numeric Vimeo pages without an access hash and query-free same-origin media can restore drafts automatically.
  A duration change of 0.5 seconds or more blocks restoration.
- **Recover edits.** You can **Restore saved captions** without a key.
  SignSide has no per-caption character limit. Local saves support up to 1,000 clips and 2,000 captions, subject to the overall draft size and available storage.
  For temporary storage failures, choose **Retry local save**.
  If a save fails, **Export unsaved SRT** downloads the full current draft. Neither action uses credits.
  If another tab saved changes first, export your current edit, then reload the video and reopen SignSide to see the saved version.
- **Storage and deletion.** Chrome restricts drafts and [keys](key-store.js) to trusted extension contexts.
  SignSide doesn’t sync or encrypt them.
  **Forget key** clears the key from local and session storage.
  Deleting captions leaves a revision marker.
  Exported files and provider data are separate.

</details>

## Run tests

Open a terminal in the extracted folder.
Use [Node.js](https://nodejs.org/en/download) (tested with Node 24).
The suite needs no additional packages, API key or network access.

    node --test

The suite simulates players and [IRIS 5 jobs](test/core.test.js).
It covers offline and live draft separation, editing, undo and redo, clip retries, long captions and SRT export.
The [latest QA notes](QA-NOTES.md#offline-capture-and-caption-editing) document 201 passing tests and the Chrome walkthrough.

<details>
<summary>Developer check with a saved key</summary>

To force offline testing, set `const debugOffline=true;` in [core.js](core.js), reload the unpacked extension in `chrome://extensions` and refresh the video tab.
The panel shows **Offline · Testing** and the worker blocks translation even when a key is saved.
Restore `const debugOffline=false;`, reload and refresh to resume normal key detection.

</details>

<details>
<summary>Player compatibility and troubleshooting</summary>

These results apply to specific Chrome layouts on macOS.
A working player doesn’t grant permission to share its content.
SignSide needs a prerecorded, top-level HTML5 video with readable frames.
Live streams, protected media and cross-origin frames are outside its scope.

| Player | Observed behavior |
| --- | --- |
| [Local HTML5](http://127.0.0.1:8123/player-a.html) · [MDN MP4](https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4) | Offline capture, timing edits, adding a line, replay, export and restoring drafts passed. |
| [YouTube](https://www.youtube.com/watch?v=TwwryRXeJ5I) · [TikTok](https://www.tiktok.com/@scarlet_may.1/video/6891028591107263749) | Offline capture, retiming, adding a line, replay and export passed. TikTok used the overlay. |
| [Facebook Video](https://www.facebook.com/aimediaAUS/videos/10155826910939220/) · [Instagram Reels](https://www.instagram.com/reel/DczbOBKDPlN/) | The same offline checks passed. Export before leaving the tab. |
| [Vimeo](https://vimeo.com/236432490) · [Rumble](https://rumble.com/v7cbcte-have-you-left-your-first-love-yeshuas-letter-to-ephesus-asl-bible-story-216.html) | Passed offline in 0.4.0. A later Vimeo check encountered verification and Rumble playback stalled. |
| Reddit · Library of Congress | Unverified. Access checks prevented playback. |
| [Dailymotion](https://www.dailymotion.com/video/x829yw0) · [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Whole_Earth,_Night.ogv) | Dailymotion exposed no visible top-level video, including in player-only view. Commons blocked canvas access. |

If the panel cannot find a player or says **Video changed**, bring the video into view, wait for it to load and select **Find video**.
Some sites replace their player while loading. This checks for a saved draft without recording again.
If Chrome blocks frame access, try your own MP4 in the local player.

</details>

[MIT license](LICENSE) · [Test suite](test/) · [Full-size screenshots](screenshots/) · [Back to top](#signside-066)
