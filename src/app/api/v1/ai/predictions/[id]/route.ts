import { NextRequest, NextResponse } from "next/server";
import {
  AIServiceUnavailableError,
  generateTrainAIPredictions,
} from "@/lib/ai/predictor";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const date = req.nextUrl.searchParams.get("date") ?? undefined;
    const horizon = Number(req.nextUrl.searchParams.get("horizon") ?? 14);

    const prediction = await generateTrainAIPredictions(
      id,
      date,
      Number.isFinite(horizon) ? horizon : 14
    );
    if (!prediction) {
      return NextResponse.json(
        { error: "Train or schedule not found for AI prediction." },
        { status: 404 }
      );
    }

    return NextResponse.json(prediction);
  } catch (err) {
    if (err instanceof AIServiceUnavailableError) {
      return NextResponse.json(
        {
          error: err.message,
          code: "AI_SERVICE_UNAVAILABLE",
          bookingOperational: true,
        },
        { status: 503 }
      );
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "AI prediction error" },
      { status: 500 }
    );
  }
}
