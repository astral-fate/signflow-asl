// Tracks one face in a video element, inside the browser. No picture leaves this file. Uses the same model and maths as experiments/e15_nmm_eval.
import { frame, signals } from "./nmm.js";
let model;
const load = () => model ??= (async () => {
  const { FaceLandmarker, FilesetResolver } = await import("/vendor/vision/vision_bundle.mjs");
  return FaceLandmarker.createFromOptions(await FilesetResolver.forVisionTasks("/vendor/vision/wasm"), { baseOptions: { modelAssetPath: "/models/face_landmarker.task" }, runningMode: "VIDEO", numFaces: 1, outputFaceBlendshapes: true, outputFacialTransformationMatrixes: true });
})().catch(e => { model = undefined; throw e; });
export const warm = load;
let clock = 0; // the model needs a clock that never goes back, even when a new video starts
export async function track(video, onFrame = () => {}) {
  const lm = await load(), frames = [], c = document.createElement("canvas"), g = c.getContext("2d", { willReadFrequently: true }); let on = true, lost = 0, near = true, last = -1; const began = performance.now();
  (function step() {
    if (!on) return; requestAnimationFrame(step); const now = performance.now() / 1000; if (video.readyState < 2 || video.currentTime === last || now - (frames.at(-1)?.t ?? 0) < 1 / 30) return; last = video.currentTime;
    const w = video.videoWidth, h = video.videoHeight, [x, y, cw, ch] = near ? [0, 0, w, h] : [w * .3, 0, w * .4, h / 2]; // a signer far from the camera is found by looking closer
    c.width = Math.min(640, cw); c.height = c.width * ch / cw; g.drawImage(video, x, y, cw, ch, 0, 0, c.width, c.height); clock = Math.max(clock + 1, Math.round(performance.now())); const r = lm.detectForVideo(c, clock), b = r.faceBlendshapes?.[0];
    if (b) { const d = r.facialTransformationMatrixes[0].data; lost = 0; frames.push(frame(now, Object.fromEntries(b.categories.map(k => [k.categoryName, k.score])), [0, 1, 2, 3].map(i => [0, 1, 2, 3].map(j => d[j * 4 + i])))); }
    else { frames.push({ t: now }); if (++lost > 8) { near = !near; lost = 0; } }
    onFrame(frames);
  })();
  return { frames, signals: () => signals(frames), fps: () => { const s = performance.now() / 1000 - 2, n = frames.filter(f => f.t > s).length; return performance.now() - began > 2500 ? Math.round(n / 2) : null; }, stop() { on = false; return frames; } };
}
