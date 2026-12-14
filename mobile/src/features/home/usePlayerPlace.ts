// Port of src/app/lib/playerPlace.ts (web). The position stays on the device.
import { useCallback, useEffect, useState } from 'react';
import * as Location from 'expo-location';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { wallNowIso, type Coords, type PlayerPlace } from '@/lib/shared';

type Row = Record<string, any>;

/** Clubs where the player already had a game, day use or class: club id → times. */
async function fetchPlayedVenues(userId: string): Promise<Record<string, number>> {
  const now = wallNowIso();
  const past = 'id, courts!inner(venue_id)';
  const [asOrganizer, asPlayer, enrolled] = await Promise.all([
    supabase.from('games').select(past).eq('organizer_id', userId)
      .not('status', 'in', '(cancelled,expired)').lt('scheduled_at', now).order('scheduled_at', { ascending: false }).limit(200),
    supabase.from('games').select(`${past}, game_players!inner(player_id)`).eq('game_players.player_id', userId)
      .not('status', 'in', '(cancelled,expired)').lt('scheduled_at', now).order('scheduled_at', { ascending: false }).limit(200),
    supabase.from('class_enrollments').select('class_id, classes!inner(venue_id, start_date)').eq('player_id', userId)
      .eq('status', 'active').lt('classes.start_date', now.substring(0, 10)).limit(200),
  ]);
  const venueOf: Record<string, string> = {};
  for (const g of [...(asOrganizer.data ?? []), ...(asPlayer.data ?? [])] as Row[]) venueOf[g.id] = g.courts.venue_id;
  for (const e of (enrolled.data ?? []) as Row[]) venueOf[e.class_id] = e.classes.venue_id;
  const count: Record<string, number> = {};
  for (const id of Object.values(venueOf)) count[id] = (count[id] ?? 0) + 1;
  return count;
}

let lastCoords: Coords | null = null;

async function readPosition(): Promise<Coords | null> {
  const recent = await Location.getLastKnownPositionAsync({ maxAge: 10 * 60 * 1000 }).catch(() => null);
  const pos = recent ?? (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }).catch(() => null));
  return pos && { lat: pos.coords.latitude, lng: pos.coords.longitude };
}

export function usePlayerPlace(userId: string, city: string) {
  const played = useQuery({ queryKey: ['playedVenues', userId], queryFn: () => fetchPlayedVenues(userId) });
  const [coords, setCoords] = useState<Coords | null>(lastCoords);
  // 'checking' holds the list for a moment so the cards don't swap places on screen
  const [status, setStatus] = useState<'checking' | 'ask' | 'locating' | 'done'>(lastCoords ? 'done' : 'checking');

  const locate = useCallback(async () => {
    const pos = await readPosition();
    if (pos) {
      lastCoords = pos;
      setCoords(pos);
    }
    setStatus('done');
  }, []);

  useEffect(() => {
    // The system prompt only appears when the player taps the button; here we just use a permission already given
    Location.getForegroundPermissionsAsync()
      .then(p => {
        if (p.granted) return locate();
        setStatus(p.canAskAgain ? 'ask' : 'done');
      })
      .catch(() => setStatus('done'));
    const t = setTimeout(() => setStatus(s => (s === 'checking' ? 'done' : s)), 2500);
    return () => clearTimeout(t);
  }, [locate]);

  async function askLocation() {
    setStatus('locating');
    const p = await Location.requestForegroundPermissionsAsync().catch(() => null);
    if (p?.granted) await locate();
    else setStatus('done');
  }

  const place: PlayerPlace = { played: played.data ?? {}, coords, city };
  return { place, ready: !played.isPending && status !== 'checking', canAsk: status === 'ask', askLocation };
}
