-- テスト専用。supabase/migrations には入れない。
--
-- Supabase のプロジェクトに最初から存在するもの（ロール・auth スキーマ・realtime スキーマ）を
-- PGlite 上に最小限だけ用意する。本物との差は supabase/tests/README.md に明記している。

-- ---------------------------------------------------------------- ロール

create role anon nologin noinherit;
create role authenticated nologin noinherit;
create role service_role nologin noinherit bypassrls;

grant usage on schema public to anon, authenticated, service_role;

-- Supabase は既定で anon / authenticated に public スキーマの広い権限を与えている。
-- その状態からマイグレーションで締められることを確認したいので、同じ状態を作る。
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;

-- ---------------------------------------------------------------- auth

create schema auth;
grant usage on schema auth to anon, authenticated, service_role;

create table auth.users (
  id uuid primary key default gen_random_uuid(),
  email text unique,
  created_at timestamptz not null default now()
);

-- 本物は JWT から取り出す。テストでは request.jwt.claim.sub を使う
create function auth.uid() returns uuid
language sql
stable
as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;

create function auth.role() returns text
language sql
stable
as $$
  select coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), current_user::text)
$$;

-- ---------------------------------------------------------------- realtime

create schema realtime;
grant usage on schema realtime to anon, authenticated, service_role;

-- 本物の realtime.messages は RLS 付きのパーティションテーブル。
-- ここでは「配信された内容を検証する」ためのスタブとして最小列だけ持つ。
create table realtime.messages (
  id bigint generated always as identity primary key,
  topic text not null,
  event text,
  payload jsonb,
  private boolean not null default true,
  inserted_at timestamptz not null default now()
);

alter table realtime.messages enable row level security;

create function realtime.send(
  payload jsonb,
  event text,
  topic text,
  private boolean default true
) returns void
language plpgsql
security definer
as $$
begin
  insert into realtime.messages (topic, event, payload, private)
  values (topic, event, payload, private);
end
$$;
