# Architecture

SignFlow is a browser extension and a small Node server. The extension listens, shows the signer and speaks. The server holds the Sign-Speak key and limits spending.

![How SignFlow works](figures/architecture.png)

The figure is drawn by `docs/figures/build_architecture.mjs`.

## Speech to sign
```mermaid
sequenceDiagram
  participant T as Tab
  participant P as Side panel
  participant S as Server
  participant A as Sign-Speak
  T->>P: Sound, after you press Start
  P->>P: Cut at a pause
  P->>S: One sentence of sound
  S->>A: Speech to text
  A-->>P: Caption
  P->>S: Caption text
  S->>A: English text to an avatar clip
  A-->>P: Clip, shown on the page
```

## Sign to speech
```mermaid
sequenceDiagram
  participant Y as You
  participant P as Side panel
  participant A as Sign-Speak
  participant C as Call
  Y->>P: Agree, then sign
  P->>A: Live video (our server opens the session)
  A-->>P: English text
  P->>Y: "Is this what you signed?" with words to check
  Y->>P: Fix it, sign again, or press "Say it"
  P->>A: Approved text, through our server
  A-->>C: Voice, mixed into the call's microphone
```
**No voice is requested before "Say it".** If live signing is busy or fails, the clip is recorded and read the slower way.

## Where Sign-Speak is used
| Endpoint | Used for | Called from |
|---|---|---|
| `POST /realtime/client_secrets`, `/realtime/calls` | Reading live signing with IRIS 5 | `app/server.mjs`; browser side in `app/public/live.js` |
| `POST /files` | Uploading a recorded clip or sound | `app/server.mjs`, `scripts/suite/make_sample.mjs` |
| `POST /sign/translations` | Reading recorded signing (`iris.5.glance`) | `app/server.mjs`, `scripts/suite/make_sample.mjs` |
| `POST /audio/transcriptions` | Speech to captions (`asr.1`) | `app/server.mjs` |
| `POST /text/translations` | Meeting recaps and messages in other written languages. Not used for signing: the avatar takes English directly | `app/lib/family.mjs`, `app/server.mjs` |
| `POST /sign/generations` | Signing avatar (`slg.3.md`) | `app/lib/family.mjs`, `mcp/server.mjs`, `scripts/interview/make_questions.py` |
| `POST /audio/speech` | The voice | `app/server.mjs`, `scripts/interview/make_questions.py` |

## Extension files (`extension/`)
| File | Job |
|---|---|
| `manifest.json`, `config.js` | Permissions and the server address, filled in when the file is downloaded |
| `background.js` | Opens the panel; adds "Sign this with SignFlow" to the right-click menu |
| `panel.html`, `panel.css`, `panel.js` | Side panel: consent, both directions, checking, "Say it", Clear |
| `cut.js` | Cuts sound into sentences at pauses |
| `page.js`, `page.css` | On a page you choose: the hands, and the highlight on the sentence being signed. Gone when the panel closes |
| `parts.js` | Cuts a paragraph into sentences and keeps their places |
| `overlay.js`, `signer.html`, `signer.js` | Signer box on the page |
| `mic.js`, `bridge.js` | Add the approved voice to the call's own microphone |
| `welcome.html`, `welcome.js` | Asks for the camera, which a side panel cannot do |

The server packs these with shared files from `app/public/` at `/signflow-extension.zip`.

**Permissions.** `tabCapture` and `activeTab` hear a tab only after you click the icon there. `scripting` adds the signer box. `sidePanel`, `contextMenus` and `storage` do what they say. `mic.js` and `bridge.js` load by themselves only on Meet, Teams, Zoom and our own server.

## Server files (`app/`)
| File | Job |
|---|---|
| `server.mjs` | All routes, access code, checks on who may call |
| `lib/extension.mjs` | Packs the extension |
| `lib/budget.mjs` | Spending limits |
| `lib/family.mjs` | English to avatar clip |
| `lib/intel.mjs` | Meeting report |
| `lib/recap.mjs` | Key points of a call: the model picks line numbers, never writes text |
| `lib/suite.mjs` | Splits documents, compares facts, exports the page |
| `lib/check.mjs`, `lib/embed.mjs`, `lib/embed_remote.mjs` | Finds missing sentences with the bge-m3 model, on this computer or, on a hosted copy, through OpenRouter |
| `lib/seal.mjs` | Sealed ids, so any copy of the server can answer the next request |
| `lib/flag.mjs` | Optional highlights for the interview page |
| `lib/ask.mjs` | "Ask about this page": a language model picks sentence numbers, so answers are the page's own words |
| `public/index.html`, `home.*` | Home page |
| `public/call.*`, `notice.html` | Practice call and practice web page |
| `../api/index.mjs` | Entry point on Vercel. See [DEPLOY.md](DEPLOY.md) |
| `public/meeting.*`, `face.js`, `nmm.js` | Meeting page and the experimental face check |
| `public/suite.*`, `pdf.js`, `scan.js` | Documents page. The PDF becomes Markdown in the browser; only the part the person picks is sent to be signed |
| `public/live.js`, `sign.js`, `voice.js`, `risky.js`, `details.js` | Shared: live signing, recording, sound, words to check |
| `public/shell.js` | Access code box |

The tools for AI assistants (MCP) live in `app/lib/mcp.mjs`, with two ways in:

- `POST /mcp` on the web server: five tools. Making a clip needs the access code, and the answer is a link.
- `mcp/server.mjs` on a person's own computer, over stdio: the same five, plus `read_asl_video`. Clips and pages are saved as files. Signing and reading go through the same server code on a private local port, so the same limits apply and uploads are deleted after reading.

Both speak the 2026-07-28 protocol and the four older versions back to 2024-11-05. There is no extra package.

`mcp/agent.mjs` lets a model from any service with the OpenAI chat format use these tools. It asks the person before any tool that spends credits. `app/lib/model.mjs` holds the settings for that service, and "Ask" uses it too.

## Safety
- The key stays on the server. Tests look for it in everything the browser receives.
- Only our own pages and our own extension may call the API from a browser.
- An access code and credit limits protect the balance. The limits are kept in memory, so they restart with the server.
- Our server stores no video and no sound. Sign-Speak receives both, and the panel says so first.
- Face checks run in the browser. No emotion is guessed and no person is scored.
