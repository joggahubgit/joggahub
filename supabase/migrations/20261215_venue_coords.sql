-- Posição do clube (venues.lat/lng, já existentes) acompanha o endereço:
-- trocar endereço ou cidade, por qualquer tela, limpa a posição antiga; o painel
-- do gestor localiza a nova no próximo acesso.
create or replace function public.venue_clear_coords()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if (new.address is distinct from old.address or new.city is distinct from old.city)
     and new.lat is not distinct from old.lat and new.lng is not distinct from old.lng then
    new.lat := null;
    new.lng := null;
  end if;
  return new;
end;
$$;

drop trigger if exists venue_clear_coords on public.venues;
create trigger venue_clear_coords
  before update on public.venues
  for each row execute function public.venue_clear_coords();
