/**
 * Stage B Quote Verification (pure functions, no DOM).
 * Normalizes NFKC, curly quotes, markdown formatting, ellipses, and whitespace.
 * Supports exact verbatim match and 90%+ token-overlap "Approximate match" fallback,
 * returning failed candidates for optional 1-shot AI repair.
 */

export function normalizeQuoteText(str) {
  return String(str || "")
    .normalize("NFKC")
    .replace(/\uFEFF/g, "")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/(\*\*|__|~~|`)/g, "")
    .replace(/(^|\n)\s*[>\-*•]\s+/g, "$1")
    .replace(/(\.\.\.|…)/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tokenize(normStr) {
  return normStr
    .toLowerCase()
    .replace(/[^a-z0-9'\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
}

function tokenOverlapRatio(quoteTokens, recordTokens) {
  if (quoteTokens.length < 3 || recordTokens.length === 0) return 0;
  const recSet = new Set(recordTokens);
  let hits = 0;
  for (const t of quoteTokens) {
    if (recSet.has(t)) hits += 1;
  }
  return hits / quoteTokens.length;
}

/**
 * Verify candidate evidence items against normalized Stage A records.
 * @param {Array<{ record_id?: string, exact_quote?: string, why_it_matters?: string }>} candidateEvidence
 * @param {Array<{ id: string, source: string, date: string, month: string, text: string }>} records
 */
export function verifyQuotes(candidateEvidence = [], records = []) {
  const byId = new Map(records.map((r) => [r.id, r]));
  const verifiedEvidence = [];
  const failedCandidates = [];
  const totalCount = Array.isArray(candidateEvidence) ? candidateEvidence.length : 0;

  if (!Array.isArray(candidateEvidence)) {
    return { verifiedEvidence: [], failedCandidates: [], droppedCount: 0, verifiedCount: 0, totalCount: 0 };
  }

  for (const item of candidateEvidence) {
    const rawQuote = String(item?.exact_quote || "").trim();
    const normQuote = normalizeQuoteText(rawQuote);
    if (!normQuote || normQuote.length < 4) {
      failedCandidates.push(item);
      continue;
    }

    const normQuoteLower = normQuote.toLowerCase();
    let matchedRecord = item?.record_id ? byId.get(String(item.record_id)) : null;
    let matchType = "verbatim";

    // 1. Exact normalized substring match on record_id
    if (matchedRecord) {
      const normRec = normalizeQuoteText(matchedRecord.text).toLowerCase();
      if (!normRec.includes(normQuoteLower)) {
        matchedRecord = null;
      }
    }

    // 2. Exact normalized substring match across all records
    if (!matchedRecord) {
      matchedRecord = records.find((r) =>
        normalizeQuoteText(r.text).toLowerCase().includes(normQuoteLower)
      ) || null;
    }

    // 3. 90%+ token-overlap fuzzy fallback (labeled "Approximate match", never "Verbatim")
    if (!matchedRecord) {
      const qTokens = tokenize(normQuote);
      const targetRec = item?.record_id ? byId.get(String(item.record_id)) : null;
      const pool = targetRec ? [targetRec] : records;
      let bestScore = 0;
      let bestRec = null;

      for (const r of pool) {
        const score = tokenOverlapRatio(qTokens, tokenize(normalizeQuoteText(r.text)));
        if (score >= 0.9 && score > bestScore) {
          bestScore = score;
          bestRec = r;
        }
      }
      if (bestRec) {
        matchedRecord = bestRec;
        matchType = "approximate";
      }
    }

    if (!matchedRecord) {
      failedCandidates.push(item);
      continue;
    }

    verifiedEvidence.push({
      record_id: matchedRecord.id,
      source: matchedRecord.source,
      date: matchedRecord.date,
      month: matchedRecord.month,
      exact_quote: rawQuote,
      quote: rawQuote,
      why_it_matters: String(item?.why_it_matters || ""),
      verified: true,
      matchType,
    });
  }

  return {
    verifiedEvidence,
    failedCandidates,
    droppedCount: failedCandidates.length,
    verifiedCount: verifiedEvidence.length,
    totalCount,
  };
}
