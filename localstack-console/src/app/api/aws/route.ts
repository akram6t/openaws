import { NextRequest, NextResponse } from "next/server";
import { connectionFromHeaders, errorBody, HttpError, invoke, serialize } from "@/lib/aws.server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const started = Date.now();
  try {
    const { service, operation, input } = await req.json();
    const conn = connectionFromHeaders(req.headers);
    const out = await invoke(service, operation, input, conn);
    const { $metadata, ...rest } = out ?? {};
    return NextResponse.json({ data: await serialize(rest), meta: { requestId: $metadata?.requestId, status: $metadata?.httpStatusCode, ms: Date.now() - started } });
  } catch (e) {
    const status = e instanceof HttpError ? e.status : (e as { $metadata?: { httpStatusCode?: number } })?.$metadata?.httpStatusCode ?? 500;
    return NextResponse.json({ ...errorBody(e), meta: { ms: Date.now() - started } }, { status: status >= 400 ? status : 500 });
  }
}
