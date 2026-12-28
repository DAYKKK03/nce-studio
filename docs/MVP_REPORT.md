# NCE Studio 本机交付记录

2026-12-28，在 `/Users/douwenkai/Documents/英语/nce-studio` 完成。已完成本地构建与 Chrome 验收，未发布到 Vercel，未连接真实 Supabase 租户。

[启动、Supabase 三步配置与两种 Vercel 部署命令](SYNC_SETUP.md) · [SQL](../supabase/schema.sql) · [全部 44 张实测截图](../output/playwright/)

## 本次落地

| 范围 | 入口与主要文件 |
| --- | --- |
| 暖纸默认、深色模式、离线字体、导航与同步弹窗 | `src/css/base.css`、`studio.css`、`reader.css`、`practice.css`、`src/js/ui/studio.js` |
| 续学卡、25 分钟目标、分册目录、旧链接兼容 | `src/index.html`、`book.html`、`src/js/home.js`、`src/js/data/catalog.js` 和基于本地 MP3 实测的 `durations.json` |
| 折叠侧栏、三态语言、盲听、点读、波形拖动、单句与 A–B、跟读停顿、录音对比 | `src/lesson.html`、`src/js/lesson.js`、`core/studio-player.js`、`core/voice-recorder.js`、`ui/audio-dock.js`、`ui/lesson-notes.js`、`ui/lesson-words.js` |
| 逐词打字、通勤拼句、语音直说、难句回放及闯关 | `src/js/ui/sentence-challenge.js`、`src/saved.html`、`src/js/saved.js` |
| 本地进度、备份导入导出、云端合并 | `src/js/utils/study-state.js`、`cloud-sync.js`、`supabase/schema.sql` |
| 词卡、浏览、默写稿、听写、结果页 | `src/js/practice.js`、对应 HTML、CSS 及 `src/js/vocabulary/`、`src/js/dictation/`。按本地文件生成单词发音索引，PDF 库改为按需本地加载 |
| PWA 和部署 | 全部 15 个 HTML 入口、`src/sw.js`、`public/manifest.webmanifest`、`public/studio.svg` 和 192/512 PNG、`vite.config.js`、`package.json`、`pnpm-lock.yaml` |
| 可复测脚本 | `scripts/check-catalog.mjs`、`verify.mjs`、`verify-practice.mjs`、`verify-sync.mjs`、`verify-subpath.mjs` |

沿用 [nce-web](https://github.com/wxaiway/nce-web) 的教材、LRC 解析器、词汇练习和课文讲解，整句输出参考 [Earthworm](https://github.com/cuixueshe/earthworm) 的逐词练习。首页首次使用推荐第一册第 49 课。第一册每组录音含两课，按录音实际起始课号展示。课文报幕和听前问题收在「开场与问题」里，可回听原音。第一册第 49 课正文从 15.71 秒开始，17 句，整条录音 82.312 秒。

为避免把原字幕里「请告诉我您需要翻译的内容」当成练习题，显示层修正了第一册三处相同的 Yes, please. 错译，并修正第 49 课羊肉、肉块和一磅肉末三句。未全面校对其余原译。原库只有第一册 001&002 提供专属 Markdown，其余课程显示原有默认讲解说明。受保护目录共 7,268 个已跟踪文件，开工前后逐文件 SHA-256 一致，Git 无变更。

## 复测命令

使用本机 Node 24.13.1、npm 11.8.0、Vite 5.4.21、已安装的 Google Chrome。各服务在独立终端运行，浏览器检查脚本从工程根目录执行。

```sh
cd "/Users/douwenkai/Documents/英语/nce-studio"
npm install
npm run build
npm run preview -- --host 127.0.0.1 --port 4173 --strictPort
```

```sh
npm run dev -- --host 127.0.0.1 --strictPort
```

```sh
PUBLIC_PATH=/nce/ VITE_MEDIA_BASE_URL=http://127.0.0.1:8080/ npm run dev -- --host 127.0.0.1 --port 8081 --strictPort
```

```sh
node scripts/check-catalog.mjs
node scripts/verify.mjs
CHECK_OFFLINE=1 node scripts/verify.mjs http://127.0.0.1:4173/
node scripts/verify-practice.mjs
node scripts/verify-sync.mjs http://127.0.0.1:4173/
node scripts/verify-subpath.mjs
node_modules/.bin/eslint --no-eslintrc -c .eslintrc.cjs src/js/{lesson,home,saved,practice,ui/{studio,audio-dock,sentence-challenge},core/{studio-player,voice-recorder},data/catalog,utils/{study-state,cloud-sync}}.js
git diff --check
npm audit --omit=dev
```

## 核验结果

- 依赖安装、生产构建通过，构建 0 错误。新模块定向 ESLint 和 Git 空白检查通过。仓库原有的同名 `.eslintrc.js` 使用 CommonJS，与 ESM 项目冲突，检查显式选用原有 `.eslintrc.cjs`。生产依赖审计为 0 项，完整 npm 审计在开发依赖 Vite、esbuild 上报告 1 项严重、1 项中等，本次保留指定 Vite 5 主版本。
- 四册 276 个 MP3 请求头和 276 份 LRC 实际请求、解析与句序时码检查通过，共 5,334 句正文。第 49 课和其余三册首课实际加载音频元数据。未逐条试听全部教材。
- Chrome 桌面 1440×900 和手机模拟 390×844 通过。实测范围内无控制台错误、页面异常、HTTP 错误或横向溢出。首页、分册切换、深色持久化、同步弹窗、导出后清空测试浏览器再导入、续学跳转、目录折叠、三态语言和盲听揭开均通过。
- 第 49 课测试了进度条点击、变速、单句循环、A–B 两句回跳与清除、跟读自动暂停和恢复。首句时长 4.93 秒，1.2 倍应停 5.916 秒，生产版两种尺寸各实测 5.918 秒。闯关和难句原音在对应句尾暂停，断言容差 0.13 秒。难句练习完成、移除、桌面打字纠错与提示、手机放入和退回词块、模式切换和进度恢复通过。
- Chrome 模拟麦克风下使用浏览器的 MediaRecorder 实录、停止、播放录音和原音对比。测试了麦克风不可用提示、模拟语音识别匹配和缺少识别 API 时回退。未验证真机 Safari、真人录音质量或在线语音识别服务。
- 两个隔离浏览器环境配合模拟的 Supabase Auth 与 REST 接口，验证登录、冲突后重试、进度与收藏合并、移除和主题同步。未在真实数据库运行 SQL 或实测 RLS。
- 词卡与结果、浏览、在线听写、线下听写、录入和批改结果、默写稿均通过双尺寸检查。桌面下载 113,791 字节 PDF 并核对文件头。
- 15/15 HTML 页面具备 PWA 和 Apple 元数据。生产版两种尺寸均通过断网重载并播放已访问的同源第 49 课。子路径 `/nce/`、独立端口的媒体地址、第一课 Markdown 实测通过。按部署说明排除外置 MP3 和 LRC 后本地静态包约 49 MB，未向外部上传。

## 截图

| 页面 | 桌面 | 手机尺寸 |
| --- | --- | --- |
| 首页续学 | [桌面](../output/playwright/1440-resume.png) | [手机](../output/playwright/390-resume.png) |
| 精听点读 | [桌面](../output/playwright/1440-lesson.png) | [手机](../output/playwright/390-lesson.png) |
| A–B 复读 | [桌面](../output/playwright/1440-ab.png) | [手机](../output/playwright/390-ab.png) |
| 整句闯关 | [逐词打字](../output/playwright/1440-filled.png) | [通勤拼句](../output/playwright/390-filled.png) |
| 盲听与收藏入口 | [桌面](../output/playwright/1440-saved.png) | [手机](../output/playwright/390-saved.png) |
| 深色模式 | [桌面](../output/playwright/1440-dark.png) | [手机](../output/playwright/390-dark.png) |
| 同步设置 | [桌面](../output/playwright/1440-sync.png) | [手机](../output/playwright/390-sync.png) |
| 词卡 | [桌面](../output/playwright/1440-flashcard.png) | [手机](../output/playwright/390-flashcard.png) |
| 听写 | [桌面](../output/playwright/1440-startBtn.png) | [手机](../output/playwright/390-startBtn.png) |
