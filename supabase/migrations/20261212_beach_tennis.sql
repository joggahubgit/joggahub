-- Beach tennis no cadastro de quadras do painel de administração.
-- Mesma função de 20261112, só com a modalidade nova na lista aceita.
create or replace function public.admin_add_court(p_venue uuid, p_name text, p_sport text, p_price numeric)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  perform admin_guard();
  if char_length(trim(coalesce(p_name, ''))) < 2 then raise exception 'Dê um nome à quadra.'; end if;
  if p_sport not in ('futevolei', 'beach_tennis', 'society', 'futsal', 'football') then raise exception 'Modalidade inválida.'; end if;
  insert into courts (venue_id, name, sport_type, price_per_hour, is_active)
  values (p_venue, trim(p_name), p_sport, coalesce(p_price, 0), true) returning id into v_id;
  return v_id;
end;
$$;
