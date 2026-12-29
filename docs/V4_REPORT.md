# NCE Studio V4 本地验收

精听页先看导览，再点读重点词和核心句。闯关默认先认词、再练核心句，可切换全篇。两种进度独立保存。开口页首题和参考句型来自本课导览，三灯全亮后按阶段计划推荐下一课。

## 检查结果

| 范围 | 结果 |
| --- | --- |
| 第一册 | `node scripts/validate-guides.mjs` 通过 72/72 课，共 199 个句型、408 个重点词条、216 个核心句。 |
| 四册数据 | [276 课检查](../output/playwright/v4-data.log)均为 3–6 个词、2–3 个句型和 2–3 个有效核心句。1,593 个重点词条均有音标和释义，1,583 个匹配本地 MP3，余下 10 个使用系统朗读。第二册第 34 课仅有两个新词，从正文补选了 call。 |
| 构建 | [根路径](../output/playwright/v4-build-root.log)和 [`/nce-studio/`](../output/playwright/v4-build-pages.log) 均通过，`dist/` 保留子路径版本。`npm run lint` 显式采用仓库的 CommonJS 配置，[全量检查](../output/playwright/v4-lint.log) 0 错误、8 条原有警告，改动文件单独检查无警告。 |
| 离线与数据 | 缓存导览、词表及当前课重点词音频。首次直接打开课程时，修复了 Chrome 在离线缓存接管后跳播末句失败的问题。AI 导览按课号和更新时间合并，拒绝越界题目，仅保存学习字段。 |
| 教材保护 | `public/NCE1..4` 和 `public/words` 的 7,268 个文件 Git 状态为空。按路径排序，依次合并路径、空字节和各文件 SHA-256，修改前后[总摘要](../output/playwright/v4-protected.log)均为 `41ef06b835bfcb4b84f7207b7e178c0385b40c383b9dbcc10702604ccdb3eab9`。 |

## 浏览器复验

用已安装的 Chrome，在 1440×900 和 390×844 触屏视口检查第一册第 1、3、49 课与第二册第 1 课。后者使用自动选词和选句。重点词播放验证了本地 MP3 地址、播放事件和时间推进。语音使用模拟麦克风，实测录音转换和 16 kHz 单声道 WAV 请求。AI、语音识别、系统朗读及 Supabase 使用测试替身，未接入真实账户，未在实体手机上试听。

[桌面导览](../output/playwright/v4-1440-b1-l1-guide.png) · [手机重点词](../output/playwright/v4-390-b1-l3-words.png) · [正文点词](../output/playwright/v4-390-b1-l3-dialogue.png) · [认读](../output/playwright/v4-390-b1-l49-recognition.png) · [核心句](../output/playwright/v4-390-b1-l49-core.png) · [通关](../output/playwright/v4-390-b1-l49-done.png) · [开口](../output/playwright/v4-390-b1-l49-coach.png) · [下一课](../output/playwright/v4-390-b1-l1-next.png) · [第二册](../output/playwright/v4-1440-b2-l1-guide.png)

```sh
node scripts/validate-guides.mjs
npm run lint
npm run build
PUBLIC_PATH=/nce-studio/ npm run build
PUBLIC_PATH=/nce-studio/ npm run preview -- --host 127.0.0.1 --port 4174 --strictPort
```

预览服务启动后另开终端执行以下命令。

```sh
node scripts/verify-v4.mjs
node scripts/verify-v3.mjs
node scripts/verify-v2.mjs http://127.0.0.1:4174/nce-studio/
CHECK_OFFLINE=1 node scripts/verify.mjs http://127.0.0.1:4174/nce-studio/
```
