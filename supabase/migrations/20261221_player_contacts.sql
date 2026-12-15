-- Telefone dos jogadores (LGPD) — parte 1 de 2: funções novas, sem tirar nada.
-- Rodar ANTES de publicar o site que usa estas funções. A parte 2
-- (20261221b_profiles_lock_columns.sql) fecha a coluna e roda DEPOIS do site.
--
-- Regra: cada um vê o próprio telefone; gestor de clube e admin do JoggaHub
-- veem o dos jogadores (contato das reservas). Ninguém mais.

create or replace function public.can_see_player_contacts()
returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and (
    exists (select 1 from venues v where v.admin_id = auth.uid())
    or exists (select 1 from platform_admins a where a.user_id = auth.uid())
  );
$$;

-- Telefones de uma lista de jogadores (só os que o chamador pode ver)
create or replace function public.player_phones(p_ids uuid[])
returns table (id uuid, phone text) language sql stable security definer set search_path = public as $$
  select p.id, p.phone
  from profiles p
  where p.id = any (p_ids)
    and p.phone is not null
    and (p.id = auth.uid() or public.can_see_player_contacts())
  limit 1000;
$$;

-- Busca de jogadores por nome (todos logados) ou telefone (só gestor/admin).
-- O telefone só volta preenchido para gestor/admin.
create or replace function public.search_players(p_q text, p_limit int default 8)
returns table (id uuid, name text, phone text) language plpgsql stable security definer set search_path = public as $$
declare
  q text := btrim(coalesce(p_q, ''));
  pat text;
  staff boolean := public.can_see_player_contacts();
begin
  if auth.uid() is null or length(q) < 2 then return; end if;
  pat := '%' || replace(replace(replace(q, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  return query
    select p.id, p.name, case when staff then p.phone else null end
    from profiles p
    where p.name ilike pat or (staff and p.phone ilike pat)
    order by p.name
    limit least(greatest(coalesce(p_limit, 8), 1), 20);
end;
$$;

revoke all on function public.can_see_player_contacts() from public, anon;
revoke all on function public.player_phones(uuid[]) from public, anon;
revoke all on function public.search_players(text, int) from public, anon;
grant execute on function public.can_see_player_contacts() to authenticated;
grant execute on function public.player_phones(uuid[]) to authenticated;
grant execute on function public.search_players(text, int) to authenticated;
