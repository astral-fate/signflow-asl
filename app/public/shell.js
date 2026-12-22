// Small helpers shared by the SignFlow pages: safe page building, the access code, and the server's state.
import { api } from "./live.js";
export const $ = q => document.querySelector(q);
// h("p", { class: "x", onclick }, "text", node). Text is never read as HTML.
export function h(tag, props = {}, ...kids) { const e = document.createElement(tag); for (const [k, v] of Object.entries(props)) if (k.startsWith("on")) e[k] = v; else if (v === true) e.setAttribute(k, ""); else if (v !== false && v != null) e.setAttribute(k, v); e.append(...kids.flat().filter(k => k != null && k !== false)); return e; }
export const post = async (path, o) => api(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(o) });
export const health = () => api("/health").then(r => r.json()).catch(() => ({ mode: "sample" }));
// Call before anything that spends credits. Resolves when the server will accept it, or throws a message fit to show.
export async function unlock() {
  const s = await health(); if (s.mode !== "live") throw new Error("Live signing is off right now. The demos still work."); if (!s.access_code || (sessionStorage.code && await post("/access", {}).then(() => true, () => false))) return;
  const err = h("p", { class: "err", role: "alert" }), input = h("input", { id: "code", autocomplete: "off", required: true }), d = h("dialog", { "aria-labelledby": "codeH" }, h("form", {}, h("h2", { id: "codeH" }, "Enter your access code"), h("p", {}, "Live signing needs a code. The demos don’t."), h("label", { for: "code" }, "Access code"), input, err, h("div", { class: "row" }, h("button", { class: "main" }, "Unlock"), h("button", { type: "button", onclick: () => d.close() }, "Cancel"))));
  document.body.append(d); d.showModal();
  return new Promise((ok, no) => { let done = false; d.onclose = () => { d.remove(); done ? ok() : no(new Error("Live signing is still locked. The demos still work.")); }; d.querySelector("form").onsubmit = async e => { e.preventDefault(); sessionStorage.code = input.value.trim(); try { await post("/access", {}); done = true; d.close(); } catch (x) { delete sessionStorage.code; err.textContent = x.message; } }; });
}
export const clock = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
