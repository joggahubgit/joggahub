-- Arena visível ao público (sim/não). Arena escondida não aparece na busca,
-- nas listas de jogos, day use e aulas, e o servidor recusa pagamento nela.
-- Serve para a arena de demonstração do marketing e para arenas que ainda
-- não estão operando. Todas as arenas existentes continuam visíveis.

alter table public.venues add column if not exists is_public boolean not null default true;

create or replace function public.admin_set_venue_public(p_venue uuid, p_public boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform admin_guard();
  update venues set is_public = p_public where id = p_venue;
end;
$$;
revoke all on function public.admin_set_venue_public(uuid, boolean) from public, anon;
grant execute on function public.admin_set_venue_public(uuid, boolean) to authenticated;

create or replace function public.admin_venues()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  m_from date := date_trunc('month', class_wall_now() at time zone 'UTC')::date;
  m_to date := (date_trunc('month', class_wall_now() at time zone 'UTC') + interval '1 month - 1 day')::date;
begin
  perform admin_guard();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', v.id, 'name', v.name, 'city', v.city, 'address', v.address, 'phone', v.phone, 'email', v.email,
      'description', v.description, 'created_at', v.created_at,
      'admin_id', v.admin_id, 'is_public', v.is_public,
      'admin_email', (select u.email from auth.users u where u.id = v.admin_id),
      'admin_last_sign_in', (select u.last_sign_in_at from auth.users u where u.id = v.admin_id),
      'courts', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'sport_type', c.sport_type,
                    'price_per_hour', c.price_per_hour, 'is_active', c.is_active) order by c.name)
                  from courts c where c.venue_id = v.id), '[]'::jsonb),
      'payout', jsonb_build_object(
        'schedule', coalesce(s.schedule, 'per_game'), 'pix_key', s.pix_key,
        'account_holder', s.account_holder, 'document', s.document),
      'month_club_paid', coalesce((select sum(amount) from venue_finance_entries(v.id, m_from, m_to) e where e.status = 'recebido'), 0),
      'month_items', coalesce((select count(*) from venue_finance_entries(v.id, m_from, m_to) e where e.status <> 'cancelado'), 0)
    ) order by v.name)
    from venues v left join venue_payout_settings s on s.venue_id = v.id
  ), '[]'::jsonb);
end;
$$;
