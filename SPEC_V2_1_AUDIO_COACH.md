# NCE Studio V2.1 — Native Audio AI Coach Specification

> **Goal**: Replace browser Speech-to-Text (`SpeechRecognition`) inside `✨ AI 开口` (`src/js/ui/ai-coach.js`) with **Native Multimodal Audio Input** — recording the learner's real voice, encoding it to lightweight 16 kHz mono WAV in the browser, and sending the raw audio directly to the LLM (`input_audio` verified HTTP 200 on Google Gemini `generativelanguage.googleapis.com/v1beta/openai/chat/completions` with `gemini-3.5-flash-lite`) so the AI hears actual pronunciation, stress, and intonation instead of garbled browser STT text.
>
> **Important Scope Boundaries**:
> - Keep `SpeechRecognition` (`dictate`) untouched in `sentence-challenge.js` (Sentence Output Challenge).
> - Keep all V1/V2 features, protected `public/NCE1..4` & `public/words` files, and the **Editorial Calm** light/dark design language 100% intact.
> - **NEVER** hardcode any API key or persist recorded audio into `localStorage`, Supabase, or JSON exports.

---

## 1. Browser Voice Capture → 16 kHz Mono PCM WAV (`src/js/core/audio-capture.js`)

Create a clean, Safari + Chrome compatible module `src/js/core/audio-capture.js`:
1. Uses `navigator.mediaDevices.getUserMedia({ audio: true })` + `MediaRecorder` (selecting supported MIME type: `audio/webm;codecs=opus` → `audio/webm` → `audio/mp4` → default).
2. Enforces a safe **30-second max duration** (auto-stops cleanly at 30s) and rejects empty/sub-0.3s clips with a friendly message (`"录音太短，请再试一次"`).
3. On stop:
   - Stops all mic tracks immediately so the browser red mic indicator clears.
   - Keeps an object URL (`URL.createObjectURL`) for immediate local playback (`▶ 回听我的录音`) and revokes previous URLs on re-record/unmount to avoid memory leaks.
   - Decodes the recorded Blob via `AudioContext.decodeAudioData()` and resamples to **16,000 Hz mono 16-bit PCM WAV** (using `OfflineAudioContext` or clean linear resampling + standard 44-byte RIFF/WAVE header).
   - Encodes the WAV `Uint8Array` to Base64 in safe chunks (no spread-operator stack overflow).
   - Returns `{ blob, url, wavBase64, format: 'wav', durationSec, sizeBytes }`.
4. Graceful error handling when mic is unavailable/denied/insecure context (friendly non-crashing status message + hint to switch to optional text input).

---

## 2. Multimodal Audio API Support (`src/js/utils/ai-client.js`)

- Keep `'Google Gemini': ['https://generativelanguage.googleapis.com/v1beta/openai', 'gemini-3.5-flash-lite']` as the default preset.
- Extend `askAI(prompt, signal, config = aiConfig(), audio = null)` and `feedback(prompt, scene, signal, audio = null)`:
  - When `audio?.data` is provided:
    - Send OpenAI-compatible multimodal content array:
      ```js
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: prompt },
            { type: 'input_audio', input_audio: { data: audio.data, format: audio.format || 'wav' } },
          ],
        },
      ]
      ```
    - Use a `45000ms` timeout for audio turns.
    - If server responds with HTTP 400/404/415/422 while `audio` was sent, surface a clear Chinese message: `"当前服务商或模型可能不支持直接听语音（HTTP XXX），建议使用 Google Gemini 或改用下方文字输入。"`
  - When `audio` is null (optional text input mode), keep the existing plain string `content: prompt`.
- Update `feedback()` JSON schema validation:
  - **Truth-telling mode (`scene === false`)**:
    - Audio mode expects: `['heard', 'pronunciation', 'fix', 'native', 'translation']` (with resilient fallback if a model omits `pronunciation` or returns `praise` instead — map cleanly so it never needlessly fails!).
    - Text mode expects: `['praise', 'fix', 'native', 'translation']`.
  - **Scene 3-turn mode (`scene === true`)**:
    - Expects `['reply', 'hint', 'tip']` plus optional `heard` (what the learner said in their voice clip, shown cleanly inside the learner's voice bubble!).

---

## 3. Voice-First `✨ AI 开口` UX (`src/js/ui/ai-coach.js` & `src/css/v2.css`)

Preserve the calm, museum-grade Editorial Calm aesthetic on both `1440×900` Desktop and `390×844` Mobile:

### 3.1 Voice-First Composer (Shared by「真话造句」&「情景对话 · 3 轮」)
- **Primary Voice Area** inside `.composer`:
  - **Idle state**: Prominent tactile Studio Vermilion button **`🎤 点击开口说`** + subtle helper caption `"直接录原声发给外教听音纠音（不经浏览器转文字）"` + small toggle checkbox/pill **`录完自动发送`** (persisted in local UI preference, default `off` so user can preview first or enable 1-tap auto-send).
  - **Recording state**: Pulsing vermilion recording button **`⏹ 停止录音 · 00:04`** with subtle animated audio bars.
  - **Recorded clip ready state**: Sleek clip pill showing **`▶ 回听录音 (00:04)`** + **`↺ 重录`** + primary Vermilion submit button **`✨ 发给外教听音点评`** (or **`✨ 发送语音回复`** in Scene mode).
- **Secondary Optional Text Mode**:
  - Clean subtle toggle link below the voice area: **`⌨️ 不方便说话？切换文字输入`** (when expanded, shows the clean textarea + text submit button + `"复制给 ChatGPT 点评"` fallback; when collapsed, keeps the interface super focused on speaking!).
  - When no API Key is configured, keep the calm inline configuration banner (`配置 AI Key →`) and allow recording/replaying locally + text fallback (`复制给 ChatGPT 点评`).

### 3.2 Real Foreign-Teacher Feedback Card (真话造句 · 听音模式)
When Gemini responds to a voice recording, render a crisp Editorial Calm card:
1. **`👂 听音理解` (`heard`)**: Shows what Gemini heard the learner say in English (referencing lesson context so `coat` isn't misheard as `cat`).
2. **`🗣️ 发音与重音诊断` (`pronunciation`)**: Specific, warm Chinese feedback praising clear parts and pointing out 1–2 concrete pronunciation/vowel/stress/intonation improvements.
3. **`🔧 表达与语法微调` (`fix`)**: Brief, gentle naturalness/grammar polish.
4. **`✨ 地道示范` (`native` + `translation`)**: Large clean English line + Chinese translation + action pills:
   - **`🔊 朗读示范`** (TTS)
   - **`▶ 对比我刚才的录音`** (plays the user's own voice clip for instant A/B self-comparison!)
   - **`⭐ 收入难句本`**

### 3.3 Turn-Based Voice Roleplay (`情景对话 · 3 轮`)
- Add a clean toggle pill in the scene header: **`🔊 自动朗读外教回复`** (default ON).
- Each learner voice turn renders a sleek user voice bubble with **`▶ 我的语音 (00:04)`** + Gemini's recognized `heard` line underneath.
- When Gemini replies, its English bubble renders with `🔊 朗读`, collapsible `中文提示`, and `🗣️ 发音与表达小贴士` (`tip`), and automatically speaks the English reply aloud if `自动朗读外教回复` is ON!

---

## 4. Verification & Evidence

1. Run ESLint on modified JS files and verify BOTH `npm run build` and `PUBLIC_PATH=/nce-studio/ npm run build` pass with 0 errors.
2. Update and run `scripts/verify-v2.mjs` (plus regression scripts `verify.mjs`, `verify-practice.mjs`, `verify-sync.mjs`) on both `/` and `/nce-studio/` across `1440×900` and `390×844`:
   - Test recording with Chrome's fake microphone → verify WAV Base64 payload sent to mocked AI endpoint has `type === 'input_audio'`, `format === 'wav'`, and decoded bytes start with `RIFF....WAVE`!
   - Verify **真话造句** 4-part voice feedback card (`听音理解` / `发音与重音诊断` / `表达与语法微调` / `地道示范` + `对比我刚才的录音` + `朗读示范` + `收入难句本`).
   - Verify **情景对话 · 3 轮** voice turn bubble, auto-readout trigger, and completion.
   - Verify optional **切换文字输入** fallback and `"复制给 ChatGPT 点评"` still work cleanly.
   - Re-verify **API key & audio isolation**: neither `nce.studio.ai.v1` key nor recorded audio blobs enter `nce.studio.v1`, Supabase sync payload, or JSON export.
   - Capture screenshots under `output/playwright/v2-1-audio-*.png` (Desktop & Mobile).
3. Keep `http://127.0.0.1:8080/` dev server running and do NOT push to GitHub — report concrete evidence in `docs/V2_1_REPORT.md` so the coordinator can inspect and publish live.
