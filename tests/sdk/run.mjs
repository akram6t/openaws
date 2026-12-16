#!/usr/bin/env node
// OpenAWS deep SDK tests.
//   node run.mjs                 run every suite
//   node run.mjs s3 dynamodb     run only these suites
//   node run.mjs --list          list suites
//   node run.mjs --json out.json also write a JSON report
// Env: AWS_ENDPOINT_URL (default http://localhost:4566), AWS_REGION (default us-east-1),
//      ADMIN_ACCESS_KEY_ID / ADMIN_SECRET_ACCESS_KEY (bootstrap keys, default test/test)
import fs from "node:fs";
import { ENDPOINT, REGION, RUN_ID, results, summary } from "./lib.mjs";
import { bootstrap, teardown } from "./suites/iam.mjs";

export const SUITES = [
  "iam", "s3", "s3control", "dynamodb", "sqs", "sns", "lambda", "logs", "cloudwatch", "secretsmanager", "ssm", "kms",
  "events", "scheduler", "kinesis", "firehose", "stepfunctions", "cloudformation", "apigateway", "ec2", "route53",
  "route53resolver", "acm", "ses", "redshift", "opensearch", "config", "tagging", "resourcegroups", "transcribe", "swf", "support",
];

const args = process.argv.slice(2);
if (args.includes("--list")) { console.log(SUITES.join("\n")); process.exit(0); }
const ji = args.indexOf("--json");
const jsonOut = ji >= 0 ? args.splice(ji, 2)[1] : null;
const pick = args.filter((a) => !a.startsWith("--"));
const unknown = pick.filter((p) => !SUITES.includes(p));
if (unknown.length) { console.error(`Unknown suite(s): ${unknown.join(", ")}. Use --list.`); process.exit(2); }
const selected = pick.length ? SUITES.filter((s) => pick.includes(s)) : SUITES;

const health = await fetch(`${ENDPOINT}/_localstack/health`).then((r) => r.json()).catch(() => null);
console.log(`OpenAWS SDK tests  endpoint=${ENDPOINT}  region=${REGION}  run=${RUN_ID}`);
if (health) console.log(`LocalStack ${health.version || "?"} (${health.edition || "community"})`);
else console.log("Warning: /_localstack/health not reachable; continuing anyway");

const started = Date.now();
if (await bootstrap()) {
  for (const s of selected) {
    try {
      const mod = await import(`./suites/${s}.mjs`);
      await mod.default();
    } catch (e) {
      results.push({ service: s, step: "suite crashed", status: "fail", ms: 0, detail: e.stack || e.message });
      console.log(`  ✘ suite crashed: ${e.message}`);
    }
  }
} else {
  console.log("\nBootstrap failed: could not create or sign in as the IAM test user. Is LocalStack running?");
}
await teardown();
const tot = summary();
console.log(`  ${((Date.now() - started) / 1000).toFixed(1)}s`);
if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify({ endpoint: ENDPOINT, region: REGION, runId: RUN_ID, localstack: health?.version, totals: tot, results }, null, 2));
process.exit(tot.fail ? 1 : 0);
