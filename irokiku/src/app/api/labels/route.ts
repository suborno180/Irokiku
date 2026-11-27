import { NextRequest, NextResponse } from "next/server";
import { readAnalysisCache, saveTrackAnalysis } from "@/lib/audio-store";
import type { AudioType } from "@/lib/types";

export async function PATCH(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      trackId?: string;
      relativePath?: string;
      audioType?: AudioType;
      labels?: string[];
      flagged?: boolean;
      completed?: boolean;
    };

    if (!body.trackId) {
      return NextResponse.json({ error: "trackId is required" }, { status: 400 });
    }

    const cache = await readAnalysisCache();
    const current = cache[body.trackId] || {
      audioType: "unknown" as AudioType,
      category: "general" as const,
      labels: [],
      flagged: false,
      completed: false,
      script: [],
      mcqs: [],
      analyzedAt: new Date().toISOString(),
    };

    if (body.audioType) {
      current.audioType = body.audioType;
    }
    if (Array.isArray(body.labels)) {
      current.labels = body.labels;
    }
    if (typeof body.flagged === "boolean") {
      current.flagged = body.flagged;
    }
    if (typeof body.completed === "boolean") {
      current.completed = body.completed;
    }

    await saveTrackAnalysis(body.trackId, current, body.relativePath);

    return NextResponse.json({ analysis: current });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to update labels";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
