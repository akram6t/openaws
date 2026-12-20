import { NextRequest, NextResponse } from "next/server";
import JSZip from "jszip";
import { GetFunctionCommand } from "@aws-sdk/client-lambda";
import { connectionFromHeaders, errorBody, getClient } from "@/lib/aws.server";

export const runtime = "nodejs";

/**
 * GET /api/lambda/code?name=<function>
 * Downloads the function's deployed .zip from LocalStack and returns the handler's source file
 * (and the list of files), so the console editor opens on the code that is actually running.
 */
export async function GET(req: NextRequest) {
  try {
    const name = req.nextUrl.searchParams.get("name");
    if (!name) return NextResponse.json({ error: { name: "ValidationError", message: "name is required" } }, { status: 400 });
    const conn = connectionFromHeaders(req.headers);
    const lambda = await getClient("lambda", conn);
    const fn = await lambda.send(new GetFunctionCommand({ FunctionName: name }));
    const loc = fn.Code?.Location;
    if (!loc) return NextResponse.json({ data: null });
    // The location points at LocalStack's internal S3 host; fetch the same path through the configured endpoint.
    const u = new URL(loc);
    const e = new URL(conn.endpoint);
    u.protocol = e.protocol; u.host = e.host;
    const r = await fetch(u.toString());
    if (!r.ok) return NextResponse.json({ data: null });
    const zip = await JSZip.loadAsync(Buffer.from(await r.arrayBuffer()));
    const files = Object.values(zip.files).filter((f) => !f.dir).map((f) => f.name);
    const base = (fn.Configuration?.Handler ?? "").split(".").slice(0, -1).join(".");
    const pick = files.find((f) => base && f.replace(/\.[^.]+$/, "") === base) ?? (files.length === 1 ? files[0] : undefined);
    if (!pick) return NextResponse.json({ data: { files } });
    const file = zip.file(pick)!;
    const code = await file.async("string");
    if (code.length > 512 * 1024) return NextResponse.json({ data: { files } });
    return NextResponse.json({ data: { files, filename: pick, code } });
  } catch (e) {
    return NextResponse.json(errorBody(e), { status: 500 });
  }
}
