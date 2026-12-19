/**
 * Zero-dependency Vercel Serverless Function proxy for Google Gemini API.
 * Pins model server-side, validates request shape/size, enforces per-IP rate
 * limiting and Origin checks, and never echoes or logs API keys.
 */

import { MODEL_CHAIN, PER_MODEL_TIMEOUT_MS } from "../src/config.js";

const getGeminiEndpoint = (model) => {
  const cleanModel = String(model).replace(/^models\//, "");
  return `https://generativelanguage.googleapis.com/v1beta/models/${cleanModel}:generateContent`;
};
const MAX_BODY_BYTES = 250 * 1024; // 250 KB
const MAX_OUTPUT_TOKENS_CAP = 4096;
const DEFAULT_OUTPUT_TOKENS = 2048;
const RATE_LIMIT_MAX = 20;
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000; // 10 minutes
const UPSTREAM_TIMEOUT_MS = PER_MODEL_TIMEOUT_MS;

const ALLOWED_TOP_KEYS = new Set(["contents", "systemInstruction", "generationConfig"]);
const ALLOWED_GEN_KEYS = new Set(["temperature", "maxOutputTokens", "responseMimeType"]);

// Best-effort in-memory per-IP rate limiter (per warm serverless instance)
const ipBuckets = new Map();

function setSecurityHeaders(res) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  res.setHeader("Cache-Control", "no-store");
}

function sendJson(res, status, payload, extraHeaders = {}) {
  setSecurityHeaders(res);
  for (const [k, v] of Object.entries(extraHeaders)) {
    res.setHeader(k, v);
  }
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(payload));
}

function getClientIp(req) {
  const fwd = req.headers?.["x-forwarded-for"];
  if (typeof fwd === "string" && fwd.trim().length > 0) {
    return fwd.split(",")[0].trim();
  }
  return req.socket?.remoteAddress || "unknown";
}

function checkRateLimit(ip, now = Date.now()) {
  const entry = ipBuckets.get(ip);
  if (!entry || now >= entry.resetAt) {
    ipBuckets.set(ip, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return { allowed: true, retryAfterSec: 0 };
  }
  if (entry.count >= RATE_LIMIT_MAX) {
    const retryAfterSec = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
    return { allowed: false, retryAfterSec };
  }
  entry.count += 1;
  return { allowed: true, retryAfterSec: 0 };
}

function isOriginAllowed(req) {
  const origin = req.headers?.origin;
  if (!origin) return true; // Same-origin/curl without Origin header

  const allowlistEnv = process.env.ALLOWED_ORIGINS;
  if (allowlistEnv) {
    const allowed = allowlistEnv.split(",").map((s) => s.trim()).filter(Boolean);
    if (allowed.includes(origin)) return true;
  }

  const hosts = [req.headers?.host, req.headers?.["x-forwarded-host"]]
    .filter(Boolean)
    .map((h) => String(h).split(",")[0].trim());
  for (const host of hosts) {
    if (origin === `https://${host}` || origin === `http://${host}`) {
      return true;
    }
  }
  return false;
}

async function readJsonBody(req) {
  if (req.body && typeof req.body === "object") {
    const serialized = Buffer.byteLength(JSON.stringify(req.body), "utf8");
    if (serialized > MAX_BODY_BYTES) {
      return { errorStatus: 413, errorMessage: "Request body exceeds 250 KB limit." };
    }
    return { data: req.body };
  }

  if (typeof req.body === "string") {
    if (Buffer.byteLength(req.body, "utf8") > MAX_BODY_BYTES) {
      return { errorStatus: 413, errorMessage: "Request body exceeds 250 KB limit." };
    }
    try {
      return { data: JSON.parse(req.body) };
    } catch {
      return { errorStatus: 400, errorMessage: "Malformed JSON body." };
    }
  }

  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > MAX_BODY_BYTES) {
      return { errorStatus: 413, errorMessage: "Request body exceeds 250 KB limit." };
    }
    chunks.push(buf);
  }

  const raw = Buffer.concat(chunks).toString("utf8").trim();
  if (!raw) {
    return { errorStatus: 400, errorMessage: "Empty request body." };
  }
  try {
    return { data: JSON.parse(raw) };
  } catch {
    return { errorStatus: 400, errorMessage: "Malformed JSON body." };
  }
}

function validateAndSanitizePayload(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { error: "Request body must be a JSON object." };
  }

  for (const key of Object.keys(body)) {
    if (!ALLOWED_TOP_KEYS.has(key)) {
      return { error: `Disallowed request field: ${key}` };
    }
  }

  if (!Array.isArray(body.contents) || body.contents.length === 0) {
    return { error: "Field 'contents' must be a non-empty array." };
  }

  const sanitized = {
    contents: body.contents,
  };

  if (body.systemInstruction !== undefined) {
    if (typeof body.systemInstruction !== "object" || body.systemInstruction === null) {
      return { error: "Field 'systemInstruction' must be an object." };
    }
    sanitized.systemInstruction = body.systemInstruction;
  }

  const rawGen = body.generationConfig && typeof body.generationConfig === "object"
    ? body.generationConfig
    : {};

  for (const key of Object.keys(rawGen)) {
    if (!ALLOWED_GEN_KEYS.has(key)) {
      return { error: `Disallowed generationConfig field: ${key}` };
    }
  }

  const requestedTokens = Number(rawGen.maxOutputTokens);
  const clampedTokens = Number.isFinite(requestedTokens) && requestedTokens > 0
    ? Math.min(Math.floor(requestedTokens), MAX_OUTPUT_TOKENS_CAP)
    : DEFAULT_OUTPUT_TOKENS;

  sanitized.generationConfig = {
    temperature: typeof rawGen.temperature === "number"
      ? Math.min(Math.max(rawGen.temperature, 0), 1.5)
      : 0.35,
    maxOutputTokens: clampedTokens,
    ...(rawGen.responseMimeType === "application/json"
      ? { responseMimeType: "application/json" }
      : {}),
  };

  return { sanitized };
}

export function resetRateLimiterForTests() {
  ipBuckets.clear();
}

export default async function handler(req, res) {
  if (req.method === "GET") {
    return sendJson(res, 200, {
      ok: true,
      configured: Boolean(String(process.env.GEMINI_API_KEY || "").trim()),
    });
  }

  if (req.method !== "POST") {
    return sendJson(res, 405, { error: "Method not allowed. Use GET or POST." }, { Allow: "GET, POST" });
  }

  if (!isOriginAllowed(req)) {
    return sendJson(res, 403, { error: "Origin not allowed." });
  }

  const contentType = String(req.headers?.["content-type"] || "").toLowerCase();
  if (!contentType.includes("application/json")) {
    return sendJson(res, 415, { error: "Content-Type must be application/json." });
  }

  const ip = getClientIp(req);
  const rate = checkRateLimit(ip);
  if (!rate.allowed) {
    return sendJson(
      res,
      429,
      { error: "Rate limit exceeded. Please wait before retrying." },
      { "Retry-After": String(rate.retryAfterSec) }
    );
  }

  const overrideKey = typeof req.headers?.["x-gemini-api-key"] === "string"
    ? req.headers["x-gemini-api-key"].trim()
    : "";
  const apiKey = overrideKey || String(process.env.GEMINI_API_KEY || "").trim();

  if (!apiKey) {
    return sendJson(res, 503, {
      error: "AI service is not configured on the server. Use Demo Mode or provide your own Gemini API key.",
    });
  }

  const parsed = await readJsonBody(req);
  if (parsed.errorStatus) {
    return sendJson(res, parsed.errorStatus, { error: parsed.errorMessage });
  }

  const checked = validateAndSanitizePayload(parsed.data);
  if (checked.error) {
    return sendJson(res, 400, { error: checked.error });
  }

  try {
    let upstream = null;
    let lastAbort = false;
    let modelUsed = MODEL_CHAIN[0];
    let usedFallback = false;
    const fallbackReasons = [];

    for (let i = 0; i < MODEL_CHAIN.length; i += 1) {
      const model = MODEL_CHAIN[i];
      modelUsed = model;
      usedFallback = i > 0;
      const attemptController = new AbortController();
      const attemptTimeout = setTimeout(() => attemptController.abort(), UPSTREAM_TIMEOUT_MS);
      lastAbort = false;
      try {
        upstream = await fetch(getGeminiEndpoint(model), {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": apiKey,
          },
          body: JSON.stringify(checked.sanitized),
          signal: attemptController.signal,
        });
        if (upstream.status !== 404 && upstream.status !== 429) break;
        fallbackReasons.push(`${model} returned HTTP ${upstream.status}`);
      } catch (err) {
        if (err?.name === "AbortError") {
          lastAbort = true;
          upstream = null;
          fallbackReasons.push(`${model} timed out`);
          continue;
        }
        throw err;
      } finally {
        clearTimeout(attemptTimeout);
      }
    }

    if (!upstream) {
      return sendJson(res, 504, {
        error: lastAbort ? "Upstream AI request timed out across models." : "Upstream AI service unreachable.",
      });
    }

    if (!upstream.ok) {
      let upstreamMsg = `HTTP ${upstream.status}`;
      try {
        const errText = await upstream.text();
        const errJson = JSON.parse(errText);
        upstreamMsg = errJson?.error?.message || errText.slice(0, 300) || upstreamMsg;
      } catch {
        // keep HTTP status
      }
      if (upstream.status === 429) {
        return sendJson(
          res,
          429,
          { error: `Upstream AI rate limit (429): ${upstreamMsg}` },
          { "Retry-After": "15" }
        );
      }
      return sendJson(res, 502, {
        error: `Upstream AI error (${upstream.status}): ${upstreamMsg}`,
      });
    }

    const data = await upstream.json();
    const fallbackReason = usedFallback ? fallbackReasons.join("; ") : "";
    return sendJson(res, 200, { ...data, modelUsed, usedFallback, fallbackReason });
  } catch (err) {
    if (err?.name === "AbortError") {
      return sendJson(res, 504, { error: "Upstream AI request timed out." });
    }
    return sendJson(res, 502, { error: "Failed to reach upstream AI service." });
  }
}
