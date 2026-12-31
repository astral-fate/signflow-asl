// One live signing call, relayed through our server so no Sign-Speak key or token reaches the browser.
// A link can carry the access code as #code=... It stays in this tab and is only ever sent to our own server.
// The extension sets SIGNFLOW_SERVER; on our own pages the address is the page's own.
const HOST = globalThis.SIGNFLOW_SERVER || "";
const given = new URLSearchParams(location.hash.slice(1)).get("code"); if (given) { sessionStorage.code = given; history.replaceState(null, "", location.pathname + location.search); }
export async function api(path, init) {
  const r = await fetch(HOST + "/api" + path, sessionStorage.code ? { ...init, headers: { ...init?.headers, "X-Access-Code": sessionStorage.code } } : init);
  if (r.status === 413) throw new Error("That video is too large. Try a shorter one.");
  if (!r.ok) { const e = (await r.json().catch(() => ({}))).error || {}; throw Object.assign(new Error(e.message || "Something went wrong. Please try again."), { code: e.code }); }
  return r;
}
export class Live extends EventTarget {
  #emit(type, detail) { this.dispatchEvent(new CustomEvent(type, { detail })); }
  // hear: the stream is speech, and the signing avatar comes back as a "picture". Otherwise the stream is a camera.
  async open(stream, { hear } = {}) {
    const { id, ice_servers, seconds } = await (await api(hear ? "/live?for=hear" : "/live", { method: "POST" })).json();
    this.id = id; this.seconds = seconds; if (this.closed) { this.#hangUp(); throw new Error("Cancelled"); }
    try {
      const pc = this.pc = new RTCPeerConnection({ iceServers: ice_servers });
      this.channel = pc.createDataChannel("sign-speak-events");
      this.channel.onmessage = e => { const m = JSON.parse(e.data); this.#emit(m.type, m); };
      if (hear) { pc.addTrack(stream.getAudioTracks()[0], stream); pc.addTransceiver("video", { direction: "recvonly" }); pc.ontrack = e => e.track.kind === "video" && this.#emit("picture", new MediaStream([e.track])); }
      else { pc.addTransceiver("audio"); pc.addTrack(stream.getVideoTracks()[0], stream); } // the API reads audio from the first section, video from the second
      pc.onconnectionstatechange = () => { if (pc.connectionState === "failed") this.#emit("failed"); };
      const pending = [], seen = new Set(); let ready = false, chain = Promise.resolve();
      const patch = (batch, end) => {
        const by = new Map(); for (const c of batch) by.set(c.sdpMid, [...(by.get(c.sdpMid) || []), `a=${c.candidate}`]);
        const lines = []; for (const [mid, cs] of by) lines.push(`m=${pc.getTransceivers().find(t => t.mid === mid)?.receiver.track.kind ?? "audio"} 9 UDP/TLS/RTP/SAVPF 0`, `a=mid:${mid}`, ...cs);
        if (end) lines.push("a=end-of-candidates");
        chain = chain.then(() => api(`/live/${this.id}`, { method: "PATCH", body: lines.join("\r\n") + "\r\n" })).catch(() => {}); // a real failure shows up as "failed"
      };
      const trickle = () => { // at most 64 candidates per request
        const got = pending.splice(0), end = got.some(c => !c?.candidate), fresh = got.filter(c => c?.candidate && !seen.has(c.sdpMid + c.candidate) && seen.add(c.sdpMid + c.candidate));
        for (let i = 0; i < fresh.length; i += 60) patch(fresh.slice(i, i + 60), end && i + 60 >= fresh.length);
        if (end && !fresh.length) patch([], true);
      };
      pc.onicecandidate = ({ candidate }) => { pending.push(candidate); if (ready) trickle(); };
      await pc.setLocalDescription(await pc.createOffer());
      const r = await api(`/live/${id}`, { method: "POST", body: pc.localDescription.sdp });
      this.id = r.headers.get("x-call") || id; if (this.closed) this.#hangUp(); await pc.setRemoteDescription({ type: "answer", sdp: await r.text() }); ready = true; trickle();
    } catch (e) { this.close(); throw e; }
    return this;
  }
  send(type, more) { if (this.channel?.readyState === "open") this.channel.send(JSON.stringify({ type, event_id: crypto.randomUUID(), ...more })); }
  #hangUp() { navigator.sendBeacon(`${HOST}/api/live/${this.id}?end=1`); }
  close() { if (this.closed) return; this.closed = true; this.pc?.close(); if (this.id) this.#hangUp(); }
}
