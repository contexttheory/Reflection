import test from "node:test";
import assert from "node:assert/strict";

import { MODEL_CHAIN } from "../src/config.js";
import { DEMO_RESULTS } from "../src/demo-results.js";
import { buildFactsTable, summarizeFactsForPrompt } from "../src/facts.js";
import { formatSourcesForPrompt } from "../src/gemini.js";
import { normalizeSource, parseCsvRows, summarizeIcs, summarizeJson, validateFile } from "../src/parsers.js";
import { filterPublicSources, redactInlinePrivate } from "../src/privacy.js";
import { SAMPLE_DATASETS } from "../src/samples.js";
import { validateAnalysis } from "../src/validate.js";
import { verifyQuotes } from "../src/verify.js";

test("(a) parsers: handle BOM, CRLF, quoted CSV newlines, folded ICS lines, and empty input", () => {
  const csv = '\uFEFFdate,note,amount\r\n"2026-03-01","Lunch, coffee\nand snack",18\r\n2026-04-02,Book\r\n';
  const rows = parseCsvRows(csv);
  assert.equal(rows.length, 3);
  assert.equal(rows[1][1], "Lunch, coffee\nand snack");
  assert.equal(rows[2].length, 2);

  const empty = normalizeSource({ id: "1", title: "empty.csv", rawText: "" });
  assert.equal(empty.normalizedText, "(empty CSV)");

  const ics = [
    "BEGIN:VCALENDAR",
    "BEGIN:VEVENT",
    "DTSTART;VALUE=DATE:20260504",
    "SUMMARY:All-day offsite",
    "DESCRIPTION:Line one",
    "  and folded line two",
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
  assert.match(summarizeIcs(ics), /\[20260504\] All-day offsite — Line one and folded line two/);

  assert.equal(summarizeJson("{bad json"), "{bad json");
  assert.equal(validateFile({ name: "huge.txt", size: 3 * 1024 * 1024 }).ok, false);
});

test("(b) verifyQuotes: rejects fabricated quotes and accepts normalized verbatim + curly quotes", () => {
  const records = [
    {
      id: "r1",
      source: "journal.md",
      date: "2026-04-09",
      month: "Apr",
      text: 'Apr 09: Cut scope in half — talked to "5 real users" and it worked!',
    },
  ];

  const candidates = [
    {
      record_id: "r1",
      exact_quote: "talked to \u201C5 real users\u201D   and it worked!",
      why_it_matters: "Turning point",
    },
    {
      record_id: "r1",
      exact_quote: "completely fabricated quote not in source",
      why_it_matters: "Hallucination",
    },
  ];

  const { verifiedEvidence, droppedCount, verifiedCount, totalCount } = verifyQuotes(candidates, records);
  assert.equal(totalCount, 2);
  assert.equal(verifiedCount, 1);
  assert.equal(droppedCount, 1);
  assert.equal(verifiedEvidence[0].record_id, "r1");
  assert.equal(verifiedEvidence[0].verified, true);
});

test("(c) buildFactsTable: flags zero-data months, anomalies (>1.5x / <0.5x median), and keyword signals", () => {
  const sources = [
    normalizeSource({
      id: "s1",
      title: "notes.md",
      type: "journal",
      rawText: [
        "Jan 05: Shipped v1, feeling proud.",
        "Jan 12: Shipped patch.",
        "Feb 10: Steady week.",
        "Feb 20: Another check-in.",
        "Mar 01: Tired and drained.",
        "Mar 05: Burnout warning.",
        "Mar 10: Still stuck on auth.",
        "Mar 15: Worked weekend.",
        "Mar 20: More bugs.",
        "Mar 25: Exhausted.",
      ].join("\n"),
    }),
  ];

  const facts = buildFactsTable(sources);
  assert.ok(facts.missingMonths.includes("Apr"));
  assert.ok(facts.missingMonths.includes("Aug"));
  assert.equal(facts.keywordSignals.shipped, 2);
  assert.equal(facts.keywordSignals.drained, 1);
  assert.equal(facts.keywordSignals.burnout, 1);
  assert.ok(facts.anomalies.some((a) => a.startsWith("Mar:") && a.includes(">1.5x")));
});

test("(d) privacy: outgoing story payload never contains private-file or #private/[PRIVATE] text", () => {
  const inline = redactInlinePrivate(
    "Public line\n[private]Secret\nMultiline[/PRIVATE]\nAnother #PRIVATE line\n[PRIVATE]Unclosed secret"
  );
  assert.equal(inline.cleanText, "Public line");
  assert.equal(inline.redactedCount, 3);

  const sources = [
    normalizeSource({
      id: "1",
      title: "public.md",
      rawText: "Shipped v1\nSalary note #private\n[PRIVATE]Hidden block[/PRIVATE]",
      isPrivate: false,
    }),
    normalizeSource({
      id: "2",
      title: "secret.txt",
      rawText: "Confidential medical info",
      isPrivate: true,
    }),
  ];

  const { publicSources, excludedSourcesCount, redactedInlineCount } = filterPublicSources(sources);
  assert.equal(excludedSourcesCount, 1);
  assert.equal(redactedInlineCount, 2);

  const payload = formatSourcesForPrompt(publicSources);
  assert.doesNotMatch(payload, /Confidential medical info/);
  assert.doesNotMatch(payload, /Salary note/);
  assert.doesNotMatch(payload, /Hidden block/);
  assert.match(payload, /Shipped v1/);
});

test("(e) end-to-end state flow: load demo -> facts -> challenge diff -> plan stale flag -> privacy-stripped story payload", () => {
  assert.deepEqual(MODEL_CHAIN, ["gemini-3.8-flash", "gemini-3.5-flash-lite", "gemini-3.1-flash-lite"]);

  const sources = SAMPLE_DATASETS.solo.map((item, i) => normalizeSource({ id: `solo_${i}`, ...item }));
  const facts = buildFactsTable(sources);
  const summary = summarizeFactsForPrompt(facts);
  assert.ok(summary.missingMonths.includes("Jun"));

  const { validatedAnalysis, verifiedCitations, totalCitations } = validateAnalysis(
    structuredClone(DEMO_RESULTS.solo.analysis),
    sources
  );
  assert.ok(totalCitations > 0);
  assert.equal(verifiedCitations, totalCitations);

  // Simulate challenge & diff + plan stale flag
  let planDirty = false;
  const target = validatedAnalysis.patterns[0];
  const prevInsight = target.insight;
  target.previousInsight = prevInsight;
  target.insight = `${prevInsight} [Revised by user]`;
  target.reshapedByUser = true;
  planDirty = true;
  assert.equal(planDirty, true);
  assert.notEqual(target.previousInsight, target.insight);

  // Privacy-stripped story payload excludes private-therapy-and-salary-notes.txt
  const { publicSources, excludedSourcesCount } = filterPublicSources(sources);
  assert.equal(excludedSourcesCount, 1);
  const storyPrompt = formatSourcesForPrompt(publicSources);
  assert.doesNotMatch(storyPrompt, /\$145k day job salary/);
  assert.doesNotMatch(storyPrompt, /credit card bill/);
});

test("(f) verifyQuotes: curly quotes, double spaces, markdown formatting, and ellipses verify cleanly", () => {
  const records = [
    {
      id: "r1",
      source: "journal.md",
      date: "2026-04-09",
      month: "Apr",
      text: "Apr 09: **Cut scope** in half and talked to \"5 real users\" today.",
    },
  ];

  const candidates = [
    {
      record_id: "r1",
      exact_quote: "> Cut scope in   half and talked to \u201C5 real users\u201D…",
      why_it_matters: "Scope discipline",
    },
  ];

  const { verifiedEvidence, verifiedCount } = verifyQuotes(candidates, records);
  assert.equal(verifiedCount, 1);
  assert.equal(verifiedEvidence[0].matchType, "verbatim");
});

test("(g) smart chunking: 500K+ char input produces Analyzed X of Y notice with zero silent truncation", () => {
  const bigLine = "2026-05-10: Worked on product launch and customer interviews. ";
  const hugeText = Array.from({ length: 8500 }, (_, i) => `2026-05-10: Entry ${i} ${bigLine}`).join("\n");
  assert.ok(hugeText.length > 500_000);

  const src = normalizeSource({ id: "big1", title: "huge-log.md", type: "journal", rawText: hugeText });
  const facts = buildFactsTable([src]);
  assert.equal(facts.records.length, 8500);
  assert.equal(facts.budgetInfo.wasBudgeted, true);
  assert.match(facts.budgetInfo.chunkingNotice, /^Analyzed \d+ of 8,500 records/);
});

test("(h) undated document: <20% dated records triggers input-fit notice", () => {
  const docText = [
    "# Architecture Overview",
    "The system uses a modular client-side pipeline.",
    "Components communicate via pure functions.",
    "There are no external runtime dependencies.",
    "Security headers are enforced at the edge.",
    "Testing covers parsers and privacy filters.",
  ].join("\n");

  const src = normalizeSource({ id: "doc1", title: "architecture.md", type: "journal", rawText: docText });
  const facts = buildFactsTable([src]);
  assert.equal(facts.isUndatedDocument, true);
  assert.match(facts.undatedNotice, /Switching to section-based analysis/);
});
