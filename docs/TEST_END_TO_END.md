# Test SignFlow on a real call

About 20 minutes, and probably under 2 Sign-Speak credits. The server stops at 6 credits.

An AI agent cannot do all of this. Browser agents generally cannot use the extensions page, the browser toolbar, the side panel or permission pop-ups. **You do the clicks marked YOU. The agent does the rest and writes down what happened.**

Never give an agent your Google password. Sign in to Chrome yourself first.

## Set up (YOU, once)
1. In this folder, run `npm start` if http://localhost:7860 does not open. To keep the 6-credit limit in PowerShell: `$env:CREDIT_LIMIT=6; npm start`
2. In your normal Chrome, open `chrome://extensions`. Turn on **Developer mode**, top right.
3. Press **Load unpacked** and choose the unzipped `signflow` folder.
4. Click the puzzle icon in the toolbar and pin **SignFlow**.
5. Close and reopen any Meet tabs. The extension only reaches a call opened after it was installed.
6. Have a phone ready as the second person. Wear headphones, or keep the phone in another room, to avoid echo.

## Test 0: a web page (3 min, no camera needed)
| # | Who | Do this | It works if |
|---|---|---|---|
| 1 | Agent | Open http://localhost:7860/notice.html | The pottery class page shows |
| 2 | YOU | Click the **SignFlow icon**, then **I understand** if asked | A panel opens on the side |
| 3 | YOU | Press **Sign this page**, then the blue hand beside "We meet every Tuesday" | After about 10 seconds a signer signs it, and each sentence lights up in turn |
| 4 | YOU | Type "How much does the class cost?" and press **Find the answer** | "The class costs $45" lights up and is signed |
| 5 | YOU | Do steps 2 to 4 on any public website | The same happens there |

## Test 1: practice call (5 min)
| # | Who | Do this | It works if |
|---|---|---|---|
| 1 | Agent | Open http://localhost:7860/call.html | The page shows Alex and You |
| 2 | YOU | Click the **SignFlow icon**, then **I understand** | A panel opens on the side |
| 3 | YOU | Press **Start translating this tab** | It says "Listening" |
| 4 | Agent | Press **Let Alex speak** | Alex's words appear, then a signer in the corner. Note both times |
| 5 | YOU | Press **Stop translating** | It says "Stopped" |
| 6 | YOU | Highlight a sentence on the page, right-click, **Sign this with SignFlow** | It is signed in the corner |
| 7 | YOU | Press **Join the call** and allow the microphone | "What Alex hears" appears |
| 8 | YOU | In the panel: **Sign to speech**, **Start signing**, allow the camera. If it does not open, use **Camera not opening?** | You see yourself |
| 9 | YOU | Sign a sentence and press **Done**. If you do not sign, play `app/public/interview/a4.mp4` on your phone and hold it up to the camera. It says "I can start on March 3. I do not want to work at night." | English text appears. Write it down exactly, even if wrong |
| 10 | YOU | Fix the words if needed, then press **Say it** | The meter moves and it says "Said in your call" |

## Test 2: real Google Meet (10 min)
| # | Who | Do this | It works if |
|---|---|---|---|
| 1 | YOU or agent | Open https://meet.google.com and start a new meeting | You are in the call |
| 2 | YOU | Join the same meeting from your phone, with a different account or as a guest | Two people are in the call |
| 3 | YOU | On the computer, click the **SignFlow icon** on the Meet tab, then **Start translating this tab** | "Listening", and you still hear the phone |
| 4 | YOU | Say into the phone: "Can you start on March 3?" | Caption and signer appear on Meet |
| 5 | YOU | **Sign to speech**, sign, check, **Say it** | **The phone hears the voice.** Your computer's Meet microphone must be on |
| 6 | YOU | Mute yourself in Meet and send another line | The phone hears nothing |

If step 5 says "Played on your speakers", the voice did not reach the call. That is a fail.

## Test 3: YouTube (2 min)
Open a video with clear speech, click the SignFlow icon, press **Start translating this tab**, and play 20 seconds. Then press **Stop translating**.

## Prompt for the agent
Paste this into Claude Code with Chrome connected (`claude --chrome`), or into Antigravity:

```text
Help me test the SignFlow browser extension in this folder, end to end.
Read docs/TEST_END_TO_END.md and follow it one step at a time.

Rules
- You do the steps marked Agent. For each step marked YOU, tell me the one thing to do, then wait for me.
- Use my own Chrome, where the extension is already installed. Do not open a new browser profile.
- Never type a password, sign in, or approve a permission pop-up. I do those.
- Never invite or message anyone, and do not publish, push or deploy anything.
- Do not change code during the test. Write problems down first.
- Stop if /api/health on http://localhost:7860 shows fewer than 1 credit left.

After each step
- Take a screenshot of the page. You probably cannot see the side panel, so ask me what it says.
- Record: step, pass or fail, seconds, the exact words shown, and any error.
- A wrong translation is a result. Write the expected and actual words. Never mark it as a pass.

At the end
- Save everything to results/e20_real_calls/RESULTS.md, with the date, browser version and credits used (from /api/health, before and after).
- List what works, what fails and what was not tested, then suggest fixes in order of importance. Wait for my yes before fixing.
```
