-- Competitiva x amistosa: só as competitivas contam para rating e ranking.
-- 'competitive' = competitiva, 'casual' = amistosa.
--
-- Até aqui toda partida era gravada como 'casual' sem ninguém ter escolhido, e
-- todas contavam. Elas viram competitivas para o histórico não se perder.
--
-- ATENÇÃO: o UPDATE só pode rodar ANTES de o site com a escolha ir ao ar.
-- Depois disso ele transformaria amistosas de verdade em competitivas.

alter table public.games alter column game_type set default 'competitive';

update public.games set game_type = 'competitive' where game_type = 'casual';
