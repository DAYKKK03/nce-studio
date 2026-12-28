# NCE Studio V2 本地验收

**两种路径、两种视口全部通过。** [首页](http://127.0.0.1:8080/) · [第一册第 49 课](http://127.0.0.1:8080/lesson.html?book=1&lesson=49) · [今日待复习](http://127.0.0.1:8080/saved.html?mode=review)。开发服务保留在 8080，临时生产预览已关闭。当前 `dist/` 对应 `/nce-studio/`。没有创建远端仓库、推送代码或发布站点。

## 交付与验证范围

| 功能 | 实现及实测结果 |
| --- | --- |
| 今日待复习 | 旧星标迁移，星标、Tab 提示和答错自动入队。核对英文、桌面打字、手机拼词、三档评分、重练模糊句和清零均通过。测试用到期数据走完 1、3、7、15、30 天并验证封顶。第 49 课首句从 15.71 秒开始，四次回放停在 20.625 至 20.638 秒，字幕结束点为 20.64 秒。 |
| 数据合并 | 两个独立浏览器上下文通过模拟 Supabase 同步评分与移除时间，旧备份未复活已移除记录。第三个浏览器成功还原 JSON。沿用 V1 表结构。 |
| AI 开口 | 无密钥草稿和复制、预设切换、连接测试、三段点评、朗读、收藏、三轮情景对话、中文提示和语音降级均通过。使用测试标识逐项断言 `nce.studio.v1`、模拟 Supabase 请求和写入行、下载的 JSON 内均无 AI 配置键或密钥。 |
| 通勤连播 | 首页、难句本和课文三个入口，三种列表，课文从第 49 课自动切到第 51 课。验证两遍播放、跟读留白、1.25 倍速、15/30 分钟定时及模拟到点暂停。课文与电台均在 Chrome 注册 [MediaSession](https://developer.mozilla.org/en-US/docs/Web/API/MediaSession/setActionHandler) 元数据、两张封面及四个控制回调，关闭电台恢复课文控制。 |
| 构建与离线 | [根路径构建](../output/playwright/v2-build-root.log) 7.25 秒，[Pages 构建](../output/playwright/v2-build-pages.log) 6.94 秒，均退出 0。各检查 15 个 HTML 入口、48 个页面引用及资源、manifest、图标、SW 作用域和缓存离线重开播放。四册 276 组 MP3/LRC 均可访问，5,334 条练习句时间有序。 |
| 回归 | 两种布局均通过旧版点读、盲听、循环、录音对比、闯关、词卡、听写、打印及双端冲突重试。PDF 生成 113,791 字节。V2 页面和弹窗未发现横向溢出，控制台错误、页面异常、HTTP 404 均为 0。8080 另测手机首页进入第 49 课、AI、错词入队和电台播放。 |

**验证边界。** Playwright 使用本机 Chrome 的 1440×900 和 390×844 触屏视口。AI 与 Supabase 接口为本地拦截模拟，复制、语音识别和合成朗读检查调用与内容。教材使用实际 MP3。尚未连接真实账号或验证真机锁屏、耳机、系统语音听感和线上 GitHub Actions。AI 改写句使用系统朗读，电台精听仅播放有原音的教材句。实际使用时密钥只保存在本机 `nce.studio.ai.v1`，测试连接和请求点评会发给所选服务商。

## 截图

`output/playwright/v2-{root,pages}-{1440,390}-*.png` 共 28 张，含两种路径下的七个界面。

| 视口 | 今日复习 | AI 开口 | 磨耳朵 |
| --- | --- | --- | --- |
| 桌面 | [首页](../output/playwright/v2-root-1440-home.png) · [评分](../output/playwright/v2-root-1440-review.png) | [无密钥](../output/playwright/v2-root-1440-coach.png) · [配置](../output/playwright/v2-root-1440-settings.png) · [点评](../output/playwright/v2-root-1440-ai.png) · [对话](../output/playwright/v2-root-1440-scene.png) | [深色电台](../output/playwright/v2-root-1440-radio.png) |
| 手机 | [首页](../output/playwright/v2-pages-390-home.png) · [评分](../output/playwright/v2-pages-390-review.png) | [无密钥](../output/playwright/v2-pages-390-coach.png) · [配置](../output/playwright/v2-pages-390-settings.png) · [点评](../output/playwright/v2-pages-390-ai.png) · [对话](../output/playwright/v2-pages-390-scene.png) | [深色电台](../output/playwright/v2-pages-390-radio.png) |

## 主要文件

- `src/{index,book,saved,lesson}.html`、`src/css/v2.css` 和 `src/js/{home,saved,lesson}.js` 接入页面、导航与深浅色样式。
- `src/js/utils/{review,study-state,cloud-sync}.js`、`src/js/data/catalog.js`、`src/js/ui/{studio,review-deck,sentence-challenge}.js` 处理队列、学习数据、备份与复习交互。
- `src/js/ui/{ai-coach,commute-radio}.js`、`src/js/utils/{ai-client,speech}.js` 和 `src/js/core/media-session.js` 实现开口练习与音频控制。
- [自动化验证](../scripts/verify-v2.mjs) · [Pages 工作流](../.github/workflows/deploy-pages.yml) · [部署与同步说明](SYNC_SETUP.md)。工作流使用 Node 22，支持 `main` 更新和手动触发。

## 复现

在工程目录使用已安装的依赖和本机 Chrome。两次构建共用 `dist/`，按下列顺序逐个运行。每次预览启动后，在另一个终端执行对应验证，结束后停止该预览。

```sh
cd "/Users/douwenkai/Documents/英语/nce-studio"
npm run build
npm run preview -- --host 127.0.0.1 --port 4173 --strictPort

# 第二组
PUBLIC_PATH=/nce-studio/ npm run build
PUBLIC_PATH=/nce-studio/ npm run preview -- --host 127.0.0.1 --port 4174 --strictPort
```

```sh
cd "/Users/douwenkai/Documents/英语/nce-studio"
base=http://127.0.0.1:4173/
# 第二组改用 base=http://127.0.0.1:4174/nce-studio/
node scripts/check-catalog.mjs "$base"
node scripts/verify-v2.mjs "$base"
CHECK_OFFLINE=1 node scripts/verify.mjs "$base"
node scripts/verify-practice.mjs "$base"
node scripts/verify-sync.mjs "$base"
node_modules/.bin/eslint --no-eslintrc -c .eslintrc.cjs src/js/{home,saved,lesson,core/media-session,utils/{review,study-state,speech,cloud-sync,ai-client},data/catalog,ui/{ai-coach,review-deck,sentence-challenge,studio,commute-radio}}.js scripts/verify-v2.mjs
git diff --check
```

`public/NCE1..4` 与 `public/words` 共 7,268 个受保护文件，改动前后的 SHA-256 逐文件清单经 `cmp` 比较一致，限定目录的 Git 状态为空。可复核清单摘要 `3b82bdeed12d984959073ca9179e0fcce08b9d092b04fdabf63186b2badbe369`。

```sh
git ls-files -z public/NCE{1,2,3,4} public/words | xargs -0 shasum -a 256 | shasum -a 256
git status --short -- public/NCE{1,2,3,4} public/words
```
