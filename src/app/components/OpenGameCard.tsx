// Partidas abertas criadas por jogadores: busca e card, no mesmo desenho do
// card de day use (dayuse/dayUse.tsx). Usado na Home.
import { useNavigate } from 'react-router-dom';
import { Clock, Handshake, Trophy, Users } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { formatBRL } from '@/app/lib/classSchedule';
import { ACTIVE_SPORTS, gameSport, gameTypeLabel, isFriendly } from '@/app/lib/gameConfig';
import { wallDate, wallNowIso, wallTime } from '@/app/lib/wallClock';
import { SPORT_LABELS } from './dayuse/dayUse';

export interface OpenGame {
  id: string;
  courtName: string;
  venueName: string;
  sport: string;
  startsAt: string;
  endsAt: string | null;
  currentPlayers: number;
  maxPlayers: number;
  pricePerPlayer: number;
  gameType: string;
}

/** Partidas abertas com vaga que ainda não começaram, em ordem de data. */
export async function fetchOpenGames(limit: number): Promise<OpenGame[]> {
  const { data } = await supabase
    .from('games')
    // Só arenas visíveis ao público (a arena de demonstração fica escondida)
    .select('id, scheduled_at, scheduled_end_at, current_players, max_players, price_per_player, game_type, sport_type, courts!inner(name, sport_type, venues!inner(name, is_public))')
    .eq('courts.venues.is_public', true)
    .in('courts.sport_type', ACTIVE_SPORTS)
    .eq('is_open', true)
    .in('status', ['scheduled', 'confirmed_booking'])
    .gte('scheduled_at', wallNowIso())
    .order('scheduled_at', { ascending: true })
    // Busca a mais: as lotadas saem aqui embaixo (o PostgREST não compara duas colunas)
    .limit(limit * 3 + 1);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return ((data ?? []) as any[])
    .filter(g => g.current_players < g.max_players)
    .map(g => ({
      id: g.id,
      courtName: g.courts?.name ?? '',
      venueName: g.courts?.venues?.name ?? '',
      sport: gameSport(g.sport_type, g.courts?.sport_type),
      startsAt: g.scheduled_at,
      endsAt: g.scheduled_end_at ?? null,
      currentPlayers: g.current_players ?? 0,
      maxPlayers: g.max_players ?? 0,
      pricePerPlayer: Number(g.price_per_player) || 0,
      gameType: g.game_type,
    }))
    .slice(0, limit);
}

export function OpenGameCard({ game }: { game: OpenGame }) {
  const navigate = useNavigate();
  const left = game.maxPlayers - game.currentPlayers;
  const TypeIcon = isFriendly(game.gameType) ? Handshake : Trophy;
  return (
    <div onClick={() => navigate(`/open-game/${game.id}`)}
      className="bg-white border border-violet-200 rounded-xl p-4 cursor-pointer hover:shadow-lg transition-shadow">
      <div className="flex items-start justify-between mb-3">
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-wide text-violet-600 flex items-center gap-1 mb-0.5">
            <TypeIcon className="w-3.5 h-3.5 flex-shrink-0" />Partida aberta · {gameTypeLabel(game.gameType)}
          </p>
          <p className="font-bold text-gray-900 truncate">{game.venueName}</p>
          <p className="text-sm text-gray-500 truncate">{game.courtName}{SPORT_LABELS[game.sport] ? ` · ${SPORT_LABELS[game.sport]}` : ''}</p>
        </div>
        <div className="text-right flex-shrink-0 ml-2">
          <p className="text-xl font-bold text-violet-600">{formatBRL(game.pricePerPlayer)}</p>
          <p className="text-xs text-gray-400">por pessoa</p>
        </div>
      </div>
      <div className="flex items-center gap-1.5 text-sm text-gray-600 mb-3">
        <Clock className="w-4 h-4" />
        <span className="inline-block first-letter:uppercase">
          {wallDate(game.startsAt, { weekday: 'short', day: 'numeric', month: 'short' })} · {wallTime(game.startsAt)}{game.endsAt ? `–${wallTime(game.endsAt)}` : ''}
        </span>
      </div>
      <div className="flex items-center justify-between text-sm">
        <div className="flex items-center gap-2">
          <Users className="w-4 h-4 text-gray-400" />
          <span className="font-semibold text-gray-900">{game.currentPlayers}/{game.maxPlayers}</span>
          <span className="text-gray-500">jogadores</span>
        </div>
        <span className="px-2.5 py-1 bg-green-100 text-green-700 text-xs font-bold rounded-full">{left} {left === 1 ? 'vaga' : 'vagas'}</span>
      </div>
      <div className="mt-3 flex gap-1">
        {Array.from({ length: game.maxPlayers }).map((_, i) => (
          <div key={i} className={`flex-1 h-1.5 rounded-full ${i < game.currentPlayers ? 'bg-violet-600' : 'bg-gray-200'}`} />
        ))}
      </div>
    </div>
  );
}
