-- Preço da hora adicional, definido em "Criar horários" junto com o da 1ª hora
-- (price_override). null = todas as horas custam o mesmo, como já era.
alter table public.slots add column if not exists extra_hour_price numeric;
alter table public.slots drop constraint if exists slots_extra_hour_price_valid;
alter table public.slots add constraint slots_extra_hour_price_valid check (extra_hour_price > 0);
comment on column public.slots.extra_hour_price is 'R$ de cada hora depois da primeira; null = igual a price_override';
