# SignSide 0.2.1 QA
- Based on the preserved v0.2 QA candidate. Added default-checked "Remember key on this device" and persisted checkbox preference. The key is restricted to trusted extension contexts. Local remembered key is not synced or encrypted by SignSide; only a capped publishable key is accepted. Save with blank key moves an existing key between storage areas. Forget removes both copies, keeping the preference. Existing session-only keys are not silently migrated on upgrade; re-enter key and Save settings.
- 18 Node mock tests passed, including worker/message sender restrictions and storage lifecycle. No real browser restart test for this new build, no network requests, real keys, or signer footage bundled. Prior v0.2 Chrome/live trial was reported by Peal. No caption layout or timing changes in this version.

## 0.2.2
Replaced redundant consent checkbox with visible permission/upload/credit notice associated with Send. Preview never uploads automatically; only a trusted user Send click with the current prepared clip can initiate recognition. Discard, source changes and double-send protection remain. 19 mock tests passed; real browser check of this new version pending. API, storage, cue timings and export logic unchanged; no live call or credentials.

## 0.2.3
Native caption placement defaults to bottom with top selectable without new capture or translation. Cue size is 72% and centered, allowing the player's native wrapping. Exact text and original timestamps are unchanged; the selector only changes presentation. 20 mock tests pass; actual Chrome/YouTube rendering of this visual change has not been verified. No API request.

## 0.2.4
Real Chrome 0.2.3 test on the silent MDN CC0 flower video (about 5s) revealed normal video completion could dispatch pause before ended, discarding the segment. Accept normal end-of-media pause as completion; mid-video pauses still discard capture. Regression reproduced before fix; both end and interruption tests pass after. Real Chrome retest of 0.2.4 pending. No API calls.
