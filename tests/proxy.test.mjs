import test from "node:test";
import assert from "node:assert/strict";

import handler, { resetRateLimiterForTests } from "../api/gemini.js";

function createFakeReq({ method = "POST", headers = {}, body = undefined, ip = "10.0.0.1" } = {}) {
  return {
    method,
    headers: {
      "content-type": "application/json",
      host: "example.com",
      origin: "https://example.com",
      "x-forwarded-for": ip,
      ...headers,
    },
    body,
    socket: { remoteAddress: ip },
  };
}

function createFakeRes() {
  const headers = {};
  let body = "";
  return {
    statusCode: 200,
    setHeader(k, v) {
      headers[k.toLowerCase()] = v;
    },
    getHeader(k) {
      return headers[k.toLowerCase()];
    },
    end(chunk = "") {
      body += chunk;
    },
    json() {
      return JSON.parse(body || "{}");
    },
    headers,
  };
}

test("proxy: GET returns health-check JSON without leaking key, and PUT returns 405", async () => {
  resetRateLimiterForTests();
  const prev = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = "AIzaSecretHealthTestKey";
  try {
    const getReq = createFakeReq({ method: "GET" });
    const getRes = createFakeRes();
    await handler(getReq, getRes);
    assert.equal(getRes.statusCode, 200);
    assert.deepEqual(getRes.json(), { ok: true, configured: true });
    assert.equal(JSON.stringify(getRes.json()).includes("AIzaSecretHealthTestKey"), false);
    assert.equal(getRes.getHeader("x-content-type-options"), "nosniff");
    assert.equal(getRes.getHeader("x-frame-options"), "DENY");
    assert.equal(getRes.getHeader("referrer-policy"), "no-referrer");

    const putReq = createFakeReq({ method: "PUT" });
    const putRes = createFakeRes();
    await handler(putReq, putRes);
    assert.equal(putRes.statusCode, 405);
  } finally {
    if (prev === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = prev;
  }
});

test("proxy: returns 503 when server key and override header are missing", async () => {
  resetRateLimiterForTests();
  const prev = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  try {
    const req = createFakeReq({ body: { contents: [{ role: "user", parts: [{ text: "hi" }] }] } });
    const res = createFakeRes();
    await handler(req, res);
    assert.equal(res.statusCode, 503);
  } finally {
    if (prev !== undefined) process.env.GEMINI_API_KEY = prev;
  }
});

test("proxy: rejects oversized body (>250 KB) with 413", async () => {
  resetRateLimiterForTests();
  const huge = "x".repeat(260 * 1024);
  const req = createFakeReq({
    headers: { "x-gemini-api-key": "test-secret-key" },
    body: { contents: [{ role: "user", parts: [{ text: huge }] }] },
  });
  const res = createFakeRes();
  await handler(req, res);
  assert.equal(res.statusCode, 413);
});

test("proxy: rejects disallowed top-level fields with 400", async () => {
  resetRateLimiterForTests();
  const req = createFakeReq({
    headers: { "x-gemini-api-key": "test-secret-key" },
    body: { contents: [{ role: "user", parts: [{ text: "hi" }] }], tools: [] },
  });
  const res = createFakeRes();
  await handler(req, res);
  assert.equal(res.statusCode, 400);
});

test("proxy: enforces rate limit (429 with Retry-After)", async () => {
  resetRateLimiterForTests();
  const origFetch = globalThis.fetch;
  globalThis.fetch = async () => ({
    ok: true,
    status: 200,
    json: async () => ({ candidates: [{ content: { parts: [{ text: "ok" }] } }] }),
  });

  try {
    for (let i = 0; i < 20; i += 1) {
      const req = createFakeReq({
        ip: "10.0.0.99",
        headers: { "x-gemini-api-key": "test-secret-key" },
        body: { contents: [{ role: "user", parts: [{ text: "hi" }] }] },
      });
      const res = createFakeRes();
      await handler(req, res);
      assert.equal(res.statusCode, 200);
    }

    const blockedReq = createFakeReq({
      ip: "10.0.0.99",
      headers: { "x-gemini-api-key": "test-secret-key" },
      body: { contents: [{ role: "user", parts: [{ text: "hi" }] }] },
    });
    const blockedRes = createFakeRes();
    await handler(blockedReq, blockedRes);
    assert.equal(blockedRes.statusCode, 429);
    assert.ok(blockedRes.getHeader("retry-after"));
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("proxy: masks upstream error and never echoes API key", async () => {
  resetRateLimiterForTests();
  const origFetch = globalThis.fetch;
  const secretKey = "AIzaSuperSecretTestKey123456";
  globalThis.fetch = async () => ({
    ok: false,
    status: 500,
    text: async () => `Upstream failure with ${secretKey}`,
  });

  try {
    const req = createFakeReq({
      headers: { "x-gemini-api-key": secretKey },
      body: { contents: [{ role: "user", parts: [{ text: "hi" }] }] },
    });
    const res = createFakeRes();
    await handler(req, res);
    assert.equal(res.statusCode, 502);
    const payloadStr = JSON.stringify(res.json());
    assert.equal(payloadStr.includes(secretKey), false);
  } finally {
    globalThis.fetch = origFetch;
  }
});
