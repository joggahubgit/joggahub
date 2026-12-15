/**
 * Partida aberta · Day use do clube no app (web: src/app/components/dayuse/*).
 * Por dentro é um "classes" com kind = 'day_use': 1 data, preço fixo por pessoa.
 */
import { supabase } from '@/lib/supabase';
import { CLASSES_ENABLED } from '@/lib/features';
import { ACTIVE_SPORTS, toCoords, type VenuePlace } from '@/lib/shared';
import { wallNowText } from '@/features/classes/api';
import type { DueFields } from '@/features/memberships/api';

export const DAY_USE_LEAVE_HOURS = 24;

export interface DayUseCard extends VenuePlace {
  id: string;
  title: string;
  sport: string;
  venueName: string;
  courtName: string;
  courtId: string;
  startsAt: string;
  endsAt: string;
  capacity: number;
  enrolled: number;
  price: number;
}

/** Day uses ativos que ainda não começaram (opcional: só os de um dia). */
export async function fetchOpenDayUses(date?: string): Promise<DayUseCard[]> {
  if (!CLASSES_ENABLED) return [];
  let q = supabase.from('classes')
    .select('id, title, sport_type, capacity, enrolled_count, price, court_id, start_date, venues!inner(id, name, city, lat, lng, is_public), courts(name), class_sessions(starts_at, ends_at)')
    .eq('kind', 'day_use').eq('status', 'active').eq('venues.is_public', true).in('sport_type', ACTIVE_SPORTS);
  q = date ? q.eq('start_date', date) : q.gte('start_date', wallNowText().substring(0, 10));
  const { data, error } = await q.order('start_date');
  if (error) throw error;
  const now = wallNowText();
  return ((data ?? []) as any[])
    .flatMap((c): DayUseCard[] => {
      const s = c.class_sessions?.[0];
      return s ? [{
        id: c.id, title: c.title, sport: c.sport_type,
        venueName: c.venues?.name ?? '', courtName: c.courts?.name ?? '', courtId: c.court_id,
        venueId: c.venues?.id ?? '', venueCity: c.venues?.city ?? '', venueCoords: toCoords(c.venues?.lat, c.venues?.lng),
        startsAt: s.starts_at, endsAt: s.ends_at,
        capacity: c.capacity, enrolled: c.enrolled_count, price: Number(c.price),
      }] : [];
    })
    .filter(d => d.startsAt.substring(0, 19) > now)
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
}

export interface DayUse {
  id: string; kind: string; title: string; description: string | null; sport_type: string;
  capacity: number; enrolled_count: number; price: number; status: string;
  venues: { name: string; city: string | null; address: string | null } | null;
  courts: { name: string } | null;
}
export interface DayUsePlayer { player_id: string; name: string | null; avatar_url: string | null }
export interface DayUseEnrollment extends DueFields { status: string; amount_paid: number; service_fee: number; payment_held: boolean }

export async function fetchDayUsePage(id: string, userId: string) {
  const [{ data: c, error }, { data: s }, { data: p }, { data: e }] = await Promise.all([
    supabase.from('classes')
      .select('id, kind, title, description, sport_type, capacity, enrolled_count, price, status, venues(name, city, address), courts(name)')
      .eq('id', id).maybeSingle(),
    supabase.from('class_sessions').select('starts_at, ends_at').eq('class_id', id).limit(1).maybeSingle(),
    supabase.rpc('day_use_players', { p_class_id: id }),
    supabase.from('class_enrollments').select('id, status, amount_paid, service_fee, payment_held, due_lessons, due_amount, due_deadline')
      .eq('class_id', id).eq('player_id', userId).order('created_at', { ascending: false }).limit(1).maybeSingle(),
  ]);
  if (error) throw error;
  return {
    du: (c as unknown as DayUse) ?? null,
    session: (s as { starts_at: string; ends_at: string }) ?? null,
    players: (p as DayUsePlayer[]) ?? [],
    enrollment: (e as unknown as DayUseEnrollment) ?? null,
  };
}
