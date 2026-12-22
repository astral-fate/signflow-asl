import test from "node:test";
import assert from "node:assert/strict";
import { analyzeAudioTurn, analyzeSignerNmm, analyzeMeeting, SAMPLE_MEETING } from "../app/lib/intel.mjs";
import { handleRpc } from "../mcp/server.mjs";

test("analyzeAudioTurn detects fillers, stutters, long pauses, and emphasis", () => {
  const res = analyzeAudioTurn({
    start: 0,
    end: 8,
    rmsPeak: 0.85,
    internalPauseSec: 2.0,
    text: "Um, I I think we should, uh, wait before shipping.",
  });
  assert.equal(res.fillerCount, 2);
  assert.equal(res.stutterCount, 1);
  assert.ok(res.cues.some(c => c.kind === "pause"));
  assert.ok(res.cues.some(c => c.kind === "emphasis"));
});

test("analyzeSignerNmm catches missed negation on headshake and de-biases WH-question brows", () => {
  const neg = analyzeSignerNmm({
    start: 0,
    end: 5,
    text: "We need to move the launch date.",
    nmm: { headshake: 0.85 },
  });
  assert.ok(neg.alerts.some(a => a.kind === "missed_negation"));

  const wh = analyzeSignerNmm({
    start: 5,
    end: 10,
    text: "Why are we changing Tuesday",
    nmm: { browFurrow: 0.82, mouthEnergy: 0.75 },
  });
  assert.ok(wh.grammarTags.some(g => g.kind === "wh_question_grammar"));
  assert.ok(wh.alerts.some(a => a.kind === "missed_question"));
  assert.ok(wh.grammarTags.some(g => g.kind === "mouth_morpheme"));
});

test("analyzeMeeting computes talk/sign balance, interruptions, and NMM alerts on sample", () => {
  const report = analyzeMeeting(SAMPLE_MEETING);
  assert.equal(report.metrics.interruptionCount, 1);
  assert.equal(report.metrics.signerCutoffCount, 1);
  assert.equal(report.metrics.nmmAlertCount, 2);
  assert.ok(report.metrics.signerSharePct > 0 && report.metrics.hearingSharePct > 0);
  assert.equal(report.metrics.signerSharePct + report.metrics.hearingSharePct, 100);
});

test("MCP server exposes analyze_meeting_intel tool", async () => {
  const reply = await handleRpc({
    id: 10,
    method: "tools/call",
    params: { name: "analyze_meeting_intel", arguments: {} },
  });
  const parsed = JSON.parse(reply.result.content[0].text);
  assert.equal(parsed.metrics.interruptionCount, 1);
  assert.equal(parsed.metrics.nmmAlertCount, 2);
});
