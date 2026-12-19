/**
 * Deterministic Jan–Dec evidence coverage analyzer (pure functions, no DOM).
 * Uses string-based date extraction to avoid local timezone shifts on boundary dates.
 */

const MONTH_LABELS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTH_NAME_MAP = {
  jan: 0, january: 0,
  feb: 1, february: 1,
  mar: 2, march: 2,
  apr: 3, april: 3,
  may: 4,
  jun: 5, june: 5,
  jul: 6, july: 6,
  aug: 7, august: 7,
  sep: 8, sept: 8, september: 8,
  oct: 9, october: 9,
  nov: 10, november: 10,
  dec: 11, december: 11,
};

const EXPECTED_CATEGORIES = ["journal", "calendar", "expenses", "retro"];

function mapSourceCategory(src) {
  const title = (src.title || "").toLowerCase();
  const type = (src.type || "").toLowerCase();
  if (type === "calendar" || title.endsWith(".ics")) return "calendar";
  if (type === "csv" || title.includes("expense") || title.endsWith(".csv")) return "expenses";
  if (type === "retro" || title.includes("retro")) return "retro";
  return "journal";
}

/**
 * Extract 0-based month indices mentioned in a single line or event.
 * Avoids Date() timezone conversion on YYYY-MM-DD / YYYYMMDD strings.
 * @param {string} line
 * @returns {number[]}
 */
export function extractMonthsFromLine(line) {
  const found = new Set();

  // 1. ISO dates: 2026-01-15 or 2026-01
  for (const m of line.matchAll(/\b\d{4}-(0[1-9]|1[0-2])(?:-\d{2})?\b/g)) {
    found.add(Number(m[1]) - 1);
  }

  // 2. Compact ICS dates: 20260210T100000Z or 20260210
  for (const m of line.matchAll(/\b\d{4}(0[1-9]|1[0-2])\d{2}(?:T\d{6}Z?)?\b/g)) {
    found.add(Number(m[1]) - 1);
  }

  // 3. Month name ranges like Jun-Aug
  for (const m of line.matchAll(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\s*[-–]\s*(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\b/gi)) {
    const start = MONTH_NAME_MAP[m[1].toLowerCase()];
    const end = MONTH_NAME_MAP[m[2].toLowerCase()];
    if (start !== undefined && end !== undefined && end >= start) {
      for (let i = start; i <= end; i += 1) found.add(i);
    }
  }

  // 4. Standalone month names (e.g. "Jan 12", "March")
  for (const m of line.matchAll(/\b(january|jan|february|feb|march|mar|april|apr|may|june|jun|july|jul|august|aug|september|sept|sep|october|oct|november|nov|december|dec)\b/gi)) {
    const idx = MONTH_NAME_MAP[m[1].toLowerCase()];
    if (idx !== undefined) found.add(idx);
  }

  return Array.from(found);
}

/**
 * Compute deterministic Jan-Dec coverage metrics across all sources.
 * @param {Array<{ id?: string, title: string, type: string, rawText?: string, normalizedText?: string }>} sources
 */
export function computeCoverage(sources = []) {
  const counts = new Array(12).fill(0);
  const perSourceCounts = [];
  const presentCategories = new Set();

  for (const src of sources) {
    presentCategories.add(mapSourceCategory(src));
    const text = src.normalizedText || src.rawText || "";
    const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);

    let datedEntries = 0;
    for (const line of lines) {
      const months = extractMonthsFromLine(line);
      if (months.length > 0) {
        datedEntries += 1;
        for (const mIdx of months) {
          counts[mIdx] += 1;
        }
      }
    }

    perSourceCounts.push({
      title: src.title,
      category: mapSourceCategory(src),
      totalLines: lines.length,
      datedEntries,
    });
  }

  const monthlyCounts = MONTH_LABELS.map((label, idx) => {
    const count = counts[idx];
    const status = count === 0 ? "missing" : count < 2 ? "thin" : "covered";
    return { monthIndex: idx, label, count, status };
  });

  const missingMonths = monthlyCounts.filter((m) => m.count === 0).map((m) => m.label);
  const thinMonths = monthlyCounts.filter((m) => m.count > 0 && m.count < 2).map((m) => m.label);
  const missingSourceTypes = EXPECTED_CATEGORIES.filter((cat) => !presentCategories.has(cat));

  return {
    monthlyCounts,
    thinMonths,
    missingMonths,
    missingSourceTypes,
    perSourceCounts,
    totalDatedEntries: counts.reduce((a, b) => a + b, 0),
  };
}
