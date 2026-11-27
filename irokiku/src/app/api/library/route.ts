import { NextResponse } from "next/server";
import { scanAudioLibrary } from "@/lib/audio-store";

export async function GET() {
  try {
    const library = await scanAudioLibrary();
    return NextResponse.json(library);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to scan audio library";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
