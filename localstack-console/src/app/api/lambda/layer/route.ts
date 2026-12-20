import { NextRequest, NextResponse } from "next/server";
import JSZip from "jszip";
import { PublishLayerVersionCommand } from "@aws-sdk/client-lambda";
import { connectionFromHeaders, errorBody, getClient, serialize } from "@/lib/aws.server";

export const runtime = "nodejs";

/** Publish a layer version. multipart form: name, description, runtimes(JSON), architectures(JSON), license, and `zip` or `filename` + `code`. */
export async function POST(req: NextRequest) {
  try {
    const f = await req.formData();
    const lambda = await getClient("lambda", connectionFromHeaders(req.headers));
    let zipBytes: Buffer;
    const zipFile = f.get("zip") as File | null;
    if (zipFile && typeof zipFile !== "string" && zipFile.size > 0) zipBytes = Buffer.from(await zipFile.arrayBuffer());
    else {
      const zip = new JSZip();
      zip.file(String(f.get("filename") || "nodejs/index.js"), String(f.get("code") || ""));
      zipBytes = await zip.generateAsync({ type: "nodebuffer" });
    }
    const list = (k: string) => (f.get(k) ? (JSON.parse(String(f.get(k))) as string[]) : []);
    const out = await lambda.send(new PublishLayerVersionCommand({
      LayerName: String(f.get("name")),
      Description: f.get("description") ? String(f.get("description")) : undefined,
      Content: { ZipFile: zipBytes },
      CompatibleRuntimes: list("runtimes").length ? (list("runtimes") as never[]) : undefined,
      CompatibleArchitectures: list("architectures").length ? (list("architectures") as never[]) : undefined,
      LicenseInfo: f.get("license") ? String(f.get("license")) : undefined,
    }));
    return NextResponse.json({ data: await serialize(out) });
  } catch (e) {
    return NextResponse.json(errorBody(e), { status: 500 });
  }
}
