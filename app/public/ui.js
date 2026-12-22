// Small helpers shared by the family, school and update pages.
import { api } from "./live.js"; import { details } from "./details.js";
export const post = async (path, o, headers = {}) => (await api(path, { method: "POST", headers, body: JSON.stringify(o) })).json();
export const el = (tag, props = {}, ...kids) => { const { data, ...p } = props, e = Object.assign(document.createElement(tag), p); Object.assign(e.dataset, data); e.append(...kids.filter(k => k != null)); return e; };
export function player(clip, label) { const v = el("video", { src: `/api/clip/${clip}`, controls: true, muted: true, playsInline: true, autoplay: !matchMedia("(prefers-reduced-motion: reduce)").matches, preload: "auto" }); v.setAttribute("aria-label", label); return v; }
// Days, times, numbers and "not" must each be pressed before `button` works.
export function checks(box, button, text, show = d => d.text) {
  const seen = new Set(), list = details(text).filter(d => { const s = show(d); return !seen.has(s) && seen.add(s); }), left = new Set(list); button.disabled = left.size > 0;
  box.replaceChildren(...list.map(d => { const b = el("button", { type: "button", className: "tick", textContent: show(d) }); b.setAttribute("aria-pressed", "false"); b.onclick = () => { const on = left.has(d); on ? left.delete(d) : left.add(d); b.setAttribute("aria-pressed", on); button.disabled = left.size > 0; }; return b; }));
  box.parentElement.hidden = !list.length; return list.length;
}
export const homeText = fetch("home.json").then(r => r.json());
export const problem = (t, e) => t.err[e.code] || t.err.other;
