// The hero shows both directions with saved clips, one after the other. The clip and the words always belong together.
import { dots } from "./dots.js";
const demo = document.querySelector("#demo"), clip = document.querySelector("#clip"), words = document.querySelector("#words"), pause = document.querySelector("#pause"), still = matchMedia("(prefers-reduced-motion: reduce)").matches;
const WAYS = { sign: ["q1", "Thanks for joining me today. What is your name, and what do you do now?"], speak: ["a1", "My name is Sara. I am a software engineer in Boston."] }; let on = !still, dotted;
function show(way) { demo.dataset.way = way; const [f, t] = WAYS[way]; words.textContent = `“${t}”`; clip.poster = `shots/${f}.jpg`; clip.src = `interview/${f}.mp4`; for (const b of demo.querySelectorAll("[data-way]")) b.setAttribute("aria-pressed", b.dataset.way === way); if (on) clip.play().catch(() => {}); }
clip.onended = () => setTimeout(() => on && show(demo.dataset.way === "sign" ? "speak" : "sign"), 900);
for (const b of demo.querySelectorAll("button[data-way]")) b.onclick = () => show(b.dataset.way);
function set(v) { on = v; document.documentElement.classList.toggle("paused", !on); pause.textContent = on ? "Pause" : "Play"; on ? clip.play().catch(() => {}) : clip.pause(); dotted?.(on); }
pause.onclick = () => set(!on); show("sign"); set(on); dots(document.querySelector("#signer")).then(f => { dotted = f; f(on); });
// Feature videos play only while they are on screen. Pressing pause keeps that one paused. With "reduce motion" on, nothing starts by itself.
const seen = new IntersectionObserver(all => { for (const { target: v, isIntersecting } of all) isIntersecting && !v.dataset.off ? v.play().catch(() => {}) : v.pause(); }, { threshold: 0.4 });
for (const v of document.querySelectorAll(".film video")) {
  const b = v.nextElementSibling, name = b.getAttribute("aria-label").replace(/^Play/, ""), show = () => { b.setAttribute("aria-label", (v.paused ? "Play" : "Pause") + name); b.querySelector("use").setAttribute("href", "icons.svg#" + (v.paused ? "play" : "pause")); };
  if (still) v.dataset.off = 1; v.onplay = v.onpause = show; b.onclick = () => { if (v.paused) { delete v.dataset.off; v.play().catch(() => {}); } else { v.dataset.off = 1; v.pause(); } }; seen.observe(v);
}
