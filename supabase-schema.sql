-- Supabase / PostgreSQL 免费数据库初始化
-- 在 Supabase Dashboard → SQL Editor 中执行一次

create table if not exists public.tripmates_state (
  id text primary key,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.tripmates_state enable row level security;

-- 服务端使用 service_role key，会绕过 RLS；不要给 anon 角色开放此表。
