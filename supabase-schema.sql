-- 同行 TripMates · Supabase 初始化
-- 在 Supabase Dashboard → SQL Editor 执行一次
-- 然后确认 Storage 中出现私有 bucket：trip-images

-- 1) 应用状态（行程 / 行李 / 账单 / 打卡点 / 旅拍元数据）
create table if not exists public.tripmates_state (
  id text primary key,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

-- 2) 图片对象登记（真实文件在 Storage bucket 中）
create table if not exists public.trip_media (
  path text primary key,
  room_id text not null,
  kind text not null check (kind in ('activity','checkin','inspiration','results','receipt')),
  uploaded_by text not null,
  created_at timestamptz not null default now()
);

create index if not exists trip_media_room_idx on public.trip_media (room_id);
create index if not exists trip_media_kind_idx on public.trip_media (kind);

-- 3) 私有 Storage bucket，限制 5MB，只允许图片
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('trip-images', 'trip-images', false, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set
  public = false,
  file_size_limit = 5242880,
  allowed_mime_types = array['image/jpeg','image/png','image/webp'];

-- 4) 权限：本应用使用自建房间成员鉴权，所有 Storage / 数据库访问都由 Node 服务端
--    使用 service_role 完成；浏览器永远拿不到 service_role。
--    RLS 开启且不创建 anon/authenticated 策略 = 浏览器直连无法读写。
alter table public.tripmates_state enable row level security;
alter table public.trip_media enable row level security;

-- 如需额外收紧，可显式撤销：
-- revoke all on public.tripmates_state from anon, authenticated;
-- revoke all on public.trip_media from anon, authenticated;

-- 5) Storage 对象策略：不向 anon/authenticated 开放。
--    service_role 绕过 RLS；图片通过 /api/rooms/:id/images 代理读取，服务端校验房间成员。
drop policy if exists "trip_images_no_public_access" on storage.objects;
create policy "trip_images_no_public_access"
on storage.objects for all
to anon, authenticated
using (false)
with check (false);

-- 说明：
-- * 图片路径格式：rooms/{roomId}/{activity|checkin|inspiration|results|receipt}/{uuid}.jpg
-- * 活动 / 打卡 / 旅拍的元数据保存在 tripmates_state.data 的 JSONB 中，并绑定图片 path。
-- * trip_media 用于登记每张图片的实际 Storage 对象，便于审计与清理。
