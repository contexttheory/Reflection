/**
 * Multi-format file & text parsers for Year-in-Review Analyst.
 * Handles UTF-8 BOM, CRLF, quoted CSV cells/newlines, ragged rows,
 * folded ICS lines, all-day events, and bounded JSON/Markdown/TXT.
 */

const MAX_FILE_BYTES = 2 * 1024 * 1024; // 2 MB per file
const MAX_PREVIEW_CHARS = 12000;

function stripBomAndNormalizeEol(text) {
  return String(text || "")
    .replace(/^\uFEFF/, "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n");
}

/**
 * Validate file size and extension before reading.
 * @param {{ name: string, size: number }} file
 * @returns {{ ok: boolean, error?: string }}
 */
export function validateFile(file) {
  const allowed = [".txt", ".md", ".csv", ".ics", ".json"];
  const lower = String(file?.name || "").toLowerCase();
  const hasAllowedExt = allowed.some((ext) => lower.endsWith(ext));
  if (!hasAllowedExt) {
    return { ok: false, error: `Unsupported file type: ${file?.name || "unknown"}` };
  }
  if (Number(file?.size || 0) > MAX_FILE_BYTES) {
    return { ok: false, error: `${file.name} exceeds the 2 MB limit.` };
  }
  return { ok: true };
}

/**
 * Parse RFC-4180-style CSV rows (supports quoted commas, quoted newlines, and ragged rows).
 * @param {string} raw
 * @returns {string[][]}
 */
export function parseCsvRows(raw) {
  const text = stripBomAndNormalizeEol(raw).trim();
  if (!text) return [];

  const rows = [];
  let row = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(cell.trim());
      cell = "";
    } else if (ch === "\n") {
      row.push(cell.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }

  row.push(cell.trim());
  if (row.some((c) => c.length > 0)) rows.push(row);
  return rows;
}

/**
 * Parse CSV text into headers, row count, and compact line-numbered records.
 * @param {string} raw
 * @returns {string}
 */
export function summarizeCsv(raw) {
  const rows = parseCsvRows(raw);
  if (rows.length === 0) return "(empty CSV)";
  const header = rows[0].join(",");
  const dataRows = rows.slice(1);
  if (dataRows.length === 0) return `CSV Columns: ${header}\nTotal Rows: 0`;

  const maxRows = 120;
  const sampled = dataRows
    .slice(0, maxRows)
    .map((r, i) => `Row ${i + 1}: ${r.join(",")}`);
  const suffix =
    dataRows.length > maxRows ? `\n... (${dataRows.length - maxRows} additional rows omitted)` : "";
  return `CSV Columns: ${header}\nTotal Rows: ${dataRows.length}\n${sampled.join("\n")}${suffix}`;
}

/**
 * Parse iCalendar (.ics) text into compact VEVENT lines, unfolding RFC-5545 lines.
 * @param {string} raw
 * @returns {string}
 */
export function summarizeIcs(raw) {
  const unfolded = stripBomAndNormalizeEol(raw).replace(/\n[ \t]/g, "");
  const events = [];
  const blocks = unfolded.split("BEGIN:VEVENT");

  for (let i = 1; i < blocks.length; i += 1) {
    const block = blocks[i].split("END:VEVENT")[0] || "";
    const dtStart = (block.match(/DTSTART[^:]*:([^\n]+)/) || [])[1]?.trim() || "unknown-date";
    const summary = (block.match(/SUMMARY[^:]*:([^\n]+)/) || [])[1]?.trim() || "Untitled Event";
    const desc = (block.match(/DESCRIPTION[^:]*:([^\n]+)/) || [])[1]?.trim() || "";
    events.push(`[${dtStart}] ${summary}${desc ? ` — ${desc.slice(0, 120)}` : ""}`);
  }

  if (events.length === 0) {
    return unfolded.slice(0, MAX_PREVIEW_CHARS) || "(empty ICS)";
  }
  return `Calendar Events (${events.length}):\n${events.slice(0, 150).join("\n")}`;
}

/**
 * Parse JSON text into pretty-printed, bounded text.
 * @param {string} raw
 * @returns {string}
 */
export function summarizeJson(raw) {
  const cleaned = stripBomAndNormalizeEol(raw).trim();
  if (!cleaned) return "(empty JSON)";
  try {
    const parsed = JSON.parse(cleaned);
    return JSON.stringify(parsed, null, 2).slice(0, MAX_PREVIEW_CHARS);
  } catch {
    return cleaned.slice(0, MAX_PREVIEW_CHARS);
  }
}

/**
 * Normalize a raw source into a structured source object.
 * @param {{ id: string, title: string, type?: string, rawText: string, isPrivate?: boolean }} input
 */
export function normalizeSource(input) {
  const cleanRaw = stripBomAndNormalizeEol(input.rawText);
  const title = String(input.title || "Untitled Source").trim() || "Untitled Source";
  const ext = (title.split(".").pop() || "").toLowerCase();
  let normalized = cleanRaw.trim();
  let detectedType = input.type || "notes";

  if (ext === "csv" || detectedType === "csv") {
    detectedType = "csv";
    normalized = summarizeCsv(normalized);
  } else if (ext === "ics" || detectedType === "calendar") {
    detectedType = "calendar";
    normalized = summarizeIcs(normalized);
  } else if (ext === "json" || detectedType === "json") {
    detectedType = "json";
    normalized = summarizeJson(normalized);
  }
  // Keep full rawText intact for Stage A smart chunking (no silent truncation)

  return {
    id: input.id,
    title,
    type: detectedType,
    rawText: cleanRaw,
    normalizedText: normalized,
    isPrivate: Boolean(input.isPrivate),
    charCount: cleanRaw.length,
  };
}
