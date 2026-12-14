-- Mensalidades, etapa 3: taxa por clube e mensalidades no Financeiro / repasses.
-- Depende de 20261216 e 20261217. Nenhum dado existente muda; sem mensalidade
-- paga e sem uso de plano, venue_finance_entries devolve exatamente o de antes.

-- Taxa JoggaHub sobre a mensalidade, negociada com cada clube. Fica aqui (e não em
-- venues) porque o clube pode editar a linha dele em venues; nesta tabela ele só lê.
-- Cada assinatura guarda a taxa do dia em que foi feita (memberships.fee_percent).
alter table public.venue_payout_settings
  add column if not exists membership_fee_percent numeric(5,2) not null default 8
  check (membership_fee_percent between 0 and 50);

-- Os jogos são repassados "até o horário X". A mensalidade é marcada uma a uma:
-- se ela mexesse nesse horário, um jogo ainda não encerrado ficaria fora do repasse.
alter table public.membership_payments
  add column if not exists payout_id uuid references public.venue_payouts(id) on delete set null;

-- ── /admin ───────────────────────────────────────────────────────────────────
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
        'account_holder', s.account_holder, 'document', s.document,
        'membership_fee_percent', coalesce(s.membership_fee_percent, 8)),
      'month_club_paid', coalesce((select sum(amount) from venue_finance_entries(v.id, m_from, m_to) e where e.status = 'recebido'), 0),
      'month_items', coalesce((select count(*) from venue_finance_entries(v.id, m_from, m_to) e where e.status <> 'cancelado'), 0)
    ) order by v.name)
    from venues v left join venue_payout_settings s on s.venue_id = v.id
  ), '[]'::jsonb);
end;
$$;

create or replace function public.admin_update_venue(p_venue uuid, p_data jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare
  -- Ausente (tela antiga) = não mexe na taxa
  v_fee numeric := nullif(trim(p_data->>'membership_fee_percent'), '')::numeric;
begin
  perform admin_guard();
  if v_fee is not null and (v_fee < 0 or v_fee > 50) then
    raise exception 'A taxa das mensalidades vai de 0%% a 50%%.';
  end if;
  update venues set
    name = coalesce(nullif(trim(p_data->>'name'), ''), name),
    city = coalesce(p_data->>'city', city),
    address = coalesce(p_data->>'address', address),
    phone = coalesce(p_data->>'phone', phone),
    email = coalesce(p_data->>'email', email)
  where id = p_venue;
  insert into venue_payout_settings (venue_id, schedule, pix_key, account_holder, document, updated_at)
  values (p_venue, coalesce(p_data->>'schedule', 'per_game'), p_data->>'pix_key', p_data->>'account_holder', p_data->>'document', now())
  on conflict (venue_id) do update set
    schedule = coalesce(excluded.schedule, venue_payout_settings.schedule),
    pix_key = excluded.pix_key, account_holder = excluded.account_holder, document = excluded.document,
    updated_at = now();
  if v_fee is not null then
    update venue_payout_settings set membership_fee_percent = v_fee where venue_id = p_venue;
  end if;
end;
$$;

-- ── Extrato único do Financeiro e dos repasses ───────────────────────────────
create or replace function public.venue_finance_entries(p_venue uuid, p_from date, p_to date)
returns table (
  kind text, ref_id uuid, event_at timestamptz, court_id uuid, court_name text,
  who text, title text, amount numeric, status text
)
language sql stable security definer set search_path = public as $$
  with courts_v as (select id, name from courts where venue_id = p_venue),
  g as (
    select g.*, b.payment_status as b_pay, b.total_price as b_total, b.status as b_status
    from games g
    left join bookings b on b.id = g.booking_id
    where g.court_id in (select id from courts_v)
      and (g.scheduled_at at time zone 'UTC')::date between p_from and p_to
  )
  -- Partidas (abertas e reservas privadas com partida)
  select
    case when g.is_open then 'partida_aberta' else 'partida_fechada' end,
    g.id, g.scheduled_at, g.court_id, c.name,
    coalesce(p.name, 'Jogador'),
    case when g.is_open then 'Partida aberta' else 'Partida fechada' end,
    round(coalesce(g.court_price,
          case when g.b_total is not null then (g.b_total - 2.5) / 1.08 end, 0)::numeric, 2),
    case
      when g.status in ('cancelled', 'expired') or g.b_status = 'cancelled' then 'cancelado'
      -- cartão salvo: o valor ainda será reservado (6 dias antes)
      when exists (select 1 from scheduled_payments sp where sp.game_id = g.id
                     and sp.kind in ('private_game', 'organizer') and sp.status in ('scheduled', 'failed')) then 'agendado'
      when coalesce(g.stripe_split_captured, false) then 'recebido'
      when g.b_pay = 'pending' then 'pendente'
      -- partida aberta que já passou sem juntar o mínimo: não aconteceu
      when g.is_open and g.status = 'scheduled' and g.scheduled_at <= class_wall_now() then 'cancelado'
      when g.is_open and g.status = 'scheduled' then 'aguardando'
      when g.status = 'completed' or g.status = 'pending_results' then
        case when g.b_pay = 'paid' or g.b_pay is null then 'recebido' else 'pendente' end
      -- dinheiro retido no cartão: antes do prazo de cancelamento ainda pode voltar ao jogador
      when g.scheduled_at - interval '24 hours' <= class_wall_now() then 'a_cobrar'
      else 'reservado'
    end
  from g
  join courts_v c on c.id = g.court_id
  left join profiles p on p.id = g.organizer_id

  union all
  -- Reservas antigas sem partida ligada
  select 'reserva', b.id, s.start_time, s.court_id, c.name, coalesce(p.name, 'Jogador'), 'Partida fechada',
    round(((b.total_price - 2.5) / 1.08)::numeric, 2),
    case when b.status = 'cancelled' then 'cancelado'
         when b.payment_status = 'paid' then 'recebido' else 'pendente' end
  from bookings b
  join slots s on s.id = b.slot_id
  join courts_v c on c.id = s.court_id
  left join profiles p on p.id = b.created_by
  where not exists (select 1 from games g2 where g2.booking_id = b.id)
    and (s.start_time at time zone 'UTC')::date between p_from and p_to

  union all
  -- Day use: uma linha por jogador inscrito
  select 'day_use', e.id, cs.starts_at, cl.court_id, c.name, coalesce(p.name, 'Jogador'), cl.title,
    e.amount_paid,
    case
      when e.status <> 'active' then 'cancelado'
      when exists (select 1 from scheduled_payments sp where sp.class_enrollment_id = e.id
                     and sp.status in ('scheduled', 'failed')) then 'agendado'      -- cartão salvo
      when not e.payment_held then 'recebido'                                   -- já cobrado
      when cs.starts_at - interval '24 hours' <= class_wall_now() then 'a_cobrar' -- retido, prazo de saída passou
      else 'reservado'                                                          -- retido, ainda pode sair
    end
  from class_enrollments e
  join classes cl on cl.id = e.class_id and cl.kind = 'day_use' and cl.venue_id = p_venue
  join class_sessions cs on cs.class_id = cl.id
  join courts_v c on c.id = cl.court_id
  left join profiles p on p.id = e.player_id
  where (cs.starts_at at time zone 'UTC')::date between p_from and p_to

  union all
  -- Cursos: valor de cada aluno dividido igualmente entre as aulas (mês da aula)
  select 'aula', e.id, cs.starts_at, cl.court_id, c.name, coalesce(p.name, 'Aluno'), cl.title,
    -- Com plano: o dinheiro pago é das aulas que o plano não cobre; as cobertas valem 0
    case
      when not exists (select 1 from membership_usage u where u.enrollment_id = e.id)
        then round(e.amount_paid / greatest(cl.lesson_count, 1), 2)
      when exists (select 1 from membership_usage u where u.enrollment_id = e.id and u.session_id = cs.id and u.reverted_at is null)
        then 0
      else round(e.amount_paid / greatest(cl.lesson_count
        - (select count(*) from membership_usage u where u.enrollment_id = e.id and u.reverted_at is null), 1), 2)
    end,
    case
      when e.status <> 'active' then 'cancelado'
      when exists (select 1 from scheduled_payments sp where sp.class_enrollment_id = e.id
                     and sp.status in ('scheduled', 'failed')) then 'agendado'
      when not e.payment_held then 'recebido'
      when (select min(s1.starts_at) from class_sessions s1 where s1.class_id = cl.id) - interval '24 hours' <= class_wall_now() then 'a_cobrar'
      else 'reservado'
    end
  from class_enrollments e
  join classes cl on cl.id = e.class_id and cl.kind = 'course' and cl.venue_id = p_venue
  join class_sessions cs on cs.class_id = cl.id
  join courts_v c on c.id = cl.court_id
  left join profiles p on p.id = e.player_id
  where (cs.starts_at at time zone 'UTC')::date between p_from and p_to

  union all
  -- Mensalidades pagas, já sem a taxa JoggaHub
  select 'mensalidade', mp.id, w.at, null::uuid, null::text, coalesce(p.name, 'Aluno'),
    'Mensalidade · ' || coalesce(m.terms->>'name', 'Plano'), mp.amount - mp.fee, 'recebido'
  from membership_payments mp
  join memberships m on m.id = mp.membership_id
  cross join lateral (select (mp.paid_at at time zone 'America/Sao_Paulo') at time zone 'UTC' as at) w
  left join profiles p on p.id = mp.player_id
  where mp.venue_id = p_venue and (w.at at time zone 'UTC')::date between p_from and p_to

  union all
  -- Ajustes do repasse (ex.: clube cancelou depois da cobrança: a taxa do Stripe
  -- do pagamento reembolsado não volta e é descontada do repasse)
  select 'ajuste', a.id, a.event_at, null::uuid, null::text, 'JoggaHub', a.reason, a.amount, 'recebido'
  from venue_adjustments a
  where a.venue_id = p_venue and (a.event_at at time zone 'UTC')::date between p_from and p_to
$$;

create or replace function public.venue_payout_summary(p_venue uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  with cfg as (
    select coalesce((select schedule from venue_payout_settings where venue_id = p_venue), 'per_game') as schedule,
           coalesce((select max(covers_until) from venue_payouts where venue_id = p_venue), '2000-01-01'::timestamptz) as covered
  ),
  e as (
    select * from venue_finance_entries(p_venue, '2000-01-01', ((class_wall_now() + interval '400 days') at time zone 'UTC')::date)
  ),
  due as (
    select e.* from e, cfg
    where e.status = 'recebido' and e.event_at <= class_wall_now() 
      and case when e.kind = 'mensalidade'
            then exists (select 1 from membership_payments mp where mp.id = e.ref_id and mp.payout_id is null)
            else e.event_at > cfg.covered end
      -- semanal: só entra o que aconteceu até o domingo passado
      and (cfg.schedule = 'per_game'
           or e.event_at < date_trunc('week', class_wall_now() at time zone 'UTC') at time zone 'UTC')
  ),
  upcoming as (
    select e.* from e where e.status in ('recebido', 'a_cobrar', 'reservado') and e.event_at > class_wall_now()
  )
  select jsonb_build_object(
    'schedule', (select schedule from cfg),
    'covered_until', nullif((select covered from cfg), '2000-01-01'::timestamptz),
    'due_amount', coalesce((select sum(amount) from due), 0),
    'due_items', coalesce((select jsonb_agg(to_jsonb(d) order by d.event_at) from due d), '[]'::jsonb),
    'upcoming_amount', coalesce((select sum(amount) from upcoming), 0),
    'upcoming_held_amount', coalesce((select sum(amount) from upcoming where status <> 'recebido'), 0),
    'upcoming_count', (select count(*) from upcoming),
    'next_upcoming_at', (select min(event_at) from upcoming),
    'history', coalesce((select jsonb_agg(to_jsonb(p) order by p.paid_at desc, p.created_at desc)
                         from (select amount, paid_at, covers_until, note, created_at from venue_payouts
                               where venue_id = p_venue order by paid_at desc, created_at desc limit 10) p), '[]'::jsonb)
  )
$$;

create or replace function public.register_venue_payout(p_venue uuid, p_note text default null)
returns numeric
language plpgsql security definer set search_path = public as $$
declare
  v_amount numeric;
  v_until timestamptz;
  v_memberships uuid[];
  v_id uuid;
begin
  select (s->>'due_amount')::numeric,
         (select max((i->>'event_at')::timestamptz) from jsonb_array_elements(s->'due_items') i where i->>'kind' <> 'mensalidade'),
         (select array_agg((i->>'ref_id')::uuid) from jsonb_array_elements(s->'due_items') i where i->>'kind' = 'mensalidade')
    into v_amount, v_until, v_memberships
  from (select venue_payout_summary(p_venue) as s) x;
  if coalesce(v_amount, 0) <= 0 then
    raise exception 'Nada a repassar para este clube agora.';
  end if;
  insert into venue_payouts (venue_id, amount, covers_until, paid_at, note)
  values (p_venue, v_amount, v_until, (class_wall_now() at time zone 'UTC')::date, p_note)
  returning id into v_id;
  update membership_payments set payout_id = v_id where id = any(v_memberships);
  return v_amount;
end;
$$;

create or replace function public.admin_payout_forecast(p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform admin_guard();
  return coalesce((
    with v as (
      select v.id, v.name,
        coalesce(s.schedule, 'per_game') as schedule,
        coalesce((select max(covers_until) from venue_payouts p where p.venue_id = v.id), '2000-01-01'::timestamptz) as covered
      from venues v left join venue_payout_settings s on s.venue_id = v.id
    ),
    e as (
      select v.id as venue_id, v.name as venue_name, v.schedule, x.*
      from v, lateral venue_finance_entries(v.id, (p_from - 14), (p_to + 1)) x
      where x.status in ('recebido', 'a_cobrar', 'reservado') 
        and case when x.kind = 'mensalidade'
              then exists (select 1 from membership_payments mp where mp.id = x.ref_id and mp.payout_id is null)
              else x.event_at > v.covered end
    ),
    d as (
      select payout_due_date(schedule, event_at) as due_date, venue_id, venue_name, schedule,
        sum(amount) filter (where status = 'recebido') as paid,
        sum(amount) filter (where status <> 'recebido') as held,
        count(*) as items
      from e group by 1, 2, 3, 4
    )
    select jsonb_agg(to_jsonb(d) order by d.due_date, d.venue_name)
    from d where d.due_date between p_from and p_to
  ), '[]'::jsonb);
end;
$$;
