// E7: can saved ASL readings tell which part of an English page a signed video covers? No Sign-Speak calls.
// Each English sentence was signed as one clip, so the right moment is known. Articles are split in half: the threshold is set on "tune" only.
//   locate   find the moment for each English sentence inside its own video
//   missing  remove one moment and ask whether exactly that sentence is flagged as not signed; also count false flags on complete videos
//   numbers  compare digits and number words in the page and the reading, with the page unchanged (false alarms) and with one number changed (hits)
import { readFileSync, writeFileSync } from "node:fs"; import { embed } from "../../app/lib/embed.mjs"; import { dot } from "../../app/public/search.js"; import { match } from "../../app/lib/check.mjs";
const lib = JSON.parse(readFileSync("app/public/library/library.json", "utf8")), sel = JSON.parse(readFileSync("data/flores_asl/library_selection.json", "utf8"));
const raw = readFileSync("app/public/library/vectors.bin"), v = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length)), dim = v.length / lib.moments.length; lib.moments.forEach((m, i) => m.vector = v.subarray(i * dim, (i + 1) * dim));
const pages = []; for (const a of sel) { const moments = lib.moments.filter(m => m.video === "a" + a.clips[0].id); if (!moments.length) continue; const s = a.clips.map(c => ({ id: c.id, text: c.reference })), e = await embed(s.map(x => x.text)); s.forEach((x, i) => x.vector = e[i]); pages.push({ s, moments }); }
const align = (s, m, floor) => match(s, m, floor).at.map(j => j < 0 ? null : m[j]);
const pct = (a, b) => ({ hits: a, of: b, pct: b ? +(100 * a / b).toFixed(1) : null });
function measure(P, floor) {
  let near = 0, ordered = 0, total = 0, falseFlags = 0, caught = 0, exact = 0, removed = 0;
  for (const { s, moments } of P) {
    const full = align(s, moments, floor), has = new Set(moments.map(m => m.clip));
    s.forEach((x, i) => { if (!has.has(x.id)) return; total++; near += moments.reduce((a, b) => dot(x.vector, b.vector) > dot(x.vector, a.vector) ? b : a).clip === x.id; ordered += full[i]?.clip === x.id; falseFlags += !full[i]; });
    if (moments.length > 1) for (const gone of moments) { const r = align(s, moments.filter(m => m !== gone), floor), flags = s.filter((x, i) => !r[i] && has.has(x.id)).map(x => x.id); removed++; caught += flags.includes(gone.clip); exact += flags.length === 1 && flags[0] === gone.clip; }
  }
  return { floor, sentences: total, locate_by_meaning_only: pct(near, total), locate_in_order: pct(ordered, total), false_flags_on_complete_videos: pct(falseFlags, total), removed_moment_caught: pct(caught, removed), only_that_one_flagged: pct(exact, removed) };
}
const W = Object.fromEntries("zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty".split(" ").map((w, i) => [w, i])); Object.assign(W, { thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 });
const nums = t => (t.toLowerCase().replace(/(\d),(?=\d{3})/g, "$1").match(/\d+(?:\.\d+)?|[a-z]+/g) || []).map(x => /^\d/.test(x) ? +x : W[x]).filter(x => x !== undefined && x !== 1);
function numbers(P) { let quiet = 0, hit = 0, n = 0; for (const { s, moments } of P) for (const x of s) { const m = moments.find(y => y.clip === x.id), a = nums(x.text); if (!m || !a.length) continue; const b = new Set(nums(m.text)); n++; quiet += a.some(y => !b.has(y)); hit += [a[0] + 7, ...a.slice(1)].some(y => !b.has(y)); } return { false_alarms_page_unchanged: pct(quiet, n), changed_number_flagged: pct(hit, n) }; }
// Harder and closer to real use: seven articles joined into one long page and video, with 0 to 40% of the moments missing and,
// separately, 0 to 40% of the sentences cut from the page. So the video also holds signing that no longer matches anything, and counting cannot give the answer away.
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
function long(P, floor, rounds = 40) {
  let kept = 0, right = 0, wrongFlag = 0, wrongPlace = 0, stale = 0, staleFound = 0, gone = 0, caught = 0, nearest = 0;
  for (let r = 0; r < rounds; r++) {
    const group = P.map(x => [rnd(), x]).sort((a, b) => a[0] - b[0]).slice(0, 7).map(x => x[1]), rate = rnd() * 0.4, cut = rnd() * 0.4, s = group.flatMap(x => x.s).filter(() => rnd() >= cut), m = group.flatMap(x => x.moments).filter(() => rnd() >= rate), has = new Set(m.map(x => x.clip)), { left } = match(s, m, floor), got = align(s, m, floor), ids = new Set(s.map(x => x.id)), over = new Set(left.map(j => m[j])); m.forEach(x => { if (!ids.has(x.clip)) { stale++; staleFound += over.has(x); } });
    s.forEach((x, i) => { if (has.has(x.id)) { kept++; right += got[i]?.clip === x.id; wrongFlag += !got[i]; wrongPlace += !!got[i] && got[i].clip !== x.id; nearest += m.reduce((a, b) => dot(x.vector, b.vector) > dot(x.vector, a.vector) ? b : a).clip === x.id; } else { gone++; caught += !got[i]; } });
  }
  return { floor, located: pct(right, kept), located_by_meaning_only: pct(nearest, kept), wrongly_flagged_missing: pct(wrongFlag, kept), sent_to_wrong_moment: pct(wrongPlace, kept), missing_caught: pct(caught, gone), leftover_signing_found: pct(staleFound, stale), flags_that_are_right: pct(caught, caught + wrongFlag) };
}
const tune = pages.filter((_, i) => i % 2 === 0), test = pages.filter((_, i) => i % 2), sweep = []; for (let f = 0.3; f <= 0.751; f += 0.025) sweep.push(measure(tune, +f.toFixed(3)));
const best = sweep.reduce((a, b) => b.removed_moment_caught.pct - b.false_flags_on_complete_videos.pct > a.removed_moment_caught.pct - a.false_flags_on_complete_videos.pct ? b : a);
const longTune = []; for (let f = 0.3; f <= 0.751; f += 0.025) { seed = 7; longTune.push(long(tune, +f.toFixed(3))); }
const pick = longTune.reduce((a, b) => b.missing_caught.pct + b.leftover_signing_found.pct - 2 * b.wrongly_flagged_missing.pct > a.missing_caught.pct + a.leftover_signing_found.pct - 2 * a.wrongly_flagged_missing.pct ? b : a); seed = 99; const longTest = long(test, pick.floor);
const out = { at: new Date().toISOString(), articles: { tune: tune.length, test: test.length }, floor_chosen_on_tune: best.floor, tune: best, test: measure(test, best.floor), numbers_all_articles: numbers(pages), long_pages: { floor_chosen_on_tune: pick.floor, tune: pick, test: longTest, sweep_on_tune: longTune }, sweep_on_tune: sweep };
writeFileSync("results/e7_sync/summary.json", JSON.stringify(out, null, 1)); console.log(JSON.stringify({ tune: pick, test: longTest }, null, 1).replace(/\n\s+/g, ' ')); console.log(longTune.map(x => [x.floor, x.missing_caught.pct, x.leftover_signing_found.pct, x.wrongly_flagged_missing.pct].join(' ')).join(' | '));
