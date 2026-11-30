-- Dopdep Second Brain ("ห้องสมุด") — run once in Supabase → SQL Editor (after trade_setup.sql).
-- brain_docs: markdown notes mirrored from D:\AFFI\brain on the PC by tools/office_agent.py (service_role key).
--             Admins can only read them.
-- brain_ideas: ideas typed on the /brain/ page. Admins add and read; the agent copies them into ideas.md
--              and marks them 'synced'. Admins may archive (status 'done') or delete their ideas.

create table if not exists public.brain_docs (
  slug text primary key,                            -- file name without .md, e.g. 'rodaitharu'
  title text not null,
  area text,
  body text not null,
  updated_at timestamptz not null default now(),
  constraint brain_docs_sane check (char_length(slug) <= 80 and char_length(body) <= 200000)
);

alter table public.brain_docs enable row level security;
revoke all on public.brain_docs from anon;
grant select on public.brain_docs to authenticated;

drop policy if exists brain_docs_read on public.brain_docs;
create policy brain_docs_read on public.brain_docs
  for select to authenticated using (public.is_trade_admin());

create table if not exists public.brain_ideas (
  id bigint generated always as identity primary key,
  text text not null,
  tag text,
  status text not null default 'new' check (status in ('new', 'synced', 'done')),
  created_by uuid references auth.users (id) default auth.uid(),
  created_at timestamptz not null default now(),
  constraint brain_ideas_sane check (char_length(text) between 1 and 2000 and char_length(coalesce(tag, '')) <= 40)
);

create index if not exists brain_ideas_new on public.brain_ideas (status, created_at);

alter table public.brain_ideas enable row level security;
revoke all on public.brain_ideas from anon;
grant select, insert, update (status), delete on public.brain_ideas to authenticated;

drop policy if exists brain_ideas_read on public.brain_ideas;
create policy brain_ideas_read on public.brain_ideas
  for select to authenticated using (public.is_trade_admin());

drop policy if exists brain_ideas_insert on public.brain_ideas;
create policy brain_ideas_insert on public.brain_ideas
  for insert to authenticated
  with check (public.is_trade_admin() and status = 'new' and created_by = auth.uid());

drop policy if exists brain_ideas_update on public.brain_ideas;
create policy brain_ideas_update on public.brain_ideas
  for update to authenticated using (public.is_trade_admin()) with check (public.is_trade_admin() and status = 'done');

drop policy if exists brain_ideas_delete on public.brain_ideas;
create policy brain_ideas_delete on public.brain_ideas
  for delete to authenticated using (public.is_trade_admin());
