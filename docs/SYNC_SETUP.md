# NCE Studio 同步与部署

无需账号即可使用。进度写入当前浏览器的 `localStorage`，键名为 `nce.studio.v1`。本机使用同一浏览器和同一网址即可续学。不同域名、端口和浏览器的本地记录相互独立。

## 三步开启 Mac 与手机同步

1. 在 Supabase 新建项目，确认 Authentication 下已启用 Email 登录。在 SQL Editor 粘贴并运行 [schema.sql](../supabase/schema.sql) 全文。也可在已安装 PostgreSQL 客户端的终端执行下方命令。表 `public.studio_state` 为每个用户保存一行，按 [Supabase 行级安全策略](https://supabase.com/docs/guides/database/postgres/row-level-security) 限定 `auth.uid() = user_id`。
2. 在项目 Connect 或 API Keys 中复制 Project URL 和公开的 publishable key 或旧版 anon key。在 NCE Studio 点云朵，在「云同步设置」中填入 URL、Anon Key、邮箱及密码，点击「注册」。若启用邮件确认，先完成邮箱验证，再点「登录并同步」。已有账号可直接用[邮箱和密码登录](https://supabase.com/docs/reference/javascript/auth-signinwithpassword)。浏览器端只用公开密钥，数据库密码和 service_role 密钥不能放进表单或 Vite 环境变量。
3. 在另一台设备填入同一个项目并登录同一个账号。先在 Mac 收藏一句、标记学完，再在两端点击「立即同步」，检查手机的难句本和首页续学位置。之后在启动、恢复联网、切回窗口、保存记录和定期检查时自动同步，失败会显示「待同步」。本机记录在退出登录后保留，下次登录会和该账号的云端记录合并。

```sh
# 可选，用数据库直连 URI 运行 SQL（与浏览器里的项目 URL 不同）
psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f supabase/schema.sql
```

为省去每台设备重复填写公开项目参数，可在工程根目录新建 `.env.local`，重启开发服务器或重新构建。已经通过弹窗保存的项目配置优先。

```dotenv
VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_PUBLISHABLE_OR_ANON_KEY
```

## 本地备份和合并

云朵 → 导出 JSON，换机后在同一弹窗点「导入 JSON」。导入只合并学习数据，不包含登录密码、会话令牌、麦克风录音、教材媒体或旧版词卡练习历史。录音仅保留到关闭对比栏或退出当前页面。

- 续学位置、闯关进度、主题、语言、倍速和跟读偏好按时间取新值。课文句序从 0 开始，跳过报幕与开场问题。
- 已学完课程和星标难句按 ID 合并，较新的移除记录覆盖旧收藏。设备每天累计独立秒数，合并时同设备取最大值，跨设备相加。
- 两台设备同时写入时用 `revision` 检查冲突，重读后再合并。数据表只需对登录用户开放 select、insert、update。

## V2 复习与 AI 开口

旧版难句第一次打开时进入今日复习。星标、闯关提示和答错都会加入复习队列。每句的评分与移除时间按 `updatedAt` 合并，继续使用原有 `studio_state.payload`，无需更改数据库表。取消星标也会移出复习，单独点「移出复习」则保留星标。

在课文的「AI 开口 → 外教配置」里选择服务商，填写 Base URL、Model 和 API Key，测试连接后保存。接口须支持浏览器跨域请求和 [Chat Completions](https://platform.openai.com/docs/api-reference/chat/create)。填入服务根地址，例如 `https://api.openai.com/v1`，应用会追加 `/chat/completions`。没有密钥时可写句子、语音输入或复制给 ChatGPT。

AI 设置仅写入当前浏览器的 `nce.studio.ai.v1`，不会进入学习备份或 Supabase。测试连接及请求点评时，密钥通过请求头发往所选服务商。草稿与对话只在当前练习中保留，主动收藏的改写句会随难句同步，使用系统朗读。电台的精听列表只播放有教材音源的句子。换设备需要重新配置，原设备可在外教配置里点「清除配置」。

## 本地运行

```sh
cd "/Users/douwenkai/Documents/英语/nce-studio"
npm install
npm run dev -- --host 127.0.0.1 --port 8080
```

[首页](http://127.0.0.1:8080/) · [第一册第 49 课](http://127.0.0.1:8080/lesson.html?book=1&lesson=49) · [难句本](http://127.0.0.1:8080/saved.html)

```sh
npm run build
npm run preview -- --host 127.0.0.1 --port 4173
```

生产预览地址为 [127.0.0.1:4173](http://127.0.0.1:4173/)。安装到手机主屏幕时使用 HTTPS。生产版 Service Worker 缓存界面、字体和已访问的同源教材；首次打开新课需要联网。录音需要 HTTPS 或本机 localhost 及麦克风权限。语音识别受浏览器支持和联网状态影响，不可用时可用打字或拼词块。子路径部署可执行 `PUBLIC_PATH=/nce/ npm run build`。

## GitHub Pages 一键托管（全量 605 MB 免费 HTTPS）

1. 使用名为 `nce-studio` 的公开仓库，保留 `public/NCE1` 至 `public/NCE4`、`public/words` 和 [Pages 工作流](../.github/workflows/deploy-pages.yml)。在 GitHub 的 Settings → Pages → Build and deployment 中将 Source 选为 **GitHub Actions**。公开发布前请确认教材分发权限。
2. 在 Actions → Deploy NCE Studio to Pages 选择 **Run workflow**。后续 `main` 分支更新会自动构建。工作流用 Node 22 和 `PUBLIC_PATH=/nce-studio/ npm run build`，按 [GitHub Pages 官方流程](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages) 上传 `dist/`。若改仓库名，要同步替换工作流中的子路径。站点需符合 [Pages 容量限制](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits)。
3. 从部署记录打开 `https://<账号>.github.io/nce-studio/`。检查第 49 课播放、移动端添加到主屏幕和离线重开。可在同步弹窗填入上文的 Supabase 公开配置。AI 密钥只在各设备的外教配置中填写。

本地按 Pages 路径预览时，从 [子路径首页](http://127.0.0.1:4174/nce-studio/) 进入。

```sh
PUBLIC_PATH=/nce-studio/ npm run build
PUBLIC_PATH=/nce-studio/ npm run preview -- --host 127.0.0.1 --port 4174 --strictPort
```

## Vercel 部署

全量本地版包含四册 MP3，超过 [Vercel Hobby 的 CLI 上传上限](https://vercel.com/docs/limits)。以下两条路径均可在部署后通过同步弹窗配置 Supabase。若使用预置参数，先按上文设置 `.env.local`。发布命令使用 [Vercel CLI 的 --prod](https://vercel.com/docs/cli/deploy)。

**使用外部媒体的轻量版**

先把 `public/NCE1` 至 `public/NCE4` 的 MP3 和 LRC 按原目录、原文件名放到可公开读取的 HTTPS 媒体站点，例如 Cloudflare R2 自定义域名。允许网页来源的 GET、HEAD、跨域读取和音频 Range 请求。将示例域名换成实际域名。Vite 只替换课文音频和字幕地址，词库、单词发音、讲解、字体仍随站点部署。外部媒体需要联网。

```sh
cd "/Users/douwenkai/Documents/英语/nce-studio"
npm install
VITE_MEDIA_BASE_URL=https://media.example.com npm run build
stage="$(mktemp -d)/nce-studio"
mkdir -p "$stage"
rsync -a --exclude='/NCE*/*.mp3' --exclude='/NCE*/*.lrc' dist/ "$stage/"
npx vercel login
npx vercel link --cwd "$stage" --project nce-studio
npx vercel deploy "$stage" --prod
```

**保留同源全量教材**

在支持全量上传的套餐中将构建后的静态目录作为项目根目录部署，Vercel 项目使用 Other，关闭额外的构建命令，输出目录设为当前目录。确保未在 `.env.local` 设置外部媒体地址，或按以下命令显式置空。

```sh
cd "/Users/douwenkai/Documents/英语/nce-studio"
VITE_MEDIA_BASE_URL='' npm run build
npx vercel login
npx vercel link --cwd dist --project nce-studio
npx vercel deploy dist --prod
```

部署后打开 `/lesson.html?book=1&lesson=49`，验证字幕、波形拖动、录音权限与云同步。如出现「待同步」，在弹窗查看错误，检查项目 URL、公开密钥、登录状态和建表脚本。
