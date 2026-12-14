import { supabase } from '@/lib/supabase';
import { gameSport } from './gameConfig';

export interface GameSummary {
  sport: string; gameType: string; courtName: string; venueName: string; startsAt: string; endsAt: string | null;
}

/** What was saved for a game, for confirmation screens and emails. Null when it can't be read; never throws. */
export async function fetchGameSummary(gameId: string): Promise<GameSummary | null> {
  try {
    const { data } = await supabase.from('games')
      .select('sport_type, game_type, scheduled_at, scheduled_end_at, courts(name, sport_type, venues(name))')
      .eq('id', gameId).maybeSingle();
    if (!data?.scheduled_at) return null;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const court = data.courts as any;
    return {
      sport: gameSport(data.sport_type, court?.sport_type), gameType: data.game_type,
      courtName: court?.name ?? '', venueName: court?.venues?.name ?? '',
      startsAt: data.scheduled_at, endsAt: data.scheduled_end_at ?? null,
    };
  } catch {
    return null;
  }
}

/** Sport of each game or class, by its id. */
export async function fetchSportsOf(items: { game_id: string | null; class_id: string | null }[]): Promise<Record<string, string>> {
  const games = items.map(i => i.game_id).filter((x): x is string => !!x);
  const classes = items.map(i => i.class_id).filter((x): x is string => !!x);
  const [g, c] = await Promise.all([
    games.length ? supabase.from('games').select('id, sport_type, courts(sport_type)').in('id', games) : null,
    classes.length ? supabase.from('classes').select('id, sport_type').in('id', classes) : null,
  ]);
  const out: Record<string, string> = {};
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (g?.data ?? []).forEach((x: any) => { out[x.id] = gameSport(x.sport_type, x.courts?.sport_type); });
  (c?.data ?? []).forEach(x => { out[x.id] = x.sport_type ?? ''; });
  return out;
}
