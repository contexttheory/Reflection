/**
 * Schema validation and deterministic citation verification (pure functions, no DOM).
 * Verifies every quoted excerpt against the named source using normalized whitespace/case.
 * Unverifiable citations are flagged "unverified" and lower insight confidence to "thin".
 */

function normalizeForMatch(str) {
  return String(str || "")
    .replace(/\uFEFF/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function findSourceText(sources, sourceName) {
  const target = normalizeForMatch(sourceName);
  const exact = sources.find((s) => normalizeForMatch(s.title) === target);
  if (exact) return `${exact.rawText || ""}\n${exact.normalizedText || ""}`;

  const partial = sources.find((s) => {
    const t = normalizeForMatch(s.title);
    return t.includes(target) || target.includes(t);
  });
  return partial ? `${partial.rawText || ""}\n${partial.normalizedText || ""}` : "";
}

function verifyEvidenceList(evidence, sources) {
  if (!Array.isArray(evidence)) return { items: [], verifiedCount: 0, totalCount: 0, hasUnverified: false };

  let verifiedCount = 0;
  let hasUnverified = false;

  const items = evidence.map((ev) => {
    const sourceName = String(ev?.source || "Unknown");
    const quote = String(ev?.quote || "").trim();
    const normQuote = normalizeForMatch(quote);

    if (!normQuote || normQuote.length < 4) {
      hasUnverified = true;
      return { source: sourceName, quote, verified: false, status: "unverified" };
    }

    const haystack = normalizeForMatch(findSourceText(sources, sourceName));
    const isVerified = haystack.length > 0 && haystack.includes(normQuote);

    if (isVerified) {
      verifiedCount += 1;
    } else {
      hasUnverified = true;
    }

    return {
      source: sourceName,
      quote,
      verified: isVerified,
      status: isVerified ? "verified" : "unverified",
    };
  });

  return { items, verifiedCount, totalCount: items.length, hasUnverified };
}

function validateInsightArray(list, prefix, sources) {
  if (!Array.isArray(list)) return { items: [], verified: 0, total: 0 };

  let verified = 0;
  let total = 0;

  const items = list.map((item, idx) => {
    const evResult = verifyEvidenceList(item?.evidence, sources);
    verified += evResult.verifiedCount;
    total += evResult.totalCount;

    const rawConf = ["high", "medium", "thin"].includes(item?.confidence) ? item.confidence : "medium";
    const confidence = evResult.hasUnverified || evResult.totalCount === 0 ? "thin" : rawConf;

    return {
      id: String(item?.id || `${prefix}${idx + 1}`),
      title: String(item?.title || "Untitled Insight"),
      insight: String(item?.insight || ""),
      factsNumber: String(item?.factsNumber || ""),
      missingToResolve: String(item?.missingToResolve || ""),
      confidence,
      evidence: evResult.items,
      reshapedByUser: Boolean(item?.reshapedByUser),
      previousInsight: item?.previousInsight || null,
      history: Array.isArray(item?.history) ? item.history : [],
    };
  });

  return { items, verified, total };
}

/**
 * Validate analysis schema and verify all citations against loaded sources.
 * @param {object} rawAnalysis
 * @param {Array<{ title: string, rawText?: string, normalizedText?: string }>} sources
 */
export function validateAnalysis(rawAnalysis, sources = []) {
  if (!rawAnalysis || typeof rawAnalysis !== "object" || Array.isArray(rawAnalysis)) {
    throw new Error("Analysis response is not a valid JSON object.");
  }

  const patterns = validateInsightArray(rawAnalysis.patterns, "p", sources);
  const turningPoints = validateInsightArray(rawAnalysis.turningPoints, "t", sources);
  const blindSpots = validateInsightArray(rawAnalysis.blindSpots, "b", sources);

  const verifiedCitations = patterns.verified + turningPoints.verified + blindSpots.verified;
  const totalCitations = patterns.total + turningPoints.total + blindSpots.total;

  return {
    validatedAnalysis: {
      overallSummary: String(rawAnalysis.overallSummary || "No overall summary provided."),
      evidenceGaps: Array.isArray(rawAnalysis.evidenceGaps)
        ? rawAnalysis.evidenceGaps.map((g) => String(g))
        : [],
      patterns: patterns.items,
      turningPoints: turningPoints.items,
      blindSpots: blindSpots.items,
    },
    verifiedCitations,
    totalCitations,
  };
}
