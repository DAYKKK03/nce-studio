# NCE Studio V3 — P-Type Learning Stage Navigator & Agent Bidirectional Sync Spec

> **Project Root**: `/Users/douwenkai/Documents/英语/nce-studio`
> **Design North Star**: Strictly preserve the **Editorial Calm** (`#F7F6F2` warm alabaster / `#151413` obsidian dark, `#E04F26` vermilion, `#1D7A4C` sage green) minimalist aesthetic on both `1440×900` Desktop and `390×844` Mobile. Zero clutter, zero horizontal overflow, zero regression on V1/V2/V2.1 features or protected `public/NCE1..4` & `public/words` files.

---

## 1. State Extensions (`src/js/utils/study-state.js` & `src/js/utils/cloud-sync.js`)

Add backward-compatible, Supabase-synced fields to `nce.studio.v1` (merged cleanly in `applyState` / `cloud-sync.js` / JSON backup; **NEVER** include `nce.studio.ai.v1` API key or auth tokens):

1. **`mastery`**: `{ [lessonKey]: { listened?: boolean, challenged?: boolean, spoken?: boolean, updatedAt: number } }`
   - Merge rule: boolean OR per lamp (`a || b`) + max `updatedAt`.
   - Helper `markMastery(lessonKey, lamp)`: lights the specified lamp (`listened` / `challenged` / `spoken`), saves state, and if all 3 lamps are true and lesson isn't yet marked completed, automatically marks the lesson completed and returns `{ allCleared: true }`.
2. **`plan`**: `{ stageTitle, goal, lessonKeys: string[], nextAction, coachNote, source, updatedAt }`
   - Merge rule: last-write-wins by `updatedAt`.
   - When unset, derive a smart built-in default P-type stage plan automatically (no setup required!):
     - Stage 1 `阶段 1 · 开口破冰期`: Book 1 `1:1, 1:3, 1:5, 1:7, 1:9, 1:11` (6 pairs)
     - Stage 2 `阶段 2 · 日常对话期`: Book 1 `1:13 .. 1:47`
     - Stage 3 `阶段 3 · 核心时态期`: Book 1 `1:49 .. 1:95`
     - Stage 4 `阶段 4 · 进阶与故事复述`: Book 1 `1:97 .. 1:143` + Book 2
     - Auto-advances to the first stage that still has uncompleted lessons.
3. **`customNotes`**: `{ [lessonKey]: { markdown: string, source?: string, updatedAt: number } }`
   - Merge rule: per `lessonKey`, keep newer `updatedAt`.

---

## 2. Feature A: P-Type「🧭 当前阶段主线卡」on Home (`src/index.html`, `src/js/home.js`, `src/js/utils/study-plan.js`)

Upgrade the Home hero experience so opening the site immediately answers **"Where am I? What is my ONE next action? How far along am I?"** with zero guilt or streak anxiety:
- **Stage Header**: Shows current stage title (e.g. `阶段 1 · 开口破冰期`), goal subtitle, progress bar (`已通关 X / N 课`), and if an Agent plan/coach note was imported, displays a warm collapsible/concise **`🧭 教练评语`** note.
- **Single Primary Action CTA (Zero Decision Fatigue)**:
  - Computes the single highest-priority next action:
    - If `dueCount >= 4`: CTA points to `saved.html?mode=review` (`👉 先清 N 句到期复习 · 约 5 min`).
    - Otherwise: CTA points directly to the next uncompleted lesson in the active stage (or resumes `lastSession` if in progress) (`👉 下一步：L01 Excuse Me · 约 15 min`).
  - Keep the circular daily progress ring (`今日 X / 25 min`) integrated cleanly inside the hero card.
- **Compact Action Strip** right inside/below the stage card:
  - **`📤 导出学情给 Agent`** (opens Agent Export/Import modal on Export tab)
  - **`📥 导入 Agent 反馈`** (opens Agent Export/Import modal on Import tab)
  - **`✨ 站内 AI 诊断`** (if Gemini/AI key configured, generates & previews a fresh `nce-sync` stage plan + coach note directly in-app; if unconfigured, gently prompts or points to Export for ChatGPT/Gemini!).

---

## 3. Feature B: Per-Lesson「3 盏自动通关灯」(`src/lesson.html`, `src/js/lesson.js`, `src/css/v2.css`)

Right beneath the lesson title in `lesson.html`, render a clean, tactile **3-lamp Mastery Strip** (fits cleanly on 1 row on both desktop and `390px` mobile):
1. **`👂 听读`** (`listened`): automatically turns Botanical Sage Green (`#1D7A4C`) when the user plays the lesson audio to >= 80% duration OR reaches/finishes the last dialogue sentence.
2. **`⌨️ 闯关`** (`challenged`): automatically turns green when the user finishes all sentences in `⌨️ 整句闯关`.
3. **`🗣️ 开口`** (`spoken`): automatically turns green when the user receives >= 1 feedback/reply in `✨ AI 开口` OR completes a voice recording comparison (`🎤 录音对比`).
- Clicking any unlit lamp switches directly to its corresponding tab (`精听点读` / `整句闯关` / `AI 开口`).
- When the 3rd lamp lights up, automatically mark the lesson completed (`✓ 已学完`) and show a warm toast: `"🎉 三灯全亮！本课已达标通关，可以进入下一课了"`.
- Keep the existing manual `✓ 标记学完` button working so the user can always skip overly easy lessons.

---

## 4. Feature C: 全平台 Agent 双向同步协议 (`src/js/utils/agent-bridge.js`, `src/js/ui/agent-modal.js`, `src/js/ui/lesson-notes.js`)

### 4.1 Export (`📤 导出学情给 Agent`)
Accessible from Home Stage Card AND inside `lesson.html` (including inside `📖 讲解` tab when a lesson has no custom notes yet!):
- **Scope**: `当前阶段学情（默认）` / `当前这一课（定制专属讲义）` / `全部薄弱难句`
- **Task Template**:
  1. `🧭 制定下一阶段计划 + 教练诊断`
  2. `📝 生成大白话知识点讲解（写入「讲解」Tab）`
  3. `🎯 针对卡壳难句生成专项变式练习`
- Builds a clean Markdown packet (`buildAgentMarkdown`) containing:
  - Current stage, completed lessons list, 7-day study minutes, mastery lamps summary;
  - Top starred & high-lapse sentences sorted by `lapses` desc;
  - Selected lesson(s) bilingual LRC sentences (fetched cleanly from `public/NCE*/*.lrc`);
  - **Standard `nce-sync` return protocol instructions** at the bottom telling ChatGPT / Gemini / Claude / Orca Agent to append a fenced ```` ```nce-sync\n{...}\n``` ```` JSON block following the exact schema:
    ```json
    {
      "version": 1,
      "coachNote": "string",
      "plan": {
        "stageTitle": "string",
        "goal": "string",
        "lessonKeys": ["1:1", "1:3"],
        "nextAction": "string"
      },
      "notes": {
        "1:1": "## 核心知识点\n..."
      },
      "focusSentences": [
        { "book": 1, "lessonId": 1, "sentenceIndex": 0, "en": "...", "cn": "..." }
      ]
    }
    ```
- Buttons: **`📋 一键复制（发给 ChatGPT / Gemini）`**, **`⬇ 下载 .md`**, **`⬇ 导出 .json`**.
- **CRITICAL SECURITY**: Never include `nce.studio.ai.v1` key or Supabase tokens in any export.

### 4.2 Import (`📥 导入 Agent 反馈`) & Live Write-Back
- Textarea accepting the Agent's **entire raw reply** (auto-extracts ```` ```nce-sync ... ``` ```` or ```` ```json ... ``` ```` or raw JSON object, validates fields safely, ignores unknown keys, sanitizes Markdown via DOMPurify when rendering!).
- Clicking **「解析预览」** (or live parse) shows a clear preview card:
  - `🧭 阶段计划`: new `stageTitle` + lesson count + `coachNote`
  - `📖 专属讲义`: list of lesson keys whose `📖 讲解` tab will be updated
  - `⭐ 重点难句`: count of sentences to enqueue into `今日待复习`
- Clicking **「应用并同步云端」** writes into `study-state.js`, triggers `cloud-sync`, refreshes Home Stage Card & Lesson Notes immediately, and shows a clear confirmation toast!

### 4.3 Live Integration into `📖 讲解` Tab (`src/js/ui/lesson-notes.js`)
- When rendering a lesson's `📖 讲解` tab:
  - If `customNotes[lessonKey]` exists, render it (sanitized with `marked` + `DOMPurify` just like existing notes!) with a crisp header badge **`✨ Agent 专属讲义`** + **`📤 导出本课更新讲义`** / **`📥 导入新讲义`** buttons!
  - If no custom note exists and the repo only has the generic default placeholder, show the clean existing note PLUS a helpful calm card: `"还没有本课专属讲义？点此一键复制本课给 ChatGPT / Gemini，把回复粘贴回来即可写入这里并同步到手机"` with **`📤 复制本课给 Agent`** & **`📥 粘贴回写讲义`** buttons!

---

## 5. Verification & Definition of Done

1. Run ESLint on all modified/new JS files.
2. Verify both `npm run build` and `PUBLIC_PATH=/nce-studio/ npm run build` pass with 0 errors.
3. Add V3 Playwright verification (`scripts/verify-v3.mjs` or extend `verify-v2.mjs`) and run against `/nce-studio/` preview on `1440×900` and `390×844`:
   - Home displays P-type Stage Card with progress + single recommended CTA + Export/Import buttons (zero horizontal overflow, zero console/page/404 errors).
   - Lesson 1 & Lesson 49 display the 3 mastery lamps (`听读 / 闯关 / 开口`); verify lighting all 3 lamps auto-marks lesson completed and advances the Home stage progress!
   - Export packet contains real study state + LRC sentences + `nce-sync` protocol AND explicitly asserts ZERO `nce.studio.ai.v1` key leakage!
   - Import raw multi-paragraph Agent reply containing a ```` ```nce-sync ... ``` ```` block → verify preview → apply → verify Home stage card updates, Lesson `📖 讲解` tab renders the imported Markdown notes cleanly (and sanitizes any `<script>` XSS payload!), focus sentences enqueue into `今日待复习`, and two-client simulated Supabase sync merges `mastery`, `plan`, and `customNotes` cleanly!
   - Capture `output/playwright/v3-*.png` screenshots (Desktop & Mobile).
4. Verify all 7,268 protected files in `public/NCE1..4` & `public/words` remain untouched.
5. Keep `http://127.0.0.1:8080/` running and write concise `docs/V3_REPORT.md`. Do NOT run `git push` — report back immediately so coordinator can inspect and publish before 22:00!
