# Rippling 零基础部署向导

这份文档适合第一次部署网站的人。你不需要会写代码，只需要准备一个 GitHub 账号和一个 Cloudflare 账号，按顺序完成网页操作即可。

当前主版本的推荐路线是：**GitHub 保存代码 → 本地构建 → Cloudflare Worker + Static Assets → Cloudflare D1 保存数据**。图片上传和每日归档属于可选功能，可以先不配置。

## 0. 先运行本地向导

如果你已经把项目下载到电脑，在项目目录打开终端：

```bash
npm run setup:wizard
```

它会检查 Node.js / Git，询问你的部署选择，并生成本地准备笔记。向导不会上传代码、创建云资源，也不会保存密码或 Token。

## 1. 准备账号和软件

需要：

1. GitHub 账号：用于保存项目源码。
2. Cloudflare 账号：用于网站和 D1 数据库。
3. Node.js 20 或更高版本：从 [nodejs.org](https://nodejs.org/) 安装 LTS 版本。
4. Git：从 [git-scm.com](https://git-scm.com/downloads) 安装。

Backblaze B2 不是必需的。如果暂时不需要上传头像和图片，可以跳过它。

## 2. 把项目放到自己的 GitHub 仓库

最简单的方法是打开原项目页面，点击 **Fork**，把项目复制到自己的 GitHub 账号下。

然后在电脑上克隆你自己的仓库：

```bash
git clone https://github.com/你的账号/rippling.git
cd rippling
```

不要把 `.env`、密码、Cloudflare API Token 或 B2 密钥提交到 GitHub。项目已经通过 `.gitignore` 忽略 `.env`。

## 3. 创建 Cloudflare D1 数据库

1. 登录 Cloudflare Dashboard。
2. 打开 **Workers & Pages → D1 SQL Database**。
3. 点击 **Create database**。
4. 数据库名称建议填写 `rippling`。
5. 创建完成后复制 **Database ID**，先保存到记事本。

检查点：你应该已经拥有一个数据库名称和一串 Database ID。Database ID 不是密码，但不要填错。

## 4. 准备 Cloudflare Worker

当前仓库的 Worker 配置位于 `wrangler.worker.jsonc`。第一次部署前，请打开这个文件并修改：

| 项目 | 填写内容 |
| --- | --- |
| Worker name | 你自己的 Worker 名称 |
| `database_name` | 你的 D1 数据库名称 |
| `database_id` | 第 3 步复制的 D1 Database ID |
| `routes` | 你自己的域名；没有域名可以先删掉这一段并使用 `workers.dev` |

然后在项目根目录执行：

```bash
npm install
npx wrangler login
npm run deploy
```

`npm run deploy` 会先构建 Vue 前端，再使用 `wrangler.worker.jsonc` 部署 `src/worker.ts` 和 `public/` 静态资源。

## 5. 检查 Worker 的 D1 绑定

Worker 配置中的 D1 绑定必须是：

```jsonc
{
  "binding": "DB",
  "database_name": "你的数据库名称",
  "database_id": "你的 Database ID"
}
```

检查点：绑定名不是数据库名，代码只认 `DB`。填成 `DATABASE` 会导致网站无法读取数据库。

## 6. 配置环境变量

进入 Cloudflare Worker 的 **Settings → Variables and Secrets**，逐项添加：

| 变量 | 必需 | 填写说明 |
| --- | --- | --- |
| `TRUSTED_ORIGINS` | 是 | 部署后的网站完整地址，例如 `https://rippling.example.com` |
| `DATABASE_ID` | 推荐 | 第 3 步复制的 Database ID |
| `ENCRYPTION_KEY` | 推荐 | 终端执行 `openssl rand -hex 32` 生成 |
| `B2_BUCKET_NAME` | 否 | B2 存储桶名称 |
| `B2_ACCESS_KEY_ID` | 否 | B2 keyID |
| `B2_SECRET_ACCESS_KEY` | 否 | B2 applicationKey |
| `B2_ENDPOINT` | 否 | 例如 `https://s3.us-west-000.backblazeb2.com` |
| `REGISTER_QUESTIONS` | 推荐 | 注册验证问题 JSON，至少两个问题 |

如果还没有 B2，只填写前三项即可。所有密码和 Token 都应使用 Cloudflare 的 **Encrypt** 选项保存。

注册问题示例：

```json
[{"question":"你的学校简称是什么？","answer":"某某"},{"question":"本校位于哪个城市？","answer":"某市"}]
```

保存变量后重新执行 `npm run deploy`。

## 7. 执行数据库迁移

在项目根目录安装依赖：

```bash
npm install
npx wrangler login
```

浏览器会打开 Cloudflare 授权页面。授权完成后执行：

```bash
npm run db:migrate
```

它等价于 `npx wrangler d1 migrations apply rdfzsz --remote --config wrangler.worker.jsonc`，
库名和配置文件都已写死在脚本里，不需要手改。想先确认还有哪些没应用：

```bash
npm run db:list
```

看到 `Applied 001_initial_schema.sql`、`002_indexes.sql`、`003_question_box_owner_index.sql`
之类的成功提示，才算完成。

> 如果你的 D1 库不叫 `rdfzsz`，把 `package.json` 里 `db:list` / `db:migrate` 两处的库名
> 和 `wrangler.worker.jsonc` 的 `database_name` 一起改掉，别只改一处。

如果不想安装 Wrangler，也可以在 D1 的 SQL Console 中按顺序执行 `migrations/001_initial_schema.sql`、`migrations/002_indexes.sql`、`migrations/003_question_box_owner_index.sql`。

## 8. 完成第一次站点初始化

打开网站地址。首次访问会进入 `/setup`：

1. 填写站点名称。
2. 设置学号格式；不确定时可以先使用默认值。
3. 设置超级管理员学号和密码。
4. 选择主题。
5. 点击初始化。

初始化成功后，用管理员账号登录，进入 **我的 → 管理面板**。能打开管理面板，说明数据库、认证和权限已经基本正常。

## 9. 可选：配置图片和自动归档

### 图片上传

创建 Backblaze B2 Bucket 和 Application Key，然后把 `B2_BUCKET_NAME`、`B2_ACCESS_KEY_ID`、`B2_SECRET_ACCESS_KEY`、`B2_ENDPOINT` 四项填入 Cloudflare。四项必须同时正确，图片功能才会工作。

### 自动归档

在 GitHub 仓库的 **Settings → Secrets and variables → Actions** 中添加：

- `ENCRYPTION_KEY`
- `CLOUDFLARE_API_TOKEN`
- `CLOUDFLARE_ACCOUNT_ID`
- `D1_DATABASE_ID`

其中 `ENCRYPTION_KEY` 必须和 Cloudflare Worker 中的值完全一致。API Token 只授予所需 Cloudflare 账户的 D1 编辑权限，不要使用全权限 Token。

> **`D1_DATABASE_ID` 要填 `rdfzsz` 的 database_id**（也就是 `wrangler.worker.jsonc` 里
> `d1_databases[0].database_id`），不是旧版 `rippling-test` 那个 id。填错的话归档脚本会去改另一个库，
> 站点上完全看不出变化。
>
> 保留天数默认 30 天，由 workflow 的 `ARCHIVE_DAYS` 决定；仓库 **Settings → Secrets and variables →
> Actions → Variables** 里加一个 `ARCHIVE_DAYS` 就能改。管理面板里的「自动归档天数」不影响定时任务。

## 10. 部署完成后的日常更新

日常只有两条命令，都在仓库根目录执行：

```bash
npm run db:migrate   # 只有本次改动带了 migrations/*.sql 才需要
npm run deploy
```

`npm run deploy` 做三件事：

1. `npm run typecheck` —— 类型检查，不通过就不往下走；
2. `npm run build` —— `src/frontend` 构建前端到 `public/`，并把 `archive/` 复制到 `public/archive/`；
3. `wrangler deploy --config wrangler.worker.jsonc` —— 上传到 Worker `rdfzsz-demo`。

它**不会碰数据库**。数据库的改动要单独应用：

```bash
npm run db:list      # 先看线上库还有哪几条迁移没执行（只读，安全）
npm run db:migrate   # 再应用，等价于：
                     # wrangler d1 migrations apply rdfzsz --remote --config wrangler.worker.jsonc
```

**数据库迁移不会因为网站重新部署而自动执行**——部署只上传代码和静态资源，迁移才会改 D1
里的表结构。只部署不迁移，新代码一旦用到新的表或列，就会报 `no such table` /
`no such column`。顺序上建议「先迁移，再部署」。

> 注意库名和配置文件必须成对出现：线上是 Worker `rdfzsz-demo` + D1 `rdfzsz`，
> 配置是 `wrangler.worker.jsonc`。仓库里那份 `wrangler.pages.legacy.toml` 是旧版 Pages
> 配置（`rippling-test` 测试库），已停用——所以不要跑不带 `--config` 的 wrangler 命令，
> 那会打到错误的库上。

推送代码到 GitHub 只是备份，**不会让线上更新**：

```bash
git add .
git commit -m "更新网站"
git push origin main
```

线上只有你执行了 `npm run deploy` 才会变。先在本地验证可以 `npm run dev`。

## 常见问题

### 页面能打开，但登录或注册失败

先检查 D1 是否绑定为 `DB`，再确认迁移是否执行成功。

### 页面提示站点未初始化

打开网站的 `/setup`，并确认数据库迁移已经执行。

### 图片上传失败

检查 B2 四个变量是否齐全，`B2_ENDPOINT` 是否包含 `https://`，Bucket 是否允许应用正常读写。

### 修改变量后没有效果

- 用 `npx wrangler secret put <NAME> --config wrangler.worker.jsonc` 写入的 secret 立即生效；
- 改 `wrangler.worker.jsonc` 里的绑定或环境变量后，要重新 `npm run deploy`；
- 前端有 Service Worker（`public/sw.js`），改完记得 `Ctrl+F5` 强刷，必要时在
  DevTools → Application → Service Workers 里 Unregister。

### `npm run dev` 起不来，报 workerd 错误

本项目用的是 wrangler 3，本地运行时（workerd）**不支持太新的 Node**。如果看到
`std::terminate() called with no exception` 或 `The Workers runtime failed to start`，
先用 `node --version` 看版本，换到 **Node 20 或 22 LTS** 再试（Node 26 上会直接崩）。

### 本地调试与部署

当前主版本只有一条部署路径，见第 10 章：

```bash
npm run dev      # 本地 Worker 运行时，不影响线上
npm run deploy   # typecheck + build + wrangler deploy
```
