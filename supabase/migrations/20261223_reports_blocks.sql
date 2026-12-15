-- Denunciar e bloquear (exigência da Apple, diretriz 1.2, para apps com
-- conteúdo de usuários como o chat das partidas).
--
-- user_blocks: quem a pessoa bloqueou. Só ela vê, cria e desfaz os próprios
--   bloqueios. O site e o app escondem as mensagens de quem foi bloqueado.
-- content_reports: denúncias. Só são criadas pela função report-content
--   (service role), que confere o que foi denunciado e avisa o JoggaHub por
--   email. Quem denunciou pode ver as próprias denúncias; ninguém mais.

create table if not exists public.user_blocks (
  blocker_id uuid not null references auth.users (id) on delete cascade,
  blocked_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

alter table public.user_blocks enable row level security;

drop policy if exists "Users see own blocks" on public.user_blocks;
drop policy if exists "Users create own blocks" on public.user_blocks;
drop policy if exists "Users remove own blocks" on public.user_blocks;
create policy "Users see own blocks" on public.user_blocks
  for select to authenticated using (blocker_id = auth.uid());
create policy "Users create own blocks" on public.user_blocks
  for insert to authenticated with check (blocker_id = auth.uid());
create policy "Users remove own blocks" on public.user_blocks
  for delete to authenticated using (blocker_id = auth.uid());

revoke all on public.user_blocks from anon;
revoke update, truncate on public.user_blocks from authenticated;
grant select, insert, delete on public.user_blocks to authenticated;

create table if not exists public.content_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid references auth.users (id) on delete set null,
  reported_user_id uuid references auth.users (id) on delete set null,
  message_id uuid references public.game_messages (id) on delete set null,
  game_id uuid,
  message_body text,
  reason text not null check (reason in ('ofensivo', 'assedio', 'spam', 'golpe', 'outro')),
  details text check (details is null or char_length(details) <= 1000),
  status text not null default 'aberta' check (status in ('aberta', 'resolvida', 'descartada')),
  created_at timestamptz not null default now()
);

create index if not exists content_reports_reporter_idx on public.content_reports (reporter_id, created_at);

alter table public.content_reports enable row level security;

drop policy if exists "Reporters see own reports" on public.content_reports;
create policy "Reporters see own reports" on public.content_reports
  for select to authenticated using (reporter_id = auth.uid());

revoke all on public.content_reports from anon;
revoke insert, update, delete, truncate on public.content_reports from authenticated;
grant select on public.content_reports to authenticated;
