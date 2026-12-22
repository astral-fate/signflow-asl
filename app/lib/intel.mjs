// Meeting insight: what happened between the words. Counts pauses, pace, repeated words and who talked over whom, and compares a signer's
// face signals with the English that IRIS 5 returned. It describes movement and timing. It never guesses a feeling and never scores a person.
const FILLER_RE = /\b(um+|uh+|er+|erm|hmm+)\b/gi;
const REPEAT_RE = /\b([a-z]{1,12})[\s,\u2014-]+\1\b/gi, REPEAT_OK = new Set(["that", "had", "very", "really", "so", "no", "bye"]);
const NEGATION_RE = /\b(not|no|never|none|neither|nor|nobody|nothing|cannot|without|refused?|declined?)\b|n['\u2019]t\b/i;
const WH_RE = /\b(who|what|where|when|why|how|which)\b/i;
const ARABIC_RE = /[\u0600-\u06FF]/;
export const SHOWN = 0.6; // a face signal counts from here; app/public/meeting.js scales raw movement so that the E15 cut-off lands on it

function round2(n) {
  return Math.round(n * 100) / 100;
}
const clock = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;

/**
 * Describes how a spoken turn was said: fillers, repeated words, pace, a long pause, a raised voice, two scripts in one turn.
 */
export function analyzeAudioTurn(turn) {
  const text = String(turn.text || "").trim();
  const duration = Math.max(0.5, Number(turn.end || 0) - Number(turn.start || 0));
  const words = text ? text.split(/\s+/).filter(Boolean) : [];
  const wpm = Math.round((words.length / duration) * 60);

  const fillers = (text.match(FILLER_RE) || []).map(x => x.toLowerCase());
  const repeats = [...text.matchAll(REPEAT_RE)].filter(m => !REPEAT_OK.has(m[1].toLowerCase())).map(m => m[0].toLowerCase());
  const pauseSec = Number(turn.internalPauseSec || 0);
  const rmsPeak = Number(turn.rmsPeak || 0); // 0..1 normalized loudness peak

  const cues = [];
  if (fillers.length) cues.push({ kind: "filler", label: `Fillers (${fillers.length}): ${[...new Set(fillers)].join(", ")}` });
  if (repeats.length) cues.push({ kind: "stutter", label: `Repeated words: "${repeats[0]}"` });
  if (pauseSec >= 1.5) cues.push({ kind: "pause", label: `Long pause (${round2(pauseSec)} s)` });
  if (wpm >= 175) cues.push({ kind: "fast_pace", label: `Fast pace (${wpm} words a minute)` });
  else if (wpm > 0 && wpm <= 95 && words.length >= 4) cues.push({ kind: "slow_pace", label: `Slow pace (${wpm} words a minute)` });
  if (rmsPeak >= 0.78) cues.push({ kind: "emphasis", label: "Louder than usual" });

  const hasArabic = ARABIC_RE.test(text);
  const hasLatin = /[A-Za-z]{2,}/.test(text);
  const codeSwitch = hasArabic && hasLatin;
  if (codeSwitch) cues.push({ kind: "code_switch", label: "Two languages in one turn" });

  return {
    wpm,
    durationSec: round2(duration),
    fillerCount: fillers.length,
    stutterCount: repeats.length,
    codeSwitch,
    cues,
  };
}

/**
 * Compares the English for a signed turn with the signer's face signals (0..1, see SHOWN).
 * Alerts are prompts to look again at that moment. They are not corrections.
 */
export function analyzeSignerNmm(turn) {
  const text = String(turn.text || "").trim(), nmm = turn.nmm || {}, seen = k => Number(nmm[k] || 0) >= SHOWN;
  const alerts = [], grammarTags = [], asks = text.includes("?");
  if (seen("headshake") && !NEGATION_RE.test(text)) alerts.push({ kind: "missed_negation", severity: "high", message: 'The signer shook their head, but the English has no "not". Check this line.' });
  if (seen("browFurrow") && WH_RE.test(text)) {
    grammarTags.push({ kind: "wh_question_grammar", label: "Lowered brows with a question word: ASL grammar, not a mood" });
    if (!asks) alerts.push({ kind: "missed_question", severity: "medium", message: "This looks like a question, but the English has no question mark." });
  } else if (seen("browRaise")) { // a note only: raised brows did no better than chance at finding questions (results/e15_nmm_eval)
    grammarTags.push({ kind: "yes_no_question_grammar", label: "Raised brows: in ASL this can mark a yes/no question or a topic" });
  }
  if (Number(nmm.mouthEnergy || 0) >= 0.7) grammarTags.push({ kind: "mouth_morpheme", label: "Strong mouth movement: in ASL this can add meaning" });
  return { durationSec: round2(Math.max(0.5, Number(turn.end || 0) - Number(turn.start || 0))), alerts, grammarTags };
}

/** Builds the whole report: time shared, talking over each other, pauses, and lines to check. */
export function analyzeMeeting({ title = "Mixed Deaf and hearing meeting", turns = [] }) {
  const ordered = [...turns].sort((a, b) => (a.start || 0) - (b.start || 0)), isSigner = t => t.role === "signer" || t.modality === "asl", len = t => Math.max(0.5, Number(t.end || 0) - Number(t.start || 0));
  const interruptions = [], gapPauses = []; let last = null;
  ordered.forEach((t, i) => {
    // Anyone still going when this turn starts has been talked (or signed) over.
    for (const p of ordered.slice(0, i)) { const overlap = Math.min(Number(p.end), Number(t.end)) - Number(t.start); if (p.speaker !== t.speaker && overlap > 0.25) interruptions.push({ atSec: round2(t.start), interrupter: t.speaker, interrupted: p.speaker, overlapSec: round2(overlap), cutOffSigner: isSigner(p) }); }
    if (last && t.start - last.end >= 2) gapPauses.push({ afterTurn: i, startSec: round2(last.end), endSec: round2(t.start), gapSec: round2(t.start - last.end) });
    if (!last || t.end > last.end) last = t;
  });
  const enriched = ordered.map(t => isSigner(t) ? { ...t, modality: "asl", analysis: analyzeSignerNmm(t) } : { ...t, modality: "audio", analysis: analyzeAudioTurn(t) });
  const sum = (kind, f) => enriched.filter(t => t.modality === kind).reduce((a, t) => a + f(t), 0), signerSec = sum("asl", len), hearingSec = sum("audio", len), totalSec = signerSec + hearingSec, signerSharePct = totalSec ? Math.round(signerSec / totalSec * 100) : 0;
  const report = { title, metrics: {
    totalDurationSec: round2(totalSec), hearingSec: round2(hearingSec), signerSec: round2(signerSec), hearingSharePct: totalSec ? 100 - signerSharePct : 0, signerSharePct,
    interruptionCount: interruptions.length, signerCutoffCount: interruptions.filter(x => x.cutOffSigner).length, longGapCount: gapPauses.length,
    fillerCount: sum("audio", t => t.analysis.fillerCount), stutterCount: sum("audio", t => t.analysis.stutterCount), nmmAlertCount: sum("asl", t => t.analysis.alerts.length),
  }, interruptions, gapPauses, turns: enriched };
  return { ...report, recap: buildRecap(report) };
}

/** A plain-English recap made only from counts and quotes, so nothing in it can be invented. */
export function buildRecap({ metrics: m, interruptions, turns }) {
  const out = [], people = k => [...new Set(turns.filter(t => t.modality === k).map(t => t.speaker))].join(", "), s = n => `${Math.round(n)} second${Math.round(n) === 1 ? "" : "s"}`;
  if (m.hearingSec) out.push(`${people("audio")} spoke for ${s(m.hearingSec)}.`); if (m.signerSec) out.push(`${people("asl")} signed for ${s(m.signerSec)}.`);
  for (const x of interruptions) out.push(`At ${clock(x.atSec)}, ${x.interrupter} started before ${x.interrupted} had finished.`);
  for (const t of turns) for (const a of t.analysis.alerts || []) out.push(`Check the line at ${clock(t.start)}: "${t.text}" ${a.message}`);
  return out.join("\n");
}

/**
 * A scripted meeting for the one-click replay and the tests. The people, words, timings and face signals are written by hand.
 * It shows what the report looks like. It is not a recording and not evidence that the checks work; results/e15_nmm_eval is.
 */
export const SAMPLE_MEETING = {
  title: "Launch planning, scripted example",
  scripted: true,
  turns: [
    { id: "t1", speaker: "Alex (hearing)", role: "hearing", start: 0, end: 9.2, rmsPeak: 0.65, internalPauseSec: 0.4, text: "Um, so I I think we should push the beta launch to Saturday at 2:30 p.m., uh, just to be safe." },
    { id: "t2", speaker: "Sara (Deaf, signing)", role: "signer", start: 9.6, end: 15.8, text: "We need to move the launch date to Saturday.", meant: "We should not move the launch date to Saturday.", nmm: { headshake: 0.88, browRaise: 0.15, browFurrow: 0.2, mouthEnergy: 0.55 } },
    { id: "t3", speaker: "Alex (hearing)", role: "hearing", start: 14.9, end: 19.5, rmsPeak: 0.86, internalPauseSec: 1.8, text: "Great, so Saturday is locked. Wait, let's check the budget with the team first." },
    { id: "t4", speaker: "Sara (Deaf, signing)", role: "signer", start: 22, end: 27.4, text: "Why are we changing Tuesday when testing already passed", meant: "Why are we changing Tuesday when testing already passed?", nmm: { headshake: 0.1, browRaise: 0.1, browFurrow: 0.84, mouthEnergy: 0.76 } },
  ],
};
