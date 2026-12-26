# Sources, rights and use of AI

What SignFlow uses, where it comes from, and what happens to people's data.

## 1. Sign-Speak
All signing, sign reading, captions and voices come from the [Sign-Speak API](https://sign-speak.com).

| Model | Used for |
|---|---|
| `iris.5.glance` | Reading signing, live and recorded |
| `iris.5.glimpse` | Quick drafts while someone is still signing |
| `slg.3.md` | The signing avatar |
| `asr.1` | Captions from speech |

Avatar clips and voices in this repository were made with it, and its terms apply to them. We trained no model on them.

## 2. Test data
| Source | Used for | Terms |
|---|---|---|
| [2M-Flores-ASL](https://huggingface.co/datasets/facebook/2M-Flores-ASL), Meta | Recorded ASL by human interpreters, with English. The videos are not in this repository | CC BY-SA 4.0 |
| [Belebele](https://huggingface.co/datasets/facebook/belebele), Meta | Questions about the same texts | CC BY-SA 4.0 |

The course page, the meeting and the people in our demos are made up.

## 3. Other models
| Model | Used for | Where it runs |
|---|---|---|
| bge-m3 | Comparing sentences by meaning | On this computer, or through OpenRouter on a hosted copy |
| Claude Haiku 5.5 | Optional: picks which page sentences answer a question, and highlights odd phrases. It never writes the answer | OpenRouter |
| MediaPipe face landmarker | The experimental face check | In the browser |
| tesseract.js | Reading scanned PDFs | In the browser |

## 4. Your video, sound and text
- Video and sound go to Sign-Speak to be translated. Its terms allow it to use them to improve its models. The extension says so before the camera opens.
- Our server passes them on and keeps neither.
- With `OPENROUTER_API_KEY` set, some text goes to OpenRouter (or, with `MODEL_BASE_URL` set, "Ask" and the answers go to that service): the page and question for "Ask", answers on the practice interview page, and, on a hosted copy, the text compared with a video.
- PDFs are read in the browser. Only the part you pick is sent.

## 5. How AI was used to build this
AI assistants helped write the code, the tests and the documents. The demo narration and music were made with ElevenLabs. Test numbers come from saved result files, not from an AI's summary.

Licences of icons, logos, fonts and libraries: [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md).
