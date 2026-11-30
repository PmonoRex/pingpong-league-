-- Dopdep Office commands — run once in Supabase → SQL Editor (after trade_setup.sql).
-- The Office page (admins only) queues a command; tools/office_agent.py on the PC picks it up,
-- runs it only if it is on its own allow-list, and writes the result back.
-- Admins can insert and read; only the PC agent (service_role key, bypasses RLS) can change status/result.

create table if not exists public.office_commands (
  id bigint generated always as identity primary key,
  room text not null,                               -- 'trade' | 'automation' | ...
  agent text not null,                              -- desk id on the Office page, e.g. 'a-post'
  command text not null,                            -- e.g. 'refresh', 'post_now'
  status text not null default 'queued'             -- queued → running → done | failed | rejected
    check (status in ('queued', 'running', 'done', 'failed', 'rejected')),
  result text,
  created_by uuid references auth.users (id) default auth.uid(),
  created_at timestamptz not null default now(),
  done_at timestamptz,
  constraint office_commands_sane check (char_length(room) <= 32 and char_length(agent) <= 64 and char_length(command) <= 32)
);

create index if not exists office_commands_queued on public.office_commands (status, created_at);

alter table public.office_commands enable row level security;
revoke all on public.office_commands from anon;
grant select, insert on public.office_commands to authenticated;

drop policy if exists office_commands_read on public.office_commands;
create policy office_commands_read on public.office_commands
  for select to authenticated using (public.is_trade_admin());

-- admins may only queue new commands as themselves; they cannot set status/result
drop policy if exists office_commands_insert on public.office_commands;
create policy office_commands_insert on public.office_commands
  for insert to authenticated
  with check (public.is_trade_admin() and status = 'queued' and result is null and done_at is null
              and created_by = auth.uid());
