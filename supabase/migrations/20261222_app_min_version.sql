-- Versão mínima do app nas lojas. Quando a instalação tem número de build menor
-- que min_build, o app mostra "Atualize o app" com o link da loja em vez de abrir.
-- Leitura pública (o app lê antes do login); só se altera pelo painel do Supabase.
-- Para exigir atualização: update app_min_version set min_build = <build> where platform = 'ios';

create table if not exists public.app_min_version (
  platform text primary key check (platform in ('ios', 'android')),
  min_build integer not null default 0,
  store_url text,
  message text,
  updated_at timestamptz not null default now()
);

alter table public.app_min_version enable row level security;

drop policy if exists "Anyone reads app_min_version" on public.app_min_version;
create policy "Anyone reads app_min_version" on public.app_min_version for select using (true);

revoke insert, update, delete, truncate on public.app_min_version from anon, authenticated;
grant select on public.app_min_version to anon, authenticated;

insert into public.app_min_version (platform, min_build) values ('ios', 0), ('android', 0)
on conflict (platform) do nothing;
