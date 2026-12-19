/**
 * Deterministic privacy filtering for Year-in-Review Analyst.
 * Ensures sources marked Private—and any inline [PRIVATE]...[/PRIVATE] or #private
 * lines—never enter the shareable story generation prompt.
 */

const INLINE_PRIVATE_BLOCK = /\[PRIVATE\][\s\S]*?\[\/PRIVATE\]/gi;

/**
 * Strip inline private blocks and #private lines from text.
 * @param {string} text
 * @returns {{ cleanText: string, redactedCount: number }}
 */
export function redactInlinePrivate(text) {
  let redactedCount = 0;
  let cleanText = String(text || "").replace(INLINE_PRIVATE_BLOCK, () => {
    redactedCount += 1;
    return "";
  });

  // Also redact any unclosed [PRIVATE] tag to end of text for fail-closed safety
  if (/\[PRIVATE\]/i.test(cleanText)) {
    cleanText = cleanText.replace(/\[PRIVATE\][\s\S]*/i, "");
    redactedCount += 1;
  }

  const keptLines = [];
  for (const line of cleanText.split(/\r?\n/)) {
    if (/(^|\s)#private\b/i.test(line)) {
      redactedCount += 1;
    } else {
      keptLines.push(line);
    }
  }

  cleanText = keptLines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  return { cleanText, redactedCount };
}

/**
 * Filter a list of sources for public story generation.
 * @param {Array<{ id: string, title: string, type: string, normalizedText: string, isPrivate: boolean }>} sources
 */
export function filterPublicSources(sources) {
  const publicSources = [];
  let excludedSourcesCount = 0;
  let redactedInlineCount = 0;

  for (const src of sources) {
    if (src.isPrivate) {
      excludedSourcesCount += 1;
      continue;
    }
    const { cleanText, redactedCount } = redactInlinePrivate(src.normalizedText);
    redactedInlineCount += redactedCount;
    if (cleanText.length > 0) {
      publicSources.push({
        ...src,
        normalizedText: cleanText,
      });
    }
  }

  return {
    publicSources,
    excludedSourcesCount,
    redactedInlineCount,
  };
}
