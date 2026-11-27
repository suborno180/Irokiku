<div align="center">

# IroKiku (いろきく) — JFT-Basic / Irodori Listening Studio

**A local-first Japanese listening practice studio with synced Japanese, Hiragana, and Bengali transcripts, interactive MCQs, classroom projector contrast, URL state persistence, and full keyboard navigation.**

[![Next.js](https://img.shields.io/badge/Next.js-16-black?style=for-the-badge&logo=next.js)](https://nextjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![Book Y](https://img.shields.io/badge/Book_Y-326_Tracks-4F46E5?style=for-the-badge)](#library-coverage)
[![Book Z](https://img.shields.io/badge/Book_Z-338_Tracks-059669?style=for-the-badge)](#library-coverage)
[![Total Tracks](https://img.shields.io/badge/Total-664_Tracks-F59E0B?style=for-the-badge)](#library-coverage)
[![License](https://img.shields.io/badge/License-MIT-slate?style=for-the-badge)](#license)

</div>

---

## Overview

**IroKiku (いろきく)** is a local-first web application built for students and teachers studying the Japan Foundation's **Irodori (いろどり)** curriculum (Elementary 1 & 2 / JFT-Basic preparation).

It pairs your local `.mp3` audio files with structured JSON transcripts and listening quizzes (`database/tracks/`), delivering:

- **Time-Synced Multi-Script Playback:** Live highlighting and auto-scrolling of each dialogue line with independent toggles for **Hiragana (হিরাগানা)**, **Original Japanese / Kanji (মূল জাপানি)**, and **Bengali Translation (বাংলা অর্থ)**.
- **Click-to-Play Segments:** Click any script card to play just that speaker's segment from its exact `startTime` timestamp.
- **Interactive Listening Quizzes (MCQs):** `_kiku` question tracks include comprehension questions with instant answer feedback, Bengali translations, and detailed explanations.
- **Classroom & Projector-Ready Contrast:** High-contrast Light and Dark themes (`globals.css` + `IroKikuApp.tsx`) designed for distance readability on classroom projectors.
- **URL-Synced State & Reload Persistence:** Active book (`?book=`), chapter (`?ch=`), track (`?track=`), and tab (`?tab=`) stay synchronized with the browser URL so refreshing (`F5`) or sharing a local link restores the exact session.
- **Full Keyboard Navigation:** Control playback, seek, step through script lines, switch tracks, and toggle tabs without touching the mouse.

---

## Architecture & Workflow

```mermaid
flowchart LR
    subgraph LocalData["Local Assets & Database"]
        A1["audio/Y/ & audio/Z/ (.mp3 files)"]
        A2["database/tracks/ (664 JSON transcripts & MCQs)"]
    end

    subgraph NextServer["Next.js 16 App Router (localhost:3100)"]
        API1["/api/library (Scan chapters & metadata)"]
        API2["/api/audio/[...slug] (Stream .mp3)"]
        API3["/api/labels & /api/settings (Progress & config)"]
        SSR["page.tsx (SSR searchParams + Suspense)"]
    end

    subgraph ClientUI["IroKikuApp Interactive Studio"]
        PL["Chapter Playlist & Filters"]
        PLR["Audio Player + Keyboard Shortcuts"]
        SCR["Synced Script (JA / Hiragana / BN)"]
        MCQ["Interactive MCQ Quiz"]
        URL["URL Query Sync (?book, ?ch, ?track, ?tab)"]
    end

    A1 --> API1
    A1 --> API2
    A2 --> API1
    A2 --> API3
    SSR --> ClientUI
    API1 --> PL
    API2 --> PLR
    PL --> PLR
    PLR --> SCR
    PLR --> MCQ
    ClientUI <--> URL
```

---

## Feature Highlights

- **Chapter-Based Playlist & Smart Filtering:** Filter by **Book Y** (326 tracks) or **Book Z** (338 tracks), track type (**Question / প্রশ্নভিত্তিক**, **Practice / প্র্যাকটিস**, **Flagged**, **Completed**), category labels, or instant keyword search.
- **Progress Tracking:** Tracks per-file listening progress (`localStorage`) with YouTube-style progress bars, plus persistent completion and flag markers saved via `/api/labels`.
- **Sticky Mini-Player & Mobile Dock:** Desktop scroll reveals a compact floating mini-player; mobile viewports provide a native-style bottom dock with Playlist, Script, and MCQ tabs.
- **One-Click Windows Launchers:** Includes `Start-IroKiku.bat` and `Stop-IroKiku.bat` for effortless local startup and shutdown.

---

## Keyboard Shortcuts

All shortcuts work globally whenever focus is not inside a text input, textarea, select, or the Settings modal:

| Key | Action |
| :--- | :--- |
| `Space` | Play / Pause audio |
| `ArrowLeft` / `ArrowRight` | Seek backward / forward by **5 seconds** |
| `Shift + ArrowLeft` / `Shift + ArrowRight` | Jump to **Previous / Next** script line and play segment |
| `ArrowUp` / `K` / `P` | **Previous** audio track in the current filtered playlist |
| `ArrowDown` / `J` / `N` | **Next** audio track in the current filtered playlist |
| `1` | Switch to **Script & Bengali Meaning** tab |
| `2` | Switch to **MCQ Quiz** tab |
| `3` | Switch to **Playlist** view (mobile layout) |

---

## Project Structure

```text
Irodori/
├── .gitignore                  # Ignores *.mp3, *.zip, node_modules/, .next/, *.log
├── README.md                   # Project documentation
├── Start-IroKiku.bat           # Windows one-click launcher (port 3100)
├── Stop-IroKiku.bat            # Windows server stop script
├── audio/
│   ├── Y/                      # Place Book Y .mp3 files here (.gitkeep tracked)
│   └── Z/                      # Place Book Z .mp3 files here (.gitkeep tracked)
└── irokiku/                    # Next.js 16 application
    ├── database/
    │   ├── tracks/
    │   │   ├── Y/              # 326 analyzed track JSONs (Ch 01–18)
    │   │   └── Z/              # 338 analyzed track JSONs (Ch 01–18)
    │   ├── durations.json      # Precomputed track durations
    │   └── titles.json         # Track title mappings
    ├── public/                 # Static assets
    ├── src/
    │   ├── app/
    │   │   ├── api/
    │   │   │   ├── analyze/    # Audio analysis endpoint
    │   │   │   ├── audio/      # Safe .mp3 streaming endpoint
    │   │   │   ├── labels/     # Flag, completion & label updates
    │   │   │   ├── library/    # Library & chapter scanner
    │   │   │   └── settings/   # Audio directory configuration
    │   │   ├── globals.css     # Tailwind v4 & high-contrast projector tokens
    │   │   ├── layout.tsx      # Root layout & ThemeProvider
    │   │   └── page.tsx        # SSR searchParams loader with Suspense
    │   ├── components/
    │   │   ├── IroKikuApp.tsx  # Main player, playlist, script & MCQ UI
    │   │   └── ThemeProvider.tsx
    │   └── lib/                # Audio store & TypeScript definitions
    ├── package.json
    └── tsconfig.json
```

---

## Setup & Usage

### Prerequisites

- **Node.js** `18+` (recommended `20+`) and `npm`
- **Irodori Audio Files (`.mp3`)** — Audio files are excluded from Git via `.gitignore` to respect copyright and keep the repository lightweight.

### 1. Clone the Repository

```bash
git clone <your-repo-url> Irodori
cd Irodori
```

### 2. Add Your Audio Files

Place your Irodori `.mp3` files into the corresponding folders:

- **Book Y** `.mp3` files → `audio/Y/` (e.g., `Y_[01-01]_kotoba.mp3`)
- **Book Z** `.mp3` files → `audio/Z/` (e.g., `Z_[01-01]_kotoba.mp3`)

> **Tip:** If your `.mp3` files live in another folder on disk, you can also configure `AUDIO_DIR` directly inside the app's **Settings (সেটিংস)** modal.

### 3. Install Dependencies & Run

```bash
cd irokiku
npm install
npm run dev
```

Open **[http://localhost:3100](http://localhost:3100)** in your browser.

#### Windows Quick Start

After running `npm install` once inside `irokiku/`, you can start and stop the studio anytime from the root folder:

- Double-click **`Start-IroKiku.bat`** to start the server on port `3100`.
- Double-click **`Stop-IroKiku.bat`** to stop the background server.

### 4. Production Build

```bash
cd irokiku
npm run build
npm run start
```

---

## License

This project's source code is provided under the **MIT License**. Irodori audio materials remain the property of The Japan Foundation; audio `.mp3` files are not distributed in this repository.

---

<div align="center">

Built with ❤️ by **Mohammad Abul Maruf Suborno (মোহাম্মদ আবুল মারুফ সুবর্ণ)**

</div>
