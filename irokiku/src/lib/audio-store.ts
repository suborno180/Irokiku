import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { parseFile } from "music-metadata";
import type { AudioAnalysis, AudioTrack, ChapterPlaylist, LibraryResponse } from "./types";

const AUDIO_EXTENSIONS = new Set([".mp3", ".wav", ".m4a", ".ogg", ".aac", ".flac"]);

function getTitlesCachePath(): string {
  return path.join(process.cwd(), "database", "titles.json");
}

async function readTitlesCache(): Promise<Record<string, string>> {
  try {
    const raw = await fs.readFile(getTitlesCachePath(), "utf-8");
    return JSON.parse(raw) as Record<string, string>;
  } catch {
    return {};
  }
}

function getDurationsCachePath(): string {
  return path.join(process.cwd(), "database", "durations.json");
}

async function readDurationsCache(): Promise<Record<string, number>> {
  try {
    const raw = await fs.readFile(getDurationsCachePath(), "utf-8");
    return JSON.parse(raw) as Record<string, number>;
  } catch {
    return {};
  }
}

async function writeDurationsCache(cache: Record<string, number>): Promise<void> {
  const filePath = getDurationsCachePath();
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, JSON.stringify(cache), "utf-8");
}

export function getAudioDir(): string {
  return process.env.AUDIO_DIR || "D:\\Irodori\\audio";
}

function getDatabaseTracksDir(): string {
  return path.join(process.cwd(), "database", "tracks");
}

function getTrackChunkPath(trackId: string, relativePath?: string): string {
  if (relativePath) {
    const parts = relativePath.split(/[\\/]/).filter(Boolean);
    const book = parts.length >= 2 ? parts[0] : "Y";
    const baseName = (parts[parts.length - 1] || trackId).replace(/\.[^.]+$/, "");
    return path.join(getDatabaseTracksDir(), book, `${baseName}.json`);
  }
  const safeId = trackId.replace(/[^a-zA-Z0-9_-]/g, "");
  return path.join(getDatabaseTracksDir(), `${safeId}.json`);
}

export async function readAnalysisCache(): Promise<Record<string, AudioAnalysis>> {
  const dir = getDatabaseTracksDir();
  const cache: Record<string, AudioAnalysis> = {};

  async function scanDir(currentDir: string, bookPrefix?: string) {
    let entries;
    try {
      entries = await fs.readdir(currentDir, { withFileTypes: true });
    } catch {
      return;
    }
    await Promise.all(
      entries.map(async (entry) => {
        const fullPath = path.join(currentDir, entry.name);
        if (entry.isDirectory()) {
          await scanDir(fullPath, entry.name);
        } else if (entry.isFile() && entry.name.endsWith(".json")) {
          try {
            const raw = await fs.readFile(fullPath, "utf-8");
            const parsed = JSON.parse(raw) as AudioAnalysis;
            const stem = entry.name.replace(/\.json$/, "");
            if (bookPrefix) {
              const rel = `${bookPrefix}/${stem}.mp3`;
              const id = crypto.createHash("sha1").update(rel).digest("hex").slice(0, 12);
              cache[id] = parsed;
            } else {
              cache[stem] = parsed;
            }
          } catch {
            // skip malformed chunk
          }
        }
      })
    );
  }

  await scanDir(dir);
  return cache;
}

export async function writeAnalysisCache(
  cache: Record<string, AudioAnalysis>
): Promise<void> {
  const dir = getDatabaseTracksDir();
  await fs.mkdir(dir, { recursive: true });
  await Promise.all(
    Object.entries(cache).map(([trackId, analysis]) =>
      fs.writeFile(
        getTrackChunkPath(trackId),
        JSON.stringify(analysis, null, 2),
        "utf-8"
      )
    )
  );
}

export async function saveTrackAnalysis(
  trackId: string,
  analysis: AudioAnalysis,
  relativePath?: string
): Promise<void> {
  const filePath = getTrackChunkPath(trackId, relativePath);
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, JSON.stringify(analysis, null, 2), "utf-8");
}

export function resolveSafeAudioPath(relativePath: string): string | null {
  const baseDir = path.resolve(getAudioDir());
  const normalized = relativePath.replace(/^[/\\]+/, "");
  const fullPath = path.resolve(baseDir, normalized);
  if (!fullPath.startsWith(baseDir + path.sep) && fullPath !== baseDir) {
    return null;
  }
  return fullPath;
}

function extractNumericOrder(value: string): number {
  const match = value.match(/(\d+)/);
  return match ? parseInt(match[1], 10) : 9999;
}

function parseBookAndChapter(relativePath: string): {
  book: string;
  chapter: string;
  chapterOrder: number;
  trackOrder: number;
  title: string;
  sectionTag?: string;
} {
  const parts = relativePath.split(/[\\/]/).filter(Boolean);
  const filename = parts[parts.length - 1] || relativePath;
  const baseName = filename.replace(/\.[^.]+$/, "");

  const book = parts.length >= 2 ? parts[0] : "Irodori";

  // Match Irodori pattern like Y_[01-01]_kaiwa1 or Z_[02-03]_kiku1
  const irodoriMatch = baseName.match(/^(?:[A-Za-z]+_)?\[(\d+)-(\d+)\]_(.+)$/);
  if (irodoriMatch) {
    const chNum = parseInt(irodoriMatch[1], 10);
    const trNum = parseInt(irodoriMatch[2], 10);
    const chPad = String(chNum).padStart(2, "0");
    const trPad = String(trNum).padStart(2, "0");
    const rawSection = irodoriMatch[3].replace(/[_]+/g, " ").trim();
    const sectionLower = rawSection.toLowerCase();

    let sectionTag = "সাধারণ";
    if (sectionLower.includes("kiku")) sectionTag = "শোনা (Kiku)";
    else if (sectionLower.includes("kaiwa")) sectionTag = "কথোপকথন (Kaiwa)";
    else if (sectionLower.includes("kotoba")) sectionTag = "শব্দভাণ্ডার (Kotoba)";
    else if (sectionLower.includes("katachi")) sectionTag = "ব্যাকরণ (Katachi)";
    else if (sectionLower.includes("hanasu")) sectionTag = "বলা (Hanasu)";

    return {
      book,
      chapter: `অধ্যায় ${chPad} (Lesson ${chPad})`,
      chapterOrder: chNum,
      trackOrder: trNum,
      title: `${chPad}-${trPad} · ${rawSection}`,
      sectionTag,
    };
  }

  let chapter = "General";
  if (parts.length >= 3) {
    chapter = parts.slice(1, -1).join(" / ");
  } else {
    const lessonMatch = baseName.match(/^(?:L|Lesson|Ch|Chapter|Unit|第)?\s*0*(\d+)[_\-\s課]/i);
    if (lessonMatch) {
      const num = lessonMatch[1].padStart(2, "0");
      chapter = `অধ্যায় ${num} (Lesson ${num})`;
    }
  }

  const chapterOrder = extractNumericOrder(chapter);
  const trackOrder = extractNumericOrder(baseName);
  const title = baseName.replace(/[_]+/g, " ").trim();

  return { book, chapter, chapterOrder, trackOrder, title };
}

async function walkAudioFiles(
  dir: string,
  baseDir: string,
  results: { fullPath: string; relativePath: string; sizeBytes: number }[]
): Promise<void> {
  let entries;
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }

  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      await walkAudioFiles(fullPath, baseDir, results);
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name).toLowerCase();
      if (AUDIO_EXTENSIONS.has(ext)) {
        const stat = await fs.stat(fullPath);
        const relativePath = path.relative(baseDir, fullPath).replace(/\\/g, "/");
        results.push({
          fullPath,
          relativePath,
          sizeBytes: stat.size,
        });
      }
    }
  }
}

async function walkDatabaseTrackFiles(
  results: { fullPath: string; relativePath: string; sizeBytes: number; hasServerAudio: boolean }[]
): Promise<void> {
  const tracksDir = getDatabaseTracksDir();
  let bookEntries;
  try {
    bookEntries = await fs.readdir(tracksDir, { withFileTypes: true });
  } catch {
    return;
  }

  for (const bookEntry of bookEntries) {
    if (!bookEntry.isDirectory()) continue;
    const bookDir = path.join(tracksDir, bookEntry.name);
    let trackEntries;
    try {
      trackEntries = await fs.readdir(bookDir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of trackEntries) {
      if (entry.isFile() && entry.name.endsWith(".json")) {
        const stem = entry.name.replace(/\.json$/, "");
        const relativePath = `${bookEntry.name}/${stem}.mp3`;
        results.push({
          fullPath: "",
          relativePath,
          sizeBytes: 0,
          hasServerAudio: false,
        });
      }
    }
  }
}

export async function scanAudioLibrary(): Promise<LibraryResponse> {
  const audioDir = getAudioDir();
  const walkedFiles: { fullPath: string; relativePath: string; sizeBytes: number }[] = [];
  await walkAudioFiles(audioDir, audioDir, walkedFiles);

  const files: { fullPath: string; relativePath: string; sizeBytes: number; hasServerAudio: boolean }[] =
    walkedFiles.map((f) => ({ ...f, hasServerAudio: true }));

  const serverAudioAvailable = files.length > 0;
  if (!serverAudioAvailable) {
    await walkDatabaseTrackFiles(files);
  }

  const cache = await readAnalysisCache();
  const durations = await readDurationsCache();
  const titles = await readTitlesCache();
  let durationsDirty = false;
  const chapterMap = new Map<string, ChapterPlaylist>();
  const bookSet = new Set<string>();
  const labelSet = new Set<string>();

  let analyzedCount = 0;
  let questionCount = 0;
  let practiceCount = 0;
  let completedCount = 0;
  let totalDurationSec = 0;
  const bookDurations: Record<string, { tracks: number; durationSec: number }> = {};

  for (const file of files) {
    const id = crypto.createHash("sha1").update(file.relativePath).digest("hex").slice(0, 12);
    const parsed = parseBookAndChapter(file.relativePath);
    const analysis = cache[id];

    let durationSec = durations[id];
    if (durationSec === undefined && file.hasServerAudio && file.fullPath) {
      try {
        const meta = await parseFile(file.fullPath, { duration: true, skipCovers: true });
        if (meta.format.duration) {
          durationSec = Math.round(meta.format.duration);
          durations[id] = durationSec;
          durationsDirty = true;
        }
      } catch {
        // ignore unreadable metadata
      }
    }

    if (analysis) {
      if (analysis.script.length > 0 || analysis.mcqs.length > 0) {
        analyzedCount++;
      }
      if (analysis.audioType === "question") questionCount++;
      if (analysis.audioType === "practice") practiceCount++;
      if (analysis.completed) completedCount++;
      for (const lbl of analysis.labels || []) {
        labelSet.add(lbl);
      }
    }

    bookSet.add(parsed.book);

    if (parsed.sectionTag) {
      labelSet.add(parsed.sectionTag);
    }

    const track: AudioTrack = {
      id,
      filename: path.basename(file.relativePath),
      title: parsed.title,
      officialTitle: titles[id],
      relativePath: file.relativePath,
      book: parsed.book,
      chapter: parsed.chapter,
      chapterOrder: parsed.chapterOrder,
      trackOrder: parsed.trackOrder,
      sectionTag: parsed.sectionTag,
      durationSec,
      sizeBytes: file.sizeBytes,
      hasServerAudio: file.hasServerAudio,
      analysis,
    };

    const chapterKey = `${parsed.book}::${parsed.chapter}`;
    let playlist = chapterMap.get(chapterKey);
    if (!playlist) {
      playlist = {
        id: crypto.createHash("sha1").update(chapterKey).digest("hex").slice(0, 10),
        book: parsed.book,
        chapter: parsed.chapter,
        order: parsed.chapterOrder,
        totalDurationSec: 0,
        tracks: [],
      };
      chapterMap.set(chapterKey, playlist);
    }
    const sec = durationSec || 0;
    totalDurationSec += sec;
    playlist.totalDurationSec += sec;
    if (!bookDurations[parsed.book]) {
      bookDurations[parsed.book] = { tracks: 0, durationSec: 0 };
    }
    bookDurations[parsed.book].tracks += 1;
    bookDurations[parsed.book].durationSec += sec;
    playlist.tracks.push(track);
  }

  if (durationsDirty) {
    await writeDurationsCache(durations);
  }

  const chapters = Array.from(chapterMap.values()).sort((a, b) => {
    if (a.book !== b.book) return a.book.localeCompare(b.book);
    if (a.order !== b.order) return a.order - b.order;
    return a.chapter.localeCompare(b.chapter);
  });

  for (const ch of chapters) {
    ch.tracks.sort((a, b) => {
      if (a.trackOrder !== b.trackOrder) return a.trackOrder - b.trackOrder;
      return a.filename.localeCompare(b.filename);
    });
  }

  return {
    audioDir,
    serverAudioAvailable,
    books: Array.from(bookSet).sort(),
    chapters,
    labels: Array.from(labelSet).sort(),
    stats: {
      totalTracks: files.length,
      analyzedCount,
      questionCount,
      practiceCount,
      completedCount,
      totalDurationSec,
      bookDurations,
    },
  };
}
