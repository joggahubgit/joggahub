-- /admin edita tudo o que o gestor edita no Perfil do Clube: CEP, descrição,
-- horário de funcionamento, fotos, comodidades e várias modalidades por quadra.
-- Depende de 20261218. Só acrescenta: a tela antiga continua funcionando.

alter table public.venues add column if not exists cep text;
comment on column public.venues.cep is 'Formato 00000-000.';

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
      'admin_id', v.admin_id, 'is_public', v.is_public,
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

-- Campo ausente em p_data = não muda; vazio = apaga (fica null).
--   courts: [{ id?, name, sport_types, price_per_hour, is_active }]; sem id = quadra nova
--   amenities / images: valem para todas as quadras, como no painel do gestor
create or replace function public.admin_update_venue(p_venue uuid, p_data jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_fee numeric := nullif(trim(p_data->>'membership_fee_percent'), '')::numeric;
  v_cep text := p_data->>'cep';
  v_amenities text[];
  v_images text[];
  v_sports text[];
  v_name text;
  c jsonb;
begin
  perform admin_guard();
  if v_fee is not null and (v_fee < 0 or v_fee > 50) then
    raise exception 'A taxa das mensalidades vai de 0%% a 50%%.';
  end if;
  if coalesce(v_cep, '') <> '' and v_cep !~ '^[0-9]{5}-[0-9]{3}$' then
    raise exception 'CEP inválido.';
  end if;
  if jsonb_typeof(p_data->'weekly_hours') = 'array' and jsonb_array_length(p_data->'weekly_hours') <> 7 then
    raise exception 'Horário de funcionamento inválido.';
  end if;

  update venues set
    name = coalesce(nullif(trim(p_data->>'name'), ''), name),
    city = case when p_data ? 'city' then nullif(trim(p_data->>'city'), '') else city end,
    address = case when p_data ? 'address' then nullif(trim(p_data->>'address'), '') else address end,
    cep = case when p_data ? 'cep' then nullif(v_cep, '') else cep end,
    phone = case when p_data ? 'phone' then nullif(trim(p_data->>'phone'), '') else phone end,
    email = case when p_data ? 'email' then nullif(trim(p_data->>'email'), '') else email end,
    description = case when p_data ? 'description' then nullif(trim(p_data->>'description'), '') else description end,
    weekly_hours = case when jsonb_typeof(p_data->'weekly_hours') = 'array' then p_data->'weekly_hours' else weekly_hours end,
    opening_hours = case when jsonb_typeof(p_data->'weekly_hours') = 'array' then p_data->>'opening_hours' else opening_hours end
  where id = p_venue;
  if not found then raise exception 'Arena não encontrada.'; end if;

  insert into venue_payout_settings (venue_id, schedule, pix_key, account_holder, document, updated_at)
  values (p_venue, coalesce(p_data->>'schedule', 'per_game'), nullif(trim(p_data->>'pix_key'), ''), nullif(trim(p_data->>'account_holder'), ''), nullif(trim(p_data->>'document'), ''), now())
  on conflict (venue_id) do update set
    schedule = coalesce(p_data->>'schedule', venue_payout_settings.schedule),
    pix_key = case when p_data ? 'pix_key' then excluded.pix_key else venue_payout_settings.pix_key end,
    account_holder = case when p_data ? 'account_holder' then excluded.account_holder else venue_payout_settings.account_holder end,
    document = case when p_data ? 'document' then excluded.document else venue_payout_settings.document end,
    updated_at = now();
  if v_fee is not null then
    update venue_payout_settings set membership_fee_percent = v_fee where venue_id = p_venue;
  end if;

  if jsonb_typeof(p_data->'courts') = 'array' then
    for c in select * from jsonb_array_elements(p_data->'courts') loop
      v_name := trim(coalesce(c->>'name', ''));
      if char_length(v_name) < 2 then raise exception 'Toda quadra precisa de um nome.'; end if;
      select array_agg(x) into v_sports from jsonb_array_elements_text(c->'sport_types') x;
      if v_sports is null or not v_sports <@ array['futevolei','beach_tennis','society','futsal','football','padel','volleyball','basketball'] then
        raise exception 'Escolha a modalidade da quadra "%".', v_name;
      end if;
      if coalesce((c->>'price_per_hour')::numeric, 0) < 0 then raise exception 'Preço inválido na quadra "%".', v_name; end if;
      if c->>'id' is null then
        -- Quadra nova nasce com as fotos e comodidades que a arena já tem
        insert into courts (venue_id, name, sport_type, sport_types, price_per_hour, surface, is_active, amenities, images)
        values (p_venue, v_name, v_sports[1], v_sports, coalesce((c->>'price_per_hour')::numeric, 0), 'Areia', coalesce((c->>'is_active')::boolean, true),
          coalesce((select o.amenities from courts o where o.venue_id = p_venue order by o.created_at limit 1), '{}'),
          coalesce((select o.images from courts o where o.venue_id = p_venue order by o.created_at limit 1), '{}'));
      else
        update courts set name = v_name, sport_type = v_sports[1], sport_types = v_sports,
          price_per_hour = coalesce((c->>'price_per_hour')::numeric, price_per_hour),
          is_active = coalesce((c->>'is_active')::boolean, is_active)
        where id = (c->>'id')::uuid and venue_id = p_venue;
        if not found then raise exception 'Quadra não encontrada nesta arena.'; end if;
      end if;
    end loop;
  end if;

  if jsonb_typeof(p_data->'amenities') = 'array' then
    select coalesce(array_agg(x), '{}') into v_amenities from jsonb_array_elements_text(p_data->'amenities') x;
    update courts set amenities = v_amenities where venue_id = p_venue;
  end if;
  if jsonb_typeof(p_data->'images') = 'array' then
    select coalesce(array_agg(x), '{}') into v_images from jsonb_array_elements_text(p_data->'images') x;
    update courts set images = v_images where venue_id = p_venue;
  end if;
end;
$$;
