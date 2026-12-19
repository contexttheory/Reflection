/**
 * Centralized Gemini model fallback chain and proxy/client defaults.
 * Shared between api/gemini.js (Vercel serverless) and src/gemini.js (browser).
 */

export const MODEL_CHAIN = [
  "gemini-2.5-flash",
  "gemini-2.0-flash",
];

export const PER_MODEL_TIMEOUT_MS = 12_000;
export const CLIENT_TIMEOUT_MS = 35_000;
