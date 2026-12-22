// The practice call. Alex's lines are saved Sign-Speak voices. The meter shows the sound this page gets from the microphone, which is what a real call would send.
import { rms } from "./voice.js"; const $ = q => document.querySelector(q), sound = new Audio(); let n = 0, stream, raf;
$("#talk").onclick = () => { sound.src = `interview/q${n % 3 + 1}.mp3`; n++; sound.play(); $("#talk").parentElement.classList.add("speaking"); }; sound.onended = () => $("#talk").parentElement.classList.remove("speaking");
$("#join").onclick = async () => {
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch { $("#note").textContent = "Your microphone is blocked. Allow it in the address bar and try again."; return; }
  $("#join").hidden = true; $("#hearing").hidden = false; $("#note").textContent = "You’re in the call."; const ctx = new AudioContext(), an = ctx.createAnalyser(), buf = new Float32Array(an.fftSize = 1024); ctx.createMediaStreamSource(stream).connect(an);
  (function tick() { an.getFloatTimeDomainData(buf); $("#level").value = rms(buf); raf = requestAnimationFrame(tick); })();
};
addEventListener("pagehide", () => { cancelAnimationFrame(raf); stream?.getTracks().forEach(t => t.stop()); });
