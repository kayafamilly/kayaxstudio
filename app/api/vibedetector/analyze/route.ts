import type { NextRequest } from "next/server";
import { requireTester, detectorError } from "@/app_store/VibeDetector/access";
import { analyze, MAX_IMAGE_BYTES } from "@/app_store/VibeDetector/analyze";
import { boundedFormData, sameOrigin } from "@/app_store/vibetest/http";

export const runtime = "nodejs";
export const maxDuration = 300;
export async function POST(request: NextRequest) {
  try {
    if (!sameOrigin(request) || !request.headers.get("origin")) throw new Error("FORBIDDEN");
    const user = await requireTester(request.headers);
    const form = await boundedFormData(request, MAX_IMAGE_BYTES + 65536);
    const file = form.get("image");
    if (!(file instanceof File) || file.size === 0 || file.size > MAX_IMAGE_BYTES || !["image/jpeg", "image/png", "image/webp"].includes(file.type)) throw new Error("INVALID_IMAGE");
    // The worker verifies the actual file format, dimensions and frame count before decoding.
    const result = await analyze(new Uint8Array(await file.arrayBuffer()), user.id);
    return Response.json(result, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return detectorError(error); }
}
