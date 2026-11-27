export type AudioType = "practice" | "question" | "unknown";

export type CategoryId =
  | "listening-quiz"
  | "conversation"
  | "vocabulary"
  | "grammar-pattern"
  | "announcement"
  | "shadowing"
  | "general";

export interface ScriptLine {
  speaker: string;
  speakerRole?: string;
  japanese: string;
  hiragana: string;
  bengali: string;
  startTime?: string;
}

export interface McqOption {
  id: string;
  text: string;
  hiragana?: string;
  bengali?: string;
}

export interface McqQuestion {
  id: string;
  questionJa: string;
  questionHiragana: string;
  questionBn: string;
  options: McqOption[];
  correctOptionId: string;
  explanationBn: string;
}

export interface AudioAnalysis {
  audioType: AudioType;
  category: CategoryId;
  labels: string[];
  flagged?: boolean;
  completed?: boolean;
  titleJa?: string;
  titleBn?: string;
  summaryBn?: string;
  script: ScriptLine[];
  mcqs: McqQuestion[];
  analyzedAt: string;
}

export interface AudioTrack {
  id: string;
  filename: string;
  title: string;
  officialTitle?: string;
  relativePath: string;
  book: string;
  chapter: string;
  chapterOrder: number;
  trackOrder: number;
  sectionTag?: string;
  durationSec?: number;
  sizeBytes: number;
  hasServerAudio?: boolean;
  analysis?: AudioAnalysis;
}

export interface ChapterPlaylist {
  id: string;
  book: string;
  chapter: string;
  order: number;
  totalDurationSec: number;
  tracks: AudioTrack[];
}

export interface LibraryResponse {
  audioDir: string;
  serverAudioAvailable?: boolean;
  books: string[];
  chapters: ChapterPlaylist[];
  labels: string[];
  stats: {
    totalTracks: number;
    analyzedCount: number;
    questionCount: number;
    practiceCount: number;
    completedCount: number;
    totalDurationSec: number;
    bookDurations: Record<string, { tracks: number; durationSec: number }>;
  };
}
