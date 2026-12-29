# NCE Studio V4 — Guided 4-Step Focus Classroom & Curated Guides Spec

> **Project Root**: `/Users/douwenkai/Documents/英语/nce-studio`
> **Goal**: Solve the real user pain point discovered during live study — *"Entering a lesson only shows raw dialogue with no clear focus, and drilling every trivial filler sentence feels inefficient."* Transform each lesson from a passive toolbox into a **crystal-clear 4-Step Focus Classroom** powered by a pre-curated 72-unit Book 1 guide (`public/guides/nce1.json`) + smart fallback for Books 2–4.
>
> **Strict Invariants**:
> - Keep the **Editorial Calm** (`#F7F6F2` warm alabaster / `#151413` obsidian dark, `#E04F26` vermilion, `#1D7A4C` sage green) design language spotless on both `1440×900` Desktop and `390×844` Mobile (zero clutter, zero horizontal overflow).
> - Preserve ALL V1/V2/V2.1/V3 features (3-lamp mastery, Home stage roadmap, SRS review queue, native WAV AI coach, AI voice-judged challenge, commute radio, cloud sync, Agent bidirectional sync, vocabulary/dictation pages).
> - Never modify protected files in `public/NCE1..4` or `public/words`. Never leak `nce.studio.ai.v1` API key.

---

## 1. Curated Lesson Guide Data Layer (`src/js/data/lesson-guides.js` + `public/guides/nce1.json`)

`public/guides/nce1.json` (already pre-generated & validated for ALL 72 Book 1 lessons `1:1` .. `1:143`) follows this exact schema:
```json
{
  "1:3": {
    "goal": "学会礼貌取物、拿错东西致歉，以及用 This isn't / No, it isn't 否认。",
    "points": [
      { "title": "...", "explain": "...", "example": "..." }
    ],
    "keyWords": ["umbrella", "coat", "ticket", "sorry", "suit"],
    "keySentenceIndexes": [0, 4, 8],
    "pitfall": "...",
    "speakingPrompt": "..."
  }
}
```

Create `src/js/data/lesson-guides.js`:
1. **`loadLessonGuide(lesson, sentences, lessonWords)`**:
   - Priority 1 (Personal Agent Override): if `state.customNotes[key]` exists, surface it cleanly alongside/inside the guide (and keep `📖 讲解` showing it).
   - Priority 2 (Curated Static JSON): for Book 1, fetch `${import.meta.env.BASE_URL}guides/nce1.json` (cached in memory once per session, also added to Service Worker `SHELL` or cached on fetch for offline PWA!).
   - Priority 3 (Smart Deterministic Fallback for Books 2–4 or missing keys): automatically pick 3–6 non-trivial words from `lessonWords` (filtering out trivial stopwords like `a/an/the/is/am/are/my/your/yes/no/it/this/that/i/you/he/she/in/on/to/of/and/sir/please`) and pick 2–3 longest/question/clause-bearing `keySentenceIndexes` from `sentences`, plus a clean goal derived from `lesson.title`. Also offer a 1-click **"✨ 用 AI 提炼本课重点"** button when no static guide exists (saving into `state.aiGuides[key]` or `state.customNotes[key]`, synced via Supabase!).
2. Resolves each `keyWord` against `lessonWords` (and existing word audio index so every key word has `{ word, phonetic, pos, meaning, audioUrl }` and is **1-click playable**!).

---

## 2. Step 1 & Step 2: Lesson Focus Guide Card + Highlighted Dialogue (`src/lesson.html`, `src/js/lesson.js`, `src/css/v2.css`)

### 2.1 Guided 4-Step Visual Cue (Clear Orientation!)
Make the lesson tabs read like a crystal-clear **4-step guided flow** (while keeping `讲解` & `单词` accessible without clutter):
- Primary 4-step segmented tabs in order:
  1. **`① 重点与精听`** (default — opens with the sleek collapsible **📌 本课重点导览卡** right above the highlighted dialogue!)
  2. **`② 重点闯关`** (upgraded from tedious full-dialogue drill → **Focus Challenge: Key Words + 2–3 Core Sentences**, with a subtle toggle to switch to full dialogue if desired!)
  3. **`③ AI 开口`** (native WAV voice coach pre-loaded with this lesson's curated `speakingPrompt`!)
  4. **`更多：讲解 / 单词`** (or keep clean compact 5-pill switcher `① 精听` / `② 闯关` / `③ 开口` / `讲解` / `单词` so existing tabs & deep links never break, with subtle step numbers `① ② ③` matching the 3 mastery lamps `👂 听读 · 🎯 重点闯关 · 🗣️ 开口`!).
  - **Best zero-breaking choice**: Keep the 5 tabs cleanly labeled **`① 精听` | `② 重点闯关` | `③ AI 开口` | `讲解` | `单词`** (or `精听点读 / 重点闯关 / AI 开口 / 讲解 / 单词` with clear visual priority on the 3 core steps) so all existing bookmarks & tests remain rock-solid while the learner immediately sees the 1→2→3 study path!

### 2.2 `📌 本课重点导览卡` (Right Above the Dialogue in Tab ①)
A calm, scannable, collapsible Editorial Calm card (`open` by default when entering an uncompleted lesson; remembers collapse state or cleanly toggles with 1 tap):
- **Header**: `📌 本课拿走这 3 样就够了` + concise `goal` sentence + subtle `收起 / 展开` toggle.
- **Section A · 核心句型（2~3 条）**: Compact clean list showing `title` (bold), 1-line `explain`, and a crisp italic/monospaced `example` with a tiny `🔊` TTS listen button!
- **Section B · 必认必读重点词（3~6 个）**: Horizontal wrap of tactile word chips showing `word` + `/phonetic/` + `中文释义` + `🔊` — **clicking any word chip immediately plays its authentic native pronunciation MP3** (via existing local word audio index, falling back to `speechSynthesis`)!
- **Section C · 💡 避坑提醒**: 1 compact line showing `pitfall`.
- **Action CTA at bottom of card**: Clean secondary link `看懂了，去听正文 ↓` (smooth scrolls to dialogue) + `直接去重点闯关 →`.

### 2.3 Highlighted Core Sentences & Clickable Key Words in Dialogue
- Sentences whose `sentenceIndex` is in `guide.keySentenceIndexes` get a subtle, tasteful **「★ 核心句」** micro-badge and soft warm accent tint border so the learner immediately sees **which 2–3 lines actually matter most** while listening!
- Words in the dialogue matching `guide.keyWords` are subtly underlined (dotted warm accent underline) — clicking/tapping a highlighted word plays its pronunciation and shows a tiny inline tooltip/toast with phonetic + Chinese meaning (without interrupting sentence selection awkwardly, e.g., dedicated small chip or clean word popover!).

---

## 3. Step 3: Upgraded「🎯 重点闯关」(`src/js/ui/focus-challenge.js` + `src/js/ui/sentence-challenge.js`)

**This is the centerpiece efficiency upgrade!** When opening `重点闯关`, default to **「🎯 本课重点闯关（高效版）」** (with a subtle top-right toggle **`切回全篇逐句 (N 句)`** so the full-dialogue mode is still 1 click away!).

### 3.1 Two-Phase High-Density Focus Flow (Total ~5–8 crisp cards, ~3–5 minutes!)
1. **Phase 1 · 🔊 重点词认读关（3~6 个必认重点词）**：
   - For each curated key word (`{ word, phonetic, pos, meaning, audioUrl }`):
     - Plays/offers **`🔊 听单词发音`** + displays Chinese meaning (`雨伞 · n.`) & phonetic hint on toggle.
     - **Two effortless ways to pass each word** (user picks whichever feels right in the moment):
       1. **快认模式（1 秒点选）**: 4 clean shuffled English word cards (1 correct + 3 distractors from Book 1 words) — tap the right word → instant green checkmark + plays pronunciation → advances!
       2. **会读模式（AI 听音读词）**: Prominent **`🎤 读出来判过`** button (reuses our `captureAudio` + `judgeSentence` / native WAV audio judging when AI key configured, or browser SpeechRecognition fallback) — say the word aloud → AI confirms pronunciation is understandable → instant green pass!
     - Wrong tap shakes gently, reveals the right word + plays audio, and lets them retry once.
2. **Phase 2 · ⚡ 核心句型实战关（只考本课 2~3 句精华核心句！）**：
   - Launches our upgraded `sentence-challenge.js` filtered **ONLY to `guide.keySentenceIndexes`** (e.g., 3 high-value sentences instead of 12 filler lines!) with full support for **词块拼句 / 逐词打字 / AI 听音直说**!
   - Passing both phases lights the **`🎯 闯关`** mastery lamp immediately and shows a crisp summary: `"重点词 X/X + 核心句 Y/Y 全部攻克！下一步 → 去 AI 开口说一句真话"` with a direct CTA button **`去 AI 开口实战 →`**!

---

## 4. Step 4: Curated Prompt Integration in `✨ AI 开口` (`src/js/ui/ai-coach.js`)

- Prepend `guide.speakingPrompt` as the **#1 featured topic** inside `✨ AI 开口` (真话造句), and show the lesson's `guide.points` titles as quick reference chips so Step 1 → Step 2 → Step 3 → Step 4 form one unbroken pedagogical thread!
- Also show a sleek **"🎉 通关下一步"** button when all 3 lamps are lit, taking the user straight to the next lesson in their V3 Stage Plan!

---

## 5. Verification & Definition of Done

1. Run `scripts/validate-guides.mjs` confirming ALL 72 Book 1 lessons in `public/guides/nce1.json` pass strict schema, index bounds, and word alignment checks.
2. Run ESLint + BOTH builds (`npm run build` and `PUBLIC_PATH=/nce-studio/ npm run build`) with 0 errors.
3. Add & run **`scripts/verify-v4.mjs`** against `/nce-studio/` preview on BOTH `1440×900` and `390×844`:
   - Lesson 1, Lesson 3, Lesson 49 all display the `📌 本课重点导览卡` with goal, 2–3 points, clickable key word chips (verifying native word audio plays without error), pitfall tip, and `★ 核心句` highlights in the dialogue.
   - Opening `重点闯关` defaults to **Focus Mode** (Phase 1 Key Words recognition + voice judge → Phase 2 Core 2–3 sentences only, NOT all 12 sentences!), completes cleanly, lights the `闯关` lamp, and supports toggling to full-dialogue mode (`切回全篇逐句`).
   - `✨ AI 开口` displays the curated `speakingPrompt` for Lesson 3 & Lesson 49.
   - Book 2 Lesson 1 cleanly uses the smart deterministic fallback guide without errors.
   - Zero console errors, zero page exceptions, zero 404s, zero horizontal overflow; existing V1/V2.1/V3 flows still pass (`verify-v3.mjs` / `verify-v2.mjs` updated cleanly if any label changed).
   - Capture `output/playwright/v4-*.png` screenshots (Desktop & Mobile).
4. Verify all 7,268 protected files in `public/NCE1..4` and `public/words` remain untouched.
5. Write concise `docs/V4_REPORT.md` and do NOT push to GitHub — report back so coordinator can inspect screenshots and deploy live!
