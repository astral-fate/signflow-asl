// Carries an approved line from the panel to the call page, and says whether a call microphone was there to receive it.
chrome.runtime.onMessage.addListener((m, _, reply) => {
  if (m.say === undefined) return; const id = crypto.randomUUID(), sound = Uint8Array.from(atob(m.say), c => c.charCodeAt(0)).buffer;
  const got = e => { if (e.source !== window || e.data?.signflow !== "said" || e.data.id !== id) return; removeEventListener("message", got); if (e.data.heard) reply({ heard: true, seconds: e.data.seconds, muted: e.data.muted }); }; // frames without a call stay silent
  addEventListener("message", got); postMessage({ signflow: "say", id, sound }, location.origin, [sound]); return true;
});
