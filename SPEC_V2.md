# NCE Studio V2 — Product & Engineering Specification

> **Project Root**: `/Users/douwenkai/Documents/英语/nce-studio`
> **Design North Star**: Strictly preserve the V1 **Editorial Calm (暖纸苹果极简 × 声波硬件触感)** visual language (`#F7F6F2` Alabaster Paper, `#FFFFFF` Gallery Surface, `#1C1917` Charcoal Ink, `#E04F26` Studio Vermilion, `#1D7A4C` Botanical Sage, `#151413` Obsidian Night). Every new V2 surface must look native to the existing V1 screens with zero visual clutter and zero horizontal overflow on `390×844` mobile and `1440×900` desktop.

---

## 1. V2 Feature 1: 科学间隔复习队列 (`🔁 今日待复习` · SRS)

### 1.1 Data Model & Backward-Compatible Migration (`src/js/utils/study-state.js` & `cloud-sync.js`)
- Extend `nce.studio.v1` state cleanly (additive fields only; never break existing V1 stored data):
  - `reviewQueue`: map of `{ [sentenceId]: { id, book, lessonId, lessonTitle, sentenceIndex, en, cn, start, end, stage, intervalDays, reps, lapses, nextReviewAt, lastReviewedAt, updatedAt, removedAt? } }`.
- **Automatic Enqueue Rules**:
  1. Starring a sentence into `难句本` automatically ensures it is in `reviewQueue` (if not already present, `stage: 0, intervalDays: 1, nextReviewAt: now` or immediately due for first review so user can test/review it right away!).
  2. In `⌨️ 整句闯关`, if a sentence required a hint (`Tab`) or had mistakes before completion, offer/auto-add it into `reviewQueue` (with a subtle toast `"已加入今日待复习"`).
- **SRS Interval Ladder**:
  - `stage 0 → 1 day`, `stage 1 → 3 days`, `stage 2 → 7 days`, `stage 3 → 15 days`, `stage 4 → 30 days`.
  - Rating actions during review:
    - `😅 模糊（明日再刷）`: `stage = 0`, `intervalDays = 1`, `lapses += 1`, `nextReviewAt = now + 1 day` (also allow re-queuing in current session).
    - `👍 记得`: `stage = Math.min(stage + 1, 4)`, `intervalDays = LADDER[stage]`, `reps += 1`, `nextReviewAt = now + intervalDays`.
    - `⚡ 脱口而出`: `stage = Math.min(stage + 2, 4)`, `intervalDays = LADDER[stage]`, `reps += 1`, `nextReviewAt = now + intervalDays`.
- **Cloud Sync & JSON Merge**:
  - Merge `reviewQueue` entries per `sentenceId` by latest `updatedAt` (including `removedAt` tombstones).

### 1.2 UI Surfaces
- **Home (`src/index.html`)**:
  - Right below the Resume Hero Card, show a sleek, compact **"今日待复习"** card:
    - When `dueCount > 0`: displays `今日待复习 · N 句` with a Vermilion count pill and CTA `立即开刷 →` (links to `saved.html?mode=review`).
    - When `dueCount === 0` and total items > 0: calm Botanical Sage state `✓ 今日复习已清零（共 M 句在库）`.
    - When empty: subtle tip `"在课文点 ⭐ 或闯关卡壳的句子会自动进入记忆曲线复习"`.
- **Saved & Review Page (`src/saved.html`)**:
  - Top segmented tabs: `🔁 今日待复习 (N)` | `⭐ 全部难句 (M)`.
  - Dedicated **Review Deck Mode** (`?mode=review` or clicking `"开始今日复习"`):
    - Card shows Chinese prompt + `🔊 听原音切片` button (plays exact `start → end` from lesson MP3!).
    - User first tries to speak aloud, then clicks **"核对英文"** (reveals English + next review preview) and rates `😅 模糊` / `👍 记得` / `⚡ 脱口而出` — OR clicks **"切换拼句检验"** to drill via typing/word-tiles.
    - Shows completion celebration when all due items are cleared.

---

## 2. V2 Feature 2: 每课 AI 开口造句 & 情景陪练 (`✨ AI 开口`)

### 2.1 UI Integration (`src/lesson.html` + `src/js/ui/ai-coach.js`)
- Add a 5th tab **`✨ AI 开口`** to the lesson mode switcher (on mobile `390px`, ensure the segmented tab bar stays crisp with clean horizontal scroll or compact equal pills and ZERO horizontal overflow of the page).
- Two sub-modes inside `✨ AI 开口`:
  1. **真话造句教练（默认）**：
     - Automatically picks 2–3 core sentences/expressions from the current lesson's LRC lines as **"本课核心句型参考"**.
     - Gives 2 relatable daily/workplace Chinese truth-telling prompts derived from the lesson context (user can also freely type any English sentence they want to practice!).
     - Input box supports **keyboard typing** AND **`🎤 语音直说`** (`SpeechRecognition || webkitSpeechRecognition`, `lang = 'en-US'`, graceful fallback if unsupported).
     - Clicking **"✨ AI 外教点评"** sends a focused prompt to the configured OpenAI-compatible API and renders a clean, calm 3-part card:
       - `✅ 说得好的地方` (encouragement)
       - `🔧 温和微调` (1–2 concise naturalness/grammar fixes in plain Chinese)
       - `✨ 更地道表达` (1 native spoken version + **`🔊 朗读`** via `speechSynthesis` + **`⭐ 收入难句本`** button!)
  2. **情景 3 轮小对话**：
     - Starts a lightweight 3-turn roleplay anchored to the current lesson's topic/dialogue (e.g., Lesson 49 At the butcher's / café / daily life).
     - Displays clean minimalist chat bubbles (no flashy neon gradients); each AI reply shows the English response (`🔊 朗读`), optional collapsible Chinese hint, and a 1-line gentle tip on the user's previous turn.

### 2.2 BYOK AI Provider Settings & Strict Key Isolation (`src/js/utils/ai-client.js`)
- Clean **"AI 外教配置"** modal/drawer accessible from `✨ AI 开口` header:
  - Quick provider presets: `OpenAI` (`https://api.openai.com/v1`, `gpt-4o-mini`), `DeepSeek` (`https://api.deepseek.com/v1`, `deepseek-chat`), `OpenRouter` (`https://openrouter.ai/api/v1`, `openai/gpt-4o-mini`), `自定义 OpenAI 兼容接口`.
  - Fields: `Base URL`, `Model`, `API Key` (password input with show/hide toggle), plus **`测试连接`** button.
- **CRITICAL SECURITY INVARIANT**:
  - Store AI credentials ONLY in a dedicated localStorage key `nce.studio.ai.v1`.
  - **NEVER** include `nce.studio.ai.v1` or any API Key inside `nce.studio.v1`, Supabase `studio_state` sync payload, or JSON export files! Add an automated verification test asserting this invariant.
- **Graceful Unconfigured State**:
  - When no API Key is configured, show a calm inline banner `"填入你自己的 OpenAI / DeepSeek / 中转 API Key 即可启用 AI 实时点评（密钥仅存本机浏览器，不上传云端）"` with a 1-click **"配置 AI Key"** button, while still letting the user view the lesson's key expressions, draft their own sentences, use voice dictation, and click **"复制给 ChatGPT 点评"** as a zero-key fallback!

---

## 3. V2 Feature 3: 通勤磨耳朵电台 (`📻 通勤连播`) + `MediaSession` 锁屏控制

### 3.1 Module (`src/js/ui/commute-radio.js` + `src/js/core/media-session.js`)
- Accessible from Home (`index.html`), Saved (`saved.html`), and Lesson (`lesson.html`) via a clean pill/icon button **`📻 磨耳朵`**.
- Opens a sleek bottom sheet / floating studio deck (doesn't clutter the main reading page when closed):
  - **Playlist Source**:
    1. `当前分册连播` (plays Book lessons continuously from current lesson onward)
    2. `已学课程复听` (loops completed lessons to reinforce listening)
    3. `难句 & 待复习精听` (plays exact audio slices of saved/due sentences back-to-back!)
  - **Playback Controls**:
    - Repeat per sentence (`1 遍 / 2 遍`)
    - Shadowing pause gap toggle (`跟读留白 1.2x`)
    - Speed (`0.75x / 1.0x / 1.25x / 1.5x`)
    - Sleep timer (`关闭 / 15 分钟 / 30 分钟` with countdown)
    - Keeps screen awake via existing `WakeLockManager` when active.
- **`navigator.mediaSession` Integration**:
  - Register `MediaMetadata` (`title`, `artist: "NCE Studio"`, `album: "Book X"`, `artwork` referencing `/studio-192.png` / `/studio-512.png` resolved with Vite `BASE_URL`).
  - Bind `play`, `pause`, `previoustrack`, `nexttrack` handlers for both Lesson playback and Commute Radio so macOS media keys, iPhone lock screen, and AirPods work seamlessly!

---

## 4. V2 Feature 4: 生产部署就绪（GitHub Pages 全量 HTTPS + Vercel 兼容）

- Add **`.github/workflows/deploy-pages.yml`**:
  - Trigger on `push` to `main` and `workflow_dispatch`.
  - Uses Node 20+, `npm ci` (or `npm install`), builds with `PUBLIC_PATH=/nce-studio/ npm run build`.
  - Ensures `public/manifest.webmanifest`, Service Worker (`sw.js`), icon paths, favicon, audio/LRC fetches, and internal navigation links work **100% cleanly under `/nce-studio/` subpath** AND under root `/`!
  - Deploys `dist/` via official `actions/configure-pages@v5`, `actions/upload-pages-artifact@v3`, `actions/deploy-pages@v4`.
- Update `docs/SYNC_SETUP.md` to add a concise **GitHub Pages 一键托管（全量 605 MB 免费 HTTPS）** section alongside Vercel.
- **Do NOT run `git push` or `gh repo create`** — stop after local build + automated verification so the coordinator can inspect and execute the live GitHub deployment.

---

## 5. Strict Verification & Definition of Done

Before sending `worker_done`, verify and report concrete evidence for ALL of the following:
1. All protected media/word files (`public/NCE1..4`, `public/words`) remain 100% untouched (SHA-256 unchanged / `git status` clean on those paths).
2. `npm run build` (root `/`) AND `PUBLIC_PATH=/nce-studio/ npm run build` BOTH succeed with 0 errors.
3. Automated Playwright verification on Desktop (`1440×900`) and Mobile (`390×844`) against preview server (and subpath `/nce-studio/`):
   - Zero console errors, zero uncaught page errors, zero 404 HTTP errors, zero horizontal overflow.
   - **SRS Review**: Star sentence / trigger hint in challenge → verify Home shows `今日待复习` count → open Review Deck → play slice → rate `😅 模糊` & `⚡ 脱口而出` → verify `nextReviewAt` / `stage` updates & merges cleanly in simulated two-client Supabase sync + JSON backup.
   - **AI Coach**: Open `✨ AI 开口` on Lesson 49 → verify unconfigured graceful UI + `"复制给 ChatGPT"` fallback → configure mocked OpenAI-compatible endpoint → run **真话造句点评** (assert structured 3-part feedback + `⭐ 收入难句本`) and **情景对话** → **explicitly assert `nce.studio.ai.v1` API key is NEVER present in `nce.studio.v1`, Supabase sync payload, or JSON export**.
   - **Commute Radio & MediaSession**: Open `📻 磨耳朵`, test playlist switching (`当前分册` / `难句精听`), sleep timer, and verify `navigator.mediaSession.metadata` & handlers register cleanly.
   - Capture fresh Desktop & Mobile screenshots of V2 screens (`今日待复习`, `✨ AI 开口`, `📻 磨耳朵`) under `output/playwright/v2-*.png`.
4. Keep local dev server running on `http://127.0.0.1:8080/` and write a crisp `docs/V2_REPORT.md`.
