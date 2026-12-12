import { NextRequest, NextResponse } from "next/server";
import { GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { connectionFromHeaders, errorBody, getClient } from "@/lib/aws.server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function conn(req: NextRequest) {
  // Downloads are plain <a href> links, so connection details may also travel as query params.
  const h = new Headers(req.headers);
  const q = req.nextUrl.searchParams;
  for (const k of ["endpoint", "region", "access-key", "secret-key"]) {
    const v = q.get(k);
    if (v && !h.get(`x-ls-${k}`)) h.set(`x-ls-${k}`, v);
  }
  return connectionFromHeaders(h);
}

export async function GET(req: NextRequest) {
  const bucket = req.nextUrl.searchParams.get("bucket")!;
  const key = req.nextUrl.searchParams.get("key")!;
  const versionId = req.nextUrl.searchParams.get("versionId") || undefined;
  try {
    const s3 = await getClient("s3", conn(req));
    const out = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: key, VersionId: versionId }));
    const bytes = await out.Body.transformToByteArray();
    const inline = req.nextUrl.searchParams.get("inline") === "1";
    return new NextResponse(Buffer.from(bytes), {
      headers: {
        "content-type": out.ContentType || "application/octet-stream",
        "content-disposition": `${inline ? "inline" : "attachment"}; filename="${encodeURIComponent(key.split("/").pop() || "object")}"`,
      },
    });
  } catch (e) {
    return NextResponse.json(errorBody(e), { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const form = await req.formData();
    const bucket = String(form.get("bucket"));
    const prefix = String(form.get("prefix") || "");
    const storageClass = form.get("storageClass") ? String(form.get("storageClass")) : undefined;
    const s3 = await getClient("s3", conn(req));
    const files = form.getAll("files") as File[];
    const uploaded: string[] = [];
    for (const f of files) {
      const key = prefix + ((f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name);
      await s3.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: Buffer.from(await f.arrayBuffer()), ContentType: f.type || undefined, StorageClass: storageClass as never }));
      uploaded.push(key);
    }
    return NextResponse.json({ uploaded });
  } catch (e) {
    return NextResponse.json(errorBody(e), { status: 500 });
  }
}
