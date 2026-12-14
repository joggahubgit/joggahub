-- Mensalidades, etapa 2: o saldo do plano paga aulas (cursos) e day use.
-- Depende de 20261216_membership_plans_v2.sql. Nada existente é apagado e
-- class_enroll / class_leave / class_cancel não mudam.
--
-- Horários de aula são "wall clock" (hora de Brasília gravada como se fosse UTC);
-- memberships e prazos são hora real. As conversões ficam todas aqui.

alter table public.memberships
  -- Dia da cobrança: o mês do plano vai deste dia ao mesmo dia do mês seguinte
  add column if not exists billing_anchor date;

alter table public.classes
  add column if not exists accepts_membership boolean not null default true;

alter table public.class_enrollments
  -- Aulas que o plano deixou de cobrir (suspenso ou encerrado) e o aluno precisa pagar
  add column if not exists due_lessons smallint not null default 0,
  add column if not exists due_amount numeric(10,2) not null default 0,
  add column if not exists due_deadline timestamptz,
  -- Pagamentos dessas aulas, além do da inscrição
  add column if not exists extra_payment_intents text[] not null default '{}';

-- ── Uso do saldo: uma linha por aula / day use coberto pelo plano ────────────
create table if not exists public.membership_usage (
  id uuid primary key default gen_random_uuid(),
  membership_id uuid not null references public.memberships(id) on delete cascade,
  enrollment_id uuid not null references public.class_enrollments(id) on delete cascade,
  session_id uuid not null references public.class_sessions(id) on delete cascade,
  kind text not null check (kind in ('class', 'day_use')),
  day date not null,                       -- data da aula: define a semana e o mês que ela gasta
  created_at timestamptz not null default now(),
  lapsed_at timestamptz,                   -- o plano não cobre mais: aguardando pagamento
  reverted_at timestamptz,                 -- voltou para o saldo, ou foi paga à parte
  unique (enrollment_id, session_id)
);
create index if not exists membership_usage_count_idx on public.membership_usage (membership_id, kind, day) where reverted_at is null;

alter table public.membership_usage enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where tablename = 'membership_usage' and policyname = 'Member and club admin read plan usage') then
    create policy "Member and club admin read plan usage" on public.membership_usage
      for select using (exists (
        select 1 from public.memberships m join public.venues v on v.id = m.venue_id
        where m.id = membership_id and (m.player_id = auth.uid() or v.admin_id = auth.uid())
      ));
  end if;
end $$;

-- ── Ajudas ───────────────────────────────────────────────────────────────────
/* Início do mês do plano que contém o dia p_day. Conta sempre a partir da âncora
   original (31/01 → 28/02 → 31/03), igual ao Stripe. */
create or replace function public.membership_month_start(p_anchor date, p_day date)
returns date language plpgsql immutable set search_path = '' as $$
declare
  k int := (extract(year from p_day)::int - extract(year from p_anchor)::int) * 12
         + extract(month from p_day)::int - extract(month from p_anchor)::int;
begin
  if (p_anchor + make_interval(months => k))::date > p_day then k := k - 1; end if;
  return (p_anchor + make_interval(months => k))::date;
end $$;

create or replace function public.membership_month_end(p_anchor date, p_day date)
returns date language plpgsql immutable set search_path = '' as $$
declare
  k int := (extract(year from p_day)::int - extract(year from p_anchor)::int) * 12
         + extract(month from p_day)::int - extract(month from p_anchor)::int;
begin
  if (p_anchor + make_interval(months => k))::date > p_day then k := k - 1; end if;
  return (p_anchor + make_interval(months => k + 1))::date;
end $$;

/* Ativo, ou recusado há menos de 7 dias (MEMBERSHIP_GRACE_DAYS). */
create or replace function public.membership_usable(p_status text, p_past_due_since timestamptz)
returns boolean language sql stable set search_path = '' as $$
  select p_status = 'active'
      or (p_status = 'past_due' and p_past_due_since is not null and now() < p_past_due_since + interval '7 days')
$$;

-- ── Quanto do curso / day use o plano cobre ──────────────────────────────────
/* null = sem plano ativo neste clube. As aulas são cobertas em ordem de data até
   o saldo do dia, da semana (seg a dom) e do mês do plano acabar. */
create or replace function public.membership_class_quote(p_class_id uuid, p_player_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  c record;
  m record;
  s record;
  t jsonb;
  v_kind text;
  v_day date;
  v_mstart date;
  v_mend date;
  v_why text;
  v_end_wall timestamptz;
  v_new date[] := '{}';
  v_total int := 0;
  v_rows jsonb := '[]'::jsonb;
begin
  select id, venue_id, kind, sport_type, price, accepts_membership into c from classes where id = p_class_id;
  if c.id is null then return null; end if;
  select * into m from memberships
  where player_id = p_player_id and venue_id = c.venue_id and membership_usable(status, past_due_since)
  limit 1;
  if m.id is null or m.terms is null or m.billing_anchor is null then return null; end if;

  t := m.terms;
  v_kind := case when c.kind = 'day_use' then 'day_use' else 'class' end;
  v_end_wall := (m.ends_at at time zone 'America/Sao_Paulo') at time zone 'UTC';

  for s in select id, starts_at from class_sessions where class_id = p_class_id order by starts_at, id loop
    v_total := v_total + 1;
    v_day := (s.starts_at at time zone 'UTC')::date;
    v_mstart := membership_month_start(m.billing_anchor, v_day);
    v_mend := membership_month_end(m.billing_anchor, v_day);
    v_why := null;

    if not c.accepts_membership then v_why := 'not_accepted';
    elsif v_kind = 'day_use' and not coalesce((t->>'includes_day_use')::boolean, false) then v_why := 'not_included';
    elsif v_kind = 'class' and not coalesce((t->>'includes_classes')::boolean, false) then v_why := 'not_included';
    elsif v_kind = 'class' and jsonb_typeof(t->'sports') = 'array' and not (t->'sports' ? c.sport_type) then v_why := 'sport';
    elsif v_end_wall is not null and s.starts_at >= v_end_wall then v_why := 'after_end';
    elsif v_kind = 'day_use' then
      if (t->>'day_use_per_month')::int <= (
        select count(*) from membership_usage u where u.membership_id = m.id and u.kind = 'day_use' and u.reverted_at is null
          and u.day >= v_mstart and u.day < v_mend
      ) + (select count(*) from unnest(v_new) d where d >= v_mstart and d < v_mend) then v_why := 'month'; end if;
    else
      if (t->>'classes_per_day')::int <= (
        select count(*) from membership_usage u where u.membership_id = m.id and u.kind = 'class' and u.reverted_at is null and u.day = v_day
      ) + (select count(*) from unnest(v_new) d where d = v_day) then v_why := 'day';
      elsif (t->>'classes_per_week')::int <= (
        select count(*) from membership_usage u where u.membership_id = m.id and u.kind = 'class' and u.reverted_at is null
          and date_trunc('week', u.day) = date_trunc('week', v_day)
      ) + (select count(*) from unnest(v_new) d where date_trunc('week', d) = date_trunc('week', v_day)) then v_why := 'week';
      elsif (t->>'classes_per_month')::int <= (
        select count(*) from membership_usage u where u.membership_id = m.id and u.kind = 'class' and u.reverted_at is null
          and u.day >= v_mstart and u.day < v_mend
      ) + (select count(*) from unnest(v_new) d where d >= v_mstart and d < v_mend) then v_why := 'month';
      end if;
    end if;

    if v_why is null then v_new := v_new || v_day; end if;
    v_rows := v_rows || jsonb_build_object('id', s.id, 'starts_at', s.starts_at, 'covered', v_why is null, 'reason', v_why);
  end loop;
  if v_total = 0 then return null; end if;

  return jsonb_build_object(
    'membership_id', m.id, 'plan', t->>'name', 'kind', v_kind, 'total', v_total,
    'covered', coalesce(array_length(v_new, 1), 0),
    -- Valor das aulas sem saldo: proporcional ao preço do curso
    'due', round(c.price * (v_total - coalesce(array_length(v_new, 1), 0)) / v_total, 2),
    'sessions', v_rows);
end $$;

create or replace function public.my_class_quote(p_class_id uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select case when auth.uid() is null then null else membership_class_quote(p_class_id, auth.uid()) end
$$;

-- ── Inscrição usando o saldo ─────────────────────────────────────────────────
/* p_covered = quantas aulas a tela prometeu cobrir. Se o saldo mudou nesse meio
   tempo, recusa (quem pagou recebe de volta) em vez de cobrar diferente. */
create or replace function public.membership_enroll(
  p_class_id uuid, p_player_id uuid, p_stripe_session_id text, p_payment_intent_id text,
  p_amount numeric, p_fee numeric, p_covered int
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
  q jsonb;
begin
  if p_stripe_session_id is not null then
    select id into v_id from class_enrollments where stripe_session_id = p_stripe_session_id;
    if v_id is not null then return v_id; end if;
  end if;
  -- Uma inscrição por vez por assinatura: o saldo não é gasto duas vezes
  perform 1 from memberships m join classes c on c.venue_id = m.venue_id
  where c.id = p_class_id and m.player_id = p_player_id and m.status in ('active', 'past_due') for update of m;

  q := membership_class_quote(p_class_id, p_player_id);
  if q is null or p_covered < 1 or (q->>'covered')::int < p_covered
     or (p_stripe_session_id is null and (q->>'covered')::int <> (q->>'total')::int) then
    raise exception 'O saldo do seu plano mudou. Confira de novo antes de entrar.' using hint = 'user';
  end if;

  v_id := class_enroll(p_class_id, p_player_id, p_stripe_session_id, p_payment_intent_id, p_amount, p_fee);
  insert into membership_usage (membership_id, enrollment_id, session_id, kind, day)
  select (q->>'membership_id')::uuid, v_id, (x->>'id')::uuid, q->>'kind', ((x->>'starts_at')::timestamptz at time zone 'UTC')::date
  from jsonb_array_elements(q->'sessions') x
  where (x->>'covered')::boolean
  order by x->>'starts_at'
  limit p_covered;
  return v_id;
end $$;

/* Saiu, ou o clube cancelou: as aulas que ainda não aconteceram voltam para o saldo.
   Vale para qualquer caminho de cancelamento. */
create or replace function public.membership_usage_revert()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update membership_usage u set reverted_at = now()
  from class_sessions s
  where u.enrollment_id = new.id and s.id = u.session_id and u.reverted_at is null and s.starts_at > class_wall_now();
  new.due_lessons := 0;
  new.due_amount := 0;
  new.due_deadline := null;
  return new;
end $$;
drop trigger if exists class_enrollments_revert_usage on public.class_enrollments;
create trigger class_enrollments_revert_usage before update of status on public.class_enrollments
  for each row when (old.status = 'active' and new.status = 'cancelled') execute function public.membership_usage_revert();

-- ── Plano suspenso ou encerrado com aulas já marcadas ────────────────────────
/* Aulas a mais de 24h que o plano não cobre mais passam a "a pagar" (48h de prazo,
   ou até 2h antes da primeira delas). Se o plano volta, o pagamento deixa de ser
   pedido. Devolve só as inscrições que mudaram, para avisar o aluno. */
create or replace function public.membership_reconcile(p_membership_id uuid)
returns table (enrollment_id uuid, class_title text, class_kind text, lessons int, amount numeric, deadline timestamptz, event text)
language plpgsql security definer set search_path = public as $$
declare
  m record;
  e record;
  v_ok boolean;
  v_end_wall timestamptz;
  v_n int;
  v_first timestamptz;
  v_amount numeric;
  v_deadline timestamptz;
begin
  select * into m from memberships where id = p_membership_id for update;
  if m.id is null then return; end if;
  v_ok := membership_usable(m.status, m.past_due_since);
  v_end_wall := (m.ends_at at time zone 'America/Sao_Paulo') at time zone 'UTC';

  update membership_usage u set lapsed_at = now()
  from class_sessions s
  where u.membership_id = m.id and s.id = u.session_id and u.reverted_at is null and u.lapsed_at is null
    and s.starts_at > class_wall_now() + interval '24 hours'
    and (not v_ok or (v_end_wall is not null and s.starts_at >= v_end_wall));
  update membership_usage u set lapsed_at = null
  from class_sessions s
  where u.membership_id = m.id and s.id = u.session_id and u.reverted_at is null and u.lapsed_at is not null
    and v_ok and (v_end_wall is null or s.starts_at < v_end_wall);

  for e in
    select en.id, en.due_lessons, en.due_deadline, c.title, c.kind, c.price, c.lesson_count
    from class_enrollments en join classes c on c.id = en.class_id
    where en.status = 'active' and c.status = 'active'
      and exists (select 1 from membership_usage u where u.enrollment_id = en.id and u.membership_id = m.id and u.reverted_at is null)
    for update of en
  loop
    select count(*), min(s.starts_at) into v_n, v_first
    from membership_usage u join class_sessions s on s.id = u.session_id
    where u.enrollment_id = e.id and u.reverted_at is null and u.lapsed_at is not null;
    if v_n = e.due_lessons then continue; end if;
    v_amount := round(e.price * v_n / greatest(e.lesson_count, 1), 2);
    v_deadline := case when v_n = 0 then null else coalesce(e.due_deadline,
      least(now() + interval '48 hours', ((v_first at time zone 'UTC') at time zone 'America/Sao_Paulo') - interval '2 hours')) end;
    update class_enrollments set due_lessons = v_n, due_amount = v_amount, due_deadline = v_deadline where id = e.id;
    enrollment_id := e.id; class_title := e.title; class_kind := e.kind; lessons := v_n; amount := v_amount; deadline := v_deadline;
    event := case when v_n = 0 then 'restored' else 'due' end;
    return next;
  end loop;
end $$;

/* Pagou as aulas que o plano deixou de cobrir. Idempotente pelo pagamento. */
create or replace function public.class_due_paid(p_enrollment_id uuid, p_player_id uuid, p_payment_intent_id text, p_amount numeric, p_fee numeric)
returns uuid language plpgsql security definer set search_path = public as $$
declare e record;
begin
  select * into e from class_enrollments where id = p_enrollment_id for update;
  if e.id is null or e.player_id <> p_player_id then
    raise exception 'Inscrição não encontrada.' using hint = 'user';
  end if;
  if p_payment_intent_id = any(e.extra_payment_intents) then return e.class_id; end if;
  if e.status <> 'active' then
    raise exception 'Sua inscrição já tinha sido cancelada.' using hint = 'user';
  end if;
  if e.due_lessons = 0 or e.due_amount <> p_amount then
    raise exception 'Estas aulas não precisam mais deste pagamento.' using hint = 'user';
  end if;
  update membership_usage set reverted_at = now()
  where enrollment_id = e.id and reverted_at is null and lapsed_at is not null;
  update class_enrollments set
    amount_paid = amount_paid + p_amount, service_fee = service_fee + p_fee,
    extra_payment_intents = extra_payment_intents || p_payment_intent_id,
    due_lessons = 0, due_amount = 0, due_deadline = null
  where id = e.id;
  return e.class_id;
end $$;

/* Prazo vencido sem pagar: perde a vaga. Exceção: curso já começado em que o aluno
   pagou parte em dinheiro; aí fica inscrito e o clube resolve (o prazo é limpo para
   não avisar de novo). Devolve 'cancelled', 'kept' ou null (pagou no último segundo). */
create or replace function public.class_due_expire(p_enrollment_id uuid)
returns text language plpgsql security definer set search_path = public as $$
declare
  e record;
  v_started boolean;
begin
  select * into e from class_enrollments where id = p_enrollment_id for update;
  if e.id is null or e.status <> 'active' or e.due_lessons = 0 or e.due_deadline is null or e.due_deadline > now() then return null; end if;
  select min(starts_at) <= class_wall_now() into v_started from class_sessions where class_id = e.class_id;
  if v_started and e.amount_paid > 0 then
    update class_enrollments set due_deadline = null where id = e.id;
    return 'kept';
  end if;
  perform 1 from classes where id = e.class_id for update;
  update class_enrollments set status = 'cancelled', cancelled_at = now() where id = e.id;
  update classes set enrolled_count = greatest(enrolled_count - 1, 0) where id = e.class_id;
  return 'cancelled';
end $$;

-- ── Saldo para as telas (aluno e clube; a RLS decide quem vê) ────────────────
create or replace function public.membership_balance(p_membership_id uuid)
returns jsonb language sql stable set search_path = public as $$
  with m as (
    select id, terms, billing_anchor, (class_wall_now() at time zone 'UTC')::date as today
    from memberships where id = p_membership_id and billing_anchor is not null
  ), w as (
    select m.*, membership_month_start(billing_anchor, today) as ms, membership_month_end(billing_anchor, today) as me from m
  )
  select jsonb_build_object(
    'month_start', ms, 'month_end', me,
    'day', (select count(*) from membership_usage u where u.membership_id = w.id and u.kind = 'class' and u.reverted_at is null and u.day = today),
    'week', (select count(*) from membership_usage u where u.membership_id = w.id and u.kind = 'class' and u.reverted_at is null and date_trunc('week', u.day) = date_trunc('week', today)),
    'month', (select count(*) from membership_usage u where u.membership_id = w.id and u.kind = 'class' and u.reverted_at is null and u.day >= ms and u.day < me),
    'day_use', (select count(*) from membership_usage u where u.membership_id = w.id and u.kind = 'day_use' and u.reverted_at is null and u.day >= ms and u.day < me)
  ) from w
$$;

/* Gestor: este curso / day use aceita o saldo dos planos? Não muda quem já entrou. */
create or replace function public.set_class_membership(p_class_id uuid, p_accepts boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  update classes cl set accepts_membership = p_accepts
  from venues v where cl.id = p_class_id and v.id = cl.venue_id and v.admin_id = auth.uid();
  if not found then raise exception 'Curso não encontrado.' using errcode = '42501'; end if;
end $$;

-- ── Quem pode chamar ─────────────────────────────────────────────────────────
revoke all on function public.membership_class_quote(uuid, uuid) from public, anon, authenticated;
revoke all on function public.membership_enroll(uuid, uuid, text, text, numeric, numeric, int) from public, anon, authenticated;
revoke all on function public.membership_reconcile(uuid) from public, anon, authenticated;
revoke all on function public.class_due_paid(uuid, uuid, text, numeric, numeric) from public, anon, authenticated;
revoke all on function public.class_due_expire(uuid) from public, anon, authenticated;
revoke all on function public.membership_usage_revert() from public, anon, authenticated;
revoke all on function public.my_class_quote(uuid) from public, anon;
revoke all on function public.membership_balance(uuid) from public, anon;
revoke all on function public.set_class_membership(uuid, boolean) from public, anon;
grant execute on function public.membership_class_quote(uuid, uuid) to service_role;
grant execute on function public.membership_enroll(uuid, uuid, text, text, numeric, numeric, int) to service_role;
grant execute on function public.membership_reconcile(uuid) to service_role;
grant execute on function public.class_due_paid(uuid, uuid, text, numeric, numeric) to service_role;
grant execute on function public.class_due_expire(uuid) to service_role;
grant execute on function public.my_class_quote(uuid) to authenticated;
grant execute on function public.membership_balance(uuid) to authenticated, service_role;
grant execute on function public.set_class_membership(uuid, boolean) to authenticated;
