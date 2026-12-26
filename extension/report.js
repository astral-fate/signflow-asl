// The meeting report. Works only on the lines and times the panel noted during the call: who, when, and what was written down.
// It counts pauses, repeated words, pace and talking over the signer. It never guesses a feeling and never scores a person.
export const PAUSE = 1.5; // seconds of silence between two spoken lines that count as a pause
export const NAMES = { call: "People on the call", me: "You, signing", sample: "Sample signer" };
export const NOTES = ["Everyone speaking on the call is counted together. SignFlow cannot tell voices apart.", "“Um” and “uh” are not counted, because the speech reader leaves them out.", "Pauses are silences of 1.5 seconds or more between two spoken lines, while nobody was signing.", "Signed lines are the words the signer approved.", "Speech and signing are turned into text by AI, which makes mistakes."];
export const clock = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
const one = n => Math.round(n * 10) / 10, spoken = t => t.who === "call";
// turns: [{ who, start, end, text, corrected, heard }] with times in seconds since 1970. `audio` is analyzeAudioTurn from intel.js.
export function build(turns, audio) {
  const list = [...turns].sort((a, b) => a.start - b.start); if (!list.length) return null; const zero = list[0].start, signed = list.filter(t => !spoken(t)); let quiet = null;
  const lines = list.map((t, i) => {
    const l = { n: i + 1, who: NAMES[t.who], kind: spoken(t) ? "spoken" : "signed", start: one(t.start - zero), end: one(t.end - zero), text: t.text || "", pause: 0, repeats: [], pace: null, over: false, corrected: Boolean(t.corrected), heard: t.heard ?? null };
    if (!spoken(t)) { l.over = list.some(o => spoken(o) && o.start > t.start && Math.min(o.end, t.end) - o.start > 0.25); quiet = null; return l; }
    const a = audio(t), words = l.text.split(/\s+/).filter(Boolean).length; l.repeats = a.cues.filter(c => c.kind === "stutter").map(c => /"(.*)"/.exec(c.label)[1]).map(w => { const i = l.text.toLowerCase().indexOf(w); return i < 0 ? w : l.text.slice(i, i + w.length); }); l.repeatCount = a.stutterCount; if (words >= 6) l.pace = a.wpm;
    // silence since the last spoken line, unless someone was signing in it
    if (quiet !== null && t.start - quiet >= PAUSE && !signed.some(s => s.start < t.start && s.end > quiet)) l.pause = one(t.start - quiet); quiet = Math.max(quiet ?? 0, t.end); return l;
  });
  const total = kind => one(lines.filter(l => l.kind === kind).reduce((n, l) => n + l.end - l.start, 0));
  return { began: new Date(zero * 1000), length: Math.max(...lines.map(l => l.end)), lines, spokenSec: total("spoken"), signedSec: total("signed"), talkedOver: lines.filter(l => l.over).length, pauses: lines.filter(l => l.pause).length, longest: Math.max(0, ...lines.map(l => l.pause)), repeats: lines.reduce((n, l) => n + (l.repeatCount || 0), 0) };
}
export function signs(l) { // what is worth seeing beside a line
  return [l.pause && `${l.pause} s pause before this`, ...l.repeats.map(w => `Repeated: “${w}”`), l.pace >= 175 && `Fast: ${l.pace} words a minute`, l.pace && l.pace <= 95 && `Slow: ${l.pace} words a minute`, l.over && "Someone talked over this", l.corrected && "Corrected by the signer", l.heard === false && "Not heard in a call"].filter(Boolean);
}
const facts = r => [["Length", clock(r.length)], ["Signed, seconds", r.signedSec], ["Spoken, seconds", r.spokenSec], ["Times the signer was talked over", r.talkedOver], ["Pauses of 1.5 seconds or more", r.pauses], ["Longest pause, seconds", r.longest], ["Repeated words", r.repeats]];
export function sheets(r) {
  return [{ name: "Summary", widths: [38, 60], rows: [["SignFlow meeting report", ""], ["Started", r.began.toLocaleString("en-GB")], ...facts(r), ["", ""], ...NOTES.map((n, i) => [i ? "" : "Please note", n])] },
    { name: "Lines", widths: [6, 10, 10, 22, 70, 15, 22, 16, 18, 16], rows: [["No.", "Start", "Seconds", "Who", "Words", "Pause before (s)", "Repeated words", "Words a minute", "Talked over", "Corrected"], ...r.lines.map(l => [l.n, clock(l.start), one(l.end - l.start), l.who, l.text || "(could not be written down)", l.pause || "", l.repeats.join(", "), l.pace ?? "", l.over ? "Yes" : "", l.corrected ? "Yes" : ""])] }];
}
export const json = r => JSON.stringify({ title: "SignFlow meeting report", started: r.began.toISOString(), length_sec: r.length, signed_sec: r.signedSec, spoken_sec: r.spokenSec, times_signer_talked_over: r.talkedOver, pauses: r.pauses, longest_pause_sec: r.longest, repeated_words: r.repeats, notes: NOTES, lines: r.lines.map(l => ({ no: l.n, who: l.who, kind: l.kind, start_sec: l.start, end_sec: l.end, text: l.text, pause_before_sec: l.pause, repeated: l.repeats, words_per_minute: l.pace, talked_over: l.over, corrected: l.corrected, heard_in_call: l.heard })) }, null, 2);
