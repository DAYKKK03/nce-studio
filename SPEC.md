# NCE Studio — MVP Product & Engineering Specification

> **Base Repository**: `/Users/douwenkai/Documents/英语/nce-studio` (cloned from `wxaiway/nce-web`, MIT, Vite 5 + modular vanilla ES Modules + full NCE 1–4 audio/LRC/notes/vocabulary in `public/`).
> **Visual North Star**: Inspect BOTH reference images before writing CSS/HTML:
> - Desktop concept: `docs/ui-mockups/desktop-reading-studio.jpg`
> - Mobile 3-screen concept: `docs/ui-mockups/mobile-ui-triptych.jpg`

---

## 1. Visual Design System ("Editorial Calm · 暖纸苹果极简 × 声波硬件触感")

Target quality: **Apple Design Award / Readwise Reader / Craft / Teenage Engineering**. Zero cartoonish gradients, zero generic SaaS blue, generous whitespace, hairline borders, tactile audio hardware precision.

### 1.1 Color Tokens (Light Mode Default + Smooth Obsidian Dark Mode Toggle)
Define semantic CSS variables in `src/css/base.css` (support `[data-theme="light"]` default and `[data-theme="dark"]` persisted in `localStorage`):

| Token | Light Mode (Default) | Dark Mode | Usage |
| :--- | :--- | :--- | :--- |
| `--bg` | `#F7F6F2` (Alabaster Paper) | `#151413` (Obsidian Night) | Page canvas |
| `--sidebar-bg` | `#F0EEE8` (Warm Stone) | `#1C1B19` | Desktop left rail / secondary panels |
| `--surface` / `--card` | `#FFFFFF` (Gallery White) | `#22201E` | Elevated active cards, modals, tiles |
| `--surface-hover` | `#FCFBF8` | `#282623` | Hover state for subtle rows |
| `--text` | `#1C1917` (Warm Charcoal) | `#F4F2EE` | Primary headings & English text |
| `--text-secondary` | `#57534E` | `#A8A29E` | Secondary UI labels |
| `--muted` | `#78716C` (Muted Stone) | `#78716C` | Chinese translations, timestamps, hints |
| `--border` | `rgba(28, 25, 23, 0.08)` | `rgba(255, 255, 255, 0.08)` | Hairline borders |
| `--accent` | `#E04F26` (Studio Vermilion) | `#F0643B` | Active bar, Play/Mic CTA, A-B waveform highlight, typing cursor |
| `--accent-soft` | `rgba(224, 79, 38, 0.10)` | `rgba(240, 100, 59, 0.15)` | Active pills, subtle focus wash |
| `--success` | `#1D7A4C` (Botanical Sage) | `#34B374` | Completed lessons, correct words, Cloud Synced dot |
| `--success-soft` | `#E9F5EE` | `rgba(52, 179, 116, 0.15)` | Sync badge & correct word chips |
| `--dock-bg` | `rgba(255, 255, 255, 0.88)` | `rgba(34, 32, 30, 0.90)` | Frosted-glass bottom audio dock (`backdrop-filter: blur(14px)`) |

### 1.2 Typography
- **English Lesson Titles**: `'Newsreader', Georgia, 'Times New Roman', serif` (load Google Fonts `Newsreader` + `Inter` + `JetBrains Mono` with graceful system fallbacks so offline still looks refined).
- **English Sentences & UI**: `'Inter', -apple-system, BlinkMacSystemFont, 'SF Pro Text', 'PingFang SC', sans-serif`. Generous sentence size (`17–18px` desktop, `15.5–16px` mobile) and `line-height: 1.6`.
- **Chinese Subtitles**: `13.5–14px`, `--muted` color, visually subordinate to English.
- **Timestamps / Lesson Numbers / Keyboard Hints**: `'JetBrains Mono', ui-monospace, SFMono-Regular, monospace`.

---

## 2. Information Architecture & Responsive Layouts

### 2.1 Home / Study Hub (`src/index.html` + `src/book.html`)
Match the right screen of `docs/ui-mockups/mobile-ui-triptych.jpg` on mobile and scale gracefully to a clean editorial grid on desktop:
- **Header**: Brand mark `NCE Studio` + live Sync Status pill (`☁️ 本地已存` / `☁️ 云同步 · 已同步` clickable to open Sync Modal) + Theme Toggle (`☀️/🌙`).
- **Hero Resume Card ("无缝续学卡")**:
  - Circular progress ring showing today's study minutes (`今日 X / 25 min`).
  - Dynamic resume subtitle showing last lesson, sentence index, device label & relative time (e.g., `2 分钟前在 Mac 学到第 4 句`, or first-time starter prompt recommending NCE1 L01 or L49).
  - Prominent full-width/inline Studio Vermilion CTA button: `继续 · L49 At the butcher's` (deep-links directly to that lesson & sentence!).
- **Book Selector**: Segmented pill bar (`Book 1` / `Book 2` / `Book 3` / `Book 4`) with lesson cards displaying completion checkmarks (`✓ 已学完` in Botanical Sage), active vermilion border for current lesson, and duration/progress indicators.
- **Bottom Mobile Tab Bar (`< 768px`, fixed with safe-area padding)** & **Desktop Top Nav**:
  - 3 core tabs: **`学习`** (Home / Lessons) · **`难句本`** (Saved difficult sentences across all lessons, playable & drillable) · **`词卡`** (Links into existing vocabulary flashcards / online dictation modules, also restyled cleanly with the new theme variables).

### 2.2 Lesson Workspace (`src/lesson.html` — Core Hero Page)
Match `docs/ui-mockups/desktop-reading-studio.jpg` on Desktop (`>= 1024px`) and the Left/Center screens of `docs/ui-mockups/mobile-ui-triptych.jpg` on Mobile (`< 768px`):

- **Desktop Left Collapsible Rail (`250px`, `--sidebar-bg`)**:
  - Brand mark + green Sync status indicator.
  - Book `1–4` segmented switcher + scrollable lesson list for the current book with green checkmarks on completed lessons and active vermilion indicator on the current lesson.
  - Footer showing `今日 X / 25 min` and quick link to `难句本` / `同步设置`.
- **Top Minimal Bar**:
  - Centered Apple-style segmented mode switcher:
    1. `🎧 精听点读` (Listening & Shadowing — default)
    2. `⌨️ 整句闯关` (Sentence Output Challenge — NEW!)
    3. `📖 讲解` (Existing Markdown lesson notes)
    4. `🃏 单词` (Existing lesson vocabulary + quick jump to flashcards/dictation)
  - Right controls: 3-state language switcher (`纯英` | `双语` | `纯中`) + **`👁 盲听遮罩`** button (blurs English & Chinese text until hover/tap so user can train blind listening first!).
- **Editorial Dialogue Stream (`🎧 精听点读`)**:
  - Clean `BOOK X · LESSON XX` kicker + serif English title + Chinese subtitle + `✓ 标记学完` button.
  - Vertical subtle timeline dots for inactive sentences; **active playing sentence elevates into a crisp white card with a 3px left Studio Vermilion bar**, mini animated waveform icon, and subtle quick-action icons: `🔁 单句循环`, `⭐ 收藏难句` (toggles in `难句本`), `🎤 跟读`.
- **Bottom Floating Frosted-Glass Tactile Audio Dock** (replaces ugly raw browser `<audio controls>` visually while keeping `<audio id="player">` underneath for full iOS Safari compatibility & Wake Lock):
  - Visual interactive **waveform progress scrubber** (deterministic/stylized waveform bars synced to audio playback progress, clickable/draggable to seek) with highlighted vermilion **A—B loop range overlay** when A-B mode is active!
  - Controls: Speed pill (`0.75x / 1.0x / 1.25x / 1.5x`), Prev Sentence, bold circular Vermilion **Play/Pause**, Next Sentence, **`跟读 1.2x`** toggle (automatically pauses `1.2 × sentenceDuration` after each sentence for shadowing!), **`A-B 复读`** toggle (click once to set point A / current sentence start, click again to set point B / current sentence end, click third time to clear; also supports 1-click single-sentence loop), and **`🎤 录音对比`** button!

---

## 3. MVP New Functional Modules (Details & Acceptance Criteria)

### 3.1 `🎤 录音对比` (Mic Record & Compare) — `src/js/core/voice-recorder.js`
- Uses browser `navigator.mediaDevices.getUserMedia({ audio: true })` + `MediaRecorder` (handles iOS Safari `audio/mp4` vs Chrome `audio/webm` MIME type fallback gracefully).
- Clicking `🎤 录音对比` records the user's voice for the active sentence (shows live red recording dot + elapsed seconds); clicking again stops and opens a sleek inline mini-bar above the dock with:
  - `▶ 听我的录音` (plays user's recording)
  - `🔊 听原音对比` (replays current native sentence)
  - `↺ 重录` / `✕ 关闭`
- If mic permission is denied or unavailable (e.g., insecure HTTP on LAN), shows a friendly non-crashing toast explaining how to enable mic / HTTPS.

### 3.2 `⌨️ 整句闯关` (Earthworm-Inspired Sentence Output Challenge) — `src/js/ui/sentence-challenge.js`
Directly reuses the current lesson's already-parsed LRC bilingual sentences (`{ en, cn, start, end }`) — zero duplicate content authoring!
- Shows thin vermilion top progress strip (`SENTENCE X / N` + percentage) + `⭐ 加入难句本` toggle.
- **Chinese meaning prompt** prominently displayed + tactile `🔊 再听原音 (Space)` button that plays **only that sentence slice** (`start` → `end`) from the lesson's native MP3!
- **Adaptive Dual Input Mode** (auto-selects Typing on Desktop `>= 768px` and Word-Tiles on Mobile `< 768px`, with a subtle manual toggle `切换打字 / 拼词块` so users can choose either anytime):
  1. **Desktop Word-by-Word Typing Mode**:
     - Splits the English sentence into clean word slots (punctuation auto-handled / lenient matching: case-insensitive, smart handling of contractions like `doesn't` / `lamb's`).
     - Typed correct words turn Botanical Sage Green (`--success`); active word shows Vermilion underline; wrong key gently shakes without blocking.
     - Keyboard shortcuts: `Space` (replay sentence audio when not inside word or dedicated hotkey `Ctrl+Space`/`Alt+Space` + button), `Tab` (reveal next character/word hint), `Enter` (submit / advance to next sentence).
  2. **Mobile Word-Tile Tap-to-Build Mode (`通勤拼句`)**:
     - Renders a dashed sentence tray + shuffled rounded white word chips (sentence words + 2–3 subtle distractors from the same lesson) positioned in the lower thumb zone.
     - Tapping a chip snaps it into the tray (turning sage green when verified); tapping a placed chip returns it to the bank.
     - **Voice-to-Text (`🎤 语音直说`)**: Prominent circular Vermilion mic button in the bottom dock using `SpeechRecognition || webkitSpeechRecognition` (`lang = 'en-US'`) so the user can speak the full sentence aloud and see live word-level match highlighting! (Gracefully shows friendly hint if a browser lacks SpeechRecognition).
- Completing all sentences shows a crisp completion summary card and records progress + study time.

### 3.3 `⭐ 难句本` (Difficult Sentences Book) — `src/saved.html` (or integrated view/page)
- Accessible from Desktop sidebar & Mobile bottom tab bar (`难句本`).
- Lists every starred sentence across all 4 books (showing Book/Lesson badge, English, Chinese, timestamp).
- Supports **1-click replay** of that exact sentence slice from its original MP3, **blind/bilingual toggle**, **"练习这些难句" (launch Sentence Challenge on starred sentences)**, and remove star.
- Synced via Cloud Sync.

### 3.4 Mac ↔ Mobile Cloud Sync (`src/js/utils/cloud-sync.js` + `supabase/schema.sql`)
- **Offline-First Guarantee**: Everything always writes immediately to `localStorage` so the app works 100% smoothly with zero setup and even offline.
- **Supabase Sync Adapter**:
  - Uses lightweight `@supabase/supabase-js` (or clean REST/fetch if keeping bundle minimal — `@supabase/supabase-js` is standard and reliable in Vite).
  - Supports config via `.env` (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`) **AND** runtime configuration inside a sleek **"云同步设置" Modal** (URL + Anon Key + Email/Password or Magic Link sign-in), so the user can connect their free Supabase project anytime without rebuilding!
  - Also includes **1-click JSON Export / Import** in the Sync Modal as an instant zero-account backup/transfer fallback.
  - **Synced State Schema** (last-write-wins merge by `updated_at`, plus union merge for completed lessons & starred sentences):
    - `last_session`: `{ book, lessonId, lessonTitle, sentenceIndex, deviceLabel, updatedAt }`
    - `completed_lessons`: map of `{ [lessonKey]: { completedAt } }`
    - `saved_sentences`: list of `{ id, book, lessonId, sentenceIndex, en, cn, start, end, createdAt }`
    - `daily_study_logs`: `{ [YYYY-MM-DD]: secondsStudied }` (auto-accumulates active study seconds while listening/practicing, feeding the `今日 X / 25 min` ring!)
    - `preferences`: `{ theme, languageMode, speed, playMode }`
  - Include ready-to-run **`supabase/schema.sql`** with table definitions + Row Level Security (`auth.uid() = user_id`) + clear 3-step setup instructions in `docs/SYNC_SETUP.md`.

### 3.5 PWA & Deployment Polish
- Add `public/manifest.webmanifest` (`name: "NCE Studio"`, `short_name: "NCE Studio"`, `display: "standalone"`, `theme_color: "#F7F6F2"`, `background_color: "#F7F6F2"`, clean SVG/PNG icons) and link it + Apple mobile web app meta tags (`apple-mobile-web-app-capable`, `apple-mobile-web-app-status-bar-style`, `viewport-fit=cover`) in all HTML pages.
- Update `vite.config.js`:
  - Default `base` to `process.env.PUBLIC_PATH || '/'` (so local dev `http://localhost:8080/` and Vercel root deployment work cleanly out of the box; still supports `PUBLIC_PATH=/nce/`).
  - Fix the custom `markdown-loader` middleware to strip the configured `publicPath` dynamically instead of hardcoding `/nce/`.
  - Add `saved.html` (if created as a dedicated page) to `rollupOptions.input`.
  - Support optional `VITE_MEDIA_BASE_URL` helper for audio/LRC URL resolution (defaults to relative local `public/` files when unset) so deploying to Vercel with external Cloudflare R2 media later is a 1-line env var change.
- Preserve existing `vocabulary.html`, `flashcard.html`, `browse.html`, `dictation-*.html` working cleanly and inheriting the new Editorial Calm visual tokens so there is zero visual jarring when switching to `词卡` / `听写`!

---

## 4. Verification Checklist (Definition of Done)

Codex must verify all of the following before reporting completion:
1. `npm install` & `npm run build` succeed cleanly with zero errors.
2. Start dev/preview server and verify in a real/headless browser (zero uncaught console errors or broken asset 404s):
   - **Desktop (`1440×900`)**:
     - Home page renders `NCE Studio`, Hero Resume Card (`今日 X/25 min`), Book 1–4 switcher, lesson list, and theme toggle.
     - Book 1 Lesson 49 (`At the butcher's`) renders left lesson rail, editorial serif title, active sentence white card with vermilion left bar, language switcher (`纯英/双语/纯中`), `👁 盲听遮罩`, and floating frosted-glass Audio Dock (`1.0x`, Play/Pause, `跟读 1.2x`, `A-B 复读`, `🎤 录音对比`).
     - `⌨️ 整句闯关` desktop typing mode renders Chinese prompt, plays sentence audio slice, validates words in green/vermilion, and advances cleanly.
     - `⭐ 难句本` saves/displays starred sentences and plays their audio slice.
     - Sync Modal opens cleanly, shows local sync status, Supabase config inputs, and JSON export/import.
   - **Mobile (`390×844`)**:
     - No horizontal overflow anywhere.
     - Home page matches the mobile hub (Resume Card + Book tabs + bottom 3-tab bar `学习 / 难句本 / 词卡`).
     - Lesson page hides left rail cleanly, shows thumb-friendly floating Audio Dock.
     - `⌨️ 整句闯关` automatically displays **Mobile Word-Tile Tap-to-Build** (`通勤拼句`) + `🎤 语音直说` button; tapping chips snaps them into the tray and verifies completion.
3. Take screenshots of Desktop & Mobile views (or inspect via browser) to ensure visual fidelity matches `docs/ui-mockups/desktop-reading-studio.jpg` and `docs/ui-mockups/mobile-ui-triptych.jpg`, and report concrete evidence + commands run.
