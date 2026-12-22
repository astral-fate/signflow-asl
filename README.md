<div align="center">

<img src="app/public/icon.svg" width="84" alt="">

# SignFlow

### You speak. It signs. You sign. It speaks.

A Chrome and Edge extension that translates between speech and American Sign Language (ASL) on the page you already have open.

![Extension](https://img.shields.io/badge/Chrome%20%2B%20Edge-extension-2456d6)
![Built with](https://img.shields.io/badge/built%20with-Sign--Speak%20IRIS%205-0b7a5a)
![Tests](https://img.shields.io/badge/tests-83%20pass-0b7a5a)
![Licence](https://img.shields.io/badge/licence-MIT-7a3fd1)

<a href="docs/media/signflow_demo.mp4"><img src="docs/media/demo_poster.jpg" width="820" alt="A signer signs a paragraph of a web page while the sentence lights up"></a>

**[Watch the demo, 2 min 36 s](docs/media/signflow_demo.mp4)** · [Try it](#try-it) · [How it works](#how-it-works) · [What we measured](#what-we-measured)

</div>

## Why
Sara is Deaf and uses ASL. Someone starts a quick call in a browser tab and there is no interpreter. Captions help her follow, but they do not help her answer. The page she needs to read is only in English. *Sara is a made-up example.*

## What it does
| | |
|---|---|
| **Read a website in ASL** | A hand appears beside each paragraph. Press it and the signer signs it, one highlighted sentence at a time |
| **Ask the page** | Sign or type a question. The answer is always the page's own sentences, never new text from the AI |
| **Follow a call** | It listens to the tab. Captions and a signer appear in the corner |
| **Answer in sign** | Sign to your camera and check the English. Only when you press **Say it** does a voice speak in the call |
| **Turn a PDF into ASL** | Choose a PDF, pick a part, get ASL video. Save it as one page that plays offline |

**The check is the point.** AI reading of signs can be sure and wrong: in our test on recorded signing it lost the "not" in 10 of 31 sentences. So numbers, dates and "not" are marked, and nothing is spoken before the signer agrees.

## How it works
<p align="center"><img src="docs/figures/architecture.png" width="900" alt="People, the browser extension, our server and Sign-Speak, with the three journeys: you speak and it signs, you sign and it speaks, you read in ASL"></p>

Every file and API call is mapped in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Try it
You need Node 22 or newer.
```bash
npm install
npm start            # http://localhost:7860
```
Without a key, the pages and demos work and cost nothing. For live signing, copy `.env.example` to `.env` and add `SIGN_SPEAK_API_KEY`.

**Add the extension**
1. Open http://localhost:7860, press **Download for Chrome and Edge** and unzip the file.
2. Open `chrome://extensions` or `edge://extensions` and turn on **Developer mode**.
3. Press **Load unpacked** and choose the `signflow` folder.
4. Try it on the practice web page (`/notice.html`) and the practice call (`/call.html`).

To put it online, see [docs/DEPLOY.md](docs/DEPLOY.md). To test it step by step, see [docs/TEST_END_TO_END.md](docs/TEST_END_TO_END.md).

## What we measured
Real Sign-Speak API, small tests. All results, good and bad, are in [EVALUATION.md](EVALUATION.md).

| Test | Result |
|---|---|
| Caption after the caller starts | 9.5 s, one run |
| Signer after the caller starts | 19.8 s, one run |
| First sign after pressing a paragraph | 9.9 s, one run |
| Ten public websites, stand-in signing | 9 of 10 worked |
| Words found when reading 21 PDFs | 99.3% in the middle file, 93.6% in the worst |
| PDF page to ASL video, 5 sentences | 27.5 s to make. Read back, the date and times were right; the room number was not |
| Voice asked for before "Say it" | 0 times |
| Past mistakes our highlights would mark | 8 of 16 |

## What is not proven yet
- **No Deaf person has tested SignFlow.** Test signing came from recorded interpreters and from avatars.
- Nobody fluent has checked the avatar's ASL.
- Google Meet, Zoom, Teams and YouTube are supported in the code but not tested. Desktop apps are not supported.
- It is slow for fast talk, and it makes mistakes. It does not replace an interpreter. Do not use it for medical, legal or emergency conversations.
- It is not in the browser stores. You install it by hand.
- The meeting page's demo is scripted, and its headshake check is weak: 51 of its 57 flags were wrong. It is off unless you turn it on.
- Prices on the home page are a plan. Nothing is for sale.

## Your video and sound
They go to Sign-Speak to be translated. Its terms allow it to use them to improve its models, and the extension says so before the camera opens. Our server passes them on and keeps neither.

If `OPENROUTER_API_KEY` is set, some **text** goes to OpenRouter: the page and your question when you use "Ask", and answers on the practice interview page. On a hosted copy, comparing a document with an ASL video sends their text there too. "Ask" needs that key.

## Tests
```bash
npm test                 # server, files, tools and rules. Free
npm run test:browser     # every page in Chrome. Free
npm run test:extension   # the extension in Chrome and Edge. Free
```
Each experiment has a matching folder in `results/`: see [experiments/README.md](experiments/README.md).

## For AI assistants (MCP)
```json
{ "mcpServers": { "signflow": { "command": "node", "args": ["/path/to/mcp/server.mjs"] } } }
```
Five tools: split a document for signing, find facts that differ between a page and its ASL video, export a page with clips, build a meeting report, and make a new ASL clip. Only the last uses credits, and it needs `SIGN_SPEAK_API_KEY`.

## Folders
```
extension/     the browser extension
app/           server (server.mjs, lib/) and web pages (public/)
api/           entry point for Vercel
mcp/  sdk/     tools for AI assistants, and a small client
src/           build, deploy and sample scripts
tests/         automatic tests
experiments/   one folder per experiment, with its script
results/       the raw output of each experiment
docs/          architecture, deploying, testing by hand, figure, demo video
```

## Settings
| Name | Meaning |
|---|---|
| `SIGN_SPEAK_API_KEY` | Turns on live signing. Never sent to the browser |
| `ACCESS_CODE` | Visitors enter it before anything uses credits |
| `CREDIT_LIMIT`, `VISITOR_LIMIT` | Most credits for everyone and for one visitor. The count restarts with the server |
| `OPENROUTER_API_KEY` | Turns on "Ask about this page" |
| `SAMPLE_ONLY` | `1` runs only the demos |
| `EXTENSION_IDS` | Ids of store copies of the extension |

## Credits and licence
Signing, reading, voices and avatars are by [Sign-Speak](https://sign-speak.com). Built for the Sign-Speak IRIS 5 Hackathon. Our code is under the [MIT licence](LICENSE). Datasets, icons, fonts, models and logos keep their own terms: see [NOTICE.md](NOTICE.md).
