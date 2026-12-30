// Runs only after the person presses "Fill in a form in ASL". Finds the questions on the page and writes an answer when the panel says so. It never presses Submit.
(() => {
  if (globalThis.signflowForm) return; globalThis.signflowForm = true;
  const clean = t => (t || "").replace(/\s+/g, " ").replace(/\s*\*\s*$/, "").trim(), SKIP = "nav,header,footer,[role=search],[role=navigation],[aria-hidden=true],[inert],#signflow-signer";
  const SECRET = /password|passcode|\bpin\b|card number|\bcvv\b|\bcvc\b|security code|social security|\bssn\b|passport|\biban\b|routing|account number|bank|verification code|one.time code/i, SIGN = /\b(agree|accept|consent|terms|certify|signature)\b/i;
  const TYPED = /\b(name|e-?mail|address|street|city|town|zip|post ?code|postal|phone|mobile|telephone|website|url)\b/i;
  const words = node => { const c = node.cloneNode(true); c.querySelectorAll("input,select,textarea,button,script,style,[role=radio]").forEach(x => x.remove()); return clean(c.textContent); };
  const byId = (el, a) => clean((el.getAttribute(a) || "").split(/\s+/).map(i => i && document.getElementById(i)).filter(Boolean).map(words).join(" "));
  const own = el => byId(el, "aria-labelledby") || clean(el.getAttribute("aria-label")) || clean([...(el.labels || [])].map(words).join(" "));
  const group = el => { const g = el.closest("fieldset,[role=radiogroup],[role=group]"); return g ? byId(g, "aria-labelledby") || clean(g.getAttribute("aria-label")) || clean(g.querySelector("legend") && words(g.querySelector("legend"))) : ""; };
  const seen = el => { if (!el.checkVisibility({ visibilityProperty: true, opacityProperty: true })) return false; const b = el.getBoundingClientRect(); return b.width > 2 && b.height > 2 && b.right + scrollX > 0 && b.bottom + scrollY > 0; };
  const shown = el => seen(el) || [...(el.labels || [])].some(seen); // styled radio buttons are often invisible, but their labels are not
  let list = [], port, ring;
  function find() {
    const out = [], radios = new Set();
    for (const el of document.querySelectorAll("input,select,textarea,[role=radiogroup]")) {
      if (el.closest(SKIP) || el.disabled || el.readOnly || !shown(el)) continue; const type = el.tagName === "INPUT" ? el.type : el.tagName.toLowerCase(), form = el.form || el.closest("form") || document.body;
      if (["hidden", "submit", "button", "reset", "image", "search", "range", "color"].includes(type)) continue;
      if (el.getAttribute("role") === "radiogroup") { const o = [...el.querySelectorAll("[role=radio]")]; if (!o.length || el.querySelector("input[type=radio]")) continue; out.push({ form, els: o, box: el, kind: "choice", label: byId(el, "aria-labelledby") || clean(el.getAttribute("aria-label")), options: o.map(x => own(x) || clean(x.textContent)), has: o.some(x => x.getAttribute("aria-checked") === "true") }); continue; }
      if (type === "radio") { if (radios.has(el)) continue; const all = el.name ? [...document.querySelectorAll("input[type=radio]")].filter(x => x.name === el.name && x.form === el.form) : [el]; all.forEach(x => radios.add(x)); const o = all.filter(x => !x.disabled && shown(x)); out.push({ form, els: o, box: el.closest("fieldset,[role=radiogroup]") || el.labels?.[0] || el, kind: "choice", label: group(el) || clean(el.name), options: o.map(x => own(x) || clean(x.value)), has: o.some(x => x.checked) }); continue; }
      const label = own(el) || clean(el.placeholder) || clean(el.title) || clean(el.name), f = { form, els: [el], box: el, label, has: type === "checkbox" ? el.checked : Boolean(el.value) }, auto = el.autocomplete || "";
      if (type === "password" || type === "file" || /^cc-|one-time-code|password/.test(auto) || SECRET.test(label + " " + el.name)) f.yours = "private";
      else if (type === "checkbox") { const g = group(el); f.box = el.labels?.[0] || el; f.kind = "check"; if (SIGN.test(label)) f.yours = "agree"; if (g && g !== label) f.label = `${g}: ${label}`; }
      else if (el.tagName === "SELECT") { if (el.multiple) f.yours = "page"; f.kind = "choice"; f.opts = [...el.options].filter((o, i) => !o.disabled && o.value !== "" && clean(o.text) && !(i === 0 && /^(?:-|—|please|choose|select|open this|pick)/i.test(clean(o.text)))); f.options = f.opts.map(o => clean(o.text)); const now = el.selectedOptions[0]; f.has = f.opts.includes(now) && el.selectedIndex > 0; }
      else if (["date", "time", "number"].includes(type)) f.kind = type; else if (["month", "week", "datetime-local"].includes(type) || el.getAttribute("role") === "combobox") f.yours = "page";
      else { f.kind = "text"; f.long = el.tagName === "TEXTAREA"; f.typed = ["email", "tel", "url"].includes(type) || /name|address|postal|email|tel|bday/.test(auto) || TYPED.test(label); if (el.maxLength > 0) f.max = el.maxLength; }
      if (f.kind === "text" && /signature/i.test(label)) f.yours = "agree"; out.push(f);
    }
    for (const f of out.splice(0)) if (!/^search\b/i.test(f.label)) out.push(f); for (const f of out) if (!f.label) { f.label = "A box with no name"; f.yours ||= "page"; } // never left out quietly
    // a page can hold a search box, a newsletter box and the real form: take the one with the most questions
    const by = new Map(); for (const f of out.filter(f => f.yours || f.kind !== "choice" || f.options.length)) by.set(f.form, [...(by.get(f.form) || []), f]); return ([...by.values()].sort((a, b) => b.length - a.length)[0] || []).slice(0, 60);
  }
  function unmark() { if (ring) { ring.el.style.outline = ring.a; ring.el.style.outlineOffset = ring.b; if (!ring.el.getAttribute("style")) ring.el.removeAttribute("style"); } ring = null; }
  function mark(f) { unmark(); const el = f?.box; if (!el?.isConnected) return; ring = { el, a: el.style.outline, b: el.style.outlineOffset }; el.style.outline = "4px solid #1d4ed8"; el.style.outlineOffset = "4px"; el.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); }
  function put(f, value) {
    const el = f.els[0]; if (!f.els.every(e => e.isConnected)) return { gone: true }; const say = () => { for (const t of ["input", "change"]) el.dispatchEvent(new Event(t, { bubbles: true })); };
    if (f.kind === "choice" && !f.opts) { const e = f.els[value]; if (!e) return { ok: false }; e.click(); return { ok: e.checked ?? e.getAttribute("aria-checked") === "true" }; }
    if (f.kind === "check") { if (el.checked !== value) el.click(); return { ok: el.checked === value }; }
    if (f.opts) { const o = f.opts[value]; if (!o) return { ok: false }; o.selected = true; say(); return { ok: o.selected }; }
    el.value = value; say(); const ok = el.value === value || el.value.replace(/\r?\n/g, "\n") === value; return { ok, note: ok && !el.validity.valid ? clean(el.validationMessage).slice(0, 160) : "" };
  }
  chrome.runtime.onConnect.addListener(p => {
    if (p.name !== "signflow-form") return; port = p; p.onDisconnect.addListener(() => { if (port === p) { port = null; unmark(); } }); list = find();
    p.onMessage.addListener(m => { if (m.do === "mark") mark(list[m.id]); if (m.do === "unmark") unmark(); if (m.do === "put" && list[m.id] && !list[m.id].yours) p.postMessage({ put: m.key, ...put(list[m.id], m.value) }); });
    p.postMessage({ fields: list.map((f, id) => ({ id, label: f.label.slice(0, 300), kind: f.kind, yours: f.yours || "", typed: Boolean(f.typed), long: Boolean(f.long), has: f.has, max: f.max, options: f.options?.slice(0, 80).map(o => o.slice(0, 120)) })) });
  });
})();
