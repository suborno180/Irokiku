import fs from "node:fs/promises";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { GoogleGenAI, Type } from "@google/genai";
import {
  readAnalysisCache,
  resolveSafeAudioPath,
  saveTrackAnalysis,
} from "@/lib/audio-store";
import type { AudioAnalysis } from "@/lib/types";

const MIME_MAP: Record<string, string> = {
  ".mp3": "audio/mp3",
  ".wav": "audio/wav",
  ".m4a": "audio/mp4",
  ".ogg": "audio/ogg",
  ".aac": "audio/aac",
  ".flac": "audio/flac",
};

const analysisSchema = {
  type: Type.OBJECT,
  properties: {
    audioType: {
      type: Type.STRING,
      description:
        'Either "question" (if the audio asks a listening comprehension question, tests the listener, or requires choosing an answer) or "practice" (if it is only a dialogue, vocabulary list, grammar example, or speaking practice).',
    },
    category: {
      type: Type.STRING,
      description:
        'One of: "listening-quiz", "conversation", "vocabulary", "grammar-pattern", "announcement", "shadowing", "general".',
    },
    labels: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description:
        'Short Bengali & English filter labels, e.g. ["প্রশ্নভিত্তিক", "কথোপকথন"] or ["প্র্যাকটিস", "শব্দভাণ্ডার"]. Always include either "প্রশ্নভিত্তিক" or "প্র্যাকটিস".',
    },
    titleJa: { type: Type.STRING, description: "Short Japanese title of the audio topic." },
    titleBn: { type: Type.STRING, description: "Short Bengali title of the audio topic." },
    summaryBn: {
      type: Type.STRING,
      description: "1-2 sentence Bengali summary of what happens in this audio.",
    },
    script: {
      type: Type.ARRAY,
      description:
        "Speaker-by-speaker transcript in chronological order, written clearly like a human dialogue script.",
      items: {
        type: Type.OBJECT,
        properties: {
          speaker: {
            type: Type.STRING,
            description:
              'Speaker label with Bengali hint, e.g., "たなか (তানাকা)", "女の人 (মহিলা)", "ナレーター (বর্ণনাকারী)".',
          },
          japanese: {
            type: Type.STRING,
            description: "Exact Japanese sentence spoken.",
          },
          hiragana: {
            type: Type.STRING,
            description:
              "Full Hiragana and Katakana version of the sentence (all Kanji converted to Hiragana with natural spacing) so a beginner can read it easily.",
          },
          bengali: {
            type: Type.STRING,
            description: "Natural Bengali translation of this line.",
          },
          startTime: {
            type: Type.STRING,
            description: 'Approximate timestamp like "00:03".',
          },
        },
        required: ["speaker", "japanese", "hiragana", "bengali"],
      },
    },
    mcqs: {
      type: Type.ARRAY,
      description:
        'If audioType is "question", generate 1 to 3 JFT-Basic style MCQ questions based directly on the audio. If audioType is "practice", return an empty array [].',
      items: {
        type: Type.OBJECT,
        properties: {
          id: { type: Type.STRING },
          questionJa: { type: Type.STRING },
          questionHiragana: { type: Type.STRING },
          questionBn: { type: Type.STRING },
          options: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.STRING, description: 'e.g. "a", "b", "c", "d"' },
                text: { type: Type.STRING, description: "Option in Japanese (Hiragana/Katakana)" },
                bengali: { type: Type.STRING, description: "Bengali meaning of the option" },
              },
              required: ["id", "text", "bengali"],
            },
          },
          correctOptionId: { type: Type.STRING },
          explanationBn: {
            type: Type.STRING,
            description: "Clear Bengali explanation of why the correct option is right.",
          },
        },
        required: [
          "id",
          "questionJa",
          "questionHiragana",
          "questionBn",
          "options",
          "correctOptionId",
          "explanationBn",
        ],
      },
    },
  },
  required: ["audioType", "category", "labels", "titleJa", "titleBn", "summaryBn", "script", "mcqs"],
};

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      trackId?: string;
      relativePath?: string;
      force?: boolean;
    };

    if (!body.trackId || !body.relativePath) {
      return NextResponse.json(
        { error: "INVALID_REQUEST", message: "trackId and relativePath are required." },
        { status: 400 }
      );
    }

    if (!body.force) {
      const cache = await readAnalysisCache();
      if (cache[body.trackId]) {
        return NextResponse.json({ analysis: cache[body.trackId], cached: true });
      }
    }

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      return NextResponse.json(
        {
          error: "GEMINI_API_KEY_MISSING",
          message:
            "GEMINI_API_KEY সেট করা নেই। অডিও বিশ্লেষণ, স্ক্রিপ্ট ও MCQ তৈরি করতে সেটিংস থেকে আপনার Gemini API Key যোগ করুন।",
        },
        { status: 400 }
      );
    }

    const filePath = resolveSafeAudioPath(body.relativePath);
    if (!filePath) {
      return NextResponse.json({ error: "INVALID_PATH" }, { status: 400 });
    }

    const audioBuffer = await fs.readFile(filePath);
    const ext = path.extname(filePath).toLowerCase();
    const mimeType = MIME_MAP[ext] || "audio/mp3";

    const ai = new GoogleGenAI({ apiKey });
    const prompt = `You are a Japanese language teacher helping a Bengali-speaking student prepare for the JFT-Basic (Japan Foundation Test for Basic Japanese) using the Irodori textbook audio.

Listen carefully to this audio track (filename: ${path.basename(filePath)}).
1. Determine whether this audio is:
   - "question": a listening comprehension question/test prompt or problem-solving listening track (e.g. asks a question or presents a situation to understand and answer), OR
   - "practice": a practice dialogue, vocabulary drill, grammar pattern example, or speaking repetition track.
2. Assign a category and clear Bengali filter labels (always include "প্রশ্নভিত্তিক" if question, or "প্র্যাকটিস" if practice, plus topic/type labels like "কথোপকথন", "শব্দভাণ্ডার", "ব্যাকরণ", "ঘোষণা").
3. Write a complete, natural, speaker-by-speaker transcript ("script"):
   - Identify who is speaking and when (e.g. "女の人 (মহিলা)", "男の人 (পুরুষ)", "店員 (দোকানদার)", "ナレーター (বর্ণনাকারী)").
   - Provide the exact Japanese text ("japanese"), a beginner-friendly full Hiragana/Katakana version with no Kanji ("hiragana"), and a clear Bengali translation ("bengali").
4. If audioType is "question", create 1 to 3 realistic JFT-style MCQ questions ("mcqs") in Japanese + Hiragana + Bengali with 4 options and a Bengali explanation. If audioType is "practice", return an empty "mcqs" array.`;

    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: [
        {
          role: "user",
          parts: [
            {
              inlineData: {
                mimeType,
                data: audioBuffer.toString("base64"),
              },
            },
            { text: prompt },
          ],
        },
      ],
      config: {
        responseMimeType: "application/json",
        responseSchema: analysisSchema,
        temperature: 0.2,
      },
    });

    const rawText = response.text;
    if (!rawText) {
      return NextResponse.json(
        { error: "EMPTY_RESPONSE", message: "AI কোনো রেসপন্স দেয়নি।" },
        { status: 502 }
      );
    }

    const parsed = JSON.parse(rawText) as Omit<AudioAnalysis, "analyzedAt">;
    const analysis: AudioAnalysis = {
      ...parsed,
      audioType: parsed.audioType === "question" ? "question" : "practice",
      mcqs: Array.isArray(parsed.mcqs) ? parsed.mcqs : [],
      script: Array.isArray(parsed.script) ? parsed.script : [],
      labels: Array.isArray(parsed.labels) ? parsed.labels : [],
      analyzedAt: new Date().toISOString(),
    };

    await saveTrackAnalysis(body.trackId, analysis, body.relativePath);

    return NextResponse.json({ analysis, cached: false });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to analyze audio";
    return NextResponse.json({ error: "ANALYSIS_FAILED", message }, { status: 500 });
  }
}
