import test from "node:test";
import assert from "node:assert/strict";
import { chunkDocument, extractFacts, detectFactDrift, auditDocument, buildWidgetHtml, SAMPLE_BUNDLE } from "../app/lib/suite.mjs";
import { handleRpc } from "../mcp/server.mjs";

// Deterministic toy bag-of-words embedder for fast offline unit tests
async function toyEmbed(texts) {
  const vocab = [...new Set(texts.flatMap(t => t.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter(Boolean)))];
  return texts.map(t => {
    const words = new Set(t.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter(Boolean));
    const vec = vocab.map(w => (words.has(w) ? 1 : 0));
    const norm = Math.hypot(...vec) || 1;
    return vec.map(x => x / norm);
  });
}

test("extractFacts catches times, days, dates, numbers, and negations", () => {
  const f = extractFacts("The exam is on Tuesday at 3:30 p.m. on December 15. There is no $25 fee.");
  assert.deepEqual(f.days, ["Tuesday"]);
  assert.deepEqual(f.times, ["3:30 p.m."]);
  assert.deepEqual(f.dates, ["December 15"]);
  assert.ok(f.numbers.includes("$25"));
  assert.ok(f.negations.map(x => x.toLowerCase()).includes("no"));
  assert.equal(f.hasRisk, true);
});

test("chunkDocument splits syllabus into clean sections with facts", () => {
  const sections = chunkDocument(SAMPLE_BUNDLE.documentText, { maxChars: 120 });
  assert.ok(sections.length >= 3);
  assert.equal(sections[0].index, 1);
  assert.ok(sections.some(s => s.facts.times.length > 0));
});

test("detectFactDrift flags dropped negation and time/day drift", () => {
  const negDrift = detectFactDrift(
    "There is no fee to request a qualified ASL interpreter.",
    "There is a fee to request an ASL interpreter."
  );
  assert.ok(negDrift.some(i => i.kind === "negation_dropped"));

  const timeDrift = detectFactDrift(
    "The midterm exam is on Tuesday at 3:30 p.m.",
    "The midterm exam is on Saturday at 2:30 p.m."
  );
  assert.ok(timeDrift.some(i => i.kind === "time_mismatch"));
  assert.ok(timeDrift.some(i => i.kind === "day_mismatch"));
});

test("auditDocument catches both missing lines and fact drift on sample syllabus", async () => {
  const res = await auditDocument({
    page: SAMPLE_BUNDLE.documentText,
    moments: SAMPLE_BUNDLE.sampleMoments,
    embed: toyEmbed,
  });
  assert.equal(res.ok, false);
  assert.equal(res.summary.missing, 1);
  assert.equal(res.summary.factDrift, 2);
});

test("buildWidgetHtml renders accessible standalone HTML with Fact Cards", () => {
  const sections = chunkDocument(SAMPLE_BUNDLE.documentText);
  const html = buildWidgetHtml({ title: "Test Syllabus", sections });
  assert.ok(html.includes("<!doctype html>"));
  assert.ok(html.includes("Test Syllabus"));
  assert.ok(html.includes("Check polarity:"));
});

test("MCP server handles initialize, tools/list, and tools/call", async () => {
  const init = await handleRpc({ id: 1, method: "initialize" });
  assert.equal(init.result.serverInfo.name, "signflow-mcp");

  const list = await handleRpc({ id: 2, method: "tools/list" });
  assert.equal(list.result.tools.length, 6);

  const chunked = await handleRpc({ id: 3, method: "tools/call", params: { name: "chunk_document_for_asl", arguments: {} } });
  const parsed = JSON.parse(chunked.result.content[0].text);
  assert.ok(parsed.sections.length >= 1);

  const audited = await handleRpc({
    id: 4,
    method: "tools/call",
    params: {
      name: "audit_asl_coverage",
      arguments: { page: SAMPLE_BUNDLE.documentText, moments: SAMPLE_BUNDLE.sampleMoments },
    },
  });
  const auditParsed = JSON.parse(audited.result.content[0].text);
  assert.equal(auditParsed.summary.missing, 1);
  assert.equal(auditParsed.summary.factDrift, 2);
});
test("chunkDocument ends a heading before the next sentence", () => assert.equal(chunkDocument("Introduction to Computing\nWelcome to class.")[0].text, "Introduction to Computing. Welcome to class."));
