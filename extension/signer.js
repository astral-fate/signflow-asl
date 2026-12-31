// The signer on the page. The panel sends { signer: "caption" | "play" | "wait", tab, ... }; clips play one after another.
const v = document.querySelector("video"), cap = document.querySelector("#cap"), wait = document.querySelector("#wait"), queue = []; let busy = false, mine, feed;
chrome.runtime.sendMessage({ signer: "hello" }).then(r => { mine = r?.tab; }).catch(() => {});
const tellPanel = signed => signed && chrome.runtime.sendMessage({ signed, tab: mine }).catch(() => {}); addEventListener("pagehide", () => tellPanel("gone"));
const say = t => { wait.textContent = t; wait.hidden = !t; };
// Live signing: the panel passes its picture on over a connection that never leaves this computer.
function unplug() { feed?.close(); feed = null; if (v.srcObject) { v.srcObject = null; v.hidden = true; } }
async function plug(sdp) {
  const pc = new RTCPeerConnection(), old = feed; feed = pc; pc.ontrack = e => { queue.length = 0; busy = false; v.onended = v.onerror = null; v.removeAttribute("src"); v.srcObject = new MediaStream([e.track]); v.playbackRate = 1; v.hidden = false; v.play().catch(() => {}); say(""); old?.close(); };
  await pc.setRemoteDescription({ type: "offer", sdp }); await pc.setLocalDescription(await pc.createAnswer()); await gathered(pc); return pc.localDescription.sdp;
}
const gathered = pc => new Promise(ok => { const done = () => pc.iceGatheringState === "complete" && ok(); pc.onicegatheringstatechange = done; done(); setTimeout(ok, 1500); });
async function next() {
  if (busy) return; const c = queue.shift(); if (!c) return; busy = true; unplug(); cap.textContent = c.text; v.src = c.url; v.hidden = false; v.playbackRate = queue.length > 1 ? 1.25 : 1; say(""); // catch up a little when behind
  const end = () => { v.onended = v.onerror = null; busy = false; tellPanel(c.id); next(); }; v.onended = end; v.onerror = () => { say("This line could not be signed"); end(); }; v.play().catch(end);
}
chrome.runtime.onMessage.addListener((m, _, reply) => { if (!m.signer || (mine && m.tab !== mine)) return; if (m.signer === "caption" && !busy) cap.textContent = m.text; if (m.signer === "wait" && !busy) say(m.text); if (m.signer === "live") { plug(m.sdp).then(reply, () => reply(null)); return true; } if (m.signer === "words" && feed) { cap.textContent = m.text; cap.scrollTop = cap.scrollHeight; } if (m.signer === "off") { unplug(); if (!busy) say("Ready to sign"); } if (m.signer === "play") { queue.push(m); next(); } if (m.signer === "ping") reply(true); if (m.signer === "clear") queue.length = 0; if (m.signer === "cut") { queue.length = 0; unplug(); busy = false; v.onended = v.onerror = null; v.pause(); v.hidden = true; cap.textContent = ""; say("Ready to sign"); } });
