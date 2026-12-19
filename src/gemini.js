/**
 * Gemini API client & Verified 3-Stage Pipeline (Stage B Quote Extraction + Stage C Synthesis).
 * Calls same-origin /api/gemini proxy by default with client timeout, backoff retries,
 * modelUsed/usedFallback tracking, and one-shot JSON repair retry.
 */

import { CLIENT_TIMEOUT_MS, MODEL_CHAIN } from "./config.js";
import { verifyQuotes } from "./verify.js";

const PROXY_ENDPOINT = "/api/gemini";
const MAX_RETRIES = 2;

export class ApiUnavailableError extends Error {
  constructor(message, status = 0) {
    super(message);
    this.name = "ApiUnavailableError";
    this.status = status;
  }
}

/**
 * Format sources into a compact prompt context block (used for Q&A and public story).
 */
export function formatSourcesForPrompt(sources) {
  return sources
    .map(
      (s, idx) =>
        `=== SOURCE ${idx + 1}: "${s.title}" (type: ${s.type}${s.isPrivate ? ", PRIVATE_FOR_ANALYSIS_ONLY" : ""}) ===\n${s.normalizedText}`
    )
    .join("\n\n");
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseJsonWithRepair(text) {
  try {
    return JSON.parse(text);
  } catch {
    const cleaned = String(text || "")
      .replace(/^```json\s*/i, "")
      .replace(/^```\s*/i, "")
      .replace(/```\s*$/, "")
      .trim();
    return JSON.parse(cleaned);
  }
}

async function fetchProxyWithBackoff(payload, apiKey) {
  const headers = { "Content-Type": "application/json" };
  const trimmedKey = apiKey ? apiKey.trim() : "";
  if (trimmedKey) {
    headers["x-gemini-api-key"] = trimmedKey;
  }

  let lastStatus = 0;
  let lastMessage = "AI service unavailable.";

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), CLIENT_TIMEOUT_MS);
    let response;
    try {
      response = await fetch(PROXY_ENDPOINT, {
        method: "POST",
        headers,
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
    } catch (err) {
      clearTimeout(timeoutId);
      lastStatus = 0;
      lastMessage = err?.name === "AbortError"
        ? "Client request timed out waiting for /api/gemini."
        : "Network error reaching /api/gemini.";
      if (attempt < MAX_RETRIES) {
        await sleep(350 * 2 ** attempt);
        continue;
      }
      throw new ApiUnavailableError(lastMessage, lastStatus);
    } finally {
      clearTimeout(timeoutId);
    }

    lastStatus = response.status;
    if (response.ok) {
      return response.json();
    }

    let errPayload = {};
    let rawErrText = "";
    try {
      rawErrText = await response.text();
      errPayload = JSON.parse(rawErrText);
    } catch {
      errPayload = {};
    }
    const detail = errPayload.error || rawErrText.slice(0, 200) || response.statusText || "Unknown error";
    lastMessage = `POST /api/gemini failed (${response.status}): ${detail}`;
    console.error("[Year-in-Review]", lastMessage);

    const isTransient = response.status === 429 || (response.status >= 500 && response.status !== 501 && response.status !== 503);
    if (isTransient && attempt < MAX_RETRIES) {
      const retryAfter = Number(response.headers.get("Retry-After"));
      const delayMs = Number.isFinite(retryAfter) && retryAfter > 0
        ? Math.min(retryAfter * 1000, 4000)
        : 400 * 2 ** attempt;
      await sleep(delayMs);
      continue;
    }

    if (response.status === 404 || response.status === 405 || response.status === 429 || response.status >= 500) {
      if ((response.status === 404 || response.status === 405) && trimmedKey) {
        let directRes = null;
        let usedModel = MODEL_CHAIN[0];
        let usedFallback = false;
        for (let i = 0; i < MODEL_CHAIN.length; i += 1) {
          const cleanModel = String(MODEL_CHAIN[i]).replace(/^models\//, "");
          usedModel = cleanModel;
          usedFallback = i > 0;
          const directUrl = `https://generativelanguage.googleapis.com/v1beta/models/${cleanModel}:generateContent`;
          directRes = await fetch(directUrl, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-goog-api-key": trimmedKey,
            },
            body: JSON.stringify(payload),
          });
          if (directRes.status !== 404 && directRes.status !== 429) break;
        }
        if (directRes && directRes.ok) {
          const directJson = await directRes.json();
          return { ...directJson, modelUsed: usedModel, usedFallback };
        }
        let directMsg = `HTTP ${directRes?.status || "error"}`;
        try {
          const directText = await directRes.text();
          const directJson = JSON.parse(directText);
          directMsg = directJson?.error?.message || directText.slice(0, 300) || directMsg;
        } catch {
          // keep status
        }
        const fullMsg = `Direct Gemini failed (${directRes?.status || "error"}): ${directMsg}`;
        console.error("[Year-in-Review]", fullMsg);
        throw new Error(fullMsg);
      }
      throw new ApiUnavailableError(lastMessage, response.status);
    }
    throw new Error(lastMessage);
  }

  throw new ApiUnavailableError(lastMessage, lastStatus);
}

/**
 * Execute a Gemini call via /api/gemini, returning { result, modelUsed, usedFallback }.
 */
async function callGemini({ apiKey = "", systemInstruction, userPrompt, expectJson = false, maxOutputTokens = 1800 }) {
  const payload = {
    systemInstruction: {
      parts: [{ text: systemInstruction }],
    },
    contents: [
      {
        role: "user",
        parts: [{ text: userPrompt }],
      },
    ],
    generationConfig: {
      temperature: 0.3,
      maxOutputTokens,
      ...(expectJson ? { responseMimeType: "application/json" } : {}),
    },
  };

  const data = await fetchProxyWithBackoff(payload, apiKey);
  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) {
    throw new Error("AI returned an empty response.");
  }

  const meta = {
    modelUsed: data.modelUsed || MODEL_CHAIN[0],
    usedFallback: Boolean(data.usedFallback),
    fallbackReason: String(data.fallbackReason || ""),
  };
  if (meta.usedFallback) {
    console.warn(`[Year-in-Review] Fallback model active (${meta.modelUsed}): ${meta.fallbackReason || "primary model unavailable"}`);
  }

  if (!expectJson) {
    return { result: text, ...meta };
  }

  try {
    return { result: parseJsonWithRepair(text), ...meta };
  } catch {
    const repairPayload = {
      systemInstruction: {
        parts: [{ text: "Repair the malformed JSON below and return ONLY valid JSON matching the requested schema." }],
      },
      contents: [
        {
          role: "user",
          parts: [{ text: `Malformed output:\n${text}` }],
        },
      ],
      generationConfig: {
        temperature: 0,
        maxOutputTokens,
        responseMimeType: "application/json",
      },
    };
    const repairedData = await fetchProxyWithBackoff(repairPayload, apiKey);
    const repairedText = repairedData?.candidates?.[0]?.content?.parts?.[0]?.text || "";
    return {
      result: parseJsonWithRepair(repairedText),
      modelUsed: repairedData.modelUsed || meta.modelUsed,
      usedFallback: Boolean(repairedData.usedFallback || meta.usedFallback),
    };
  }
}

/**
 * Stage B (AI Call 1): Extract candidate verbatim quotes tied to record_id.
 */
export async function extractCandidateEvidence(apiKey, records, factsSummary) {
  const systemInstruction = `You are Stage B of a verified Year-in-Review pipeline.
Extract 8 to 15 high-signal evidence quotes from the records below.
Rules:
1. Every exact_quote MUST be a literal verbatim substring of the record's text (max 25 words, do not paraphrase or add ellipses).
2. Reference the exact record_id from the input.
3. Return ONLY valid JSON:
{
  "evidence": [
    {
      "record_id": "r1",
      "exact_quote": "verbatim substring from record text",
      "why_it_matters": "brief reason this quote is significant"
    }
  ]
}`;

  const compactRecords = records.map((r) => ({
    record_id: r.id,
    source: r.source,
    date: r.date,
    month: r.month,
    type: r.type,
    text: r.text,
  }));

  const userPrompt = `FACTS TABLE:\n${JSON.stringify(factsSummary)}\n\nRECORDS:\n${JSON.stringify(compactRecords)}`;
  return callGemini({ apiKey, systemInstruction, userPrompt, expectJson: true, maxOutputTokens: 1600 });
}

/**
 * 1-shot repair pass for failed quotes: ask Gemini to re-quote verbatim (max 25 words) from the exact record_id or drop it.
 */
export async function repairFailedQuotes(apiKey, failedCandidates, records) {
  const byId = new Map(records.map((r) => [r.id, r]));
  const targets = failedCandidates
    .map((c) => {
      const rec = c?.record_id ? byId.get(String(c.record_id)) : null;
      return rec ? { record_id: rec.id, record_text: rec.text, failed_quote: c.exact_quote, why_it_matters: c.why_it_matters } : null;
    })
    .filter(Boolean);

  if (targets.length === 0) return { result: { evidence: [] } };

  const systemInstruction = `Re-quote verbatim (max 25 words) from the exact record_text below, or omit the item if no exact quote supports it.
Return ONLY valid JSON:
{ "evidence": [{ "record_id": "r1", "exact_quote": "exact substring from record_text", "why_it_matters": "..." }] }`;

  const userPrompt = JSON.stringify(targets);
  return callGemini({ apiKey, systemInstruction, userPrompt, expectJson: true, maxOutputTokens: 1000 });
}

/**
 * Stage C (AI Call 2): Synthesize grounded insights strictly from verified evidence + Facts Table.
 */
export async function synthesizeInsights(apiKey, verifiedEvidence, factsSummary) {
  const systemInstruction = `You are Stage C of a verified Year-in-Review pipeline.
Synthesize Patterns, Turning Points, and Blind Spots strictly from the VERIFIED EVIDENCE and FACTS TABLE below.

STRICT RULES:
1. Never cite any number not present in the Facts Table.
2. Every insight MUST name a specific month, event, source, or person from the data—no generic reflections that could fit anyone's year.
3. NEVER use these banned cliché phrases: "growth journey", "balance", "resilience", "it seems that", "overall".
4. Every Blind Spot MUST expose a contradiction between two sources (e.g., calendar overloaded vs. journal never mentioning rest) OR a notable absence in the data.
5. Derive confidence ("high", "medium", "thin") from evidence count + month coverage. For any "thin" insight, label it "Tentative" in the insight text and explicitly state what missing file or month would resolve the gap.
6. Return ONLY valid JSON matching this schema:
{
  "overallSummary": "2-3 sentence concrete synthesis citing Facts Table numbers",
  "evidenceGaps": ["Plain admission of missing months/files from Facts Table"],
  "patterns": [
    {
      "id": "p1",
      "title": "Specific pattern title",
      "insight": "Concrete explanation naming months/sources/Facts Table numbers",
      "factsNumber": "e.g., Mar: ₹35,000 takeout, 2 workouts",
      "confidence": "high" | "medium" | "thin",
      "missingToResolve": "Optional: what file/month would resolve if thin",
      "evidence": [{ "record_id": "r1", "source": "filename", "date": "date", "quote": "exact verified quote" }]
    }
  ],
  "turningPoints": [
    {
      "id": "t1",
      "title": "Specific turning point title",
      "insight": "What shifted, naming exact month/event/source",
      "factsNumber": "e.g., Apr: ₹4,000/mo first customer",
      "confidence": "high" | "medium" | "thin",
      "missingToResolve": "",
      "evidence": [{ "record_id": "r2", "source": "filename", "date": "date", "quote": "exact verified quote" }]
    }
  ],
  "blindSpots": [
    {
      "id": "b1",
      "title": "Contradiction or absence title",
      "insight": "Contradiction between two sources or notable absence",
      "factsNumber": "e.g., Jun-Aug: 0 CSV rows",
      "confidence": "high" | "medium" | "thin",
      "missingToResolve": "",
      "evidence": [{ "record_id": "r3", "source": "filename", "date": "date", "quote": "exact verified quote" }]
    }
  ]
}`;

  const userPrompt = `FACTS TABLE:\n${JSON.stringify(factsSummary)}\n\nVERIFIED EVIDENCE ONLY:\n${JSON.stringify(verifiedEvidence)}`;
  return callGemini({ apiKey, systemInstruction, userPrompt, expectJson: true, maxOutputTokens: 1800 });
}

/**
 * Orchestrate Stage B (extract + verify quotes + 1-shot repair) and Stage C (synthesize grounded insights).
 */
export async function runVerifiedPipeline(apiKey, facts, onStageChange = () => {}) {
  onStageChange(2);
  const recordsForAi = facts.budgetInfo?.selectedRecords || facts.records;
  const stageB = await extractCandidateEvidence(apiKey, recordsForAi, facts.summaryForPrompt);
  const firstPass = verifyQuotes(stageB.result?.evidence || [], facts.records);

  let verifiedEvidence = [...firstPass.verifiedEvidence];
  let totalCount = firstPass.totalCount;

  if (firstPass.failedCandidates.length > 0 && verifiedEvidence.length < 6) {
    try {
      const repair = await repairFailedQuotes(apiKey, firstPass.failedCandidates, recordsForAi);
      const secondPass = verifyQuotes(repair.result?.evidence || [], facts.records);
      verifiedEvidence = [...verifiedEvidence, ...secondPass.verifiedEvidence];
    } catch {
      // Non-fatal: proceed with first-pass verified quotes
    }
  }

  onStageChange(3);
  const stageC = await synthesizeInsights(apiKey, verifiedEvidence, facts.summaryForPrompt);

  return {
    analysis: stageC.result,
    verifiedEvidence,
    quoteStats: {
      verifiedCount: verifiedEvidence.length,
      totalCount: Math.max(totalCount, verifiedEvidence.length),
    },
    modelUsed: stageC.modelUsed || stageB.modelUsed,
    usedFallback: Boolean(stageB.usedFallback || stageC.usedFallback),
    fallbackReason: stageC.fallbackReason || stageB.fallbackReason || "",
  };
}

/**
 * Ask any follow-up question grounded in Facts Table + sources.
 */
export async function askYearQuestion(apiKey, sources, analysis, factsSummary, chatHistory, question) {
  const systemInstruction = `You are an honest Year-in-Review Analyst answering follow-up questions.
Rules:
- Cite specific sources, dates, and Facts Table numbers for every claim.
- If the evidence is thin or missing, say so plainly.
- Never use clichés like "growth journey", "balance", "resilience", "it seems that", or "overall".`;

  const historyText = chatHistory
    .slice(-6)
    .map((m) => `${m.role.toUpperCase()}: ${m.text}`)
    .join("\n");

  const userPrompt = `FACTS TABLE:\n${JSON.stringify(factsSummary)}\n\nSOURCES:\n${formatSourcesForPrompt(
    sources
  )}\n\nCURRENT ANALYSIS:\n${JSON.stringify(analysis)}\n\nRECENT CONVERSATION:\n${historyText}\n\nUSER QUESTION: ${question}`;

  return callGemini({ apiKey, systemInstruction, userPrompt, expectJson: false, maxOutputTokens: 1200 });
}

/**
 * Reshape a specific insight based on user's challenge/counter-context.
 */
export async function reshapeInsight(apiKey, sources, targetInsight, userChallenge, factsSummary) {
  const systemInstruction = `The user is challenging or reshaping one of your Year-in-Review conclusions.
Re-evaluate the insight honestly using the Facts Table, sources, and the user's new context.
Return ONLY valid JSON:
{
  "title": "Updated or refined title",
  "insight": "Updated conclusion incorporating the user's context and remaining evidence",
  "confidence": "high" | "medium" | "thin",
  "evidence": [{ "source": "filename or User Context", "quote": "supporting snippet" }],
  "changeNote": "1-sentence explanation of how the conclusion was reshaped"
}`;

  const userPrompt = `ORIGINAL INSIGHT:\n${JSON.stringify(targetInsight)}\n\nUSER CHALLENGE:\n${userChallenge}\n\nFACTS TABLE:\n${JSON.stringify(
    factsSummary
  )}\n\nSOURCES:\n${formatSourcesForPrompt(sources)}`;

  return callGemini({ apiKey, systemInstruction, userPrompt, expectJson: true, maxOutputTokens: 1000 });
}

/**
 * Convert refined analysis + Facts Table into 3-5 concrete Year-Ahead goals.
 */
export async function generateYearPlan(apiKey, analysis, factsSummary) {
  const systemInstruction = `Convert the user's refined Year-in-Review analysis and Facts Table into 3 to 5 concrete goals for the year ahead.
Every goal MUST include:
- justifyingFinding: the specific pattern/turning point/blind spot from the analysis
- twoWeekStep: first small step for the next 2 weeks
- quarterlyMilestone: concrete quarterly milestone
- capacityCheck: realistic check against the busiest months in the Facts Table
- risk: concrete failure mode
- mitigation: how to prevent it
Return ONLY valid JSON:
{
  "theme": "Concrete theme grounded in the year's data",
  "goals": [
    {
      "goal": "Specific goal",
      "justifyingFinding": "Finding from analysis",
      "twoWeekStep": "Action in next 14 days",
      "quarterlyMilestone": "Q1/Q2 milestone",
      "capacityCheck": "Check against busiest months",
      "risk": "Main risk",
      "mitigation": "Concrete mitigation"
    }
  ]
}`;

  const userPrompt = `FACTS TABLE:\n${JSON.stringify(factsSummary)}\n\nREFINED ANALYSIS:\n${JSON.stringify(analysis)}`;
  return callGemini({ apiKey, systemInstruction, userPrompt, expectJson: true, maxOutputTokens: 1600 });
}

/**
 * Generate a privacy-safe Shareable Year-in-Review Story.
 * Only receives publicSources (private items are already stripped deterministically).
 */
export async function generateShareableStory(apiKey, publicSources, plan, tone) {
  const toneGuide = {
    personal: "Personal, candid, and grounded—honest self-reflection for friends or personal notes.",
    team: "Clear, collaborative Team Update suitable for sharing with teammates or stakeholders.",
    linkedin: "Crisp, engaging LinkedIn post with concrete numbers, lessons learned, and zero fluff.",
  }[tone] || "Personal and candid.";

  const systemInstruction = `Write a shareable Year-in-Review story in clean Markdown.
Rules:
- Tone: ${toneGuide}
- Use ONLY the public sources provided below. Never mention or guess anything private.
- Avoid clichés ("growth journey", "balance", "resilience", "it seems that", "overall").
- Keep it concise (250-420 words) and ready to share.`;

  const userPrompt = `PUBLIC SOURCES ONLY:\n${formatSourcesForPrompt(publicSources)}\n\nYEAR-AHEAD THEME:\n${
    plan?.theme || "None yet"
  }`;

  return callGemini({ apiKey, systemInstruction, userPrompt, expectJson: false, maxOutputTokens: 1200 });
}
