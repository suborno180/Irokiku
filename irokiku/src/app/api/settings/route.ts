import fs from "node:fs/promises";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { getAudioDir } from "@/lib/audio-store";

export async function GET() {
  return NextResponse.json({
    hasGeminiKey: Boolean(process.env.GEMINI_API_KEY?.trim()),
    audioDir: getAudioDir(),
  });
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      geminiApiKey?: string;
      audioDir?: string;
    };

    const envPath = path.join(process.cwd(), ".env.local");
    let existing = "";
    try {
      existing = await fs.readFile(envPath, "utf-8");
    } catch {
      existing = "";
    }

    const lines = existing
      .split(/\r?\n/)
      .filter((line) => line.trim().length > 0);

    const updateEnvVar = (key: string, val: string) => {
      const idx = lines.findIndex((l) => l.startsWith(`${key}=`));
      const entry = `${key}=${val}`;
      if (idx >= 0) lines[idx] = entry;
      else lines.push(entry);
      process.env[key] = val;
    };

    if (body.geminiApiKey !== undefined && body.geminiApiKey.trim()) {
      updateEnvVar("GEMINI_API_KEY", body.geminiApiKey.trim());
    }
    if (body.audioDir !== undefined && body.audioDir.trim()) {
      updateEnvVar("AUDIO_DIR", body.audioDir.trim());
    }

    await fs.writeFile(envPath, lines.join("\n") + "\n", "utf-8");

    return NextResponse.json({
      ok: true,
      hasGeminiKey: Boolean(process.env.GEMINI_API_KEY?.trim()),
      audioDir: getAudioDir(),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to save settings";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
