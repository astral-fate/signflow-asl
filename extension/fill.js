// Fills in the form on the open page, one question at a time: the avatar signs the question, the person signs or types the answer, checks it, and puts it on the page. SignFlow never sends the form.
import { signer } from "./sign.js"; import { risky } from "./risky.js"; import { differ } from "./details.js"; import { fit, tell, question } from "./answer.js";
const $ = q => document.querySelector(q), show = (q, on) => $(q).hidden = !on, el = (tag, o = {}, ...kids) => { const e = Object.assign(document.createElement(tag), o); e.append(...kids); return e; };
const YOURS = { private: "Fill this one in on the page yourself. SignFlow never touches passwords, cards or private numbers.", agree: "This one is your agreement, so it is yours to tick or sign on the page.", page: "This box works only on the page. Fill it in there." };
export function filler({ target, play, halt, clipOf, oops, before }) {
  let port, list = [], at = 0, done = new Map(), cam, turn = 0, seen = 0, waiting; const f = () => list[at];
  function unsee() { seen++; const v = $("#fmirror"); v.pause(); v.removeAttribute("src"); show("#fmirror", false); $("#fseen").textContent = ""; $("#fsee").disabled = false; }
  function close(text) { turn++; const p = port; port = null; p?.disconnect(); waiting?.({ gone: true }); cam?.end(); unsee(); if (!$("#form").hidden) halt(); list = []; done = new Map(); $("#fbox").replaceChildren(); $("#flist").replaceChildren(); show("#form", false); $("#p0").classList.remove("filling"); if (text) oops(new Error(text)); }
  async function open() {
    oops(); close(); before(); const mine = turn, b = $("#fill"); b.disabled = true;
    try {
      const tab = await target(); await chrome.scripting.executeScript({ target: { tabId: tab }, files: ["form.js"] }); const p = port = chrome.tabs.connect(tab, { name: "signflow-form", frameId: 0 });
      const fields = await new Promise((ok, no) => { p.onMessage.addListener(m => { if (m.fields) ok(m.fields); if (m.put) waiting?.(m); }); p.onDisconnect.addListener(() => { no(new Error("The page changed. Please try again.")); if (port === p) { port = null; close("The page changed. Press “Fill in a form in ASL” to go on."); } }); });
      if (mine !== turn) return; list = fields.filter(x => !x.has); if (!list.length) { close(fields.length ? "Every question we can see here is already filled in." : "We found no form on this page. Some sites build their forms in a way SignFlow can’t read."); return; }
      cam ??= signer($("#fstage"), { label: "Sign your answer", onText: read, onState: on => { if (on) { halt(); oops(); $("#fread").textContent = ""; } } }); show("#form", true); $("#p0").classList.add("filling"); step(0);
    } catch (e) { if (mine === turn) { close(); oops(e); } } finally { b.disabled = false; }
  }
  const box = () => $("#fbox").querySelector("textarea,select,input"), picked = () => $("#fbox").querySelector("input[type=radio]:checked");
  function value() { const x = f(); if (x.kind === "choice" || x.kind === "check") { const v = x.options?.length > 8 ? box().value : picked()?.value ?? ""; return v === "" ? null : x.kind === "check" ? v === "1" : +v; } const v = box().value; return x.kind === "text" ? v.trim() || null : v || null; }
  function fill(v) { const x = f(); if (x.kind === "check" || x.kind === "choice" && x.options.length <= 8) { for (const r of $("#fbox").querySelectorAll("input")) r.checked = v !== null && r.value === String(+v); } else box().value = v ?? ""; look(); }
  function look() { unsee(); const x = f(), v = value(); $("#flook").replaceChildren(...(v === null || x.kind !== "text" || x.typed ? [] : [...new Set(risky(v).map(d => d.text))].map(w => el("li", { className: "chip look", textContent: "Check: " + w })))); }
  function boxes(x) {
    const pick = (t, v) => el("label", { className: "pick" }, el("input", { type: "radio", name: "fpick", value: v }), el("span", { textContent: t }));
    if (x.kind === "check") return [pick("Yes", 1), pick("No", 0)]; if (x.kind === "choice" && x.options.length <= 8) return x.options.map(pick);
    if (x.kind === "choice") return [el("select", { ariaLabel: x.label }, el("option", { value: "", textContent: "Choose one" }), ...x.options.map((o, i) => el("option", { value: i, textContent: o })))];
    return [x.kind === "text" && !x.typed ? el("textarea", { rows: 3, ariaLabel: x.label, placeholder: "Sign it, or type it here" }) : el("input", { type: x.kind === "text" ? "text" : x.kind, step: x.kind === "number" ? "any" : "", ariaLabel: x.label, autocomplete: "off" })];
  }
  function step(i) {
    oops(); cam.end(); cam.cue(""); at = i; const x = f(); $("#fread").textContent = ""; show("#ftwo", false); show("#fdone", !x); show("#fanswer", x && !x.yours); show("#fskip", x); show("#fask", x); show("#fback", i > 0); unsee();
    if (!x) return finish(); port?.postMessage({ do: "mark", id: x.id }); $("#fcount").textContent = `Question ${i + 1} of ${list.length}`; $("#flabel").textContent = x.label; $("#fskip").textContent = x.yours ? "Next" : "Skip";
    $("#fnote").textContent = x.yours ? YOURS[x.yours] : x.typed ? "Names and addresses are easy to misread, so please type this one." : ""; show("#fstage", !x.yours && !x.typed); show("#fsee", !x.typed); $("#fbox").replaceChildren(...(x.yours ? [] : boxes(x))); $("#flook").replaceChildren(); if (!x.yours && done.has(x.id)) fill(done.get(x.id));
    $("#flabel").focus(); play(question(x));
  }
  function finish() {
    halt(); port?.postMessage({ do: "unmark" }); $("#fcount").textContent = "That was the last question"; $("#flabel").textContent = "Read it through, then send it yourself"; $("#fnote").textContent = "The button on the page is yours to press. SignFlow never sends a form."; $("#flabel").focus();
    $("#flist").replaceChildren(...list.map((x, i) => { const b = el("button", { type: "button", textContent: x.yours ? "Show" : "Change", ariaLabel: `${x.yours ? "Show" : "Change"}: ${x.label}` }); b.onclick = () => step(i); return el("li", {}, el("div", {}, el("small", { textContent: x.label }), el("b", { textContent: done.has(x.id) ? tell(x, done.get(x.id)) : x.yours ? "Yours to do on the page" : "Not filled in" })), b); }));
  }
  function read(text, clip, draft) {
    const x = f(); if (!x) return; const v = fit(x, text), words = differ(draft, text); fill(v); $("#fread").textContent = x.kind === "text" ? "Is this what you signed? Fix it if you need to." : v === null ? `SignFlow read: “${text}” We are not sure which answer that is. Please choose it below.` : `SignFlow read: “${text}” Is the answer below right?`;
    show("#ftwo", words.length > 0); $("#ftwo").textContent = words.length ? `SignFlow read this two ways. Check: ${words.join(", ")}. The first reading was: “${draft}”` : ""; (picked() || box() || $("#fput")).focus();
  }
  $("#fill").onclick = open; $("#fquit").onclick = () => close(); $("#fback").onclick = () => step(at - 1); $("#fskip").onclick = () => step(at + 1); $("#fask").onclick = () => play(question(f())); $("#fbox").oninput = look;
  $("#fsee").onclick = async () => {
    const x = f(), v = value(); if (v === null) return box()?.focus(); unsee(); oops(); halt(); const mine = seen, live = () => mine === seen, bad = () => { if (live()) { unsee(); oops(new Error("That could not be signed. Please try again.")); } }; $("#fsee").disabled = true; $("#fseen").textContent = "Making the signs. This takes about 10 seconds…";
    try { const url = await clipOf(tell(x, v)); if (!live()) return; const m = $("#fmirror"); m.onplaying = () => live() && ($("#fseen").textContent = "The avatar can make mistakes too. If it looks wrong, fix the answer or sign again."); m.onerror = () => m.src && bad(); m.src = url; show("#fmirror", true); await m.play().catch(() => {}); } catch (e) { if (live()) { unsee(); oops(e); } } if (live()) $("#fsee").disabled = false;
  };
  $("#fanswer").onsubmit = async e => {
    e.preventDefault(); const x = f(), v = value(), mine = turn, here = at; oops(); if (v === null) { oops(new Error("There is no answer yet. Sign it, or fill it in below.")); return box()?.focus(); } if (x.max && x.kind === "text" && v.length > x.max) return oops(new Error(`This box on the page takes up to ${x.max} letters. Yours has ${v.length}.`));
    $("#fput").disabled = true; halt(); const key = crypto.randomUUID(), got = await new Promise(ok => { waiting = m => (m.gone || m.put === key) && ok(m); setTimeout(ok, 3000, {}); port?.postMessage({ do: "put", key, id: x.id, value: v }); }); waiting = null; $("#fput").disabled = false; if (mine !== turn || here !== at) return;
    if (got.gone) return oops(new Error("That question is no longer on the page. Close the form and start again.")); if (!got.ok) { done.delete(x.id); return oops(new Error("The page did not take that answer. Please fill this one in on the page yourself.")); }
    done.set(x.id, v); if (got.note) { $("#fskip").textContent = "Next"; return oops(new Error(`The page says: “${got.note}”`)); } step(at + 1);
  };
  return { close, rest: () => { cam?.end(); $("#fmirror").pause(); } };
}
