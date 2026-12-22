// The signer on the page. The panel sends { signer: "caption" | "play" | "wait", tab, ... }; clips play one after another.
const v = document.querySelector("video"), cap = document.querySelector("#cap"), wait = document.querySelector("#wait"), queue = []; let busy = false, mine;
chrome.runtime.sendMessage({ signer: "hello" }).then(r => { mine = r?.tab; }).catch(() => {});
const tellPanel = signed => signed && chrome.runtime.sendMessage({ signed, tab: mine }).catch(() => {}); addEventListener("pagehide", () => tellPanel("gone"));
const say = t => { wait.textContent = t; wait.hidden = !t; };
async function next() {
  if (busy) return; const c = queue.shift(); if (!c) return; busy = true; cap.textContent = c.text; v.src = c.url; v.hidden = false; v.playbackRate = queue.length > 1 ? 1.25 : 1; say(""); // catch up a little when behind
  const end = () => { v.onended = v.onerror = null; busy = false; tellPanel(c.id); next(); }; v.onended = end; v.onerror = () => { say("This line could not be signed"); end(); }; v.play().catch(end);
}
chrome.runtime.onMessage.addListener((m, _, reply) => { if (!m.signer || (mine && m.tab !== mine)) return; if (m.signer === "caption" && !busy) cap.textContent = m.text; if (m.signer === "wait" && !busy) say(m.text); if (m.signer === "play") { queue.push(m); next(); } if (m.signer === "ping") reply(true); if (m.signer === "clear") queue.length = 0; if (m.signer === "cut") { queue.length = 0; busy = false; v.onended = v.onerror = null; v.pause(); v.hidden = true; cap.textContent = ""; say("Ready to sign"); } });
