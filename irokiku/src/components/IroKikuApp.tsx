"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTheme } from "next-themes";
import {
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileAudio,
  Flag,
  FolderOpen,
  Headphones,
  HelpCircle,
  Languages,
  ListMusic,
  Loader2,
  Moon,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Search,
  Settings,
  SkipBack,
  SkipForward,
  Sun,
  Tag,
  X,
  XCircle,
} from "lucide-react";
import type {
  AudioAnalysis,
  AudioTrack,
  AudioType,
  ChapterPlaylist,
  LibraryResponse,
} from "@/lib/types";

type TypeFilter = "all" | "question" | "practice" | "flagged" | "completed";
type MobileView = "playlist" | "script" | "mcq";
type TrackProgressMap = Record<string, { lastSec: number; maxSec: number }>;

export interface InitialUrlParams {
  book?: string;
  ch?: string;
  cat?: string;
  type?: string;
  track?: string;
  tab?: string;
  view?: string;
}

const VALID_TYPE_FILTERS: TypeFilter[] = [
  "all",
  "question",
  "practice",
  "flagged",
  "completed",
];

const PROGRESS_STORAGE_KEY = "irokiku_track_progress_v1";

const SPEAKER_COLORS = [
  "bg-indigo-100 text-indigo-900 border-indigo-300 dark:bg-indigo-950 dark:text-indigo-200 dark:border-indigo-600",
  "bg-rose-100 text-rose-900 border-rose-300 dark:bg-rose-950 dark:text-rose-200 dark:border-rose-600",
  "bg-emerald-100 text-emerald-900 border-emerald-300 dark:bg-emerald-950 dark:text-emerald-200 dark:border-emerald-600",
  "bg-amber-100 text-amber-900 border-amber-300 dark:bg-amber-950 dark:text-amber-200 dark:border-amber-600",
  "bg-sky-100 text-sky-900 border-sky-300 dark:bg-sky-950 dark:text-sky-200 dark:border-sky-600",
  "bg-violet-100 text-violet-900 border-violet-300 dark:bg-violet-950 dark:text-violet-200 dark:border-violet-600",
];

function getSpeakerColor(speaker: string): string {
  let hash = 0;
  for (let i = 0; i < speaker.length; i++) {
    hash = (hash * 31 + speaker.charCodeAt(i)) >>> 0;
  }
  return SPEAKER_COLORS[hash % SPEAKER_COLORS.length];
}

function formatTime(sec?: number): string {
  if (sec === undefined || !Number.isFinite(sec) || sec < 0) return "00:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function parseTimeToSec(ts?: string): number | null {
  if (!ts) return null;
  const parts = ts.trim().split(":").map(Number);
  if (parts.some((n) => Number.isNaN(n))) return null;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return null;
}

function formatTotalDuration(sec?: number): string {
  if (!sec || !Number.isFinite(sec) || sec <= 0) return "০ মিনিট";
  const totalMin = Math.round(sec / 60);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h > 0) return `${h} ঘণ্টা ${m} মিনিট`;
  return `${m} মিনিট`;
}

function EqualizerBars({ light = false }: { light?: boolean }) {
  const barColor = light ? "bg-white" : "bg-indigo-600 dark:bg-indigo-400";
  return (
    <span className="inline-flex items-end gap-[2px] h-3.5 w-4 shrink-0" aria-hidden="true">
      <span className={`w-[2.5px] h-full rounded-full origin-bottom animate-eq-1 ${barColor}`} />
      <span className={`w-[2.5px] h-full rounded-full origin-bottom animate-eq-2 ${barColor}`} />
      <span className={`w-[2.5px] h-full rounded-full origin-bottom animate-eq-3 ${barColor}`} />
      <span className={`w-[2.5px] h-full rounded-full origin-bottom animate-eq-4 ${barColor}`} />
    </span>
  );
}

export default function IroKikuApp({
  initialParams,
}: {
  initialParams?: InitialUrlParams;
}) {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  const [library, setLibrary] = useState<LibraryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedBook, setSelectedBook] = useState<string>(initialParams?.book || "ALL");
  const [typeFilter, setTypeFilter] = useState<TypeFilter>(
    initialParams?.type && VALID_TYPE_FILTERS.includes(initialParams.type as TypeFilter)
      ? (initialParams.type as TypeFilter)
      : "all"
  );
  const [labelFilter, setLabelFilter] = useState<string>(initialParams?.cat || "ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [expandedChapters, setExpandedChapters] = useState<Record<string, boolean>>({});
  const [activeChapterId, setActiveChapterId] = useState<string>(initialParams?.ch || "");
  const [selectedTrack, setSelectedTrack] = useState<AudioTrack | null>(null);

  const [mobileView, setMobileView] = useState<MobileView>(
    initialParams?.view === "playlist" ||
      initialParams?.view === "script" ||
      initialParams?.view === "mcq"
      ? initialParams.view
      : initialParams?.tab === "mcq"
      ? "mcq"
      : initialParams?.tab === "script"
      ? "script"
      : "playlist"
  );

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const segmentEndRef = useRef<number | null>(null);
  const labelNavRef = useRef<HTMLDivElement | null>(null);
  const lineRefs = useRef<(HTMLDivElement | null)[]>([]);
  const hasInitializedFromUrlRef = useRef(false);
  const pendingUrlTabRef = useRef<"script" | "mcq" | null>(
    initialParams?.tab === "mcq" || initialParams?.tab === "script"
      ? initialParams.tab
      : null
  );
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [autoPlayNext, setAutoPlayNext] = useState(false);

  const [activeTab, setActiveTab] = useState<"script" | "mcq">(
    initialParams?.tab === "mcq" ? "mcq" : "script"
  );
  const [showHiragana, setShowHiragana] = useState(true);
  const [showKanji, setShowKanji] = useState(true);
  const [showBengali, setShowBengali] = useState(true);
  const [selectedAnswers, setSelectedAnswers] = useState<Record<string, string>>({});

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [audioDirInput, setAudioDirInput] = useState("");
  const [savingSettings, setSavingSettings] = useState(false);
  const [newLabelInput, setNewLabelInput] = useState("");
  const [isScrolled, setIsScrolled] = useState(false);
  const [trackProgress, setTrackProgress] = useState<TrackProgressMap>({});
  const lastSavedSecRef = useRef<number>(0);

  const [localAudioUrls, setLocalAudioUrls] = useState<Record<string, string>>({});
  const [audioLoaderOpen, setAudioLoaderOpen] = useState(false);
  const [audioLoadError, setAudioLoadError] = useState<string | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const localAudioUrlsRef = useRef<Record<string, string>>({});
  localAudioUrlsRef.current = localAudioUrls;

  useEffect(() => {
    return () => {
      const urls = new Set(Object.values(localAudioUrlsRef.current));
      for (const u of urls) URL.revokeObjectURL(u);
    };
  }, []);

  useEffect(() => {
    setMounted(true);
    try {
      const raw = localStorage.getItem(PROGRESS_STORAGE_KEY);
      if (raw) setTrackProgress(JSON.parse(raw) as TrackProgressMap);
    } catch {
      // ignore storage errors
    }
    const onScroll = () => {
      setIsScrolled(window.scrollY > 150);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const saveTrackProgress = useCallback(
    (trackId: string, sec: number, trackDuration?: number) => {
      if (!Number.isFinite(sec) || sec <= 0) return;
      setTrackProgress((prev) => {
        const cur = prev[trackId] || { lastSec: 0, maxSec: 0 };
        const nextMax = Math.max(cur.maxSec, sec);
        const next: TrackProgressMap = {
          ...prev,
          [trackId]: { lastSec: sec, maxSec: nextMax },
        };
        try {
          localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(next));
        } catch {
          // ignore
        }
        return next;
      });
      if (trackDuration && sec >= Math.max(1, trackDuration - 1)) {
        // Auto-mark completed when reaching end
        lastSavedSecRef.current = sec;
      }
    },
    []
  );

  const fetchLibrary = useCallback(
    async (preserveSelection = true) => {
      try {
        const res = await fetch("/api/library", { cache: "no-store" });
        const data = (await res.json()) as LibraryResponse;
        setLibrary(data);
        setAudioDirInput(data.audioDir);

        if (data.chapters.length > 0) {
          if (!hasInitializedFromUrlRef.current) {
            const urlParams =
              typeof window !== "undefined"
                ? new URLSearchParams(window.location.search)
                : null;
            const urlBook = urlParams?.get("book") || initialParams?.book;
            const urlCh = urlParams?.get("ch") || initialParams?.ch;
            const urlCat = urlParams?.get("cat") || initialParams?.cat;
            const urlType = urlParams?.get("type") || initialParams?.type;
            const urlTrack = urlParams?.get("track") || initialParams?.track;
            const urlTab = urlParams?.get("tab") || initialParams?.tab;
            const urlView = urlParams?.get("view") || initialParams?.view;

            if (urlBook && (urlBook === "ALL" || data.books.includes(urlBook))) {
              setSelectedBook(urlBook);
            } else if (urlBook) {
              setSelectedBook("ALL");
            }

            if (urlCat && (urlCat === "ALL" || data.labels.includes(urlCat))) {
              setLabelFilter(urlCat);
            }

            if (urlType && VALID_TYPE_FILTERS.includes(urlType as TypeFilter)) {
              setTypeFilter(urlType as TypeFilter);
            }

            if (urlTab === "mcq" || urlTab === "script") {
              pendingUrlTabRef.current = urlTab;
              setActiveTab(urlTab);
            }

            if (urlView === "playlist" || urlView === "script" || urlView === "mcq") {
              setMobileView(urlView);
            }

            let matchedChapter: ChapterPlaylist | undefined;
            let matchedTrack: AudioTrack | undefined;

            if (urlTrack) {
              const norm = urlTrack.trim();
              for (const ch of data.chapters) {
                const found = ch.tracks.find((t) => {
                  const stem = t.filename.replace(/\.[^/.]+$/, "");
                  return t.id === norm || t.filename === norm || stem === norm;
                });
                if (found) {
                  matchedChapter = ch;
                  matchedTrack = found;
                  break;
                }
              }
            }

            if (!matchedChapter && urlCh) {
              matchedChapter = data.chapters.find(
                (ch) =>
                  (ch.id === urlCh || ch.chapter === urlCh) &&
                  (!urlBook || urlBook === "ALL" || ch.book === urlBook)
              );
              if (!matchedChapter) {
                matchedChapter = data.chapters.find(
                  (ch) => ch.id === urlCh || ch.chapter === urlCh
                );
              }
              if (matchedChapter) {
                matchedTrack = matchedChapter.tracks[0];
              }
            }

            if (!matchedChapter) {
              const bookFiltered =
                urlBook && urlBook !== "ALL"
                  ? data.chapters.filter((ch) => ch.book === urlBook)
                  : data.chapters;
              matchedChapter = bookFiltered[0] || data.chapters[0];
              matchedTrack = matchedChapter?.tracks[0];
            }

            if (matchedChapter) {
              setExpandedChapters({ [matchedChapter.id]: true });
              setActiveChapterId(matchedChapter.id);
            }
            if (matchedTrack) {
              setSelectedTrack(matchedTrack);
              if (!urlView && urlTrack) {
                if (urlTab === "mcq" || urlTab === "script") {
                  setMobileView(urlTab);
                } else {
                  setMobileView(
                    matchedTrack.analysis?.audioType === "question" ? "mcq" : "script"
                  );
                }
              }
            }
            hasInitializedFromUrlRef.current = true;
          } else {
            setExpandedChapters((prev) => {
              if (Object.keys(prev).length > 0) return prev;
              return { [data.chapters[0].id]: true };
            });

            setSelectedTrack((prev) => {
              if (preserveSelection && prev) {
                for (const ch of data.chapters) {
                  const updated = ch.tracks.find((t) => t.id === prev.id);
                  if (updated) return updated;
                }
              }
              return data.chapters[0].tracks[0] || null;
            });
          }
        }
      } catch (err) {
        console.error("Failed to load library:", err);
      } finally {
        setLoading(false);
      }
    },
    [
      initialParams?.book,
      initialParams?.cat,
      initialParams?.ch,
      initialParams?.tab,
      initialParams?.track,
      initialParams?.type,
      initialParams?.view,
    ]
  );

  useEffect(() => {
    fetchLibrary(false);
  }, [fetchLibrary]);

  const filteredChapters = useMemo<ChapterPlaylist[]>(() => {
    if (!library) return [];
    const q = searchQuery.trim().toLowerCase();

    return library.chapters
      .filter((ch) => selectedBook === "ALL" || ch.book === selectedBook)
      .map((ch) => {
        const tracks = ch.tracks.filter((track) => {
          const aType = track.analysis?.audioType || "unknown";
          if (typeFilter === "question" && aType !== "question") return false;
          if (typeFilter === "practice" && aType !== "practice") return false;
          if (typeFilter === "flagged" && !track.analysis?.flagged) return false;
          if (typeFilter === "completed" && !track.analysis?.completed) return false;

          if (labelFilter !== "ALL") {
            const trackLabels = [
              ...(track.sectionTag ? [track.sectionTag] : []),
              ...(track.analysis?.labels || []),
            ];
            if (!trackLabels.includes(labelFilter)) return false;
          }

          if (q) {
            const hay = [
              track.title,
              track.filename,
              track.chapter,
              track.analysis?.titleJa || "",
              track.analysis?.titleBn || "",
              ...(track.analysis?.labels || []),
            ]
              .join(" ")
              .toLowerCase();
            if (!hay.includes(q)) return false;
          }
          return true;
        });

        return { ...ch, tracks };
      })
      .filter((ch) => ch.tracks.length > 0);
  }, [library, selectedBook, typeFilter, labelFilter, searchQuery]);

  const flatFilteredTracks = useMemo(
    () => filteredChapters.flatMap((ch) => ch.tracks),
    [filteredChapters]
  );

  const getLocalBlobUrl = useCallback(
    (track: AudioTrack | null): string | undefined => {
      if (!track) return undefined;
      return (
        localAudioUrls[track.relativePath.toLowerCase()] ||
        localAudioUrls[track.filename.toLowerCase()]
      );
    },
    [localAudioUrls]
  );

  const matchedLocalCount = useMemo(() => {
    if (!library) return 0;
    let count = 0;
    for (const ch of library.chapters) {
      for (const t of ch.tracks) {
        if (
          localAudioUrls[t.relativePath.toLowerCase()] ||
          localAudioUrls[t.filename.toLowerCase()]
        ) {
          count++;
        }
      }
    }
    return count;
  }, [library, localAudioUrls]);

  const handleLocalFolderFiles = useCallback((fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    setLocalAudioUrls((prev) => {
      const next = { ...prev };
      for (const file of files) {
        if (!/\.(mp3|wav|m4a|ogg|aac|flac)$/i.test(file.name)) continue;
        const blobUrl = URL.createObjectURL(file);
        const fileKey = file.name.toLowerCase();
        if (next[fileKey] && next[fileKey] !== blobUrl) {
          URL.revokeObjectURL(next[fileKey]);
        }
        next[fileKey] = blobUrl;

        const rel = (file as File & { webkitRelativePath?: string }).webkitRelativePath;
        if (rel) {
          const normalized = rel.replace(/\\/g, "/");
          const parts = normalized.split("/").filter(Boolean);
          if (parts.length >= 2) {
            const relBookPath = `${parts[parts.length - 2]}/${parts[parts.length - 1]}`.toLowerCase();
            next[relBookPath] = blobUrl;
          }
        }
      }
      return next;
    });
    setAudioLoadError(null);
  }, []);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !selectedTrack) return;
    segmentEndRef.current = null;
    lastSavedSecRef.current = 0;

    const localUrl = getLocalBlobUrl(selectedTrack);
    const serverUrl =
      selectedTrack.hasServerAudio !== false
        ? `/api/audio/${selectedTrack.relativePath
            .split("/")
            .map(encodeURIComponent)
            .join("/")}`
        : "";
    const resolvedSrc = localUrl || serverUrl;

    if (!resolvedSrc) {
      audio.removeAttribute("src");
      audio.load();
      setIsPlaying(false);
      setAudioLoadError(
        "সার্ভারে অডিও ফাইল নেই। প্লে করতে আপনার লোকাল audio/ ফোল্ডার লোড করুন।"
      );
    } else {
      setAudioLoadError(null);
      audio.src = resolvedSrc;
    }
    audio.playbackRate = playbackRate;
    const saved = trackProgress[selectedTrack.id];
    const trackDur = selectedTrack.durationSec || 0;
    const resumeAt =
      saved && saved.lastSec > 1 && (!trackDur || saved.lastSec < trackDur - 2)
        ? saved.lastSec
        : 0;
    setCurrentTime(resumeAt);
    setDuration(trackDur);
    if (resumeAt > 0) {
      const onCanPlay = () => {
        if (audioRef.current) audioRef.current.currentTime = resumeAt;
        audio.removeEventListener("loadedmetadata", onCanPlay);
      };
      audio.addEventListener("loadedmetadata", onCanPlay);
    }
    setSelectedAnswers({});

    if (pendingUrlTabRef.current) {
      setActiveTab(pendingUrlTabRef.current);
      pendingUrlTabRef.current = null;
    } else if (selectedTrack.analysis?.audioType === "question") {
      setActiveTab("mcq");
    } else {
      setActiveTab("script");
    }

    if (isPlaying && resolvedSrc) {
      audio.play().catch(() => setIsPlaying(false));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedTrack?.id, localAudioUrls]);

  // Sync book, chapter, category/type filters, track, tab, and mobile view to URL query string in real time
  useEffect(() => {
    if (!hasInitializedFromUrlRef.current || !library || typeof window === "undefined") {
      return;
    }
    const params = new URLSearchParams();
    params.set("book", selectedBook || "ALL");

    if (activeChapterId) {
      params.set("ch", activeChapterId);
    } else if (selectedTrack) {
      const ch = library.chapters.find((c) =>
        c.tracks.some((t) => t.id === selectedTrack.id)
      );
      if (ch) params.set("ch", ch.id);
    } else {
      const firstOpenCh = Object.keys(expandedChapters).find((k) => expandedChapters[k]);
      if (firstOpenCh) params.set("ch", firstOpenCh);
    }

    if (labelFilter && labelFilter !== "ALL") {
      params.set("cat", labelFilter);
    }
    if (typeFilter && typeFilter !== "all") {
      params.set("type", typeFilter);
    }

    if (selectedTrack) {
      const stem = selectedTrack.filename.replace(/\.[^/.]+$/, "");
      params.set("track", stem);
    }

    params.set("tab", activeTab);
    if (mobileView !== "playlist") {
      params.set("view", mobileView);
    }

    const nextSearch = `?${params.toString()}`;
    if (window.location.search !== nextSearch) {
      window.history.replaceState(null, "", `${window.location.pathname}${nextSearch}`);
    }
  }, [
    library,
    selectedBook,
    activeChapterId,
    labelFilter,
    typeFilter,
    selectedTrack,
    activeTab,
    mobileView,
    expandedChapters,
  ]);

  const togglePlay = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (!audio.getAttribute("src")) {
      setAudioLoaderOpen(true);
      return;
    }
    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
    } else {
      audio
        .play()
        .then(() => setIsPlaying(true))
        .catch(() => setIsPlaying(false));
    }
  };

  const seekBy = (delta: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    segmentEndRef.current = null;
    audio.currentTime = Math.max(0, Math.min(duration || 0, audio.currentTime + delta));
  };

  const playScriptSegment = (lineIdx: number) => {
    const audio = audioRef.current;
    const script = currentAnalysis?.script;
    if (!audio || !script || !script[lineIdx]) return;

    const startSec = parseTimeToSec(script[lineIdx].startTime) ?? 0;
    let endSec: number | null = null;
    for (let i = lineIdx + 1; i < script.length; i++) {
      const nextStart = parseTimeToSec(script[i].startTime);
      if (nextStart !== null && nextStart > startSec) {
        endSec = nextStart;
        break;
      }
    }

    segmentEndRef.current = endSec;
    audio.currentTime = startSec;
    audio.playbackRate = playbackRate;
    audio
      .play()
      .then(() => setIsPlaying(true))
      .catch(() => setIsPlaying(false));
  };

  const handleTrackStep = (dir: -1 | 1) => {
    if (!selectedTrack || flatFilteredTracks.length === 0) return;
    const idx = flatFilteredTracks.findIndex((t) => t.id === selectedTrack.id);
    if (idx < 0) return;
    const nextIdx = idx + dir;
    if (nextIdx >= 0 && nextIdx < flatFilteredTracks.length) {
      const nextTrack = flatFilteredTracks[nextIdx];
      setSelectedTrack(nextTrack);
      const nextCh = filteredChapters.find((c) =>
        c.tracks.some((t) => t.id === nextTrack.id)
      );
      if (nextCh) {
        setExpandedChapters((prev) => ({ ...prev, [nextCh.id]: true }));
        setActiveChapterId(nextCh.id);
      }
    }
  };

  const stepScriptLine = (dir: -1 | 1) => {
    const script = currentAnalysis?.script;
    if (!script || script.length === 0) return;
    let curIdx = activeLineIdx;
    if (curIdx < 0) {
      for (let i = 0; i < script.length; i++) {
        const start = parseTimeToSec(script[i].startTime);
        if (start !== null && currentTime >= start) {
          curIdx = i;
        }
      }
    }
    let nextIdx: number;
    if (curIdx < 0) {
      nextIdx = dir === 1 ? 0 : script.length - 1;
    } else {
      nextIdx = Math.max(0, Math.min(script.length - 1, curIdx + dir));
    }
    playScriptSegment(nextIdx);
  };

  const scrollLabelMenu = (dir: -1 | 1) => {
    if (!labelNavRef.current) return;
    labelNavRef.current.scrollBy({ left: dir * 160, behavior: "smooth" });
  };

  const updateTrackMeta = async (
    trackId: string,
    patch: { audioType?: AudioType; labels?: string[]; flagged?: boolean; completed?: boolean }
  ) => {
    // Optimistic local update for instant button feedback
    const applyPatch = (analysis?: AudioAnalysis): AudioAnalysis => ({
      audioType: analysis?.audioType || "unknown",
      category: analysis?.category || "general",
      labels: analysis?.labels || [],
      flagged: analysis?.flagged ?? false,
      completed: analysis?.completed ?? false,
      titleJa: analysis?.titleJa,
      titleBn: analysis?.titleBn,
      summaryBn: analysis?.summaryBn,
      script: analysis?.script || [],
      mcqs: analysis?.mcqs || [],
      analyzedAt: analysis?.analyzedAt || new Date().toISOString(),
      ...patch,
    });

    setSelectedTrack((prev) =>
      prev && prev.id === trackId ? { ...prev, analysis: applyPatch(prev.analysis) } : prev
    );
    setLibrary((prev) => {
      if (!prev) return prev;
      let completedCount = 0;
      const chapters = prev.chapters.map((ch) => ({
        ...ch,
        tracks: ch.tracks.map((t) => {
          const nextTrack =
            t.id === trackId ? { ...t, analysis: applyPatch(t.analysis) } : t;
          if (nextTrack.analysis?.completed) completedCount++;
          return nextTrack;
        }),
      }));
      return {
        ...prev,
        chapters,
        stats: { ...prev.stats, completedCount },
      };
    });

    try {
      const relPath =
        selectedTrack?.id === trackId ? selectedTrack.relativePath : undefined;
      await fetch("/api/labels", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ trackId, relativePath: relPath, ...patch }),
      });
    } catch (err) {
      console.error("Failed to save track meta:", err);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ audioDir: audioDirInput }),
      });
      if (res.ok) {
        setSettingsOpen(false);
        await fetchLibrary(false);
      }
    } finally {
      setSavingSettings(false);
    }
  };

  const currentAnalysis = selectedTrack?.analysis;
  const isFlagged = Boolean(currentAnalysis?.flagged);
  const isCompleted = Boolean(currentAnalysis?.completed);

  const activeLineIdx = useMemo(() => {
    const script = currentAnalysis?.script;
    if (!script || !isPlaying) return -1;
    let found = -1;
    for (let i = 0; i < script.length; i++) {
      const start = parseTimeToSec(script[i].startTime);
      if (start !== null && currentTime >= start) {
        found = i;
      }
    }
    return found;
  }, [currentAnalysis?.script, currentTime, isPlaying]);

  const keyHandlerRef = useRef<(e: KeyboardEvent) => void>(() => {});
  keyHandlerRef.current = (e: KeyboardEvent) => {
    if (settingsOpen || audioLoaderOpen) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;

    const target = e.target as HTMLElement | null;
    if (target) {
      const tag = target.tagName;
      if (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        target.isContentEditable
      ) {
        return;
      }
    }

    if (e.code === "Space" || e.key === " ") {
      if (!selectedTrack) return;
      e.preventDefault();
      togglePlay();
      return;
    }

    if (e.key === "ArrowLeft") {
      if (!selectedTrack) return;
      e.preventDefault();
      if (e.shiftKey) {
        stepScriptLine(-1);
      } else {
        seekBy(-5);
      }
      return;
    }

    if (e.key === "ArrowRight") {
      if (!selectedTrack) return;
      e.preventDefault();
      if (e.shiftKey) {
        stepScriptLine(1);
      } else {
        seekBy(5);
      }
      return;
    }

    const lowerKey = e.key.toLowerCase();
    if (e.key === "ArrowUp" || lowerKey === "k" || lowerKey === "p") {
      if (!selectedTrack) return;
      e.preventDefault();
      handleTrackStep(-1);
      return;
    }

    if (e.key === "ArrowDown" || lowerKey === "j" || lowerKey === "n") {
      if (!selectedTrack) return;
      e.preventDefault();
      handleTrackStep(1);
      return;
    }

    if (e.key === "1") {
      e.preventDefault();
      setActiveTab("script");
      setMobileView("script");
      return;
    }

    if (e.key === "2") {
      e.preventDefault();
      setActiveTab("mcq");
      setMobileView("mcq");
      return;
    }

    if (e.key === "3") {
      e.preventDefault();
      setMobileView("playlist");
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => keyHandlerRef.current(e);
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (activeLineIdx >= 0 && isPlaying) {
      lineRefs.current[activeLineIdx]?.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
    }
  }, [activeLineIdx, isPlaying]);

  const progressPercent = useMemo(() => {
    if (!library || library.stats.totalTracks === 0) return 0;
    return Math.round((library.stats.completedCount / library.stats.totalTracks) * 100);
  }, [library]);

  const activeBookStats = useMemo(() => {
    if (!library) return { tracks: 0, durationSec: 0 };
    if (selectedBook === "ALL") {
      return {
        tracks: library.stats.totalTracks,
        durationSec: library.stats.totalDurationSec,
      };
    }
    return library.stats.bookDurations[selectedBook] || { tracks: 0, durationSec: 0 };
  }, [library, selectedBook]);

  const currentLabels = useMemo(() => {
    if (!selectedTrack) return [];
    const set = new Set<string>();
    if (selectedTrack.sectionTag) set.add(selectedTrack.sectionTag);
    for (const l of selectedTrack.analysis?.labels || []) set.add(l);
    return Array.from(set);
  }, [selectedTrack]);

  return (
    <div className="min-h-screen flex flex-col bg-slate-100 dark:bg-slate-950 text-slate-950 dark:text-slate-50 pb-36 lg:pb-0">
      <audio
        ref={audioRef}
        onTimeUpdate={() => {
          const t = audioRef.current?.currentTime || 0;
          setCurrentTime(t);
          if (selectedTrack && Math.abs(t - lastSavedSecRef.current) >= 1) {
            lastSavedSecRef.current = t;
            saveTrackProgress(selectedTrack.id, t, duration || selectedTrack.durationSec);
          }
          if (segmentEndRef.current !== null && t >= segmentEndRef.current) {
            audioRef.current?.pause();
            segmentEndRef.current = null;
            setIsPlaying(false);
          }
        }}
        onPause={() => {
          if (selectedTrack && audioRef.current) {
            saveTrackProgress(
              selectedTrack.id,
              audioRef.current.currentTime,
              duration || selectedTrack.durationSec
            );
          }
        }}
        onLoadedMetadata={() => {
          if (audioRef.current?.duration) setDuration(audioRef.current.duration);
        }}
        onEnded={() => {
          if (selectedTrack && !selectedTrack.analysis?.completed) {
            updateTrackMeta(selectedTrack.id, { completed: true });
          }
          if (autoPlayNext) {
            handleTrackStep(1);
          } else {
            setIsPlaying(false);
          }
        }}
        onError={() => {
          setIsPlaying(false);
          if (selectedTrack && !getLocalBlobUrl(selectedTrack)) {
            setAudioLoadError(
              "অডিও ফাইল পাওয়া যায়নি। প্লে করতে আপনার লোকাল audio/ ফোল্ডার লোড করুন।"
            );
          }
        }}
      />

      {/* Full-width Top Navigation Bar */}
      <header className="sticky top-0 z-30 h-14 bg-white dark:bg-slate-900 border-b border-slate-300 dark:border-slate-700 px-4 lg:px-6 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white flex items-center justify-center shadow-sm">
            <Headphones className="w-4 h-4" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="font-bold tracking-tight text-base text-slate-900 dark:text-white">
              IroKiku
            </span>
            <span className="text-xs font-medium text-indigo-500">いろきく</span>
          </div>
        </div>

        {/* Progress Bar & Stats */}
        {library && (
          <div className="hidden md:flex items-center gap-2.5 text-xs">
            <div className="flex items-center gap-2 bg-slate-100 dark:bg-slate-800 px-3 py-1.5 rounded-full">
              <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                প্রগ্রেস: {library.stats.completedCount}/{library.stats.totalTracks} ({progressPercent}%)
              </span>
              <div className="w-20 h-1.5 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-indigo-600 to-emerald-500 transition-all duration-300"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
            </div>
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200/70 dark:border-indigo-800/70 font-medium">
              <Clock className="w-3 h-3" />
              {selectedBook === "ALL" ? "মোট" : `Book ${selectedBook}`}: {formatTotalDuration(activeBookStats.durationSec)} ({activeBookStats.tracks}টি)
            </span>
            <span className="px-2.5 py-1 rounded-full bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200/70 dark:border-amber-800/70 font-medium">
              প্রশ্ন: {library.stats.questionCount}
            </span>
            <span className="px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-800/70 font-medium">
              প্র্যাকটিস: {library.stats.practiceCount}
            </span>
          </div>
        )}

        <div className="flex items-center gap-2">
          <button
            onClick={() => setAudioLoaderOpen(true)}
            title="লোকাল অডিও ফোল্ডার লোড করুন"
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer ${
              matchedLocalCount > 0
                ? "bg-emerald-50 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-200 border-emerald-300 dark:border-emerald-700 hover:bg-emerald-100 dark:hover:bg-emerald-900"
                : library && !library.serverAudioAvailable
                ? "bg-amber-500 hover:bg-amber-600 text-white border-amber-600 shadow-xs"
                : "bg-indigo-50 dark:bg-indigo-950 text-indigo-800 dark:text-indigo-200 border-indigo-300 dark:border-indigo-700 hover:bg-indigo-100 dark:hover:bg-indigo-900"
            }`}
          >
            <FolderOpen className="w-3.5 h-3.5" />
            <span>
              {matchedLocalCount > 0 && library
                ? `${matchedLocalCount}/${library.stats.totalTracks} লোড হয়েছে`
                : "অডিও ফোল্ডার লোড করুন"}
            </span>
          </button>

          {mounted && (
            <button
              onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
              title={resolvedTheme === "dark" ? "লাইট মোড" : "ডার্ক মোড"}
              className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 transition cursor-pointer"
            >
              {resolvedTheme === "dark" ? (
                <Sun className="w-4 h-4 text-amber-400" />
              ) : (
                <Moon className="w-4 h-4 text-indigo-600" />
              )}
            </button>
          )}

          <button
            onClick={() => fetchLibrary(true)}
            title="ফোল্ডার রিফ্রেশ করুন"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 transition cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">রিফ্রেশ</span>
          </button>
          <button
            onClick={() => setSettingsOpen(true)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:border-indigo-400 transition cursor-pointer"
          >
            <Settings className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">সেটিংস</span>
          </button>
        </div>
      </header>

      {/* Full-Width Two-Panel Workspace */}
      <div className="flex-1 flex flex-col lg:flex-row w-full">
        {/* Left Sidebar (Playlist) */}
        <aside
          className={`${
            mobileView === "playlist" ? "flex" : "hidden lg:flex"
          } w-full lg:w-[350px] xl:w-[390px] shrink-0 border-r border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 flex-col lg:h-[calc(100vh-3.5rem)] lg:sticky lg:top-14`}
        >
          <div className="p-3.5 border-b border-slate-200 dark:border-slate-700 space-y-3">
            {/* Mobile Progress Bar */}
            {library && (
              <div className="flex md:hidden items-center justify-between gap-2 bg-slate-100 dark:bg-slate-800 px-3 py-2 rounded-xl">
                <span className="text-[11px] font-medium text-slate-700 dark:text-slate-300">
                  প্রগ্রেস: {library.stats.completedCount}/{library.stats.totalTracks}
                </span>
                <div className="flex-1 h-1.5 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-indigo-600 to-emerald-500"
                    style={{ width: `${progressPercent}%` }}
                  />
                </div>
                <span className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400">
                  {progressPercent}%
                </span>
              </div>
            )}

            {/* Search */}
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-600 dark:text-slate-300 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="অডিও বা অধ্যায় খুঁজুন..."
                className="w-full pl-8 pr-3 py-2 text-xs font-medium bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-600 focus:border-indigo-600 dark:focus:border-indigo-400 rounded-lg focus:outline-none transition text-slate-950 dark:text-slate-50 placeholder:text-slate-500 dark:placeholder:text-slate-400"
              />
            </div>

            {/* Book selector */}
            {library && library.books.length > 0 && (
              <div className="flex items-center gap-1.5 flex-wrap">
                <BookOpen className="w-3.5 h-3.5 text-indigo-500 mr-0.5" />
                <button
                  onClick={() => setSelectedBook("ALL")}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium transition cursor-pointer ${
                    selectedBook === "ALL"
                      ? "bg-indigo-600 text-white"
                      : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-700"
                  }`}
                >
                  সব বই
                </button>
                {library.books.map((book) => (
                  <button
                    key={book}
                    onClick={() => setSelectedBook(book)}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium transition cursor-pointer ${
                      selectedBook === book
                        ? "bg-indigo-600 text-white"
                        : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-700"
                    }`}
                  >
                    Book {book}
                  </button>
                ))}
              </div>
            )}

            {/* Type filter */}
            <div className="flex items-center gap-1 flex-wrap">
              {(
                [
                  ["all", "সব", "bg-indigo-600 border-indigo-600"],
                  ["question", "প্রশ্নভিত্তিক", "bg-amber-500 border-amber-500"],
                  ["practice", "প্র্যাকটিস", "bg-emerald-600 border-emerald-600"],
                  ["flagged", "গুরুত্বপূর্ণ", "bg-rose-600 border-rose-600"],
                  ["completed", "সম্পন্ন", "bg-teal-600 border-teal-600"],
                ] as [TypeFilter, string, string][]
              ).map(([key, label, activeClass]) => (
                <button
                  key={key}
                  onClick={() => setTypeFilter(key)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-medium border transition cursor-pointer ${
                    typeFilter === key
                      ? `${activeClass} text-white`
                      : "bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-indigo-300"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {/* Button-Navigated Category Menu */}
            {library && library.labels.length > 0 && (
              <div className="flex items-center gap-1">
                <button
                  onClick={() => scrollLabelMenu(-1)}
                  aria-label="পূর্বের ক্যাটাগরি"
                  className="p-1 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-indigo-100 dark:hover:bg-slate-700 shrink-0 cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <div
                  ref={labelNavRef}
                  className="flex-1 flex items-center gap-1.5 overflow-x-hidden scroll-smooth"
                >
                  <button
                    onClick={() => setLabelFilter("ALL")}
                    className={`px-2.5 py-1 rounded-md text-[11px] shrink-0 transition cursor-pointer ${
                      labelFilter === "ALL"
                        ? "bg-indigo-600 text-white font-medium"
                        : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200/70"
                    }`}
                  >
                    সব ক্যাটাগরি
                  </button>
                  {library.labels.map((lbl) => (
                    <button
                      key={lbl}
                      onClick={() => setLabelFilter(lbl)}
                      className={`px-2.5 py-1 rounded-md text-[11px] shrink-0 transition cursor-pointer ${
                        labelFilter === lbl
                          ? "bg-indigo-600 text-white font-medium"
                          : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200/70"
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
                <button
                  onClick={() => scrollLabelMenu(1)}
                  aria-label="পরের ক্যাটাগরি"
                  className="p-1 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-indigo-100 dark:hover:bg-slate-700 shrink-0 cursor-pointer"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>

          {/* Chapter Playlists List */}
          <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
            {loading ? (
              <div className="flex items-center justify-center py-12 text-xs text-indigo-500 gap-2">
                <Loader2 className="w-4 h-4 animate-spin" />
                অডিও ফোল্ডার স্ক্যান করা হচ্ছে...
              </div>
            ) : filteredChapters.length === 0 ? (
              <div className="text-center py-12 px-4 space-y-2">
                <FolderOpen className="w-8 h-8 text-slate-300 dark:text-slate-700 mx-auto" />
                <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  কোনো অডিও পাওয়া যায়নি
                </p>
              </div>
            ) : (
              filteredChapters.map((ch) => {
                const isOpen = !!expandedChapters[ch.id];
                const chCompleted = ch.tracks.filter((t) => t.analysis?.completed).length;

                return (
                  <div
                    key={ch.id}
                    className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 overflow-hidden"
                  >
                    <button
                      onClick={() => {
                        setExpandedChapters((prev) => {
                          const nextOpen = !prev[ch.id];
                          if (nextOpen) setActiveChapterId(ch.id);
                          return {
                            ...prev,
                            [ch.id]: nextOpen,
                          };
                        });
                      }}
                      className="w-full flex items-center justify-between px-3 py-2.5 bg-slate-100 dark:bg-slate-800 hover:bg-indigo-100/80 dark:hover:bg-slate-700 transition cursor-pointer"
                    >
                      <div className="flex items-center gap-2 text-left min-w-0">
                        {isOpen ? (
                          <ChevronDown className="w-4 h-4 text-indigo-700 dark:text-indigo-300 shrink-0" />
                        ) : (
                          <ChevronRight className="w-4 h-4 text-slate-600 dark:text-slate-300 shrink-0" />
                        )}
                        <span className="text-xs font-bold text-slate-900 dark:text-slate-50 truncate">
                          {ch.chapter}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="text-[11px] font-mono font-semibold text-slate-700 dark:text-slate-200">
                          {formatTime(ch.totalDurationSec)}
                        </span>
                        <span className="text-[11px] px-1.5 py-0.5 rounded-full bg-indigo-100 dark:bg-indigo-950 text-indigo-900 dark:text-indigo-200 border border-indigo-300 dark:border-indigo-700 font-bold">
                          {chCompleted > 0 ? `${chCompleted}/` : ""}
                          {ch.tracks.length}
                        </span>
                      </div>
                    </button>

                    {isOpen && (
                      <div className="divide-y divide-slate-200 dark:divide-slate-700">
                        {ch.tracks.map((track) => {
                          const isSelected = selectedTrack?.id === track.id;
                          const aType = track.analysis?.audioType;
                          const trackFlagged = Boolean(track.analysis?.flagged);
                          const trackCompleted = Boolean(track.analysis?.completed);
                          const prog = trackProgress[track.id];
                          const listenedPct = trackCompleted
                            ? 100
                            : prog && track.durationSec
                            ? Math.min(100, Math.round((prog.maxSec / track.durationSec) * 100))
                            : 0;
                          return (
                            <button
                              key={track.id}
                              onClick={() => {
                                setSelectedTrack(track);
                                setActiveChapterId(ch.id);
                                if (track.analysis?.audioType === "question") {
                                  setMobileView("mcq");
                                } else {
                                  setMobileView("script");
                                }
                              }}
                              className={`relative w-full text-left px-3 py-2.5 flex items-center justify-between gap-2 transition cursor-pointer ${
                                isSelected
                                  ? "bg-indigo-600 text-white"
                                  : "hover:bg-slate-50 dark:hover:bg-slate-800/70 text-slate-800 dark:text-slate-200"
                              }`}
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                {isSelected && isPlaying ? (
                                  <EqualizerBars light />
                                ) : trackCompleted ? (
                                  <CheckCircle2
                                    className={`w-3.5 h-3.5 shrink-0 ${
                                      isSelected ? "text-emerald-200" : "text-emerald-500"
                                    }`}
                                  />
                                ) : (
                                  <FileAudio
                                    className={`w-3.5 h-3.5 shrink-0 ${
                                      isSelected ? "text-indigo-200" : "text-indigo-400"
                                    }`}
                                  />
                                )}
                                <div className="min-w-0">
                                  <div className="text-xs font-semibold truncate font-mono">
                                    {track.filename}
                                  </div>
                                  <div
                                    className={`text-[11px] font-medium truncate flex items-center gap-1.5 ${
                                      isSelected
                                        ? "text-indigo-100"
                                        : "text-slate-600 dark:text-slate-300"
                                    }`}
                                  >
                                    <span>{track.sectionTag || track.chapter}</span>
                                    {track.durationSec !== undefined && (
                                      <span className="inline-flex items-center gap-0.5 font-mono">
                                        · <Clock className="w-2.5 h-2.5" />{" "}
                                        {formatTime(track.durationSec)}
                                      </span>
                                    )}
                                    {listenedPct > 0 && listenedPct < 100 && (
                                      <span
                                        className={`font-semibold ${
                                          isSelected ? "text-amber-200" : "text-rose-500"
                                        }`}
                                      >
                                        · {listenedPct}%
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </div>

                              <div className="flex items-center gap-1 shrink-0">
                                {trackFlagged && (
                                  <Flag
                                    className={`w-3 h-3 ${
                                      isSelected
                                        ? "text-rose-200 fill-rose-200"
                                        : "text-rose-500 fill-rose-500"
                                    }`}
                                  />
                                )}
                                {aType === "question" && (
                                  <span
                                    className={`text-[10px] px-1.5 py-0.5 rounded-full font-medium ${
                                      isSelected
                                        ? "bg-amber-400/25 text-amber-100"
                                        : "bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200/80"
                                    }`}
                                  >
                                    প্রশ্ন
                                  </span>
                                )}
                                {aType === "practice" && (
                                  <span
                                    className={`text-[10px] px-1.5 py-0.5 rounded-full font-medium ${
                                      isSelected
                                        ? "bg-emerald-400/25 text-emerald-100"
                                        : "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80"
                                    }`}
                                  >
                                    প্র্যাকটিস
                                  </span>
                                )}
                              </div>

                              {/* YouTube-style bottom timeline progress bar */}
                              {listenedPct > 0 && (
                                <div className="absolute bottom-0 inset-x-0 h-[2.5px] bg-slate-200/60 dark:bg-slate-700/60">
                                  <div
                                    className={`h-full transition-all duration-300 ${
                                      trackCompleted
                                        ? "bg-emerald-500"
                                        : isSelected
                                        ? "bg-amber-300"
                                        : "bg-rose-500"
                                    }`}
                                    style={{ width: `${listenedPct}%` }}
                                  />
                                </div>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </aside>

        {/* Right Main Content */}
        <main
          className={`${
            mobileView === "playlist" ? "hidden lg:block" : "block"
          } flex-1 p-4 lg:p-6 space-y-5`}
        >
          {/* Divi-style Sticky Shrinking Mini-Player on Desktop Scroll */}
          {selectedTrack && (
            <div
              className={`hidden lg:flex sticky top-14 z-20 items-center gap-3 px-4 py-2 rounded-xl border border-indigo-200/80 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md shadow-md transition-all duration-300 ease-out ${
                isScrolled
                  ? "opacity-100 translate-y-0 mb-2"
                  : "opacity-0 -translate-y-2 pointer-events-none h-0 py-0 overflow-hidden border-0 m-0"
              }`}
            >
              {isPlaying && <EqualizerBars />}
              <div className="min-w-0 max-w-[200px]">
                <div className="text-xs font-semibold truncate text-slate-900 dark:text-white">
                  {currentAnalysis?.titleBn || selectedTrack.title}
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  onClick={() => handleTrackStep(-1)}
                  className="p-1 rounded text-slate-500 hover:text-indigo-600 cursor-pointer"
                >
                  <SkipBack className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => seekBy(-5)}
                  className="p-1 rounded text-slate-500 hover:text-indigo-600 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                </button>
                <button
                  onClick={togglePlay}
                  className="w-7 h-7 rounded-full bg-indigo-600 hover:bg-indigo-500 text-white flex items-center justify-center cursor-pointer"
                >
                  {isPlaying ? (
                    <Pause className="w-3.5 h-3.5" />
                  ) : (
                    <Play className="w-3.5 h-3.5 ml-0.5" />
                  )}
                </button>
                <button
                  onClick={() => seekBy(5)}
                  className="p-1 rounded text-slate-500 hover:text-indigo-600 cursor-pointer"
                >
                  <RotateCw className="w-3 h-3" />
                </button>
                <button
                  onClick={() => handleTrackStep(1)}
                  className="p-1 rounded text-slate-500 hover:text-indigo-600 cursor-pointer"
                >
                  <SkipForward className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="flex-1 flex items-center gap-2">
                <span className="text-[10px] font-mono text-slate-500 w-9 text-right">
                  {formatTime(currentTime)}
                </span>
                <input
                  type="range"
                  min={0}
                  max={duration || 100}
                  value={currentTime}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    if (audioRef.current) audioRef.current.currentTime = val;
                    setCurrentTime(val);
                  }}
                  className="flex-1 accent-indigo-600 h-1 bg-slate-200 dark:bg-slate-700 rounded-lg cursor-pointer"
                />
                <span className="text-[10px] font-mono text-slate-500 w-9">
                  {formatTime(duration)}
                </span>
              </div>
              <button
                onClick={() => {
                  const nextRate = playbackRate === 1 ? 0.75 : playbackRate === 0.75 ? 1.25 : 1;
                  setPlaybackRate(nextRate);
                  if (audioRef.current) audioRef.current.playbackRate = nextRate;
                }}
                className="px-2 py-0.5 rounded text-[10px] font-mono bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 cursor-pointer"
              >
                {playbackRate}x
              </button>
            </div>
          )}
          {!selectedTrack ? (
            <div className="h-full min-h-[420px] flex flex-col items-center justify-center text-center border border-dashed border-slate-300 dark:border-slate-700 rounded-2xl bg-white dark:bg-slate-900 p-8">
              <Headphones className="w-8 h-8 text-indigo-500 mb-3" />
              <h2 className="text-base font-semibold">একটি অডিও সিলেক্ট করুন</h2>
              <p className="text-xs text-slate-500 mt-1 max-w-md">
                বাম পাশের অধ্যায়ভিত্তিক প্লেলিস্ট থেকে যেকোনো ট্র্যাক বেছে নিন।
              </p>
            </div>
          ) : (
            <>
              {/* Track Header + Desktop Player */}
              <section className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-2xl p-4 lg:p-6 space-y-4 shadow-xs">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-semibold px-2.5 py-0.5 rounded-md bg-indigo-100 dark:bg-indigo-950 text-indigo-900 dark:text-indigo-200 border border-indigo-300 dark:border-indigo-700">
                        Book {selectedTrack.book} · {selectedTrack.chapter}
                      </span>
                      {currentAnalysis?.audioType === "question" && (
                        <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950 text-amber-900 dark:text-amber-200 border border-amber-300 dark:border-amber-700">
                          প্রশ্নভিত্তিক অডিও
                        </span>
                      )}
                      {currentAnalysis?.audioType === "practice" && (
                        <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-900 dark:text-emerald-200 border border-emerald-300 dark:border-emerald-700">
                          প্র্যাকটিস অডিও
                        </span>
                      )}
                    </div>

                    <h1 className="text-xl lg:text-2xl font-bold font-mono text-slate-950 dark:text-white">
                      {selectedTrack.filename}
                    </h1>
                    {currentAnalysis?.titleBn && (
                      <p className="text-base lg:text-lg text-indigo-800 dark:text-indigo-300 font-bold">
                        {currentAnalysis.titleBn}
                      </p>
                    )}
                    {currentAnalysis?.summaryBn && (
                      <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed pt-0.5 font-medium">
                        {currentAnalysis.summaryBn}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0 flex-wrap">
                    <button
                      onClick={() =>
                        updateTrackMeta(selectedTrack.id, { completed: !isCompleted })
                      }
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border transition cursor-pointer ${
                        isCompleted
                          ? "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700"
                          : "bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-emerald-400"
                      }`}
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>{isCompleted ? "সম্পন্ন হয়েছে" : "সম্পন্ন চিহ্নিত করুন"}</span>
                    </button>

                    <button
                      onClick={() =>
                        updateTrackMeta(selectedTrack.id, { flagged: !isFlagged })
                      }
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border transition cursor-pointer ${
                        isFlagged
                          ? "bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-300 dark:border-rose-700"
                          : "bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-rose-300"
                      }`}
                    >
                      <Flag
                        className={`w-3.5 h-3.5 ${isFlagged ? "fill-rose-500 text-rose-500" : ""}`}
                      />
                      <span>{isFlagged ? "ফ্ল্যাগড" : "ফ্ল্যাগ"}</span>
                    </button>
                  </div>
                </div>

                {/* Labels & Type Tagging */}
                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between flex-wrap gap-2">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <Tag className="w-3.5 h-3.5 text-indigo-400 mr-1" />
                    {currentLabels.map((lbl) => (
                      <span
                        key={lbl}
                        className="px-2.5 py-0.5 rounded-full text-[11px] bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-medium"
                      >
                        {lbl}
                      </span>
                    ))}
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const val = newLabelInput.trim();
                        if (!val) return;
                        const next = Array.from(
                          new Set([...(currentAnalysis?.labels || []), val])
                        );
                        setNewLabelInput("");
                        updateTrackMeta(selectedTrack.id, { labels: next });
                      }}
                      className="inline-flex items-center"
                    >
                      <input
                        type="text"
                        value={newLabelInput}
                        onChange={(e) => setNewLabelInput(e.target.value)}
                        placeholder="+ লেবেল যোগ..."
                        className="w-24 focus:w-32 transition-all px-2 py-0.5 text-[11px] bg-transparent border border-dashed border-slate-300 dark:border-slate-700 rounded-full focus:outline-none focus:border-indigo-400"
                      />
                    </form>
                  </div>

                  <div className="flex items-center gap-1 text-[11px]">
                    <span className="text-slate-400 mr-1">ধরন:</span>
                    <button
                      onClick={() =>
                        updateTrackMeta(selectedTrack.id, { audioType: "question" })
                      }
                      className={`px-2.5 py-0.5 rounded-full border transition cursor-pointer ${
                        currentAnalysis?.audioType === "question"
                          ? "bg-amber-50 dark:bg-amber-950/60 border-amber-300 text-amber-800 dark:text-amber-300 font-medium"
                          : "border-slate-200 dark:border-slate-700 text-slate-500"
                      }`}
                    >
                      প্রশ্নভিত্তিক
                    </button>
                    <button
                      onClick={() =>
                        updateTrackMeta(selectedTrack.id, { audioType: "practice" })
                      }
                      className={`px-2.5 py-0.5 rounded-full border transition cursor-pointer ${
                        currentAnalysis?.audioType === "practice"
                          ? "bg-emerald-50 dark:bg-emerald-950/60 border-emerald-300 text-emerald-800 dark:text-emerald-300 font-medium"
                          : "border-slate-200 dark:border-slate-700 text-slate-500"
                      }`}
                    >
                      প্র্যাকটিস
                    </button>
                  </div>
                </div>

                {/* Audio Load Error / Prompt Banner */}
                {audioLoadError && (
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-4 py-3 rounded-xl bg-amber-50 dark:bg-amber-950/80 border border-amber-300 dark:border-amber-700 text-amber-950 dark:text-amber-100 text-xs font-medium">
                    <span>{audioLoadError}</span>
                    <button
                      onClick={() => setAudioLoaderOpen(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold shrink-0 cursor-pointer transition"
                    >
                      <FolderOpen className="w-3.5 h-3.5" />
                      অডিও ফোল্ডার লোড করুন
                    </button>
                  </div>
                )}

                {/* Desktop Audio Player Bar with Animated Equalizer */}
                <div className="hidden lg:block bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded-xl p-3.5">
                  <div className="flex items-center gap-3">
                    <button
                      onClick={() => handleTrackStep(-1)}
                      title="আগের অডিও"
                      className="p-1.5 rounded-lg text-slate-700 dark:text-slate-200 hover:text-indigo-700 dark:hover:text-indigo-300 hover:bg-white dark:hover:bg-slate-700 transition cursor-pointer"
                    >
                      <SkipBack className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => seekBy(-5)}
                      title="৫ সেকেন্ড পেছনে"
                      className="p-1.5 rounded-lg text-slate-700 dark:text-slate-200 hover:text-indigo-700 dark:hover:text-indigo-300 hover:bg-white dark:hover:bg-slate-700 transition cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>

                    <button
                      onClick={togglePlay}
                      className={`w-10 h-10 rounded-full bg-indigo-600 hover:bg-indigo-500 text-white flex items-center justify-center shadow-sm transition cursor-pointer shrink-0 ${
                        isPlaying ? "ring-4 ring-indigo-500/35" : ""
                      }`}
                    >
                      {isPlaying ? (
                        <Pause className="w-4 h-4" />
                      ) : (
                        <Play className="w-4 h-4 ml-0.5" />
                      )}
                    </button>

                    <button
                      onClick={() => seekBy(5)}
                      title="৫ সেকেন্ড সামনে"
                      className="p-1.5 rounded-lg text-slate-700 dark:text-slate-200 hover:text-indigo-700 dark:hover:text-indigo-300 hover:bg-white dark:hover:bg-slate-700 transition cursor-pointer"
                    >
                      <RotateCw className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => handleTrackStep(1)}
                      title="পরের অডিও"
                      className="p-1.5 rounded-lg text-slate-700 dark:text-slate-200 hover:text-indigo-700 dark:hover:text-indigo-300 hover:bg-white dark:hover:bg-slate-700 transition cursor-pointer"
                    >
                      <SkipForward className="w-4 h-4" />
                    </button>

                    {isPlaying && <EqualizerBars />}

                    <div className="flex-1 flex items-center gap-2.5">
                      <span className="text-xs font-mono font-semibold text-slate-800 dark:text-slate-100 w-11 text-right">
                        {formatTime(currentTime)}
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={duration || 100}
                        value={currentTime}
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          if (audioRef.current) audioRef.current.currentTime = val;
                          setCurrentTime(val);
                        }}
                        className="flex-1 accent-indigo-600 h-2 bg-slate-300 dark:bg-slate-600 rounded-lg cursor-pointer"
                      />
                      <span className="text-xs font-mono font-semibold text-slate-800 dark:text-slate-100 w-11">
                        {formatTime(duration)}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {[0.75, 1, 1.25].map((rate) => (
                        <button
                          key={rate}
                          onClick={() => {
                            setPlaybackRate(rate);
                            if (audioRef.current) audioRef.current.playbackRate = rate;
                          }}
                          className={`px-2 py-1 rounded-md text-[11px] font-mono transition cursor-pointer ${
                            playbackRate === rate
                              ? "bg-indigo-600 text-white"
                              : "bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                          }`}
                        >
                          {rate}x
                        </button>
                      ))}
                      <button
                        onClick={() => setAutoPlayNext((v) => !v)}
                        className={`px-2 py-1 rounded-md text-[11px] border transition cursor-pointer ${
                          autoPlayNext
                            ? "bg-violet-600 text-white border-violet-600"
                            : "bg-white dark:bg-slate-900 text-slate-500 border-slate-200 dark:border-slate-700"
                        }`}
                      >
                        Auto-next
                      </button>
                    </div>
                  </div>

                  {/* Compact Keyboard Shortcut Legend */}
                  <div className="mt-2.5 pt-2 border-t border-slate-300 dark:border-slate-600 flex items-center flex-wrap gap-x-3.5 gap-y-1 text-[11px] font-medium text-slate-700 dark:text-slate-200">
                    <span className="inline-flex items-center gap-1">
                      <kbd className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 font-mono text-[10px] font-bold text-slate-900 dark:text-slate-100 shadow-2xs">
                        Space
                      </kbd>
                      প্লে/পজ
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <kbd className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 font-mono text-[10px] font-bold text-slate-900 dark:text-slate-100 shadow-2xs">
                        ← / →
                      </kbd>
                      ±৫ সেকেন্ড
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <kbd className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 font-mono text-[10px] font-bold text-slate-900 dark:text-slate-100 shadow-2xs">
                        Shift+← / →
                      </kbd>
                      আগের/পরের লাইন
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <kbd className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 font-mono text-[10px] font-bold text-slate-900 dark:text-slate-100 shadow-2xs">
                        ↑ / ↓
                      </kbd>
                      বা
                      <kbd className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 font-mono text-[10px] font-bold text-slate-900 dark:text-slate-100 shadow-2xs">
                        J / K
                      </kbd>
                      ট্র্যাক বদল
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <kbd className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 font-mono text-[10px] font-bold text-slate-900 dark:text-slate-100 shadow-2xs">
                        1 / 2
                      </kbd>
                      স্ক্রিপ্ট / কুইজ
                    </span>
                  </div>
                </div>
              </section>

              {/* Desktop Tabs + Script View Toggles */}
              <div className="flex items-center justify-between flex-wrap gap-3">
                <div className="hidden lg:inline-flex p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800">
                  <button
                    onClick={() => {
                      setActiveTab("script");
                      setMobileView("script");
                    }}
                    className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
                      activeTab === "script"
                        ? "bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 shadow-2xs"
                        : "text-slate-600 dark:text-slate-400"
                    }`}
                  >
                    <Languages className="w-3.5 h-3.5" />
                    স্ক্রিপ্ট ও বাংলা অর্থ
                  </button>
                  <button
                    onClick={() => {
                      setActiveTab("mcq");
                      setMobileView("mcq");
                    }}
                    className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
                      activeTab === "mcq"
                        ? "bg-white dark:bg-slate-900 text-amber-700 dark:text-amber-300 shadow-2xs"
                        : "text-slate-600 dark:text-slate-400"
                    }`}
                  >
                    <HelpCircle className="w-3.5 h-3.5" />
                    এমসিকিউ কুইজ
                    {currentAnalysis?.mcqs?.length ? (
                      <span className="px-1.5 rounded-full text-[10px] bg-amber-100 dark:bg-amber-900 text-amber-800 dark:text-amber-200">
                        {currentAnalysis.mcqs.length}
                      </span>
                    ) : null}
                  </button>
                </div>

                {activeTab === "script" && (
                  <div className="flex items-center gap-1.5 text-xs">
                    <button
                      onClick={() => setShowHiragana((v) => !v)}
                      className={`px-2.5 py-1 rounded-lg border transition cursor-pointer ${
                        showHiragana
                          ? "bg-indigo-600 text-white border-indigo-600"
                          : "bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700"
                      }`}
                    >
                      হিরাগানা
                    </button>
                    <button
                      onClick={() => setShowKanji((v) => !v)}
                      className={`px-2.5 py-1 rounded-lg border transition cursor-pointer ${
                        showKanji
                          ? "bg-violet-600 text-white border-violet-600"
                          : "bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700"
                      }`}
                    >
                      মূল জাপানি
                    </button>
                    <button
                      onClick={() => setShowBengali((v) => !v)}
                      className={`px-2.5 py-1 rounded-lg border transition cursor-pointer ${
                        showBengali
                          ? "bg-emerald-600 text-white border-emerald-600"
                          : "bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700"
                      }`}
                    >
                      বাংলা অর্থ
                    </button>
                  </div>
                )}
              </div>

              {/* Content */}
              {!currentAnalysis || (currentAnalysis.script.length === 0 && currentAnalysis.mcqs.length === 0) ? (
                <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-8 text-center space-y-2">
                  <Headphones className="w-7 h-7 text-indigo-400 mx-auto" />
                  <h3 className="text-sm font-semibold">
                    এই ট্র্যাকের স্ক্রিপ্ট এখনো যুক্ত করা হচ্ছে
                  </h3>
                  <p className="text-xs text-slate-500 max-w-md mx-auto">
                    আপনি এখনই অডিও প্লে করে শুনতে পারেন; স্ক্রিপ্ট ও MCQ প্রস্তুত হলেই এখানে স্বয়ংক্রিয়ভাবে দেখাবে।
                  </p>
                </div>
              ) : activeTab === "mcq" ? (
                <div className="space-y-4">
                  {currentAnalysis.mcqs.length === 0 ? (
                    <div className="bg-white dark:bg-slate-900 border border-emerald-200/80 dark:border-emerald-900 rounded-2xl p-8 text-center space-y-2">
                      <CheckCircle2 className="w-7 h-7 text-emerald-500 mx-auto" />
                      <h3 className="text-sm font-semibold">এটি একটি প্র্যাকটিস অডিও</h3>
                      <p className="text-xs text-slate-500 max-w-md mx-auto">
                        স্ক্রিপ্ট ট্যাব থেকে ক্যারেক্টারভিত্তিক ডায়ালগ ও বাংলা অর্থ দেখে অনুশীলন করুন।
                      </p>
                    </div>
                  ) : (
                    currentAnalysis.mcqs.map((q, qIdx) => {
                      const chosen = selectedAnswers[q.id];
                      const isAnswered = Boolean(chosen);
                      return (
                        <div
                          key={q.id}
                          className="bg-white dark:bg-slate-900 border-2 border-amber-300 dark:border-amber-700 rounded-2xl p-5 lg:p-6 space-y-4 shadow-xs"
                        >
                          <div className="space-y-1.5">
                            <span className="text-xs font-bold text-amber-900 dark:text-amber-100 bg-amber-100 dark:bg-amber-900 border border-amber-300 dark:border-amber-700 px-2.5 py-0.5 rounded-full">
                              প্রশ্ন {qIdx + 1}
                            </span>
                            <h3 className="text-lg lg:text-xl font-bold pt-1 text-slate-950 dark:text-white">
                              {q.questionHiragana || q.questionJa}
                            </h3>
                            <p className="text-sm lg:text-base font-medium text-slate-700 dark:text-slate-200">
                              {q.questionBn}
                            </p>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            {q.options.map((opt) => {
                              const isSelected = chosen === opt.id;
                              const isCorrect = opt.id === q.correctOptionId;
                              let cardStyle =
                                "border-2 border-slate-300 dark:border-slate-600 hover:border-indigo-500 dark:hover:border-indigo-400 bg-white dark:bg-slate-800 text-slate-950 dark:text-slate-50";
                              if (isAnswered) {
                                if (isCorrect) {
                                  cardStyle =
                                    "border-2 border-emerald-600 dark:border-emerald-400 bg-emerald-50 dark:bg-emerald-950 text-emerald-950 dark:text-emerald-50";
                                } else if (isSelected) {
                                  cardStyle =
                                    "border-2 border-rose-600 dark:border-rose-400 bg-rose-50 dark:bg-rose-950 text-rose-950 dark:text-rose-50";
                                } else {
                                  cardStyle =
                                    "border border-slate-300 dark:border-slate-700 opacity-70 text-slate-700 dark:text-slate-300";
                                }
                              }
                              return (
                                <button
                                  key={opt.id}
                                  disabled={isAnswered}
                                  onClick={() =>
                                    setSelectedAnswers((prev) => ({
                                      ...prev,
                                      [q.id]: opt.id,
                                    }))
                                  }
                                  className={`text-left p-3.5 rounded-xl transition flex items-start justify-between gap-2 cursor-pointer disabled:cursor-default ${cardStyle}`}
                                >
                                  <div>
                                    <div className="text-base font-semibold">
                                      <span className="uppercase font-mono text-sm font-bold mr-2 text-indigo-700 dark:text-indigo-300">
                                        {opt.id}.
                                      </span>
                                      {opt.text}
                                    </div>
                                    {opt.bengali && (
                                      <div className="text-sm font-medium text-slate-700 dark:text-slate-200 mt-1 pl-6">
                                        {opt.bengali}
                                      </div>
                                    )}
                                  </div>
                                  {isAnswered && isCorrect && (
                                    <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                                  )}
                                  {isAnswered && isSelected && !isCorrect && (
                                    <XCircle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                                  )}
                                </button>
                              );
                            })}
                          </div>

                          {isAnswered && (
                            <div className="p-4 rounded-xl bg-indigo-50 dark:bg-indigo-950 border border-indigo-300 dark:border-indigo-700 text-sm font-medium text-slate-900 dark:text-slate-100 leading-relaxed">
                              <strong className="font-bold">ব্যাখ্যা: </strong>
                              {q.explanationBn}
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              ) : (
                <div className="space-y-3">
                  {currentAnalysis.script.map((line, idx) => {
                    const isLineActive = idx === activeLineIdx;

                    return (
                      <div
                        key={idx}
                        ref={(el) => {
                          lineRefs.current[idx] = el;
                        }}
                        onClick={() => {
                          if (!line.startTime) return;
                          if (isLineActive) {
                            togglePlay();
                          } else {
                            playScriptSegment(idx);
                          }
                        }}
                        className={`rounded-2xl p-4 lg:p-5 space-y-2.5 transition-all duration-200 ${
                          line.startTime ? "cursor-pointer" : ""
                        } ${
                          isLineActive
                            ? "border-2 border-indigo-600 dark:border-indigo-400 border-l-[6px] border-l-indigo-600 dark:border-l-indigo-400 bg-indigo-50 dark:bg-indigo-950/90 shadow-lg ring-2 ring-indigo-500/30 dark:ring-indigo-400/30"
                            : "bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:border-indigo-500 dark:hover:border-indigo-400"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span
                              className={`inline-flex items-center px-3 py-0.5 rounded-full text-xs font-bold border ${getSpeakerColor(
                                line.speaker
                              )}`}
                            >
                              {line.speaker}
                            </span>
                            {isLineActive && <EqualizerBars />}
                          </div>
                          <div className="flex items-center gap-2">
                            {line.startTime && (
                              <span
                                className={`inline-flex items-center gap-1.5 text-xs font-mono font-semibold px-2.5 py-0.5 rounded-full transition ${
                                  isLineActive
                                    ? "bg-indigo-600 text-white shadow-xs"
                                    : "text-indigo-900 dark:text-indigo-200 bg-indigo-100 dark:bg-indigo-950 border border-indigo-300 dark:border-indigo-700"
                                }`}
                              >
                                {isLineActive ? (
                                  <>
                                    <Pause className="w-3 h-3 fill-current" />
                                    <span>{line.startTime}</span>
                                  </>
                                ) : (
                                  <>
                                    <Play className="w-3 h-3 fill-current" />
                                    <span>{line.startTime}</span>
                                  </>
                                )}
                              </span>
                            )}
                          </div>
                        </div>

                        {showHiragana && (
                          <p
                            className={`text-lg lg:text-xl font-semibold leading-relaxed ${
                              isLineActive
                                ? "text-indigo-950 dark:text-white font-bold"
                                : "text-slate-950 dark:text-slate-50"
                            }`}
                          >
                            {line.hiragana}
                          </p>
                        )}
                        {showKanji && line.japanese !== line.hiragana && (
                          <p className="text-sm lg:text-base font-medium text-indigo-800 dark:text-indigo-300 leading-relaxed">
                            {line.japanese}
                          </p>
                        )}
                        {showBengali && (
                          <p className="text-base lg:text-[17px] font-medium text-slate-800 dark:text-slate-100 pt-2 border-t border-slate-200 dark:border-slate-700 leading-relaxed">
                            {line.bengali}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </main>
      </div>

      {/* Mobile Native Audio Player Dock + Bottom App Tab Bar */}
      <div className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 shadow-lg">
        {selectedTrack && (
          <div className="px-4 pt-2.5 pb-2 space-y-1.5 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0 flex-1">
                {isPlaying && <EqualizerBars />}
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold truncate text-slate-900 dark:text-white">
                    {currentAnalysis?.titleBn || selectedTrack.title}
                  </div>
                  <div className="text-[10px] text-slate-400 truncate">
                    {selectedTrack.chapter}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  onClick={() => handleTrackStep(-1)}
                  className="p-1.5 text-slate-500 dark:text-slate-300"
                >
                  <SkipBack className="w-4 h-4" />
                </button>
                <button
                  onClick={togglePlay}
                  className={`w-9 h-9 rounded-full bg-indigo-600 text-white flex items-center justify-center shadow-sm ${
                    isPlaying ? "ring-4 ring-indigo-500/25" : ""
                  }`}
                >
                  {isPlaying ? (
                    <Pause className="w-4 h-4" />
                  ) : (
                    <Play className="w-4 h-4 ml-0.5" />
                  )}
                </button>
                <button
                  onClick={() => handleTrackStep(1)}
                  className="p-1.5 text-slate-500 dark:text-slate-300"
                >
                  <SkipForward className="w-4 h-4" />
                </button>
                <button
                  onClick={() => {
                    const nextRate = playbackRate === 1 ? 0.75 : playbackRate === 0.75 ? 1.25 : 1;
                    setPlaybackRate(nextRate);
                    if (audioRef.current) audioRef.current.playbackRate = nextRate;
                  }}
                  className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
                >
                  {playbackRate}x
                </button>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-mono text-slate-400">
                {formatTime(currentTime)}
              </span>
              <input
                type="range"
                min={0}
                max={duration || 100}
                value={currentTime}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (audioRef.current) audioRef.current.currentTime = val;
                  setCurrentTime(val);
                }}
                className="flex-1 accent-indigo-600 h-1 bg-slate-200 dark:bg-slate-700 rounded-lg"
              />
              <span className="text-[10px] font-mono text-slate-400">
                {formatTime(duration)}
              </span>
            </div>
          </div>
        )}

        <nav className="grid grid-cols-3 h-12">
          <button
            onClick={() => setMobileView("playlist")}
            className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
              mobileView === "playlist"
                ? "text-indigo-600 dark:text-indigo-400"
                : "text-slate-500 dark:text-slate-400"
            }`}
          >
            <ListMusic className="w-4 h-4" />
            প্লেলিস্ট
          </button>
          <button
            onClick={() => {
              setMobileView("script");
              setActiveTab("script");
            }}
            className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
              mobileView === "script"
                ? "text-indigo-600 dark:text-indigo-400"
                : "text-slate-500 dark:text-slate-400"
            }`}
          >
            <Languages className="w-4 h-4" />
            স্ক্রিপ্ট
          </button>
          <button
            onClick={() => {
              setMobileView("mcq");
              setActiveTab("mcq");
            }}
            className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
              mobileView === "mcq"
                ? "text-amber-600 dark:text-amber-400"
                : "text-slate-500 dark:text-slate-400"
            }`}
          >
            <HelpCircle className="w-4 h-4" />
            MCQ কুইজ
          </button>
        </nav>
      </div>

      {/* Hidden directory input for client-side local audio folder loading */}
      <input
        ref={folderInputRef}
        type="file"
        multiple
        accept=".mp3,audio/mpeg"
        {...({ webkitdirectory: "", directory: "" } as React.InputHTMLAttributes<HTMLInputElement>)}
        onChange={(e) => {
          handleLocalFolderFiles(e.target.files);
          e.target.value = "";
        }}
        className="hidden"
      />

      {/* Audio Folder Loader Modal with Visual Structure Guide */}
      {audioLoaderOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border-2 border-slate-300 dark:border-slate-700 rounded-2xl max-w-lg w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FolderOpen className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
                <h2 className="text-base font-bold text-slate-950 dark:text-white">
                  লোকাল অডিও ফোল্ডার লোড করুন
                </h2>
              </div>
              <button
                onClick={() => setAudioLoaderOpen(false)}
                className="p-1 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed font-medium">
              সার্ভারে আপলোড না করেই সরাসরি আপনার কম্পিউটারের <code className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono text-indigo-700 dark:text-indigo-300">audio/</code> ফোল্ডার থেকে সব MP3 প্লে করুন। নিচের মতো ফোল্ডার কাঠামো সিলেক্ট করুন:
            </p>

            <div className="rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 p-4 font-mono text-xs text-slate-900 dark:text-slate-100 leading-relaxed overflow-x-auto">
              <pre className="m-0">{`audio/
├── Y/
│   ├── Y_[01-01]_kotoba1.mp3
│   └── ... (Book Y tracks)
└── Z/
    ├── Z_[01-01]_kotoba1.mp3
    └── ... (Book Z tracks)`}</pre>
            </div>

            {matchedLocalCount > 0 && library && (
              <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950 border border-emerald-300 dark:border-emerald-700 text-xs font-bold text-emerald-900 dark:text-emerald-100">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>
                  {matchedLocalCount}/{library.stats.totalTracks} টি অডিও ট্র্যাক সফলভাবে ম্যাচ হয়েছে!
                </span>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setAudioLoaderOpen(false)}
                className="px-3.5 py-2 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-300 dark:border-slate-700 cursor-pointer"
              >
                বন্ধ করুন
              </button>
              <button
                type="button"
                onClick={() => folderInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold bg-indigo-600 hover:bg-indigo-500 text-white shadow-sm cursor-pointer transition"
              >
                <FolderOpen className="w-4 h-4" />
                ফোল্ডার সিলেক্ট করুন (Select Folder)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Settings Modal */}
      {settingsOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-md w-full p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold">IroKiku সেটিংস</h2>
              <button
                onClick={() => setSettingsOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveSettings} className="space-y-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  অডিও ফোল্ডার পাথ (AUDIO_DIR)
                </label>
                <input
                  type="text"
                  value={audioDirInput}
                  onChange={(e) => setAudioDirInput(e.target.value)}
                  placeholder="D:\Irodori\audio"
                  className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:border-indigo-500 font-mono"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSettingsOpen(false)}
                  className="px-3.5 py-2 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  disabled={savingSettings}
                  className="px-4 py-2 rounded-lg text-xs font-medium bg-indigo-600 text-white hover:bg-indigo-500 cursor-pointer disabled:opacity-50"
                >
                  {savingSettings ? "সেভ হচ্ছে..." : "সেভ করুন"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
