-- Mensalidades v2: o clube monta os planos no painel e o jogador assina no app.
-- Nada é apagado: as colunas antigas (price_monthly/semester/annual) e a tabela
-- membership_plan_benefits (outubro/2026) ficam sem uso.

-- ── Preços por período ───────────────────────────────────────────────────────
-- prices = [{"months":0,"price":329.5},{"months":4,"price":299}], sempre R$/mês.
-- months 0 = recorrente (sem fidelidade); N = fidelidade de N meses.
create or replace function public.valid_plan_prices(p jsonb)
returns boolean language plpgsql immutable set search_path = '' as $$
declare
  e jsonb;
  m numeric;
  seen numeric[] := '{}';
begin
  if p is null or jsonb_typeof(p) <> 'array' or jsonb_array_length(p) > 8 then return false; end if;
  for e in select value from jsonb_array_elements(p) loop
    if jsonb_typeof(e) <> 'object'
       or coalesce(jsonb_typeof(e->'months'), '') <> 'number'
       or coalesce(jsonb_typeof(e->'price'), '') <> 'number' then return false; end if;
    m := (e->>'months')::numeric;
    if m <> trunc(m) or m < 0 or m = 1 or m > 24 or m = any(seen) then return false; end if;
    if (e->>'price')::numeric < 5 or (e->>'price')::numeric > 20000
       or (e->>'price')::numeric <> round((e->>'price')::numeric, 2) then return false; end if;
    seen := seen || m;
  end loop;
  return true;
end $$;

alter table public.membership_plans
  add column if not exists prices jsonb not null default '[]'::jsonb,
  -- Aulas com professor
  add column if not exists includes_classes boolean not null default false,
  add column if not exists classes_per_day smallint,
  add column if not exists classes_per_week smallint,
  add column if not exists classes_per_month smallint,
  add column if not exists sports text[],                       -- null = todas as modalidades
  -- Day use: não incluso, N por mês ou ilimitado (incluso com quantidade null)
  add column if not exists includes_day_use boolean not null default false,
  add column if not exists day_use_per_month smallint,
  -- Desconto no 1º mês para quem nunca assinou neste clube
  add column if not exists first_month_discount_percent smallint,
  add column if not exists first_month_discount_until date,     -- null = sem data para acabar
  add column if not exists first_month_discount_needs_term boolean not null default true;

alter table public.membership_plans drop constraint if exists membership_plans_has_price;
update public.membership_plans set is_active = false where is_active and prices = '[]'::jsonb;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'membership_plans_prices_ok') then
    alter table public.membership_plans
      add constraint membership_plans_prices_ok check (public.valid_plan_prices(prices) and (not is_active or prices <> '[]'::jsonb)),
      add constraint membership_plans_limits_ok check (
        coalesce(classes_per_day, 1) between 1 and 10
        and coalesce(classes_per_week, 1) between 1 and 50
        and coalesce(classes_per_month, 1) between 1 and 200
        and coalesce(day_use_per_month, 1) between 1 and 100
        and (not includes_classes or coalesce(classes_per_day, classes_per_week, classes_per_month) is not null)
      ),
      add constraint membership_plans_discount_ok check (coalesce(first_month_discount_percent, 1) between 1 and 90);
  end if;
end $$;

-- ── Assinaturas ──────────────────────────────────────────────────────────────
alter table public.memberships
  add column if not exists commitment_months smallint not null default 0,
  add column if not exists terms jsonb,                          -- cópia do plano na assinatura
  add column if not exists fee_percent numeric(5,2) not null default 8,
  add column if not exists first_month_discount smallint,
  add column if not exists source text not null default 'app',   -- 'club' = membro antigo cadastrado pelo clube
  add column if not exists stripe_checkout_session_id text,
  add column if not exists past_due_since timestamptz,
  add column if not exists ends_at timestamptz,                  -- término já marcado
  add column if not exists canceled_by text,
  add column if not exists synced_at timestamptz;

alter table public.memberships alter column commitment drop not null;
alter table public.memberships drop constraint if exists memberships_commitment_check;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'memberships_v2_ok') then
    alter table public.memberships add constraint memberships_v2_ok check (
      commitment_months between 0 and 24
      and source in ('app', 'club')
      and (canceled_by is null or canceled_by in ('member', 'club'))
    );
  end if;
end $$;

-- ── Mensalidades pagas (uma linha por fatura) ────────────────────────────────
create table if not exists public.membership_payments (
  id uuid primary key default gen_random_uuid(),
  membership_id uuid not null references public.memberships(id) on delete cascade,
  venue_id uuid not null references public.venues(id) on delete cascade,
  player_id uuid not null references public.profiles(id) on delete cascade,
  stripe_invoice_id text not null unique,
  amount numeric(10,2) not null,       -- pago pelo aluno
  fee numeric(10,2) not null,          -- taxa JoggaHub, descontada do clube
  period_start timestamptz,
  period_end timestamptz,
  paid_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index if not exists membership_payments_membership_idx on public.membership_payments (membership_id, paid_at desc);
create index if not exists membership_payments_venue_idx on public.membership_payments (venue_id, paid_at desc);

alter table public.membership_payments enable row level security;
do $$ begin
  -- Só leitura; quem grava é o servidor
  if not exists (select 1 from pg_policies where tablename = 'membership_payments' and policyname = 'Member and club admin read payments') then
    create policy "Member and club admin read payments" on public.membership_payments
      for select using (
        player_id = auth.uid()
        or exists (select 1 from public.venues v where v.id = venue_id and v.admin_id = auth.uid())
      );
  end if;
end $$;
