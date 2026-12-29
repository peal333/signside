# SignSide 0.6.7

<img src="icons/signside-128.png" width="68" align="right" alt="SignSide toolbar icon, a dark speech bubble on a mint square">

**Empowering ASL creators**

SignSide brings Sign-Speak IRIS 5 into Chrome to draft English subtitles for your American Sign Language (ASL) videos. Choose which clips to translate, then replay each phrase and refine the English until it captures what you meant. Adjust the timing to match your signing and export your subtitles as an SRT file.

**[▶ Watch demo (2:34)](https://youtu.be/Drml7sEfLFg)** · **[Download ZIP](https://github.com/peal333/signside/archive/refs/heads/main.zip)** · [Install](#install-in-chrome) · [Try without a key](#try-without-a-key) · [Edit captions](#fix-a-caption) · [Translate ASL](#translate-an-asl-clip) · [How it works](#how-signside-uses-iris-5) · [Run tests](#run-tests)

[![Watch the SignSide demo on YouTube. A signer appears beside the English caption editor, with their face blurred for privacy.](https://i.ytimg.com/vi/Drml7sEfLFg/maxresdefault.jpg)](https://youtu.be/Drml7sEfLFg)

## Built for the IRIS 5 Hackathon

The original SignSide prototype ran offline. The [hackathon version](https://www.sign-speak.com/hackathon) added [IRIS 5 translation](#how-signside-uses-iris-5) and a keyboard-accessible timeline for reviewing each phrase in context.

- **Choose what you share.** Select a passage in a local video or supported web player. Preview the exact video-only clip before sending it to Sign-Speak.
- **[Caption in any order](#caption-in-any-order).** Start halfway through a lesson, jump back to fill a gap and export one SRT in playback order.
- **Keep the signing visible.** Move the web panel to either side and preview captions at the top or bottom so you can see the signer’s hands and facial expressions.
- **[Correct one phrase](#fix-a-caption).** Replay the line and adjust its wording or timing locally without another upload or API charge.

## Install in Chrome

Use **desktop Chrome 121 or newer**. One installation covers offline editing and IRIS 5 translation. There’s no build step.

1. [Download the ZIP from GitHub](https://github.com/peal333/signside/archive/refs/heads/main.zip) and extract it.
   Keep the folder in place while SignSide is installed.
2. Enter `chrome://extensions` in Chrome’s address bar and enable **Developer mode**.
3. Click **Load unpacked** and select the extracted `signside-main` folder that contains `manifest.json`.
4. Open Chrome’s **Extensions** menu (puzzle piece) and pin **SignSide**.

**Updating an existing installation?** Export any open edits first. Replace the files in the same folder, open `chrome://extensions`, click **Reload** on SignSide and refresh your video tabs. This keeps the extension’s identity and lets it reopen saved drafts.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="screenshots/chrome-extensions-dark.png">
  <img src="screenshots/chrome-extensions.png" alt="Chrome Extensions page with Developer mode on at the upper right and Load unpacked at the left.">
</picture>

## Try without a key

You can write, import, replay and export captions without an API key. Only ASL translation needs a key.

### Open a local video

1. Pick a video that Chrome can play. To follow the walkthrough, save the [five-second flower MP4](https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4) to your device. After downloading it, you can disconnect from the internet.
2. Open a new Chrome tab and click the pinned **SignSide** icon. From a web page, click **SignSide → Capture → Open local video**. The same link is in **Settings**.
3. Drop the MP4 or WebM onto the player, or select **Choose video**. You can keep the file in its original folder.

The [local player](screenshots/local-start.png) needs no server, terminal or file access setting. It checks the video on your device to find saved work. Reopen the same file, even under a different name, to resume. On a supported web video, click **SignSide** to use the same editor.

### Import an SRT

1. Click **Import SRT** and choose [`demo/flower.srt`](demo/flower.srt) from the extracted folder. In the local player you can also drop the SRT onto the open video.
2. Review the filename, times and preview. Choose **Import captions**. The flower video now has two lines in **My captions**.
3. Choose **Replay cue** on the second line. The video should pause on “The petals unfold.” Edit the words, then choose **Export SRT**. Open `signside-captions.srt` to verify the edit. The second line starts at `00:00:02,200`.

**Already have captions?** **Merge captions** keeps both sets when their times don’t overlap. **Replace my captions** changes only this video’s **My captions** draft. You can cancel before applying, or undo the import afterward. Sample and translation drafts stay separate.

![A local flower video paused on “The petals unfold.” The adjacent My captions editor shows both timed lines, Import SRT, Replay captions and Export SRT.](screenshots/local-video.jpg)

*The [two example captions](demo/flower.srt) describe [MDN’s CC0 flower clip](https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4).*

<details>
<summary>File format, timing and longer videos</summary>

- Use a SubRip file ending in `.srt`. Save as UTF-8, or UTF-16 with a byte order mark. Multiline text and Unicode are supported.
- SignSide checks every cue against the original video clock before offering an import. If a line is invalid or ends after the video, correct the indicated caption and try again. The current draft stays intact.
- Overlapping lines within one file keep their times. Existing `[Sample]` labels stay in the imported text.
- Longer drafts show 100 captions per page. **Find caption** jumps to the right page for the playhead. Replay and export use the whole draft. If the file exceeds the [local save limits](#saved-drafts), export before leaving.

</details>

### Write captions from scratch

1. On a fresh video, pause where the first sign starts. Choose **Write captions**. If you just imported the example, undo your edits and the import, then choose **Write caption**.
2. Set **Start** and **End** in seconds, or seek and click **Use playhead** under each field. For the flower clip, enter `0` and `2.200`, then type `A red bud begins to open.`
3. Choose **Play range** to check the timing. **Add & next** saves the line and prepares the next free interval. Type `The petals unfold.` and choose **Add caption**. You can also press <kbd>Ctrl</kbd> + <kbd>Enter</kbd> or <kbd>⌘</kbd> + <kbd>Enter</kbd> to add a line.
4. **Export SRT** includes your words and times without adding a label. The two-second minimum applies only to recording. You can write on shorter videos.

<p align="center">
  <a href="screenshots/write-captions.png"><img src="screenshots/write-captions.png" width="46%" alt="Writing a caption between zero and 2.2 seconds with Play range, Use playhead and Add and next."></a>
  <a href="screenshots/import-srt.png"><img src="screenshots/import-srt.png" width="46%" alt="Review SRT shows both entries from flower.srt before Import captions is confirmed."></a>
</p>

### Try a sample capture

With no key saved, **Capture** uses three labeled sample lines. This lets you practice the translation workflow without sending video or using credits.

1. Keep the flower video open in the [local player](#open-a-local-video). From **My captions**, choose **Capture → Open sample captions**. You can return with **Open my captions**.
   To try the web panel instead, open the [same MP4](https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4) in a new tab, pause it and click **SignSide**.
2. Drag the timeline all the way left or focus it and press <kbd>Home</kbd> to reach `0:00`.
   Leave **10 seconds** selected.
3. Click **Capture segment** and keep the tab visible at 1×.
   When the video ends, **Subtitles** opens with three timed captions (cues).
4. Replace the first line with `A flower opens.`
   Press <kbd>Tab</kbd> to save, then <kbd>Enter</kbd> on **Replay cue**.
   The video pauses on your edit. **Replay captions** plays the whole draft.
5. Choose **Export offline SRT** and open `signside-offline.srt` in a text editor.
   The `[Sample]` label stays on every sample edit and export.

Compare the first entry with this example. Times can vary slightly.

    1
    00:00:00,000 --> 00:00:01,685
    [Sample] A flower opens.

<details>
<summary><strong>Check the starting screen</strong>, restore edits or start over</summary>

<p><img src="screenshots/offline.png" width="382" alt="SignSide opens in Offline · Samples with Capture segment ready and Set API key available."></p>

![The web player paused on the edited sample line with Replay cue and Export offline SRT.](screenshots/signside-replay.jpg)

- **Already have a key?** In **Settings**, **Forget key** removes it from this Chrome profile. Keep your own copy if you need it again. You can also install SignSide in a fresh Chrome profile.
- **Reviewing a saved translation?** Select **Use offline captions** to try a separate set of samples. **Review translation** brings the translation back.
- **Check your edit.** Reload the player and choose the same file again. On the web, refresh the video and reopen SignSide. All three sample lines should return with your edit.
- **Start over.** Export first, then choose **Remove draft → Delete saved captions → Confirm delete**.

</details>

## Fix a caption

**Subtitles** uses the original video clock for your own captions, imported files, offline samples and translations. Try these steps after the [sample capture](#try-a-sample-capture).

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
- **Remove a line.** Choose **Timing → Remove** and confirm. Each captured clip needs at least one caption. **My captions** can be empty.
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

1. [Open a local video](#open-a-local-video) or click **SignSide** on a supported web player. Choose **Set API key** or **Settings**.
   Enter a [capped publishable key](https://docs.sign-speak.com/authentication) (`s8k_pk_`) from your [Sign-Speak account](https://client.sign-speak.com/).
   Never enter a secret or admin key.
2. Start with **Glance**. For a session-only key, uncheck **Remember key on this device**.
   Click **Save key settings**. Back on the video, **Settings** replaces **Set API key**.
   Finish or cancel any open edits. From **My captions**, choose **Capture → Open translation draft**.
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
The [live test notes](QA-NOTES.md#v050-release-ui-candidate) document a separate IRIS 5 trial with authorized ASL footage.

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

Use [SignSide without a key](#try-without-a-key). Any 30-second video works. To generate the exact silent test pattern, use [Python 3](https://www.python.org/downloads/) and [FFmpeg](https://ffmpeg.org/download.html) with `libx264`.

1. In `signside-main`, run `python3 demo/make-test-video.py` in a terminal.
2. Drop `demo/test-video.mp4` onto the [local player](#open-a-local-video) and choose **5 seconds**.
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
   Reload the local player and choose the same file again.
   Verify all nine cues, including your edit and the original times.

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
  Captures cannot overlap. Green spans show captured intervals, including pauses between cues. In **My captions** they show actual caption times.
- **Timing** accepts seconds, video times such as `1:23.500` and SRT times such as `00:01:23,500`.
  Keep captured lines inside their clip. You can shorten an existing overlap in an imported SRT. New overlaps are rejected. **Esc** cancels an open edit form.
- **Auto** uses an overlay when the player sets the video element’s opacity to zero.
  Try **Native** or **Overlay** manually.
  Fullscreen uses the native track. Position and display choices do not change the SRT.

</details>

## How SignSide uses IRIS 5

1. **Capture locally.** Clicking SignSide grants [temporary access to the tab](https://developer.chrome.com/docs/extensions/develop/concepts/activeTab).
   The [capture code](content.js) draws only video frames to a canvas.
   Audio, comments and the rest of the page stay out of the clip. If the source video changes, SignSide discards the unsent preview.
2. **Translate on approval.** The [worker](worker.js) sends one video-only MP4 inline to [`POST /v1/sign/translations`](https://docs.sign-speak.com/api-reference/sign/translate-a-sign-language-video-to-text).
   If the `202 Accepted` response reports a pending job, the [API adapter](api.js) polls `GET /v1/sign/translations/{id}` up to 64 times.
   SignSide never resubmits automatically. A late result can’t attach to a different video.
3. **Keep the original clock.** The [timing code](core.js) trims cues to the clip’s boundaries and adds its start time.
   In the [timing test](test/content.test.js), a phrase 1.25 seconds into a clip captured at `0:12` starts at `00:00:13,250`.

<details>
<summary>Model choice, credits and retention</summary>

Select **Recognition model** in **Settings**. [Sign-Speak’s model guide](https://docs.sign-speak.com/#choosing-a-recognition-model) describes **Glimpse** for speed, **Glance** for balance (default), **View** for short utterances and **Gaze** for longer video.
The choice saves locally. Each capture keeps the model it started with.

Closing a web panel discards an unsent preview. The local player asks you to finish or discard the preview before changing files.
Once submitted, a job may still run after you close the panel.
Check usage after a timeout before sending again. [Sign-Speak’s terms](https://www.sign-speak.com/legal/customer) and your provider retention settings apply to sent clips.

</details>

### Saved drafts

- **Saved locally.** [Drafts](draft-store.js) store text, timing, ranges, duration and revision under a hashed video ID.
  Clips, full API responses and raw URLs stay out of storage.
  **My captions**, sample captures and translations use separate drafts for the same video. Writing and importing share **My captions**.
- **Local videos.** The [player](local.js) reads the file in chunks to recognize its contents. The video, filename and path stay out of draft storage. Renaming a file preserves its identity. Editing or re-encoding it creates a different video.
- **Reopen a video.** Regular YouTube watch pages, standalone TikToks, numeric Vimeo pages without an access hash and query-free same-origin media can restore drafts automatically.
  A duration change of 0.5 seconds or more blocks restoration.
  If a sample or translation draft opens first, choose **Open my captions** to return to your own lines.
- **Recover edits.** You can **Restore saved captions** without a key.
  SignSide has no per-caption character limit. A local draft supports up to 1,000 clips, 2,000 captions and 1,000,000 characters of serialized data, subject to available storage.
  For temporary storage failures, choose **Retry local save**.
  If a save fails, **Export unsaved SRT** downloads the full current draft. Neither action uses credits.
  If another tab saved changes first, export your current edit, then reload the video and reopen SignSide to see the saved version.
- **Storage and deletion.** Chrome restricts drafts and [keys](key-store.js) to trusted extension contexts.
  SignSide doesn’t sync or encrypt them.
  **Forget key** clears the key from local and session storage.
  **Remove draft** names the draft it will clear. Deleting **My captions** leaves samples and translations intact, and vice versa.
  For a tab-only **My captions** draft, use **Clear captions → Confirm clear**. Deleting a saved draft leaves a revision marker.
  Exported files and provider data are separate.

## Run tests

Open a terminal in the extracted folder.
Use [Node.js](https://nodejs.org/en/download) (tested with Node 24).
The suite needs no additional packages, API key or network access.

    node --test

The suite simulates players and [IRIS 5 jobs](test/core.test.js).
It covers [local file changes](test/local.test.js), [SRT parsing](test/subtitles.test.js), draft separation, editing, recovery, clip retries and export.
The [latest QA notes](QA-NOTES.md#local-video-srt-import-and-manual-captions) include the Chrome walkthrough and test results.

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
Writing and importing need a prerecorded, top-level HTML5 video with a known duration. Capture also needs readable frames.
Live streams, protected media and cross-origin frames are outside its scope.

| Player | Observed behavior |
| --- | --- |
| [Local video](#open-a-local-video) | MP4 and WebM opened. Writing, SRT import, editing, replay, export and reopening a renamed video passed. |
| [HTML5 test page](demo/player-a.html) · [MDN MP4](https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4) | Manual captions, SRT merge, Undo, Redo, replay and export passed. Offline capture and draft restoration also worked. |
| [YouTube](https://www.youtube.com/watch?v=TwwryRXeJ5I) · [TikTok](https://www.tiktok.com/@scarlet_may.1/video/6891028591107263749) | Manual captions, SRT merge, Undo, Redo, replay and export passed. Earlier [offline capture checks](QA-NOTES.md#offline-capture-and-caption-editing) passed too. |
| [Facebook Video](https://www.facebook.com/aimediaAUS/videos/10155826910939220/) · [Instagram Reels](https://www.instagram.com/reel/DczbOBKDPlN/) | The same manual editing and import checks passed. Export before leaving the tab. |
| [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Whole_Earth,_Night.ogv) | Choose Play first. Manual captions, import, replay and export passed. Drafts stayed in the tab. An earlier check found canvas capture blocked. |
| [Vimeo](https://vimeo.com/236432490) · [Rumble](https://rumble.com/v7cbcte-have-you-left-your-first-love-yeshuas-letter-to-ephesus-asl-bible-story-216.html) | Unverified in the latest run. Vimeo required verification and Rumble never loaded a usable video. |
| [Reddit](https://www.reddit.com/r/asl/) · [Library of Congress](https://www.loc.gov/film-and-videos/) | Unverified. Access checks prevented playback. |
| [Dailymotion](https://www.dailymotion.com/video/x829yw0) | No visible top-level video on the test page. |

If the panel cannot find a player or says **Video changed**, bring the video into view, wait for it to load and select **Find video**.
Some sites replace their player while loading. This checks for a saved draft without recording again.
If Chrome blocks frame access, try your own MP4 in the local player.

</details>

[MIT license](LICENSE) · [Test suite](test/) · [Full-size screenshots](screenshots/) · [Back to top](#signside-067)
