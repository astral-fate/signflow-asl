// Runs only on a page the person asked SignFlow to read. Puts a hand beside each paragraph and highlights the sentence being signed.
// It lives as long as the side panel's connection: close the panel and the page is as it was.
(() => {
  if (globalThis.signflowPage) return; globalThis.signflowPage = true;
  const PICK = "h1,h2,h3,h4,p,li,blockquote,dd,dt,td,th,figcaption", SKIP = "nav,header,footer,aside,form,script,style,noscript,button,select,textarea,[contenteditable=true],[aria-hidden=true],[role=navigation],[role=banner],[role=contentinfo],sup.reference,.mw-editsection,#signflow-signer";
  const HAND = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 11V6a2 2 0 0 0-4 0M14 10V4a2 2 0 0 0-4 0v2M10 10.500V6a2 2 0 0 0-4 0v8"/><path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.800 0-4.500-.86-5.990-2.340l-3.600-3.600a2 2 0 0 1 2.830-2.820L7 15"/></svg>';
  let blocks = [], hands = [], port;
  const nodes = el => { const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), out = []; for (let n; (n = w.nextNode());) { const skip = n.parentElement.closest(SKIP); if (!skip || !el.contains(skip)) out.push(n); } return out; };
  const text = el => nodes(el).map(n => n.data).join("");
  function find() {
    const root = [...document.querySelectorAll("main,[role=main],article")].sort((a, b) => b.innerText.length - a.innerText.length)[0], from = root?.innerText.length > 200 ? root : document.body, all = [...from.querySelectorAll(PICK)];
    return all.filter(el => { if (el.querySelector(PICK) || !el.checkVisibility({ visibilityProperty: true, opacityProperty: true })) return false; const out = el.closest(SKIP); if (out && from.contains(out)) return false; const t = text(el).trim(); return t.length >= (/^H/.test(el.tagName) ? 3 : /^T[DH]$/.test(el.tagName) ? 40 : 12); }).slice(0, 400);
  }
  function clear() { CSS.highlights?.delete("signflow"); }
  function off() { clear(); hands.forEach(h => h.remove()); hands = []; }
  function on() {
    off(); blocks = find();
    blocks.forEach((el, id) => {
      const host = document.createElement("span"), root = host.attachShadow({ mode: "closed" }), b = document.createElement("button"); host.className = "signflow-hand"; host.style.cssText = "all:initial;display:inline-block;vertical-align:middle;margin:0 8px 0 0;user-select:none";
      b.type = "button"; b.innerHTML = HAND; b.setAttribute("aria-label", "Sign this: " + text(el).trim().slice(0, 60)); b.title = "Sign this";
      b.style.cssText = "all:initial;box-sizing:border-box;display:inline-grid;place-items:center;width:30px;height:30px;border-radius:50%;background:#1d4ed8;color:#fff;cursor:pointer;box-shadow:0 2px 6px #0004"; b.onfocus = () => b.style.outline = b.matches(":focus-visible") ? "3px solid #ffb000" : ""; b.onblur = () => b.style.outline = "";
      b.onclick = e => { e.preventDefault(); e.stopPropagation(); if (e.isTrusted) port?.postMessage({ pick: id, text: text(el) }); }; // a page cannot press it by itself
      root.append(b); el.prepend(host); hands.push(host);
    });
  }
  function mark({ id, at, end }) {
    clear(); const el = blocks[id]; if (!el?.isConnected) return; const r = new Range(); let n = 0, open = false;
    for (const t of nodes(el)) { const next = n + t.length; if (!open && at < next) { r.setStart(t, at - n); open = true; } if (open && end <= next) { r.setEnd(t, end - n); break; } n = next; }
    if (!open) return; CSS.highlights?.set("signflow", new Highlight(r)); const b = r.getBoundingClientRect(); if (b.top < 70 || b.bottom > innerHeight - 40) el.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }
  chrome.runtime.onConnect.addListener(p => {
    if (p.name !== "signflow-page") return; port = p; p.onDisconnect.addListener(() => { if (port === p) { port = null; off(); } });
    p.onMessage.addListener(m => { if (m.do === "on") { on(); p.postMessage({ ready: true, blocks: blocks.map((el, id) => ({ id, text: text(el), head: /^H/.test(el.tagName) })) }); } if (m.do === "read") p.postMessage({ blocks: blocks.map((el, id) => ({ id, text: el.isConnected ? text(el) : "", head: /^H/.test(el.tagName) })) }); if (m.do === "mark") mark(m); if (m.do === "clear") clear(); });
  });
})();
