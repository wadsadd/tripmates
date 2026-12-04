# 长期保存 & 免费公网部署

## 先说结论

当前应用支持两种存储模式：

| 模式 | 用途 | 持久性 |
|---|---|---|
| 本地文件 `data/db.json` + `data/backups` | 本机 / VPS / 临时演示 | 依赖磁盘是否持久 |
| **Supabase 免费数据库** | **Render 免费 Web 服务等无盘环境** | 数据在 Supabase，重启/重新部署不丢 |

公网长期运行的**零付费、零绑卡**推荐组合：

> **Supabase 免费 Postgres（数据） + Render 免费 Web Service（应用 + HTTPS）**

- Supabase 免费版：不需要信用卡，提供 Postgres 数据库。
- Render 免费版：不需要信用卡，提供 HTTPS 公网域名。
- 数据不在 Render 的临时磁盘里，所以免费实例重启、休眠、重新部署都不会丢数据。
- 免费服务会休眠，首次访问会慢一点；这对朋友结伴使用通常没问题。

> 没有任何云厂商能保证“永久免费不变”。这是**当前不需要付款和绑卡**的方案，免费额度和规则可能调整。
> **Vercel 不适合这个项目**：本应用使用长连接 SSE 做多人实时同步，Vercel Serverless 的生命周期不适合。
> **Oracle Always Free 需要信用卡做身份验证**，不符合你“不绑卡”的要求，因此不推荐。

---

## 一、当前临时公网预览

当前机器上已经启动了一个临时隧道，本次会话的临时链接会在聊天回复中给出。

- 这是 **localtunnel 临时隧道**，不是长期方案。
- 电脑关机 / 进程关闭 / 网络断开后链接失效。
- 因为 Cloudflare 的免费 Quick Tunnel API 在本机网络环境下连接超时，所以用了 localtunnel 作为临时替代。
- 首次用浏览器打开会显示 “Tunnel website ahead” 提醒页，按页面提示输入隧道密码即可（密码是本机公网出口 IP，向部署者索取）。
- 这个链接只适合给朋友演示，**不要把它当作正式地址**。

自己重新开临时隧道：

```bash
npx localtunnel --port 3123
```

或装了 cloudflared 后：

```bash
cloudflared tunnel --url http://localhost:3123
```

---

## 二、长期免费方案：Supabase + Render

### 第 1 步：创建 Supabase 免费项目

1. 打开 <https://supabase.com>，注册（不需要信用卡）。
2. 新建项目，区域选 Singapore 或离你最近的免费区域。
3. 进入 **SQL Editor**，执行：

```sql
create table if not exists public.tripmates_state (
  id text primary key,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.tripmates_state enable row level security;
```

> 服务端使用 `service_role` key，会绕过 RLS。**不要把 service_role key 放进前端代码或公开仓库。**

4. 在 **Project Settings → API** 里找到：
   - `Project URL`：形如 `https://xxxx.supabase.co`
   - `service_role` key（不是 anon key）

### 第 2 步：把代码推到 GitHub

- 建一个仓库，上传本项目（不要上传 `data/`，`.gitignore` 已经排除）。
- 也可以使用 `tripmates-public.zip` 作为上传包。

### 第 3 步：Render 一键 Blueprint

1. 打开 <https://dashboard.render.com/>，注册（免费方案通常不需要信用卡）。
2. **New → Blueprint**，选择你的 GitHub 仓库。
3. Render 会读取根目录的 `render.yaml`。
4. 在环境变量中填入：
   - `SUPABASE_URL` = 你的 Project URL
   - `SUPABASE_SERVICE_ROLE_KEY` = 你的 service_role key
5. 部署完成后会得到：

```text
https://tripmates-xxxx.onrender.com
```

6. 打开 `/api/health` 检查：

```json
{
  "ok": true,
  "storage": {
    "backend": "supabase",
    "persistent": true,
    "lastSavedAt": "..."
  }
}
```

`backend` 是 `supabase` 就说明数据已经走免费数据库，不再是临时磁盘。

### 免费额度注意事项

- Render 免费服务在无访问时休眠，下一位朋友打开会自动唤醒，可能需要等几十秒。
- Supabase 免费项目长期无活动可能被暂停；登录 Supabase 控制台点恢复即可，数据不会丢。
- 免费数据库有容量和请求额度限制；这个应用只存一个 JSON 状态，正常旅行规划远远用不完。

---

## 三、把本地已有数据迁移到 Supabase

如果你在本机已经建好旅程，先设置环境变量，再执行：

```powershell
$env:SUPABASE_URL="https://xxxx.supabase.co"
$env:SUPABASE_SERVICE_ROLE_KEY="你的 service_role key"
node scripts/migrate-to-supabase.mjs
```

输出 `迁移完成` 后，再把同样的环境变量填到 Render，部署后就会直接读取你原来的数据。

> 不要先让 Render 空库启动后再迁移；空库启动会生成示例数据。
> 如果已经空库启动过，迁移脚本会用本地数据覆盖 `main` 记录。

---

## 四、其他免费/低成本路线

### 自己的 VPS（已有服务器时最稳）

```bash
docker compose up -d --build
```

数据卷 `tripmates_data` 会持久化。加 Caddy/Nginx 配 HTTPS 域名即可公网访问。

### Koyeb / Zeabur

它们也能跑 Docker + SSE，但是否要求绑卡、免费额度、休眠策略会变化，注册前先确认。
如果平台不提供持久磁盘，仍然必须接 Supabase（或 Neon）作为数据层，否则会丢数据。

### Fly.io

需要绑定信用卡，**不符合你不绑卡的约束**，仅保留配置作为备选。

---

## 五、免费方案下如何备份

Supabase 中的每日快照 ID 形如：

```text
main:backup:2026-12-04
```

可以在 Supabase SQL Editor 查看：

```sql
select id, updated_at, pg_size_pretty(pg_column_size(data)::bigint) as size
from public.tripmates_state
order by id desc;
```

恢复某天快照：

```sql
update public.tripmates_state
set data = (
  select data from public.tripmates_state
  where id = 'main:backup:2026-12-04'
)
where id = 'main';
```

也可以在本地用服务运行时的 `npm run backup` 生成文件备份（需要本地 `DATA_DIR` 有数据库文件）。

---

## 六、安全说明

- Supabase `service_role` key 只放在 Render 环境变量，**绝不放进浏览器**。
- 应用本身仍用邀请码 / 邀请链接控制访问，没有公开旅程列表。
- 已限制登录与加入频率；房间读写校验成员身份。
- 公开部署建议使用平台提供的 HTTPS（Render 自带）。
- 如想更私密，可在 Render 前面加 Cloudflare Access，或给应用加站点访问密码。
