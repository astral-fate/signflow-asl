<div align="center">

# SignFlow

**You speak. It signs. You sign. It speaks. A Chrome and Edge extension for American Sign Language (ASL), on the page you already have open.**

<a href="https://www.youtube.com/watch?v=z4WhWJi9hlc"><img src="docs/media/demo_poster.jpg" alt="SignFlow signing a NASA video on YouTube, with the signer in the corner and the panel beside it" width="820"></a>

[![Demo video](https://img.shields.io/badge/YouTube-Demo%20video%2C%202%20min%2058%20s-FF0000)](https://www.youtube.com/watch?v=z4WhWJi9hlc)
[![Live demo](https://img.shields.io/badge/Live%20demo-Website-0F766E)](https://signflow-delta.vercel.app)
[![Results](https://img.shields.io/badge/Results-Good%20and%20bad-1D4ED8)](docs/EVALUATION.md)
[![Sources](https://img.shields.io/badge/Sources%20%C2%B7%20rights%20%C2%B7%20AI%20use-docs%2FSOURCES.md-1E3A5F)](docs/SOURCES.md)
[![Built with](https://img.shields.io/badge/Built%20with-Sign--Speak%20IRIS%205-0D9488)](https://sign-speak.com)
[![Tests](https://img.shields.io/badge/Tests-111%20pass-0F766E)](tests)
[![License](https://img.shields.io/badge/License-MIT-64748B)](LICENSE)

</div>

---

## Overview

SignFlow puts a signer and your own voice on any web page. It works on websites, calls and PDFs, in Chrome and Edge.

- **Read a website in ASL.** Press the hand beside a paragraph and a signer signs it, one highlighted sentence at a time. It worked on **9 of 10** public websites.
- **Ask the page.** Sign or type a question. The answer is always the page's own sentences.
- **Follow a call and answer in sign.** Captions and a signer appear in the corner. Your signing becomes a voice only after you press **Say it**.
- **Turn a PDF into ASL**, and check if an old ASL video still matches the page.
- **Not proven yet:** no Deaf person has tested SignFlow, and nobody fluent has checked the avatar's signing.

## The problem

Sara is Deaf and uses ASL. Someone starts a quick call in a browser tab and there is no interpreter. Captions help her follow, but they do not help her answer. The page she needs to read is only in English. *Sara is a made-up example.*

AI can read signing, but it can be sure and wrong. In our test on recorded signing it lost the "not" in **10 of 31** sentences. So SignFlow marks numbers, dates and "not", and nothing is spoken before the signer agrees.

## Architecture

<img src="docs/figures/architecture.png" alt="People, the browser extension, our server and Sign-Speak, with three journeys: you speak and it signs, you sign and it speaks, you read in ASL" width="900">

Every file and API call is mapped in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## What it does

<img src="app/public/features/website.jpg" alt="SignFlow signing a paragraph of a public website" width="49%"> <img src="app/public/features/answer.jpg" alt="Checking the English before SignFlow says it in the call" width="49%">

| You want to | What happens |
|---|---|
| Read a web page | Hands appear beside the paragraphs. Press one and it is signed |
| Ask about it | Sign or type. The page's own answer is highlighted and signed |
| Follow a call | It listens to the tab and shows captions and a signer |
| Answer in a call | Sign, check the English, press **Say it** |
| Sign a PDF | Pick a part, get ASL video, save one page that plays offline |
| Review a meeting | A report that counts signing time as well as speech |

## Results

Small tests with the real Sign-Speak API, unless it says otherwise.

| Test | Result |
|---|---|
| Live signer (0.8.0): first words, then signing, after pressing Start | under 5 s, then about 8 s, one video |
| Older way, used if no live call is free: caption, then signer | 9.5 s, then 19.8 s, one run |
| First sign after pressing a paragraph | 9.9 s, one run |
| Ten public websites, stand-in signing | 9 of 10 worked |
| Words found when reading 21 PDFs | 99.3% in the middle file, 93.6% in the worst |
| PDF page to ASL video, 5 sentences | 27.5 s to make. Read back, the date and times were right; the room number was not |
| 20 random clips by Certified Deaf Interpreters | Meaning kept in 4, partly in 8, wrong in 8 |
| Voice asked for before "Say it" | 0 times |
| Past mistakes our highlights would mark | 8 of 16 |

Every number comes from `results/`. The full story, with what failed, is in [docs/EVALUATION.md](docs/EVALUATION.md).

## Getting started

You need Node 22 or newer.

```bash
npm install
npm start            # http://localhost:7860
npm test             # free
```

The demos work without a key and cost nothing. For live signing, copy `.env.example` to `.env` and fill it in:

| Variable | Used for | Where to get it |
|---|---|---|
| `SIGN_SPEAK_API_KEY` | Signing, reading signs, captions and voices | [sign-speak.com](https://sign-speak.com) |
| `OPENROUTER_API_KEY` | Optional. "Ask the page" and extra highlights | [openrouter.ai/keys](https://openrouter.ai/keys) |
| `MODEL_BASE_URL`, `MODEL_API_KEY`, `MODEL_NAME` | Optional. Any other model service that speaks the OpenAI chat format, in place of OpenRouter | Your model service |
| `ACCESS_CODE` | Optional. Visitors need it before anything uses credits | You choose it |
| `CREDIT_LIMIT`, `VISITOR_LIMIT` | Optional. The most credits everyone, or one visitor, can use | You choose them |

**Add the extension**
1. Open http://localhost:7860, press **Download for Chrome and Edge** and unzip the file.
2. Open `chrome://extensions` or `edge://extensions` and turn on **Developer mode**.
3. Press **Load unpacked** and choose the `signflow` folder.
4. Try it on the practice page (`/notice.html`) and the practice call (`/call.html`).

[docs/TEST_END_TO_END.md](docs/TEST_END_TO_END.md) goes through every feature step by step.

## For AI assistants (MCP)
Ask your assistant: *"Turn this reading into an ASL lesson with three practice questions."*

You get one page to share: the text, its key facts, the questions and, with the version on your computer, the ASL clips. A wrong answer sends the student back to the section that explains it. In Claude Code, `make_asl_lesson` is a ready-made request. A teacher should check the questions, and a fluent signer the signing.

**By web address,** with nothing to install. Start the app, then:
```bash
claude mcp add --transport http signflow http://localhost:7860/mcp
```
**On your computer,** where it can also read video files and save clips and pages:
```json
{ "mcpServers": { "signflow": { "command": "node", "args": ["/path/to/mcp/server.mjs"], "env": { "SIGN_SPEAK_API_KEY": "" } } } }
```
| Tool | Credits |
|---|---|
| Split a document for signing | Free |
| Check an ASL video against a page | Free with the video's English; about 0.5 a minute to read a video file |
| Read an ASL video (computer only) | About 0.5 a minute |
| Make an ASL clip | About 1.6 a minute |
| Make one lesson page with text, clips and practice questions | Free |
| Report on a meeting, on the meeting page or in the extension (Excel, JSON) | Free. Key points use a small AI model call |

**Other apps.** Claude Code, Codex and Antigravity have each done the same jobs with these tools ([E25](docs/EVALUATION.md)).
```bash
codex mcp add signflow -- node /path/to/mcp/server.mjs
agy mcp add signflow node /path/to/mcp/server.mjs      # Antigravity
```
**Any language model.** `mcp/agent.mjs` lets a model from any service with the OpenAI chat format use the tools. It asks you before anything spends credits.
```bash
MODEL_BASE_URL=https://your-service/v1 MODEL_API_KEY=... MODEL_NAME=... LOCAL_MODEL=1 \
  node mcp/agent.mjs "Does our ASL video still match this page? ..."
```
`LOCAL_MODEL=1` matches sentences by meaning on your own computer, so no other key is needed. Its first use downloads the bge-m3 model.

It stops at 3 credits each time it starts, unless you set `CREDIT_LIMIT`. Set `OPENROUTER_API_KEY` to match sentences by meaning; without it the check is rougher, and says so. By web address, making a clip needs the access code in an `X-Access-Code` header.

## Repository layout

```
extension/       the Chrome and Edge extension
app/
  server.mjs     every route, the access code and the spending limits
  lib/           signing, reading, documents, meetings, tools for assistants
  public/        the website, and the files it shares with the extension
api/             entry point on Vercel
mcp/             tools for AI assistants, on your own computer
sdk/             a small client
scripts/
  deploy/        build the site, set its secrets
  landing/       cut the home page videos
  suite/         make the sample course page and its clips
  interview/     make the practice interview's questions
  library/       fetch the ASL test clips and read them
experiments/     one folder for each test: how it was run
results/         one folder for each test, same name: what came out
data/            which test clips were used
docs/            architecture, evaluation, sources, deployment, figures, video
tests/           automatic tests
```

## Deployment

The pages are static files and the API is one function. [docs/DEPLOY.md](docs/DEPLOY.md) has the steps. Without a key, the site runs the demos only.

## Demo video

[![Watch the SignFlow demo on YouTube](docs/media/demo_poster.jpg)](https://www.youtube.com/watch?v=z4WhWJi9hlc)

**[Watch on YouTube](https://www.youtube.com/watch?v=z4WhWJi9hlc)**, 2 min 58 s. It shows web pages, a YouTube video, a form, a PDF, real Google Meet, Zoom and Teams calls, the call report and AI assistants. The features are screen recordings with long waits cut, except the AI assistant part, which replays a saved real run. The signers SignFlow shows are avatars. The YouTube scene uses a NASA video; NASA does not endorse SignFlow.

## Scope and limitations
- **No Deaf person has tested SignFlow.** Test signing came from recorded interpreters, including five Certified Deaf Interpreters, and from avatars.
- Nobody fluent has checked the avatar's ASL.
- Google Meet and Teams were tried by hand. Listening passed on YouTube, and once on Zoom, with the real service. The new live signer was tried on one YouTube video, not yet on a real call. Answering in ASL on Zoom is not tested. Desktop apps are not supported.
- It is slow for fast talk, and it makes mistakes. It does not replace an interpreter. Do not use it for medical, legal or emergency conversations.
- It is not in the browser stores. You install it by hand.
- The meeting page's demo is scripted, and its headshake check is weak: 51 of its 57 flags were wrong. It is off unless you turn it on.
- Prices on the home page are a plan. Nothing is for sale.

## Your video and sound
They go to Sign-Speak to be translated. Its terms allow it to use them to improve its models, and the extension says so before the camera opens. Our server passes them on and keeps neither.

If `OPENROUTER_API_KEY` is set, some **text** goes to OpenRouter: the page and your question when you use "Ask", and answers on the practice interview page. On a hosted copy, comparing a document with an ASL video sends their text there too. "Ask" needs that key, or another model service that you choose (`MODEL_BASE_URL`). Then the text goes to that service.

## Prior work and disclosure

Built for the Sign-Speak IRIS 5 Hackathon, December 2026, on the Sign-Speak API. Other entries also let signers approve their words, so we do not claim that idea as ours alone. AI assistants helped write the code, tests and documents. Every source, model and licence is in [docs/SOURCES.md](docs/SOURCES.md).

## Citation

```bibtex
@software{signflow2026,
  title  = {SignFlow: speech and American Sign Language on any web page},
  author = {{SignFlow team}},
  year   = {2026},
  note   = {Sign-Speak IRIS 5 Hackathon}
}
```

## License

Our code is under the [MIT licence](LICENSE). Data, models, avatar clips and icons keep their own terms: see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
