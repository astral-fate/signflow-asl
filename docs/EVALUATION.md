# Evaluation

What we tested, what came out, and what failed. Every number comes from `results/`. Tested from 22 to 30 December 2026.

**The three things to know**
1. The extension works from start to finish on our practice call. It was also tried by hand once on a real Google Meet call (26 Dec), and the other person heard the voice. It was tried by hand on Teams the same day and worked. On 1 January it also signed a Zoom call and a YouTube video.
2. AI reading of signs goes wrong, often badly. On 20 random clips by Certified Deaf Interpreters, 4 kept their full meaning, 8 partly, and 8 were wrong (E28). That is why nothing is spoken until the signer approves it.
3. **No Deaf person has tested SignFlow.** Signers in the tests were recorded interpreters or avatars.

## 1. Does the extension work?
`npm run test:extension` (E19, `results/e19_extension/trials.jsonl`). It loads the extension in a real browser and uses it on our practice call.

| Step | Chrome, stand-in API | Edge, stand-in API | Chrome, **real Sign-Speak** |
|---|---|---|---|
| Caption on screen, after the caller starts | 5.0 s | 5.0 s | **9.5 s** |
| Signer on the page, after the caller starts | 5.7 s | 5.7 s | **19.8 s** |
| Highlighted text is signed | Yes | Yes | Yes |
| Signed line shown to check | 2.8 s | 2.8 s | **5.4 s** |
| Approved voice reaches the call's microphone | Yes | Yes | Yes |
| Voice requests before "Say it" | 0 | 0 | Not counted |
| Page errors | 0 | 0 | 0 |

Two things the test does not do: it opens the panel directly instead of clicking the browser icon, and it sends the highlighted text straight to the panel instead of using the right-click menu. Both still need a check by hand.

The caller's sentence lasts 3.3 s, so with the real API the caption came about 6 s after it ended and the signer about 17 s after. This is **one run**, not an average. That delay is too long for fast talk.

The real run read a recorded interpreter as "Physical therapy, depression, and fear is not a treatment that needs to continue every week." The reference is "Only the effects of catastrophizing, not depression and fear was conditional of regular weekly structured PA sessions." **The meaning is wrong.** The panel marked "not" to check, but the test script approved the line anyway. A person has to catch this.

Earlier runs failed while we were building. They are kept in the same file.

**Sample signers, for anyone without a camera (26 Dec).** "Sign to speech" now offers three recorded people from 2M-Flores-ASL. Each clip takes the webcam's place and goes through the same live reader. One run each with the real API, in Chrome. We chose the clips using earlier readings: one read well, one with a date, one read wrong.

| Really signed | What IRIS 5 read | Time, with the clip |
|---|---|---|
| Volunteering while travelling is a great way to make a difference but it's not just about giving. | Volunteering while you're traveling is a great way to make a difference. It's not just about providing. | 16.2 s |
| Thus, a backcountry permit for any start date in May becomes available on 1 Jan. | If you want a backcountry permit for May, the permits become available on January 1st. | 23.3 s |
| Also, in **warmer** climates **bacteria** both grow more quickly and survive longer outside the body. | In the **coldest** weather, the **virus** can survive outside of your body. **(Wrong, and nothing was highlighted.)** | 17.2 s |

**Found on the Meet call and fixed (26 Dec):** the person signing could not hear or see that the voice was speaking. Now it also plays on their computer (they can turn that off), and moving bars follow it. If the call has muted them, SignFlow says so instead of "Said in your call". Checked on our practice call in Chrome and Edge with the stand-in API, not yet on Meet.

**Report in the extension (26 Dec):** in Chrome and Edge, with the stand-in API, the report built itself from what was heard and signed, stayed after the panel was closed and reopened, was emptied by Clear, and both downloads opened. It cannot tell voices apart. It does not count "um" or "uh": in one computer-voice clip, the real speech reader left out all three.

## 2. Do the pages work?
`npm run test:browser` (E17, `results/e17_browser/summary.json`): **8 of 8 pass** in Chrome. Home, meeting and document pages on desktop and phone sizes, plus live meeting and live document flows with a stand-in for Sign-Speak. 0 console errors, 0 requests to other sites, 0 keys found in what the browser received.

## 3. Do the rules work?
`npm test`: **113 of 113 pass**. They cover every server route, the access code, spending limits, bad input, all 6 MCP tools, by web and on a computer, the packed extension, and that the numbers on our pages match the result files. These tests show the code does what we meant. They do not show that translations are right.

## 4. Live check of the web tools
E18, one run with the real API, 0.18 credits by our own meter.

| Step | Result |
|---|---|
| Spoken line read | 7.5 s |
| Signed line read | 1.4 s after pressing Done |
| New avatar clip | 6.0 s |
| Was the signed line right? | **No.** It read "The treatment for depression and fear is not the target of treatment, and it should continue every week." |

## 5. How often is "not" lost?
E16, 200 saved readings of recorded interpreters. **10 of 31** sentences with a "not" lost it.

Our fact check compares a page with what its ASL video says:

| Case | Flagged |
|---|---|
| Number changed on purpose | 21 of 21 |
| "Not" removed on purpose | 21 of 21 |
| Nothing changed, page has a number | **12 of 33 wrongly flagged** |
| Nothing changed, "not" check | 19 of 200 wrongly flagged |
| Nothing changed, any alarm | 32 of 200 wrongly flagged |

## 6. Can we find what an ASL video leaves out?
E7. We removed sentences and checked whether the tool noticed.

| Setting | Missing sentences caught | Complete ones wrongly flagged |
|---|---|---|
| 0.7, test half | 84 of 88 | 11 of 88 |
| 0.7, long pages, test half | 201 of 212 | 80 of 709 |
| 0.6, test half | 53 of 88 | 2 of 88 |

## 7. Can the face help?
E15, 280 clips. In ASL a headshake can mean "not" and eyebrows can mark a question. We measured both and compared them with the English reference. 0.5 is a coin toss and 1.0 is perfect.

| Signal, test half | Score (AUC) |
|---|---|
| Headshake and "not" | 0.589 |
| Raised brows and a question | 0.505 |
| Lowered brows and a question | 0.619 |

- Headshake, test half: 31.4% of flags were right and 41% of "nots" were found.
- On the 200 saved readings it flagged 6 of the 10 lost "nots", but **51 of its 57 flags were wrong**. Some of these clips were also used to choose the cut-off, so real use may be worse.

**This does not work well enough to trust.** It is off in live meetings unless someone turns it on, and raised brows no longer raise an alert. The labels come from English text, not from people marking the face, which may hide some of the signal.

## 8. Do highlights catch mistakes?
E11: rules and a small model highlighted **8 of 16** past mistakes. The signer still has to read every word.

## Not tested
- A Deaf signer, or anyone signing live to a camera.
- Whether the avatar's ASL is clear or correct.
- The live signer in a real call, answering in ASL on Zoom, listening on Teams, and noisy or overlapping speech. Google Meet and Teams were tried by hand, with no timings taken.
- Many people using it at once. Sign-Speak allows 2 live sessions by default.
- The Docker image, on a real host.

## Reading PDFs (E21)

Script: `experiments/e21_pdf/run.mjs`. Results: `results/e21_pdf/`. The reading runs on the computer and costs nothing.

- **21 PDFs, all read**: 18 research papers, two of our own documents and the sample page. The older version refused 14 of the first 20 because they were long.
- **Words found**, compared with the tool `pdftotext`: 99.3% in the middle file, 93.6% in the worst.
- **Neighbouring words kept in order**: 96.7% in the middle file, 90.4% in the worst.
- **Structure**, on the one document whose original Markdown we have: 60 of 60 headings and 110 list items for 148 in the source. It has 18 tables and we wrote 26, mostly because a table that runs over a page is cut in two.
- **Full path, once, with the real API**: an 18-page PDF, 3 sentences chosen from page 3, one ASL clip in 17.5 s. No signer has checked the clip.

We tuned the rules on some of these same files, so other PDFs may do worse. Tables in research papers can still come out wrong. 
**Scanned pages** (`experiments/e21_pdf/scans.mjs`): we turned 14 pages from 5 documents into pictures, once clean and once tilted, noisy and less sharp. The words are read in the browser by tesseract.js.

- Plain documents: 99.2% to 100% of words and 97.6% to 100% of numbers found.
- Research papers in columns: 85.2% to 98.0% of words, but only 53.3% to 93.8% of numbers.
- Speed: about 2 to 3 seconds a page. No request left the computer.

Our script made these pictures; they are not from a real scanner. English print only, no handwriting, up to 100 scanned pages in a file. The page tells people to check names and numbers before signing them.

## Reading websites (E22)
`experiments/e22_web_page/`. Results are in `results/e22_web_page/`.

- **Practice page, Chrome and Edge, stand-in signing:** hands appear, the pressed paragraph is signed sentence by sentence with the right words highlighted, Stop works, and the page is exactly as before once the hands are removed. A page's own script cannot press a hand.
- **Real services, once, in Chrome:** the first sign came 9.9 s after the press. A question got its answer in 3.4 s, and the signed answer started after 10.5 s. While filming, the wait for the first sign was 8 s on the practice page and 14 s on USA.gov.
- **Ten public websites, stand-in signing:** 9 of 10 worked. On BBC News a full-page ad covered the hands. The test copy of the extension could open every site, because a script cannot click the toolbar icon.
- **Asking in ASL, real services, twice:** an avatar signed "How much does the class cost?" and it was read correctly both times. That is easier than a real person signing.
- **Answers** are sentence numbers picked by a language model, so the words are always the page's own. It can still pick the wrong sentence or miss one. We have not measured how often.
- Not tested: pages in other languages, pages inside frames, a Deaf reader. Nobody fluent has checked the signing.

## A PDF page into ASL video (E23)
`experiments/e23_pdf_to_asl/run.mjs`, results in `results/e23_pdf_to_asl/`. Chrome with the real Sign-Speak API, one made-up course page, run twice. The second run is in the demo video.

| | Run 1: 3 parts of the text | Run 2: the whole page |
|---|---|---|
| All clips made, after pressing the button | 14.7 s, 1 clip | 27.5 s, 2 clips |
| Saved page plays with no internet | 1 of 1 clips | 2 of 2 clips |
| Page errors | 0 | 0 |
| Credits, with reading back | 0.31 | 0.59 |

We then asked IRIS 5 to read the new clips back. In both runs "Tuesday at 3:30 p.m." survived, but **"Hall 204" came back as "Hall 4"** and the course name was lost. In run 2, "December 15 before 11:59 p.m." and "no fee to request an interpreter" also survived, and "lab or exam" became "labor test". We cannot tell whether the signing or the reading was wrong. A fluent signer has to check.

Run 1 also showed that a heading ran into the next sentence. We fixed that before run 2.

## An AI assistant doing the job (E24)
`experiments/e24_mcp/run.mjs`, results in `results/e24_mcp/`. We connected Claude Code to our tools as any user would, and gave it plain requests. One run each way, so this shows that it works, not how often.

- **On a computer, with real Sign-Speak** (66 s, 0.27 credits). It read last term's ASL video, compared it with this term's PDF, made a new clip for the exam line and saved one page. It reported the wrong day and time (Saturday 2:30, not Tuesday 3:30) and the missing deadline. The videos are signed by an avatar.
- **By web address, free** (15 s). Given the video's English, it found the wrong day and time and the lost "no".
- **What went wrong:** Sign-Speak read "Welcome to Introduction to Computing" as "Welcome to church!", so a line that was signed was listed as missing. When we read the new clip back, "Hall 204" came back as "Hall 24". A person must check both.

## The same tools with other models and apps (E25)
`experiments/e25_any_model/`, results in `results/e25_any_model/` (`summary.json`). Five made-up jobs, 3 times each, with a stand-in for Sign-Speak, so this tests the assistant and our tools, not the signing.

| Who used the tools | Jobs passed | Questions about a page |
|---|---|---|
| Nine models on Adaption, thinking off | **130 of 135** | 108 of 108 |
| Claude Haiku 5.5 (OpenRouter) | 15 of 15 | 12 of 12 |
| gpt-oss-120b (Groq) | 15 of 15 | 12 of 12 |
| Claude Code, Codex, Antigravity, tools on the same computer | 15 of 15 each | Not asked |
| Claude Code, Codex, Antigravity, tools on the public site (three free jobs) | 9 of 9 each | Not asked |

- **All five failures were on the long letter.** Three times, `nemotron-SEA-LION` or `qwen-SEA-LION` did not name the facts to double-check. Twice, `nemotron-SEA-LION` saved no page, and one of those times it said that it had.
- **With real Sign-Speak, once:** `deepseek-v4.1-flash-1017` did the course page job in 55 s for 0.27 credits. It found the wrong day and time and the missing deadline. Read back, the new clip had the right day and time, but "Hall 204" came back as "Hall 24". Avatar video.
- **By web, once:** the same model used the public `/mcp` address with free tools and found the wrong time and the lost "no".
- **Thinking on, with the older tool wording:** 133 of 135 jobs. Two things changed at once, so this does not show that thinking helps. `glm-5.3-flash` thinks even when told not to.
- **What we changed:** the tools now accept a yes that is already in the request; the page tool accepts an empty video field (we did not run that job again). The apps, OpenRouter and Groq were all run again with the new wording. The apps passed 45 of 45 before and after.
- **Our checks were wrong four times.** They failed right answers, for example "illness" when they looked for "ill". We corrected them after reading the answers and scored every run again. The first score is kept as `first_ok`.
- **Not tested:** Mistral asked for payment. `qwen3.8-27b` on Groq was only tried a few times, with the old wording, because of its free limit.

## Key points of a call (E26)

`experiments/e26_key_points/`, results in `results/e26_key_points/trials.jsonl`. Five made-up calls. The lines that had to be picked were marked by hand first. One run on 30 December 2026: all 7 were found, and 5 other lines were also picked. One of those was a question that had been answered. This is a small check, not a measure of real calls.

## Filling in a form (E27)

`experiments/e27_fill_form/`, results in `results/e27_fill_form/` (`trials.jsonl`, `sites.json`), 30 December 2026.

- **Full form, Chrome and Edge, with a stand-in for Sign-Speak:** passed. Eight questions: name, choice, date, number, list, long answer, password, agreement. The form was never sent. When the signed answer was "Not Saturday morning", it chose nothing and asked the person to pick.
- **With the real Sign-Speak service, once, in Chrome:** the question was signed in 5.7 s, the answer was read about 8 s after signing stopped, and it was shown back in ASL in 11.2 s. The test camera plays a fixed clip that does not answer the question, so this checks the steps, not how well the answer was read.
- **Public forms:** three made for testing took every answer we gave them. On GOV.UK and OpenStreetMap the questions were found, and nothing was filled in. Four sites refused the test browser, and the others showed it no form.
- **Not covered:** forms inside a frame, pop-up lists, and boxes with no name. SignFlow shows the last two and leaves them to the person. It cannot see forms in a frame.
- **Not tested:** a person signing real answers into a form.

**Later run of the extension test (E19), 30 December, version 0.7.0, real Sign-Speak, Chrome:** it worked from start to finish with no page errors. The caption came 12.1 s and the signer 20.9 s after the caller began, slower than the earlier runs. The signed line was ready in 1.9 s. A sample clip about bacteria in warmer climates was read as "the virus" in "cold weather", and no word was marked.

## Signing by Certified Deaf Interpreters (E28)

`experiments/e28_deaf_interpreters/`, results in `results/e28_deaf_interpreters/` (`trials.jsonl`, `scores.jsonl`, `summary.json`), 30 December 2026. 20 recorded clips drawn at random from FLEURS-ASL (Google, CC BY-SA 4.0), four from each of five Certified Deaf Interpreters. Each went once through extension 0.7.0 in Chrome with the real Sign-Speak. The scoring rules were written first.

- **Meaning kept: 4 of 20. Partly: 8. Wrong: 8.** Two language models scored each reading, and the lower score counts. They agreed on 13 of 20. The more generous one alone gives 6 kept.
- **Every clip gave text**, on the first try, by the live route. The middle wait after signing stopped was 4.5 s. Cost: 3.0 credits.
- **Marked words:** 11 of the 16 readings that lost something had at least one, but often not on the wrong word. By our own count, five readings had a wrong name or term, and 4 of the 5 were marked.
- **What it does not show:** the interpreters did not use SignFlow, and this is not a test by Deaf users. They translated written sentences with no context. Some differences may come from the translation into ASL. No fluent signer has checked the scores.

### An ASL lesson from an AI assistant (E30), 1 January 2027
`experiments/e30_mcp_lesson/`, results in `results/e30_mcp_lesson/`. We asked Claude Code, in one plain request, for a lesson page with one practice question and no clips. It did it in one try, in 22 seconds, and the answer it marked was right. Then, with real Sign-Speak, we gave it a one-page PDF and asked for two questions. In 54 seconds it made three ASL clips, two questions with the right answers marked, and one page that works offline, for 0.59 credits (`real/`). The signer is an avatar. These are two short runs. They do not test the signing, or how good longer lessons are. It also told us that a page without clips still claimed to have ASL, so we fixed that.

### Live signer (E29), 1 January 2027
`experiments/e29_live_signer/`, results in `results/e29_live_signer/`. Version 0.8.0, real Sign-Speak, Chrome, one NASA video on YouTube. The signer is an avatar.

- **First words in under 5 s, signing at about 8 s** after pressing Start. The older way took 18.9 s and 38.1 s on the same video.
- An early try lost one sentence when one live call replaced another. The change now happens between two sentences. The next run lost none, and split one in two.
- **What it does not show:** a real call with this version, or whether the ASL is right. In non-stop talk the signer falls behind.
