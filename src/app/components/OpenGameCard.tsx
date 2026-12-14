// Partidas abertas criadas por jogadores: busca e card, no mesmo desenho do
// card de day use (dayuse/dayUse.tsx). Usado na Home.
import { useNavigate } from 'react-router-dom';
import { Clock, Users } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { formatBRL } from '@/app/lib/classSchedule';
import { ACTIVE_SPORTS, gameSport } from '@/app/lib/gameConfig';
import { wallDate, wallNowIso, wallTime } from '@/app/lib/wallClock';
import { GameTypeTag } from './GameTypePicker';
import { SportStrip } from './SportTag';
import { toCoords, type VenuePlace } from '@/app/lib/nearby';

export interface OpenGame extends VenuePlace {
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
    .select('id, scheduled_at, scheduled_end_at, current_players, max_players, price_per_player, game_type, sport_type, courts!inner(name, sport_type, venues!inner(id, name, city, lat, lng, is_public))')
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
      venueId: g.courts?.venues?.id ?? '',
      venueCity: g.courts?.venues?.city ?? '',
      venueCoords: toCoords(g.courts?.venues?.lat, g.courts?.venues?.lng),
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

/** `distance`: "3,2 km" ao lado do nome da quadra, quando se sabe onde o jogador está. */
export function OpenGameCard({ game, distance }: { game: OpenGame; distance?: string }) {
  const navigate = useNavigate();
  const left = game.maxPlayers - game.currentPlayers;
  return (
    <div onClick={() => navigate(`/open-game/${game.id}`)}
      className="bg-white border border-gray-200 rounded-xl overflow-hidden cursor-pointer hover:shadow-lg transition-shadow">
      <SportStrip sport={game.sport} right={<GameTypeTag gameType={game.gameType} />} />
      <div className="p-4">
      <div className="flex items-start justify-between mb-3">
        <div className="min-w-0">
          <p className="font-bold text-gray-900 truncate">{game.venueName}</p>
          <p className="flex text-sm text-gray-500">
            <span className="truncate">{game.courtName}</span>
            {distance && <span className="flex-shrink-0 whitespace-pre"> · {distance}</span>}
          </p>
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
    </div>
  );
}
