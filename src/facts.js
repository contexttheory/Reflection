/**
 * Stage A — Deterministic Facts Table, Smart Chunking & Input-Fit Check (pure JS, zero AI, zero DOM).
 * Normalizes multi-format sources into individual records without silent truncation,
 * ranks records for budget-bounded LLM payloads, and detects undated documents.
 */

import { extractMonthsFromLine } from "./coverage.js";
import { parseCsvRows } from "./parsers.js";

const MONTH_LABELS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const SIGNAL_KEYWORDS = [
  "tired",
  "stuck",
  "proud",
  "shipped",
  "quit",
  "moved",
  "launched",
  "burnout",
  "drained",
];

function extractDateToken(text) {
  const iso = text.match(/\b(\d{4}-(?:0[1-9]|1[0-2])(?:-\d{2})?)\b/);
  if (iso) return iso[1];
  const ics = text.match(/\b(\d{4}(?:0[1-9]|1[0-2])\d{2})(?:T\d{6}Z?)?\b/);
  if (ics) return `${ics[1].slice(0, 4)}-${ics[1].slice(4, 6)}-${ics[1].slice(6, 8)}`;
  const monthWord = text.match(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*(?:\s+\d{1,2})?/i);
  if (monthWord) return monthWord[0];
  return "undated";
}

function estimateWeekBucket(dateToken) {
  const dayMatch = dateToken.match(/-(\d{2})$/) || dateToken.match(/\s(\d{1,2})$/);
  if (!dayMatch) return "Week 1";
  const day = Number(dayMatch[1]);
  if (!Number.isFinite(day) || day < 1) return "Week 1";
  return `Week ${Math.min(5, Math.ceil(day / 7))}`;
}

function extractTags(text) {
  const tags = new Set();
  for (const m of text.matchAll(/#([a-z0-9_-]+)/gi)) {
    tags.add(`#${m[1].toLowerCase()}`);
  }
  if (/\[PRIVATE\]/i.test(text)) tags.add("#private");
  return Array.from(tags);
}

function countWords(text) {
  const trimmed = String(text || "").trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

function median(numbers) {
  const valid = numbers.filter((n) => Number.isFinite(n) && n > 0).sort((a, b) => a - b);
  if (valid.length === 0) return 0;
  const mid = Math.floor(valid.length / 2);
  return valid.length % 2 === 0 ? (valid[mid - 1] + valid[mid]) / 2 : valid[mid];
}

function splitLargeTextIntoParagraphs(raw) {
  // Split by markdown headings or blank lines first; if a block is > 900 chars, split by lines
  const blocks = raw.split(/\n{2,}|(?=^#{1,3}\s)/m).map((b) => b.trim()).filter(Boolean);
  const out = [];
  for (const block of blocks) {
    if (block.length <= 900 && !block.includes("\n")) {
      out.push(block);
    } else {
      for (const line of block.split(/\r?\n/)) {
        const t = line.trim();
        if (t) out.push(t);
      }
    }
  }
  return out;
}

/**
 * Normalize all ingested sources into individual records without silent truncation.
 */
export function normalizeRecords(sources = []) {
  const records = [];
  let seq = 1;

  for (const src of sources) {
    const type = (src.type || "notes").toLowerCase();
    const raw = String(src.rawText || src.normalizedText || "").replace(/^\uFEFF/, "");

    if (type === "csv") {
      const rows = parseCsvRows(raw);
      if (rows.length <= 1) continue;
      const headers = rows[0].map((h) => h.toLowerCase());
      const catIdx = headers.findIndex((h) => h.includes("cat") || h.includes("type"));
      const amtIdx = headers.findIndex((h) => h.includes("amount") || h.includes("cost") || h.includes("usd") || h.includes("spend"));

      for (let i = 1; i < rows.length; i += 1) {
        const row = rows[i];
        const lineText = row.join(",");
        const months = extractMonthsFromLine(lineText);
        const monthIdx = months.length > 0 ? months[0] : null;
        const dateToken = extractDateToken(lineText);
        const amount = amtIdx >= 0 ? Number(String(row[amtIdx] || "").replace(/[^0-9.-]/g, "")) : 0;
        const category = catIdx >= 0 ? String(row[catIdx] || "").trim() : "";

        records.push({
          id: `r${seq++}`,
          source: src.title,
          date: dateToken,
          month: monthIdx !== null ? MONTH_LABELS[monthIdx] : "Undated",
          monthIndex: monthIdx,
          type: "csv",
          text: lineText,
          tags: extractTags(lineText),
          isPrivate: Boolean(src.isPrivate) || /#private|\[PRIVATE\]/i.test(lineText),
          meta: {
            expenseAmount: Number.isFinite(amount) && amount > 0 ? amount : 0,
            expenseCategory: category,
          },
        });
      }
      continue;
    }

    if (type === "calendar" || src.title.toLowerCase().endsWith(".ics")) {
      const unfolded = raw.replace(/\r\n/g, "\n").replace(/\n[ \t]/g, "");
      const blocks = unfolded.split("BEGIN:VEVENT");
      if (blocks.length > 1) {
        for (let i = 1; i < blocks.length; i += 1) {
          const block = blocks[i].split("END:VEVENT")[0] || "";
          const dtStart = (block.match(/DTSTART[^:]*:([^\n]+)/) || [])[1]?.trim() || "";
          const dtEnd = (block.match(/DTEND[^:]*:([^\n]+)/) || [])[1]?.trim() || "";
          const summary = (block.match(/SUMMARY[^:]*:([^\n]+)/) || [])[1]?.trim() || "Untitled Event";
          const desc = (block.match(/DESCRIPTION[^:]*:([^\n]+)/) || [])[1]?.trim() || "";
          const isRecurring = /RRULE:/i.test(block);

          const text = `[${dtStart || "undated"}] ${summary}${desc ? ` — ${desc}` : ""}`;
          const months = extractMonthsFromLine(dtStart || text);
          const monthIdx = months.length > 0 ? months[0] : null;
          const dateToken = extractDateToken(dtStart || text);

          let hours = 1;
          const t1 = dtStart.match(/T(\d{2})(\d{2})/);
          const t2 = dtEnd.match(/T(\d{2})(\d{2})/);
          if (t1 && t2) {
            const mins = (Number(t2[1]) * 60 + Number(t2[2])) - (Number(t1[1]) * 60 + Number(t1[2]));
            if (mins > 0 && mins <= 720) hours = Number((mins / 60).toFixed(2));
          }
          const isEvening = t1 ? Number(t1[1]) >= 18 : false;
          let isWeekend = false;
          const ymd = dateToken.match(/^(\d{4})-(\d{2})-(\d{2})$/);
          if (ymd) {
            const dow = new Date(Date.UTC(Number(ymd[1]), Number(ymd[2]) - 1, Number(ymd[3]))).getUTCDay();
            isWeekend = dow === 0 || dow === 6;
          }

          records.push({
            id: `r${seq++}`,
            source: src.title,
            date: dateToken,
            month: monthIdx !== null ? MONTH_LABELS[monthIdx] : "Undated",
            monthIndex: monthIdx,
            type: "calendar",
            text,
            tags: extractTags(text),
            isPrivate: Boolean(src.isPrivate) || /#private|\[PRIVATE\]/i.test(text),
            meta: {
              calendarHours: hours,
              isEveningOrWeekend: isEvening || isWeekend,
              isRecurring,
            },
          });
        }
        continue;
      }
    }

    const segments = splitLargeTextIntoParagraphs(raw);
    for (const seg of segments) {
      const months = extractMonthsFromLine(seg);
      const dateToken = extractDateToken(seg);
      const targetMonths = months.length > 0 ? months : [null];
      for (const mIdx of targetMonths) {
        records.push({
          id: `r${seq++}`,
          source: src.title,
          date: dateToken,
          month: mIdx !== null ? MONTH_LABELS[mIdx] : "Undated",
          monthIndex: mIdx,
          type,
          text: seg,
          tags: extractTags(seg),
          isPrivate: Boolean(src.isPrivate) || /#private|\[PRIVATE\]/i.test(seg),
          meta: {},
        });
      }
    }
  }

  return records;
}

/**
 * Select top records within a character budget, prioritizing anomalous months,
 * keyword signals, and dated entries. Never silently truncates without a notice.
 */
export function selectRecordsForBudget(facts, charBudget = 60_000, maxRecords = 220) {
  const records = facts?.records || [];
  const totalChars = records.reduce((sum, r) => sum + r.text.length, 0);

  if (totalChars <= charBudget && records.length <= maxRecords) {
    return {
      selectedRecords: records,
      totalRecords: records.length,
      analyzedCount: records.length,
      analyzedChars: totalChars,
      totalChars,
      wasBudgeted: false,
      chunkingNotice: "",
    };
  }

  const anomalousMonths = new Set(
    (facts.anomalies || []).map((a) => a.split(":")[0].trim())
  );

  const scored = records.map((rec, originalIdx) => {
    let score = 1;
    if (rec.monthIndex !== null) score += 2;
    if (anomalousMonths.has(rec.month)) score += 4;
    const lower = rec.text.toLowerCase();
    for (const kw of SIGNAL_KEYWORDS) {
      if (lower.includes(kw)) score += 3;
    }
    if (/^#{1,3}\s/.test(rec.text)) score += 2;
    return { rec, score, originalIdx };
  });

  scored.sort((a, b) => b.score - a.score || a.originalIdx - b.originalIdx);

  const chosen = [];
  let usedChars = 0;
  for (const item of scored) {
    if (chosen.length >= maxRecords) break;
    if (usedChars + item.rec.text.length > charBudget && chosen.length > 0) continue;
    chosen.push(item);
    usedChars += item.rec.text.length;
  }

  chosen.sort((a, b) => a.originalIdx - b.originalIdx);
  const selectedRecords = chosen.map((c) => c.rec);

  const fmtK = (n) => (n >= 1000 ? `${Math.round(n / 1000)}K` : String(n));
  const chunkingNotice = `Analyzed ${selectedRecords.length.toLocaleString()} of ${records.length.toLocaleString()} records (~${fmtK(usedChars)} of ${fmtK(totalChars)} chars) prioritized by anomalies and signal keywords.`;

  return {
    selectedRecords,
    totalRecords: records.length,
    analyzedCount: selectedRecords.length,
    analyzedChars: usedChars,
    totalChars,
    wasBudgeted: true,
    chunkingNotice,
  };
}

/**
 * Compute Stage A Deterministic Facts Table from ingested sources.
 */
export function buildFactsTable(sources = []) {
  const records = normalizeRecords(sources);

  const monthly = MONTH_LABELS.map((label, monthIndex) => ({
    monthIndex,
    label,
    entryCount: 0,
    wordCount: 0,
    calendarHours: 0,
    eventCount: 0,
    eveningWeekendCount: 0,
    eveningWeekendShare: 0,
    expenseTotal: 0,
    expenseCategories: {},
    topExpenseCategories: [],
    recurringMeetingCount: 0,
    weekCounts: {},
    busiestWeek: "—",
    records: [],
  }));

  const keywordSignals = Object.fromEntries(SIGNAL_KEYWORDS.map((kw) => [kw, 0]));
  let datedRecordCount = 0;

  for (const rec of records) {
    const lower = rec.text.toLowerCase();
    for (const kw of SIGNAL_KEYWORDS) {
      const matches = lower.match(new RegExp(`\\b${kw}\\b`, "g"));
      if (matches) keywordSignals[kw] += matches.length;
    }

    if (rec.monthIndex === null || rec.monthIndex < 0 || rec.monthIndex > 11) continue;
    datedRecordCount += 1;
    const m = monthly[rec.monthIndex];
    m.entryCount += 1;
    m.wordCount += countWords(rec.text);
    m.records.push(rec);

    const wk = estimateWeekBucket(rec.date);
    m.weekCounts[wk] = (m.weekCounts[wk] || 0) + 1;

    if (rec.type === "calendar") {
      m.eventCount += 1;
      m.calendarHours = Number((m.calendarHours + (rec.meta?.calendarHours || 1)).toFixed(2));
      if (rec.meta?.isEveningOrWeekend) m.eveningWeekendCount += 1;
      if (rec.meta?.isRecurring) m.recurringMeetingCount += 1;
    }

    if (rec.meta?.expenseAmount > 0) {
      m.expenseTotal = Number((m.expenseTotal + rec.meta.expenseAmount).toFixed(2));
      const cat = rec.meta.expenseCategory || "Uncategorized";
      m.expenseCategories[cat] = Number(((m.expenseCategories[cat] || 0) + rec.meta.expenseAmount).toFixed(2));
    }
  }

  for (const m of monthly) {
    m.eveningWeekendShare = m.eventCount > 0
      ? Math.round((m.eveningWeekendCount / m.eventCount) * 100)
      : 0;
    m.topExpenseCategories = Object.entries(m.expenseCategories)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([category, amount]) => ({ category, amount }));
    const topWeek = Object.entries(m.weekCounts).sort((a, b) => b[1] - a[1])[0];
    m.busiestWeek = topWeek ? `${topWeek[0]} (${topWeek[1]})` : "—";
    delete m.expenseCategories;
    delete m.weekCounts;
  }

  const entryMedian = median(monthly.map((m) => m.entryCount));
  const expenseMedian = median(monthly.map((m) => m.expenseTotal));
  const anomalies = [];

  for (const m of monthly) {
    if (entryMedian > 0 && m.entryCount > 0) {
      if (m.entryCount > entryMedian * 1.5) {
        anomalies.push(`${m.label}: entry count ${m.entryCount} is >1.5x yearly median (${entryMedian})`);
      } else if (m.entryCount < entryMedian * 0.5) {
        anomalies.push(`${m.label}: entry count ${m.entryCount} is <0.5x yearly median (${entryMedian})`);
      }
    }
    if (expenseMedian > 0 && m.expenseTotal > 0) {
      if (m.expenseTotal > expenseMedian * 1.5) {
        anomalies.push(`${m.label}: expenses $${m.expenseTotal} are >1.5x median ($${expenseMedian})`);
      } else if (m.expenseTotal < expenseMedian * 0.5) {
        anomalies.push(`${m.label}: expenses $${m.expenseTotal} are <0.5x median ($${expenseMedian})`);
      }
    }
  }

  const missingMonths = monthly.filter((m) => m.entryCount === 0).map((m) => m.label);
  const thinMonths = monthly.filter((m) => m.entryCount > 0 && m.entryCount < 2).map((m) => m.label);
  const activeMonths = monthly.filter((m) => m.entryCount > 0).map((m) => m.label);
  const span = activeMonths.length > 0 ? `${activeMonths[0]}–${activeMonths[activeMonths.length - 1]}` : "No dated months";
  const missingStr = missingMonths.length > 0 ? `No data for ${missingMonths.join(", ")}` : "All 12 months covered";
  const parseSummary = `${records.length} records · ${span} · ${missingStr}`;

  const datedRatio = records.length > 0 ? datedRecordCount / records.length : 0;
  const isUndatedDocument = records.length > 0 && datedRatio < 0.2;
  const undatedNotice = isUndatedDocument
    ? "This looks like a document rather than a dated timeline—month-by-month analysis will be limited. Switching to section-based analysis (add a journal or .ics calendar for monthly trends)."
    : "";

  const busiestMonths = [...monthly]
    .filter((m) => m.entryCount > 0)
    .sort((a, b) => (b.entryCount + b.eventCount) - (a.entryCount + a.eventCount))
    .slice(0, 3)
    .map((m) => ({ month: m.label, entryCount: m.entryCount, wordCount: m.wordCount, expenseTotal: m.expenseTotal }));

  const factsObj = {
    records,
    monthly,
    anomalies,
    missingMonths,
    thinMonths,
    busiestMonths,
    keywordSignals,
    parseSummary,
    datedRecordCount,
    datedRatio,
    isUndatedDocument,
    undatedNotice,
    medians: { entryMedian, expenseMedian },
  };

  factsObj.budgetInfo = selectRecordsForBudget(factsObj);
  return factsObj;
}

/**
 * Compact JSON-serializable summary of Facts Table for AI prompts (omits raw records array).
 */
export function summarizeFactsForPrompt(facts) {
  return {
    parseSummary: facts.parseSummary,
    isUndatedDocument: facts.isUndatedDocument,
    missingMonths: facts.missingMonths,
    thinMonths: facts.thinMonths,
    busiestMonths: facts.busiestMonths,
    anomalies: facts.anomalies,
    keywordSignals: facts.keywordSignals,
    medians: facts.medians,
    monthly: facts.monthly.map((m) => ({
      month: m.label,
      entryCount: m.entryCount,
      wordCount: m.wordCount,
      calendarHours: m.calendarHours,
      eventCount: m.eventCount,
      eveningWeekendShare: m.eveningWeekendShare,
      expenseTotal: m.expenseTotal,
      topExpenseCategories: m.topExpenseCategories,
      recurringMeetingCount: m.recurringMeetingCount,
      busiestWeek: m.busiestWeek,
    })),
  };
}
