import { NextRequest, NextResponse } from "next/server";
import JSZip from "jszip";
import { CreateFunctionCommand, UpdateFunctionCodeCommand } from "@aws-sdk/client-lambda";
import { connectionFromHeaders, errorBody, getClient, serialize } from "@/lib/aws.server";

export const runtime = "nodejs";

/**
 * Create a function or update its code.
 * multipart form: name, runtime, handler, role, memory, timeout, env(JSON), mode=create|update,
 *   and either `code` (inline source text + `filename`) or `zip` (uploaded .zip file).
 */
export async function POST(req: NextRequest) {
  try {
    const f = await req.formData();
    const lambda = await getClient("lambda", connectionFromHeaders(req.headers));
    let zipBytes: Buffer;
    const zipFile = f.get("zip") as File | null;
    if (zipFile && typeof zipFile !== "string" && zipFile.size > 0) {
      zipBytes = Buffer.from(await zipFile.arrayBuffer());
    } else {
      const zip = new JSZip();
      zip.file(String(f.get("filename") || "index.js"), String(f.get("code") || ""));
      zipBytes = await zip.generateAsync({ type: "nodebuffer" });
    }
    const name = String(f.get("name"));
    if (f.get("mode") === "update") {
      const out = await lambda.send(new UpdateFunctionCodeCommand({ FunctionName: name, ZipFile: zipBytes }));
      return NextResponse.json({ data: await serialize(out) });
    }
    const env = f.get("env") ? JSON.parse(String(f.get("env"))) : undefined;
    const out = await lambda.send(
      new CreateFunctionCommand({
        FunctionName: name,
        Runtime: String(f.get("runtime")) as never,
        Handler: String(f.get("handler")),
        Role: String(f.get("role")),
        MemorySize: Number(f.get("memory") || 128),
        Timeout: Number(f.get("timeout") || 3),
        Code: { ZipFile: zipBytes },
        Environment: env && Object.keys(env).length ? { Variables: env } : undefined,
        Description: f.get("description") ? String(f.get("description")) : undefined,
      }),
    );
    return NextResponse.json({ data: await serialize(out) });
  } catch (e) {
    return NextResponse.json(errorBody(e), { status: 500 });
  }
}
