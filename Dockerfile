# The website and the extension download. Set SIGN_SPEAK_API_KEY and ACCESS_CODE as secrets on the host; without a key only the demos run.
FROM node:22-bookworm-slim
WORKDIR /srv
ENV HOST=0.0.0.0 PORT=7860 MODEL_DIR=/srv/model NODE_ENV=production WARM_SEARCH=1
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY app/lib app/lib
RUN node -e "import('./app/lib/embed.mjs').then(m=>m.warm()).then(()=>process.exit(0),e=>{console.error(e);process.exit(1)})"
COPY app app
COPY extension extension
USER node
EXPOSE 7860
CMD ["npm","start"]
