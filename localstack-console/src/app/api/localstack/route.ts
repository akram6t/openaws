import { NextRequest, NextResponse } from "next/server";
import { connectionFromHeaders } from "@/lib/aws.server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Proxies LocalStack's internal endpoints (/_localstack/*) so the browser avoids CORS.
const ALLOWED = ["health", "info", "init", "diagnose", "plugins", "config", "usage"];

export async function GET(req: NextRequest) {
  const path = req.nextUrl.searchParams.get("path") || "health";
  if (!ALLOWED.includes(path.split("/")[0])) return NextResponse.json({ error: { message: "path not allowed" } }, { status: 400 });
  const { endpoint } = connectionFromHeaders(req.headers);
  if (process.env.DEMO_BACKEND === "moto") return NextResponse.json({ data: demoInfo(path) });
  try {
    const r = await fetch(`${endpoint}/_localstack/${path}`, { cache: "no-store", signal: AbortSignal.timeout(5000) });
    const text = await r.text();
    let data: unknown = text;
    try { data = JSON.parse(text); } catch {}
    return NextResponse.json({ data, status: r.status }, { status: r.ok ? 200 : r.status });
  } catch (e) {
    return NextResponse.json({ error: { name: "Unreachable", message: `Cannot reach LocalStack at ${endpoint}: ${(e as Error).message}` } }, { status: 502 });
  }
}

// Actions: restart | kill (POST /_localstack/health), reset state of a service (POST /_localstack/state/<svc>/reset — Pro only)
export async function POST(req: NextRequest) {
  if (process.env.LOCALSTACK_LOCK_ENDPOINT) return NextResponse.json({ error: { message: "Restart/reset is disabled on this public demo." } }, { status: 403 });
  const { endpoint } = connectionFromHeaders(req.headers);
  const body = await req.json();
  try {
    let url = `${endpoint}/_localstack/health`;
    let payload: unknown = { action: body.action };
    if (body.action === "reset") { url = `${endpoint}/_localstack/state/${body.service ? body.service + "/" : ""}reset`; payload = {}; }
    const r = await fetch(url, { method: "POST", body: JSON.stringify(payload), headers: { "content-type": "application/json" }, signal: AbortSignal.timeout(10000) });
    const text = await r.text();
    return NextResponse.json({ status: r.status, data: text }, { status: r.ok ? 200 : r.status });
  } catch (e) {
    return NextResponse.json({ error: { message: (e as Error).message } }, { status: 502 });
  }
}

// Public demo runs on moto (the engine LocalStack builds on), which has no /_localstack endpoints.
function demoInfo(path: string) {
  const svcs = ["acm","apigateway","cloudformation","cloudwatch","config","dynamodb","dynamodbstreams","ec2","events","firehose","iam","kinesis","kms","lambda","logs","opensearch","redshift","resource-groups","resourcegroupstaggingapi","route53","route53resolver","s3","scheduler","secretsmanager","ses","sns","sqs","ssm","stepfunctions","sts","support","swf","transcribe"];
  if (path === "health") return { edition: "demo (moto backend)", version: "demo", services: Object.fromEntries(svcs.map((s) => [s, "available"])) };
  if (path === "info") return { version: "demo", edition: "demo", is_docker: false, session_id: "public-demo", system: "moto backend" };
  return { note: "Not available on the demo backend" };
}
