import test from "node:test"; import assert from "node:assert/strict"; import { build, signs, sheets, json, pointed } from "../extension/report.js"; import { xlsx } from "../extension/xlsx.js"; import { analyzeAudioTurn } from "../app/lib/intel.mjs";
const T = 1_800_000_000, turns = [
  { who: "call", start: T, end: T + 3, text: "So I I think we should move the launch." }, { who: "call", start: T + 5, end: T + 7, text: "To Saturday." },
  { who: "me", start: T + 8, end: T + 14, text: "Not Saturday. <Tuesday> & no later.", corrected: true, heard: true }, { who: "call", start: T + 12, end: T + 13, text: "" }, { who: "call", start: T + 40, end: T + 41, text: "Fine." }];
test("report: counts time, pauses, repeated words and talking over the signer", () => {
  const r = build([...turns].reverse(), analyzeAudioTurn); assert.equal(r.signedSec, 6); assert.equal(r.spokenSec, 7); assert.equal(r.repeats, 1); assert.equal(r.talkedOver, 1); assert.equal(r.length, 41);
  assert.equal(r.pauses, 1, "waiting while someone signs is not a pause"); assert.equal(r.lines[1].pause, 2); assert.deepEqual(signs(r.lines[0]), ["Repeated: “I I”", "Fast: 180 words a minute"]); assert.ok(signs(r.lines[2]).includes("Someone talked over this")); assert.ok(signs(r.lines[2]).includes("Corrected by the signer"));
  assert.equal(build([], analyzeAudioTurn), null); const j = JSON.parse(json(r)); assert.equal(j.lines.length, 5); assert.equal(j.lines[2].talked_over, true); assert.ok(j.notes.some(n => /not counted/.test(n)));
});
test("report: talk between two spoken lines while the signer signs is never called a pause", () => { const r = build([turns[0], { who: "me", start: T + 4, end: T + 9, text: "Yes" }, { who: "call", start: T + 12, end: T + 13, text: "Good." }], analyzeAudioTurn); assert.equal(r.pauses, 0); });
test("report: the Excel file is a valid zip with escaped text and real numbers", async () => {
  const b = Buffer.from(await xlsx(sheets(build(turns, analyzeAudioTurn))).arrayBuffer()), s = b.toString("utf8"); assert.equal(b.readUInt32LE(0), 0x04034b50); assert.equal(b.readUInt32LE(b.length - 22), 0x06054b50); assert.ok(s.includes("&lt;Tuesday&gt; &amp; no later.")); assert.ok(/<c r="A2" s="1"><v>1<\/v>/.test(s));
});
test("report: engagement counts share, questions, replies, quiet time and who took part when", () => {
  const r = build([{ who: "call", start: T, end: T + 6, text: "Can you start in May?" }, { who: "me", start: T + 8, end: T + 12, text: "Yes. Where is the office?" }, { who: "call", start: T + 13, end: T + 15, text: "In Boston." }, { who: "call", start: T + 30, end: T + 34, text: "Any other questions?" }, { who: "me", start: T + 38, end: T + 42, text: "No, thank you." }], analyzeAudioTurn), g = r.engagement;
  assert.equal(g.signedShare, 40); assert.equal(g.switches, 3); assert.equal(g.askedSpoken, 2); assert.equal(g.askedSigned, 1); assert.equal(g.replies, 2); assert.equal(g.replySec, 3); assert.equal(g.quietSec, 22);
  assert.deepEqual(g.over.map(p => [p.from, p.signed, p.spoken]), [[0, 2, 6], [10, 2, 2], [20, 0, 0], [30, 2, 4], [40, 2, 0]]); const none = build([{ who: "call", start: T, end: T + 2, text: "Hello." }], analyzeAudioTurn).engagement; assert.equal(none.replySec, null); assert.equal(none.signedShare, 0);
});
test("report: key points stay on their own line when an earlier line arrives late, and reach both files", () => {
  const points = { main: [`call|${T + 5}`, "call|1"], decisions: [], todo: [`me|${T + 8}`], questions: [] }, r = build([...turns, { who: "call", start: T - 9, end: T - 8, text: "Hello." }], analyzeAudioTurn), g = pointed(r, points);
  assert.deepEqual(g[0].lines.map(l => l.text), ["To Saturday."]); assert.equal(JSON.parse(json(r, points)).key_points.todo[0].text, turns[2].text); assert.equal(JSON.parse(json(r)).key_points, null); assert.deepEqual(sheets(r, points).map(s => s.name), ["Summary", "Lines", "Engagement", "Key points"]); assert.equal(sheets(r).length, 3);
});
