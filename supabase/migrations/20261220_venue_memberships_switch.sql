-- Mensalidades ligadas arena por arena, no /admin. Todas começam desligadas.
-- Desligar só impede assinatura nova: quem já é membro continua normalmente.

alter table public.venues add column if not exists memberships_enabled boolean not null default false;

-- O gestor pode editar a própria arena, mas não esta chave
create or replace function public.venue_guard_memberships()
returns trigger language plpgsql set search_path = public as $$
begin
  if current_user in ('anon', 'authenticated') then
    new.memberships_enabled := case when tg_op = 'UPDATE' then old.memberships_enabled else false end;
  end if;
  return new;
end;
$$;
drop trigger if exists venue_guard_memberships on public.venues;
create trigger venue_guard_memberships before insert or update on public.venues
  for each row execute function public.venue_guard_memberships();

create or replace function public.admin_set_venue_memberships(p_venue uuid, p_enabled boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform admin_guard();
  update venues set memberships_enabled = p_enabled where id = p_venue;
end;
$$;
revoke all on function public.admin_set_venue_memberships(uuid, boolean) from public, anon;
grant execute on function public.admin_set_venue_memberships(uuid, boolean) to authenticated;

-- Jogadores só veem os planos das arenas ligadas
drop policy if exists "Active plans are public" on public.membership_plans;
create policy "Active plans are public" on public.membership_plans for select using (
  (is_active and exists (select 1 from public.venues v where v.id = venue_id and v.memberships_enabled))
  or exists (select 1 from public.venues v where v.id = venue_id and v.admin_id = auth.uid())
);

-- Trava do servidor: arena desligada não vende plano, mesmo burlando a tela
create or replace function public.membership_require_enabled()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from venues v where v.id = new.venue_id and v.memberships_enabled) then
    raise exception 'Esta arena não está vendendo planos pelo app.';
  end if;
  return new;
end;
$$;
drop trigger if exists membership_require_enabled on public.memberships;
create trigger membership_require_enabled before insert on public.memberships
  for each row execute function public.membership_require_enabled();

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
      'description', v.description, 'cep', v.cep, 'weekly_hours', v.weekly_hours, 'opening_hours', v.opening_hours, 'created_at', v.created_at,
      'admin_id', v.admin_id, 'is_public', v.is_public, 'memberships_enabled', v.memberships_enabled,
      'admin_name', (select p.name from profiles p where p.id = v.admin_id),
      'admin_email', (select u.email from auth.users u where u.id = v.admin_id),
      'admin_last_sign_in', (select u.last_sign_in_at from auth.users u where u.id = v.admin_id),
      'courts', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'sport_type', c.sport_type,
                    'sport_types', c.sport_types, 'amenities', c.amenities, 'images', c.images,
                    'price_per_hour', c.price_per_hour, 'is_active', c.is_active) order by c.name)
                  from courts c where c.venue_id = v.id), '[]'::jsonb),
      'payout', jsonb_build_object(
        'schedule', coalesce(s.schedule, 'per_game'), 'pix_key', s.pix_key,
        'account_holder', s.account_holder, 'document', s.document,
        'membership_fee_percent', coalesce(s.membership_fee_percent, 8)),
      'month_club_paid', coalesce((select sum(amount) from venue_finance_entries(v.id, m_from, m_to) e where e.status = 'recebido'), 0),
      'month_items', coalesce((select count(*) from venue_finance_entries(v.id, m_from, m_to) e where e.status <> 'cancelado'), 0)
    ) order by v.name)
    from venues v left join venue_payout_settings s on s.venue_id = v.id
  ), '[]'::jsonb);
end;
$$;
