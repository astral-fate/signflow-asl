// Runs inside call pages. When the page opens the microphone, SignFlow adds a second input to it, so an approved line can be heard by the call.
// The person's own microphone passes through unchanged, and the call's mute button mutes both.
(() => {
  const md = navigator.mediaDevices; if (!md?.getUserMedia || md.signflow) return; const real = md.getUserMedia.bind(md), outs = new Set(); let ctx; Object.defineProperty(md, "signflow", { value: true });
  md.getUserMedia = async want => {
    const s = await real(want), raw = s.getAudioTracks()[0]; if (!raw) return s;
    try {
      ctx ??= new AudioContext(); await Promise.race([ctx.resume(), new Promise(r => setTimeout(r, 400))]); if (ctx.state !== "running") return s; // never risk the person's own microphone
      const out = ctx.createMediaStreamDestination(); ctx.createMediaStreamSource(new MediaStream([raw])).connect(out); const t = out.stream.getAudioTracks()[0], stop = t.stop.bind(t); outs.add(out);
      t.stop = () => { stop(); raw.stop(); outs.delete(out); }; t.getSettings = () => raw.getSettings(); raw.addEventListener("ended", () => { stop(); outs.delete(out); t.dispatchEvent(new Event("ended")); });
      return new MediaStream([t, ...s.getVideoTracks()]);
    } catch { return s; }
  };
  addEventListener("message", async e => {
    if (e.source !== window || e.data?.signflow !== "say") return; let heard = false, seconds = 0, muted = false;
    try { const b = outs.size && await ctx.decodeAudioData(e.data.sound); if (b) { const n = ctx.createBufferSource(); n.buffer = b; for (const o of outs) n.connect(o); n.start(); heard = true; seconds = b.duration; muted = [...outs].every(o => !o.stream.getAudioTracks()[0].enabled); } } catch { heard = false; }
    postMessage({ signflow: "said", id: e.data.id, heard, seconds, muted }, location.origin);
  });
})();
