-- Uma quadra pode ter mais de uma modalidade, e a arena informa o horário de
-- funcionamento por dia da semana. Só acrescenta: nada do que existe muda.
-- Vazio (null) = quadra com uma modalidade só (sport_type), como até hoje.

alter table public.courts add column if not exists sport_types text[];
alter table public.venues add column if not exists weekly_hours jsonb;

comment on column public.courts.sport_types is 'Todas as modalidades da quadra; sport_type é a principal. Null = só a principal.';
comment on column public.venues.weekly_hours is '7 itens, domingo primeiro: {"open":"08:00","close":"22:00"} ou null (fechado). O texto para o jogador fica em opening_hours.';

-- O curso / day use nasce com a modalidade principal da quadra; em quadra com
-- mais de uma, o gestor escolhe e esta função grava a escolha.
create or replace function public.set_class_sport(p_class_id uuid, p_sport text)
returns void language plpgsql security definer set search_path = public as $$
begin
  update classes cl set sport_type = p_sport
  from courts c join venues v on v.id = c.venue_id
  where cl.id = p_class_id and c.id = cl.court_id and v.admin_id = auth.uid()
    and (p_sport = c.sport_type or p_sport = any(c.sport_types));
  if not found then
    raise exception 'Esta quadra não tem essa modalidade.' using errcode = '42501';
  end if;
end $$;
revoke all on function public.set_class_sport(uuid, text) from public, anon;
grant execute on function public.set_class_sport(uuid, text) to authenticated;
