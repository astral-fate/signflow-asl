import test from "node:test"; import assert from "node:assert/strict"; import { build, signs, sheets, json } from "../extension/report.js"; import { xlsx } from "../extension/xlsx.js"; import { analyzeAudioTurn } from "../app/lib/intel.mjs";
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
