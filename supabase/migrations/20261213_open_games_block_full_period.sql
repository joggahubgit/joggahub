-- Partida aberta passa a ocupar o horário inteiro (antes: só os primeiros 30 min).
-- As funções novas já bloqueiam o período ao criar; isto corrige as partidas que
-- já existiam. Rodar DEPOIS de publicar as funções. Pode rodar mais de uma vez.
--
-- Só marca como ocupado: não apaga nada e não libera nada.

update public.slots s
set is_available = false
from public.games g
where g.is_open
  and g.status in ('scheduled', 'confirmed_booking')
  and g.slot_id is not null
  and g.scheduled_end_at > (now() at time zone 'America/Sao_Paulo') at time zone 'UTC'
  and s.court_id = g.court_id
  and s.start_time >= g.scheduled_at
  and s.start_time < g.scheduled_end_at
  and s.is_available;

-- Conferência: partidas futuras que já estão uma em cima da outra (o ideal é vir vazio).
select c.name as quadra, a.id as partida_1, a.scheduled_at as inicio_1, a.scheduled_end_at as fim_1,
       b.id as partida_2, b.scheduled_at as inicio_2, b.scheduled_end_at as fim_2
from public.games a
join public.games b on b.court_id = a.court_id and b.id > a.id
  and b.scheduled_at < a.scheduled_end_at and a.scheduled_at < b.scheduled_end_at
join public.courts c on c.id = a.court_id
where a.status in ('scheduled', 'confirmed_booking')
  and b.status in ('scheduled', 'confirmed_booking')
  and a.scheduled_end_at > (now() at time zone 'America/Sao_Paulo') at time zone 'UTC'
order by a.scheduled_at;
