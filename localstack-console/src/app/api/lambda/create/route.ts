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
    const imageUri = f.get("imageUri") ? String(f.get("imageUri")) : "";
    if (f.get("mode") === "update") {
      if (imageUri) return NextResponse.json({ data: await serialize(await lambda.send(new UpdateFunctionCodeCommand({ FunctionName: name, ImageUri: imageUri }))) });
      const out = await lambda.send(new UpdateFunctionCodeCommand({ FunctionName: name, ZipFile: zipBytes }));
      return NextResponse.json({ data: await serialize(out) });
    }
    const env = f.get("env") ? JSON.parse(String(f.get("env"))) : undefined;
    const tags = f.get("tags") ? JSON.parse(String(f.get("tags"))) : undefined;
    const layers = f.get("layers") ? JSON.parse(String(f.get("layers"))) : undefined;
    const arch = f.get("architecture") ? String(f.get("architecture")) : "";
    const out = await lambda.send(
      new CreateFunctionCommand({
        FunctionName: name,
        ...(imageUri
          ? { PackageType: "Image", Code: { ImageUri: imageUri } }
          : { Runtime: String(f.get("runtime")) as never, Handler: String(f.get("handler")), Code: { ZipFile: zipBytes } }),
        Role: String(f.get("role")),
        MemorySize: Number(f.get("memory") || 128),
        Timeout: Number(f.get("timeout") || 3),
        Architectures: arch ? [arch as never] : undefined,
        Tags: tags && Object.keys(tags).length ? tags : undefined,
        Layers: layers?.length ? layers : undefined,
        EphemeralStorage: f.get("ephemeral") ? { Size: Number(f.get("ephemeral")) } : undefined,
        Environment: env && Object.keys(env).length ? { Variables: env } : undefined,
        Description: f.get("description") ? String(f.get("description")) : undefined,
      }),
    );
    return NextResponse.json({ data: await serialize(out) });
  } catch (e) {
    return NextResponse.json(errorBody(e), { status: 500 });
  }
}
