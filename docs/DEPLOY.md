# Put SignFlow online

The pages are static files. The API is one function, `api/index.mjs`. Vercel may answer each request from a different copy of the server, so calls and clips are carried in sealed ids instead of memory (`app/lib/seal.mjs`, tested in `tests/copies.test.mjs`).

1. `npm i -g vercel`, then `vercel login` and `vercel link`.
2. `vercel env add NODEJS_HELPERS production` with the value `0`. Our server reads requests itself.
3. `vercel deploy --prod`. Without keys the site runs in **sample mode**: demos only, no cost.
4. For live signing, fill in `.env`, then run `node scripts/deploy/set_secrets.mjs` and deploy again. It never shows a value. It makes a visitor access code and saves it in `.env` as `LIVE_ACCESS_CODE`.

| Setting | Meaning |
|---|---|
| `SIGN_SPEAK_API_KEY` | Live signing. Use a separate key with its own credit limit |
| `ACCESS_CODE` | **Required.** Without it the site stays in sample mode |
| `OPENROUTER_API_KEY` | "Ask about this page", and comparing documents |
| `MODEL_BASE_URL`, `MODEL_API_KEY`, `MODEL_NAME` | Optional. Any other model service that speaks the OpenAI chat format, in place of OpenRouter for "Ask". Comparing documents on a hosted copy still uses `OPENROUTER_API_KEY` |
| `CREDIT_LIMIT`, `VISITOR_LIMIT` | Counted by each copy of the server, so the limit on the key is the real ceiling |

Limits on Vercel: 4.5 MB for one upload, so recordings are made smaller to fit. Live signing is not affected: that video goes straight from the browser to Sign-Speak.

To run it anywhere else: `docker build -t signflow . && docker run -p 7860:7860 --env-file .env signflow`. The Docker image has not been tested on a real host.
