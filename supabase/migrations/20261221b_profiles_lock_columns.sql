-- Telefone dos jogadores (LGPD) — parte 2 de 2. Rodar DEPOIS de publicar o site
-- que lê telefones por player_phones/search_players (20261221_player_contacts.sql).
--
-- 1) Ninguém lê a coluna phone direto da tabela (nem sem login, nem logado).
-- 2) O jogador só edita os campos do próprio perfil que as telas usam:
--    não dá mais para mudar role, xp, games_played nem created_at.
--
-- ATENÇÃO para o futuro: coluna nova em profiles NÃO fica visível sozinha.
-- Incluir no grant select abaixo (se for pública) e no grant update (se o
-- jogador puder editar).

revoke select, insert, update, delete on public.profiles from anon, authenticated;

grant select (id, name, skill_level, avatar_url, location, preferred_position, role,
              xp, games_played, created_at, updated_at, dominant_foot, availability,
              bio, onboarding_completed)
  on public.profiles to anon, authenticated;

grant update (name, phone, skill_level, avatar_url, location, preferred_position,
              dominant_foot, availability, bio, onboarding_completed, updated_at)
  on public.profiles to authenticated;
