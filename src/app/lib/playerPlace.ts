// O que a Home usa para sugerir jogos e clubes: onde o jogador já jogou e onde
// ele está. A posição fica só no aparelho — não vai para o banco.
import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import type { Coords, PlayerPlace } from './nearby';
import { wallNowIso } from './wallClock';

/** Clubes onde o jogador já teve partida, day use ou aula: id do clube → nº de vezes. */
export async function fetchPlayedVenues(userId: string): Promise<Record<string, number>> {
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
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  for (const g of [...(asOrganizer.data ?? []), ...(asPlayer.data ?? [])] as any[]) venueOf[g.id] = g.courts.venue_id;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  for (const e of (enrolled.data ?? []) as any[]) venueOf[e.class_id] = e.classes.venue_id;
  const count: Record<string, number> = {};
  for (const id of Object.values(venueOf)) count[id] = (count[id] ?? 0) + 1;
  return count;
}

// Nem todo navegador informa se a permissão já foi dada (Safari): guardamos que sim.
const ALLOWED_KEY = 'jh-location-allowed';
const allowedBefore = () => { try { return localStorage.getItem(ALLOWED_KEY) === '1'; } catch { return false; } };
const rememberAllowed = (yes: boolean) => {
  try { if (yes) localStorage.setItem(ALLOWED_KEY, '1'); else localStorage.removeItem(ALLOWED_KEY); } catch { /* navegação privada */ }
};

let lastCoords: Coords | null = null; // evita reordenar ao voltar para a Home

function readPosition(): Promise<Coords | 'denied' | null> {
  return new Promise(resolve => navigator.geolocation.getCurrentPosition(
    ({ coords }) => resolve({ lat: coords.latitude, lng: coords.longitude }),
    err => resolve(err.code === err.PERMISSION_DENIED ? 'denied' : null),
    { timeout: 8000, maximumAge: 10 * 60 * 1000 },
  ));
}

async function locationPermission(): Promise<'granted' | 'ask' | 'denied'> {
  if (!navigator.geolocation) return 'denied';
  try {
    const { state } = await navigator.permissions.query({ name: 'geolocation' });
    if (state !== 'prompt') return state;
  } catch { /* navegador sem Permissions API */ }
  return allowedBefore() ? 'granted' : 'ask';
}

export function usePlayerPlace(userId: string | undefined, city: string) {
  const [played, setPlayed] = useState<Record<string, number> | null>(null);
  const [coords, setCoords] = useState<Coords | null>(lastCoords);
  // 'checking' segura a lista por instantes para os cards não trocarem de lugar na tela
  const [status, setStatus] = useState<'checking' | 'ask' | 'locating' | 'done'>(lastCoords ? 'done' : 'checking');

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    fetchPlayedVenues(userId).catch(() => ({})).then(p => { if (!cancelled) setPlayed(p); });
    return () => { cancelled = true; };
  }, [userId]);

  const locate = useCallback(async () => {
    const pos = await readPosition();
    if (pos === 'denied') rememberAllowed(false);
    if (pos && pos !== 'denied') {
      rememberAllowed(true);
      lastCoords = pos;
      setCoords(pos);
    }
    setStatus('done');
  }, []);

  useEffect(() => {
    // Só pergunta quando o jogador toca no botão; aqui apenas usa a permissão já dada
    locationPermission().then(p => {
      if (p === 'granted') return locate();
      setStatus(p === 'ask' ? 'ask' : 'done');
    });
    const t = setTimeout(() => setStatus(s => (s === 'checking' ? 'done' : s)), 2500);
    return () => clearTimeout(t);
  }, [locate]);

  const place: PlayerPlace = { played: played ?? {}, coords, city };
  return {
    place,
    ready: played !== null && status !== 'checking',
    canAsk: status === 'ask',
    askLocation: () => { setStatus('locating'); locate(); },
  };
}
