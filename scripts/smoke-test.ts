/**
 * Post-deploy smoke test — hits a handful of real endpoints against a
 * running instance and checks they respond the way they should. Doesn't
 * call OpenAI (costs money per call) unless SMOKE_TEST_INCLUDE_CHAT=true.
 *
 * Usage: BASE_URL=https://yourdomain.com npm run smoke-test
 */

const BASE_URL = process.env.BASE_URL ?? "http://localhost:4000";
const INCLUDE_CHAT = process.env.SMOKE_TEST_INCLUDE_CHAT === "true";

interface Check {
  name: string;
  run: () => Promise<void>;
}

function expectStatus(actual: number, expected: number, label: string): void {
  if (actual !== expected) {
    throw new Error(`${label}: expected HTTP ${expected}, got ${actual}`);
  }
}

const checks: Check[] = [
  {
    name: "GET /health returns ok",
    run: async () => {
      const res = await fetch(`${BASE_URL}/health`);
      expectStatus(res.status, 200, "/health");
      const body = await res.json();
      if (body.status !== "ok") throw new Error(`/health: unexpected body ${JSON.stringify(body)}`);
    },
  },
  {
    name: "GET /api/materials is public and returns a list",
    run: async () => {
      const res = await fetch(`${BASE_URL}/api/materials`);
      expectStatus(res.status, 200, "/api/materials");
      const body = await res.json();
      if (!Array.isArray(body.materials)) throw new Error("/api/materials: expected materials array");
    },
  },
  {
    name: "POST /api/auth/login rejects bad credentials with 401",
    run: async () => {
      const res = await fetch(`${BASE_URL}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "nobody@example.com", password: "wrong" }),
      });
      expectStatus(res.status, 401, "/api/auth/login");
    },
  },
  {
    name: "GET /api/orders requires admin auth (401 without it)",
    run: async () => {
      const res = await fetch(`${BASE_URL}/api/orders`);
      expectStatus(res.status, 401, "/api/orders");
    },
  },
  {
    name: "GET /api/feedback requires admin auth (401 without it)",
    run: async () => {
      const res = await fetch(`${BASE_URL}/api/feedback`);
      expectStatus(res.status, 401, "/api/feedback");
    },
  },
  {
    name: "Unknown route returns a structured 404",
    run: async () => {
      const res = await fetch(`${BASE_URL}/api/this-route-does-not-exist`);
      expectStatus(res.status, 404, "unknown route");
    },
  },
];

if (INCLUDE_CHAT) {
  checks.push({
    name: "POST /api/chat responds (calls OpenAI — costs money)",
    run: async () => {
      const res = await fetch(`${BASE_URL}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId: `smoke-test-${Date.now()}`, message: "hello" }),
      });
      expectStatus(res.status, 200, "/api/chat");
      const body = await res.json();
      if (typeof body.reply !== "string") throw new Error("/api/chat: expected a reply string");
    },
  });
}

async function main(): Promise<void> {
  console.log(`Smoke testing ${BASE_URL}${INCLUDE_CHAT ? " (including chat/OpenAI)" : ""}\n`);

  let failures = 0;
  for (const check of checks) {
    try {
      await check.run();
      console.log(`  PASS  ${check.name}`);
    } catch (err) {
      failures += 1;
      console.error(`  FAIL  ${check.name}`);
      console.error(`        ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  console.log(`\n${checks.length - failures}/${checks.length} checks passed.`);
  if (failures > 0) process.exit(1);
}

main();
