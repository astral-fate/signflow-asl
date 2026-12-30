# E28: signing by Certified Deaf Interpreters

Written on 30 Dec 2026, before any clip was read.

**Question:** when a Certified Deaf Interpreter signs, does "Sign to speech" keep the meaning?

**Clips:** 20 from [FLEURS-ASL](https://www.kaggle.com/datasets/googleai/fleurs-asl) (Google, CC BY-SA 4.0), 4 from each of its 5 interpreters. `pick.py` draws them at random (seed 28) from sentences lasting 5 to 20 seconds, each from a different video. No clip is swapped after its result is seen.

**Run:** the extension in Chrome, on the practice call, with the real Sign-Speak. Each clip takes the webcam's place through the "sample signer" route. One try each. A clip is tried again only if no text came back, and that is counted.

**Score**, reading against the English sentence that was signed:
- **Kept:** same main point, and every number, date, name, "not", and who did what is right. Different wording is fine.
- **Partly:** same main point, but a detail is lost or wrong.
- **Wrong:** the main point is lost or changed, or no text came back.

Two language models from different companies score each clip without seeing each other's score. Where they disagree, the lower score counts. Every sentence and score is in the results file.

**Added after the run:** the two scorers are GLM-5.2 (through Adaption) and gpt-oss-120b (through Groq). We had planned Claude Opus 5.6 and GPT-5.6, but the OpenRouter credit ran out before they scored anything. The readings had been seen by then; no score had. The scoring rules did not change.

**Result:** 4 kept, 8 partly, 8 wrong. 3.0 credits. See section E28 in `EVALUATION.md`.

**Limits:** interpreters translated written sentences, alone, in recordings. They did not use SignFlow. Some differences may come from the translation into ASL. Their faces stay out of everything we publish, as the dataset asks.
