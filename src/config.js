/**
 * Centralized Gemini model fallback chain and proxy/client defaults.
 * Shared between api/gemini.js (Vercel serverless) and src/gemini.js (browser).
 */

export const MODEL_CHAIN = [
  "gemini-3.8-flash",
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
];

export const PER_MODEL_TIMEOUT_MS = 12_000;
export const CLIENT_TIMEOUT_MS = 35_000;
