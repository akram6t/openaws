// Shared helpers for the OpenAWS SDK test suite: config, client factory, a tiny test runner.
import { NodeHttpHandler } from "@smithy/node-http-handler";

export const ENDPOINT = (process.env.AWS_ENDPOINT_URL || process.env.LOCALSTACK_ENDPOINT || "http://localhost:4566").replace(/\/$/, "");
export const REGION = process.env.AWS_REGION || process.env.AWS_DEFAULT_REGION || "us-east-1";
export const RUN_ID = (process.env.RUN_ID || Date.now().toString(36)).toLowerCase();

// Bootstrap ("root") credentials. LocalStack accepts any key; test/test maps to account 000000000000.
export const ADMIN = {
  accessKeyId: process.env.ADMIN_ACCESS_KEY_ID || "test",
  secretAccessKey: process.env.ADMIN_SECRET_ACCESS_KEY || "test",
};

// The IAM user's credentials, filled in by the bootstrap step. Every suite uses these.
export const session = { creds: null, userArn: null, accountId: null };

// HTTP/1.1 everywhere: some clients (Kinesis, Transcribe) default to HTTP/2 for streaming, which LocalStack's gateway doesn't need.
const handler = new NodeHttpHandler({ connectionTimeout: 5000, requestTimeout: 60000 });

export function client(Ctor, opts = {}) {
  const credentials = opts.credentials || session.creds || ADMIN;
  return new Ctor({
    endpoint: ENDPOINT,
    region: opts.region || REGION,
    credentials,
    forcePathStyle: true, // S3: http://localhost:4566/bucket/key instead of bucket.localhost
    requestHandler: handler,
    maxAttempts: 2,
    disableHostPrefix: true, // e.g. Step Functions StartSyncExecution would otherwise call sync-localhost
    ...opts.extra,
  });
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const name = (base) => `openaws-${base}-${RUN_ID}`;

export async function waitFor(fn, { timeout = 60000, interval = 1000, what = "condition" } = {}) {
  const start = Date.now();
  let last;
  while (Date.now() - start < timeout) {
    try {
      last = await fn();
      if (last) return last;
    } catch (e) { last = e; }
    await sleep(interval);
  }
  throw new Error(`Timed out waiting for ${what}${last instanceof Error ? `: ${last.message}` : ""}`);
}

export function assert(cond, msg) { if (!cond) throw new Error(`Assertion failed: ${msg}`); }
// Stable JSON: object keys sorted, so {a,b} equals {b,a}. Arrays keep their order.
const stable = (v) => JSON.stringify(v, (_, x) => (x && typeof x === "object" && !Array.isArray(x) && !(x instanceof Uint8Array) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b))) : x));
export function eq(actual, expected, msg) {
  const a = stable(actual), b = stable(expected);
  if (a !== b) throw new Error(`${msg}: expected ${b}, got ${a}`);
}
export async function rejects(promise, codeOrRe, msg) {
  try { await promise; } catch (e) {
    const code = e.name || e.Code || e.code || "";
    if (!codeOrRe) return e;
    const ok = codeOrRe instanceof RegExp ? codeOrRe.test(`${code} ${e.message}`) : code === codeOrRe;
    if (!ok) throw new Error(`${msg}: expected ${codeOrRe}, got ${code}: ${e.message}`);
    return e;
  }
  throw new Error(`${msg}: expected an error, call succeeded`);
}

// --- runner -------------------------------------------------------------------------------------
export class Skip extends Error { constructor(reason) { super(reason); this.name = "Skip"; } }
export const results = [];
const C = process.stdout.isTTY ? { g: "\x1b[32m", r: "\x1b[31m", y: "\x1b[33m", d: "\x1b[2m", b: "\x1b[1m", x: "\x1b[0m" } : { g: "", r: "", y: "", d: "", b: "", x: "" };

export function suite(service, title) {
  const cleanups = [];
  let failedHard = false;
  const ctx = {
    service,
    // step(name, fn, {critical}) -- a critical failure skips the rest of the suite (e.g. the table was never created)
    async step(stepName, fn, { critical = false } = {}) {
      if (failedHard) { record(service, stepName, "skip", 0, "earlier critical step failed"); return undefined; }
      const t = Date.now();
      try {
        const out = await fn();
        record(service, stepName, "pass", Date.now() - t);
        return out;
      } catch (e) {
        if (e instanceof Skip) { record(service, stepName, "skip", Date.now() - t, e.message); return undefined; }
        record(service, stepName, "fail", Date.now() - t, `${e.name && e.name !== "Error" ? e.name + ": " : ""}${e.message}`);
        if (critical) failedHard = true;
        return undefined;
      }
    },
    cleanup(label, fn) { cleanups.push([label, fn]); },
    async finish() {
      for (const [label, fn] of cleanups.reverse()) {
        const t = Date.now();
        try { await fn(); record(service, `cleanup: ${label}`, "pass", Date.now() - t); }
        catch (e) { record(service, `cleanup: ${label}`, "fail", Date.now() - t, e.message); }
      }
    },
  };
  console.log(`\n${C.b}${title}${C.x}`);
  return ctx;
}

function record(service, step, status, ms, detail = "") {
  results.push({ service, step, status, ms, detail });
  const icon = status === "pass" ? `${C.g}✔${C.x}` : status === "skip" ? `${C.y}○${C.x}` : `${C.r}✘${C.x}`;
  console.log(`  ${icon} ${step} ${C.d}${ms}ms${C.x}${detail ? `  ${status === "fail" ? C.r : C.d}${detail}${C.x}` : ""}`);
}

export function summary() {
  const by = {};
  for (const r of results) {
    by[r.service] ||= { pass: 0, fail: 0, skip: 0 };
    by[r.service][r.status]++;
  }
  const tot = results.reduce((a, r) => (a[r.status]++, a), { pass: 0, fail: 0, skip: 0 });
  console.log(`\n${C.b}Summary${C.x}`);
  for (const [svc, s] of Object.entries(by)) {
    console.log(`  ${svc.padEnd(26)} ${C.g}${String(s.pass).padStart(3)} passed${C.x}  ${s.fail ? C.r : C.d}${String(s.fail).padStart(2)} failed${C.x}  ${C.d}${s.skip} skipped${C.x}`);
  }
  console.log(`\n  ${C.b}${tot.pass} passed, ${tot.fail} failed, ${tot.skip} skipped${C.x} (${results.length} steps)`);
  return tot;
}

// Lambda needs LocalStack to reach Docker (/var/run/docker.sock). Treat Docker-related failures as skips.
export function dockerSkip(e) {
  const m = `${e?.name} ${e?.message}`;
  if (/docker|Pending|InvalidRuntime|creating lambda|state Failed|ResourceConflict.*Pending|function.*(failed|state)/i.test(m)) throw new Skip(`needs Docker for Lambda: ${e.message}`);
  throw e;
}
