# NCE Studio V3 本地验收

[首页](http://127.0.0.1:8080/) · [第 1 课](http://127.0.0.1:8080/lesson.html?book=1&lesson=1) · [第 49 课](http://127.0.0.1:8080/lesson.html?book=1&lesson=49)

本地开发服务保留在 8080。新用户从第一册第 1 课开始，内置四阶段随通关自动推进。首页优先推荐清理 4 句及以上到期复习，平时推荐续学或下一课。手动标记学完仍可用。

| 检查 | 实测结果 |
| --- | --- |
| 构建 | 改动的 JS 和 MJS 通过 ESLint 与差异检查。[根路径](../output/playwright/v3-build-root.log) 8.23 秒，[子路径](../output/playwright/v3-build-pages.log) 7.84 秒。最终 `dist/` 使用 `/nce-studio/`。 |
| 三灯 | 两种视口均用真实 MP3 测试第 1 课末句和第 49 课 81% 进度，逐句提交闯关，分别通过外教反馈和录音对比点亮第三灯。两课自动完成，首页第一阶段进度变为 1/6，推荐第 3 课。 |
| 双向同步 | 三种导出范围、复制与 Markdown / JSON 下载正常。无密钥时引导导出，有配置时能预览并应用诊断。整段回复、JSON 围栏和纯 JSON 均能解析，非法课号被拒绝。讲义即时更新，脚本、事件属性和危险链接被移除。教材原句沿用原音，变式用系统朗读。 |
| 数据 | 两台模拟客户端分别完成第 3 课不同项目，合并后自动通关。较新计划和同课讲义胜出，其他课讲义保留。第三端用 JSON 恢复，新旧备份均通过。学情包、备份和云端写入均未出现测试密钥或认证令牌。沿用现有 Supabase 表。 |
| 回归 | 已调整 V1 首页断言以覆盖 L01 起步和 L49 续学。V1 离线重开播放、点读、循环、词卡、听写，以及 V2.1 复习、语音点评、通勤连播均通过。 |
| 保护目录 | `public/NCE1..4` 与 `public/words` 共 7,268 个受控文件，Git 状态为空。修改前后逐文件 SHA-256 清单摘要均为 `3b82bdeed12d984959073ca9179e0fcce08b9d092b04fdabf63186b2badbe369`。 |

[专项验证脚本](../scripts/verify-v3.mjs) 使用已安装的 Chrome，覆盖 1440×900 和 390×844 触屏视口。两种尺寸均无横向溢出、控制台错误、页面异常或 HTTP 错误。AI、Supabase、剪贴板及麦克风输入用测试替身，未使用真实账户或手机，未推送或发布。

[运行记录](../output/playwright/v3-results.log) · [阶段卡](../output/playwright/v3-390-progress.png) · [三灯通关](../output/playwright/v3-390-cleared-49.png) · [导出](../output/playwright/v3-1440-export.png) · [导入预览](../output/playwright/v3-390-import.png) · [合并后首页](../output/playwright/v3-1440-plan.png) · [专属讲义](../output/playwright/v3-390-notes-dark.png) · [复习](../output/playwright/v3-390-review.png)

复现时先运行两次构建，再启动临时预览，另开终端运行 `node scripts/verify-v3.mjs`。

```sh
npm run build
PUBLIC_PATH=/nce-studio/ npm run build
PUBLIC_PATH=/nce-studio/ npm run preview -- --host 127.0.0.1 --port 4174 --strictPort
```
