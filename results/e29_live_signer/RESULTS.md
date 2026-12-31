# E29: speech to signing while people talk (1 January 2027)

One live Sign-Speak call hears the tab (`asr.1`) and signs it (`slg.3.md`). Tested in the real extension, version 0.8.0 in the making, in Chrome, on "STEMonstrations: Properties of Water" from NASA's own YouTube channel. The signer is an avatar. Nobody who is Deaf checked the signing.

| Take | Way | First words written | Signing starts | Cost, by our own counter |
|---|---|---|---|---|
| Before, 0.7.0 | a finished clip for each sentence | 18.9 s | 38.1 s | 1.65 |
| yt_live4 | live | under 5 s | about 8 s | about 2 |

Times are from pressing Start. About 4 s of that is the call opening.

**Swapping calls.** A call has a time limit (90 s), so the next one is opened before the first ends.
- Take 3, with calls cut to 36 s: one sentence was lost at the swap ("Well, today's episode we're going to dive into the unique properties of water").
- Fixed: the swap now waits for the gap between two sentences, up to 5 s.
- Take 4, the same video and the same 36 s: no sentence was lost. One was split in two ("Well, in today's episode." and "Re going to dive into...").

**Limits.** In non-stop talk the signer falls behind the speaker: by 11 to 14 s in the first try (`spike.json`). Written words stay within about a second. If no live call is free, the panel goes back to the older, slower way.
