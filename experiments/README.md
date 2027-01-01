# Experiments

Each folder has a matching one in `results/`. Reruns skip finished work. Unless it says otherwise, the signer was an **avatar**, not a person.

| Test | Question | Result | For |
|---|---|---|---|
| E1 capabilities | Does each API feature work? | 59 of 61 saved attempts worked. All four reading models read "three thirty" as 2:30 | All |
| E2 realtime | Does live signing work in a browser? | All 10 parts pass (after retries) | All |
| E3 human signers | Does it read real people? | 30 clips by **human interpreters**, two models: meaning mostly kept, with some confident mistakes | All |
| E4 search | Can a question find the right article? | First place for 15 of 19 typed and 14 of 19 signed | Sign search |
| E5 app | Does the search app work in Chrome? | All 6 parts pass | Sign search |
| E6 moments | Does it open the right sentence? | Top 3 for 8 of 17 test questions. The app was then changed to show three moments per video; not measured again on new questions | Sign search |
| E7 sync | Can we find what is missing from a signed page? | 84 of 88 removed sentences caught, 11 of 88 wrongly flagged | Documents |
| E8 family | Does a sentence survive the trip to ASL and back? | 7 of 12 kept their meaning, judged by the author | Family app |
| E9 family app | Does the family app work in Chrome? | All 5 parts pass (after retries) | Family app |
| **E10 hint** | Does telling the AI the topic help? | No. 0 of 12 readings changed, 3 runs each | Own Words |
| **E11 flags** | How many past mistakes get highlighted? | 8 of 16. The model flagged none of 15 good readings; the rules marked about one word in each | Own Words |
| **E12 interview app** | Does the interview work, and is anything voiced early? | All 6 parts pass. 0 of 12 live answers voiced before Approve. English in 1.3 to 2.4 s | Own Words |
| **E13 approval** | How many mistakes does approval stop? | **Not run. Needs a signer** | Own Words |
| **E15 face signals** | Can a headshake show a lost "not"? | Barely better than chance (AUC 0.589). 51 of 57 flags wrong | Meetings |
| **E16 fact drift** | Does the fact check notice changes? | 21 of 21 changed numbers, but 12 of 33 unchanged pages with a number wrongly flagged | Documents |
| **E17 pages** | Do all pages work in Chrome? | 8 of 8 pass, with a stand-in for Sign-Speak | SignFlow |
| **E18 live check** | Do the web tools work with the real API? | Yes, but the signed line was read wrongly. 0.18 credits | SignFlow |
| **E19 extension** | Does the extension work in Chrome and Edge? | Passes in both with a stand-in, and once in Chrome with the real API | SignFlow |
| **E22 Web pages** | Can the extension sign any website and answer questions about it? | Works in Chrome and Edge; 9 of 10 public sites | Extension |
| **E21 PDF reading** | Does a PDF become correct Markdown? | 21 of 21 read; 99.3% of words found in the middle file. Tables can be cut in two at a page break | Documents |
| **E23 PDF to ASL** | Does a PDF page become ASL video, from start to finish? | Yes, twice, with the real API. Read back, times and dates were right and the room number was wrong | Documents |
| **E24 AI assistant (MCP)** | Can an AI assistant do a real document job with our tools? | Yes, once each way, with Claude Code. It found the wrong day and time in an old video. The new clip was read back as "Hall 24", not 204 | Documents |
| **E25 Any model** | Do the tools work with other models and apps? | Nine Adaption models passed 130 of 135 jobs; Claude Code, Codex and Antigravity 45 of 45, and 27 of 27 free jobs on the public site. Stand-in for Sign-Speak, plus one real run | Documents |
| **E26 Key points** | Are the key points of a call found? | All 7 needed lines in five made-up calls, plus 5 extra. One run | Extension |
| **E27 Forms** | Can the extension help fill in a form? | Passes in Chrome and Edge with a stand-in, and once in Chrome with the real API | Extension |
| **E28 Deaf interpreters** | Does the reader keep the meaning of signing by Certified Deaf Interpreters? | 20 random clips: 4 kept, 8 partly, 8 wrong. 3.0 credits | Extension |
| **E29 Live signer** | Can the signer start while the person is still talking? | Yes. Words in under 5 s and signing at about 8 s, was 18.9 and 38.1 s. One video, real API | Extension |
| **E30 ASL lesson** | Can an assistant make a lesson page from a plain request? | Yes, once each way. Without clips: 22 s, no credits. With real signing: a one-page PDF became 3 ASL clips, 2 right questions and one page in 54 s, 0.59 credits. Signer: avatar, not checked by a signer | AI assistants |

E11 has two versions in its results file. Version 2 is the current one; rows without a version are the first prompt.

Browser tests need Chrome. Assume any test spends Sign-Speak credits, except E7, E15 and E16 (saved readings only), E17, E19, E22 and E27 without `REAL=1`, E24 `web`, E25 without `REAL=1`, E21, and E11 (a small amount of OpenRouter credit).

In the published copy, E4 to E6, E8, E9, E13 and E14 are listed for the record only: they belong to earlier versions of the idea. E3, E7 and E15 also need the 2M-Flores-ASL videos, which `scripts/library/fetch.py` downloads. Two raw logs (E1, E2) are left out because they hold test text in other languages.
