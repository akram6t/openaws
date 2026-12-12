import { NextRequest, NextResponse } from "next/server";
import { listOperations, SUPPORTED_SERVICES, errorBody } from "@/lib/aws.server";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const service = req.nextUrl.searchParams.get("service");
  if (!service) return NextResponse.json({ services: SUPPORTED_SERVICES });
  try {
    return NextResponse.json({ operations: await listOperations(service) });
  } catch (e) {
    return NextResponse.json(errorBody(e), { status: 400 });
  }
}
