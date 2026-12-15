/** Read-only court/venue queries, ported from FindCourts, Home and CourtDetails (web). */
import { supabase } from '@/lib/supabase';
import { buildSlotGrid, type RawSlot, type SlotItem } from './schedule';
import { ACTIVE_SPORTS, bookableSports, wallNowIso, wallNowMs } from '@/lib/shared';

export interface CourtListItem {
  id: string;
  name: string;
  sports: string[];
  surface: string | null;
  minSlotPrice: number | null;
  image: string | null;
  venueId: string;
  venueName: string;
  venueCity: string;
  venueAddress: string;
  rating: number | null;
  reviewCount: number | null;
  isActive: boolean;
}

/** Active courts with their club and cheapest open slot in the next 14 days (mirrors FindCourts). */
export async function fetchCourts(): Promise<CourtListItem[]> {
  const { data: courts, error } = await supabase
    .from('courts')
    .select('id, name, venue_id, images, price_per_hour, sport_type, sport_types, surface, rating, review_count, is_active, venues!inner(is_public)')
    .neq('is_active', false)
    .in('sport_type', ACTIVE_SPORTS)
    .eq('venues.is_public', true); // arena escondida (ex.: demonstração) fica de fora
  if (error) throw error;
  if (!courts?.length) return [];

  const venueIds = [...new Set(courts.map(c => c.venue_id).filter(Boolean))];
  const { data: venues, error: vErr } = await supabase.from('venues').select('id, name, address, city').in('id', venueIds);
  if (vErr) throw vErr;
  const venueById = Object.fromEntries((venues ?? []).map(v => [v.id, v]));

  // The price lives in the open slots: cheapest one per court. One small query per
  // court, because all slots together pass the 1000-row limit.
  const now = wallNowIso();
  const until = new Date(wallNowMs() + 14 * 86_400_000).toISOString().substring(0, 10);
  const cheapest = await Promise.all(courts.map(c => supabase
    .from('slots')
    .select('price_override')
    .eq('court_id', c.id)
    .eq('is_available', true)
    .gte('start_time', now)
    .lte('start_time', `${until}T23:59:59`)
    .order('price_override', { ascending: true, nullsFirst: false })
    .limit(1)));
  const minPrice: Record<string, number> = {};
  courts.forEach((c, i) => {
    const slot = cheapest[i].data?.[0];
    const price = slot && (slot.price_override ?? c.price_per_hour); // old slots have no price of their own
    if (price) minPrice[c.id] = price;
  });

  return courts
    .map(c => {
      const v = venueById[c.venue_id];
      return {
        id: c.id,
        name: c.name,
        sports: bookableSports(c),
        surface: c.surface ?? null,
        minSlotPrice: minPrice[c.id] ?? null,
        image: c.images?.[0] ?? null,
        venueId: c.venue_id,
        venueName: v?.name ?? '',
        venueCity: v?.city ?? '',
        venueAddress: v?.address ?? '',
        rating: c.rating ?? null,
        reviewCount: c.review_count ?? null,
        isActive: c.is_active !== false,
      };
    });
  // Database order, like the web (no client-side sort).
}

export interface VenueCourt {
  id: string;
  name: string;
  /** Sports players can pick on this court, main one first. */
  sports: string[];
  pricePerHour: number;
}

export interface CourtPage {
  courtId: string;
  name: string;
  rating: number;
  reviews: number;
  images: string[];
  amenities: string[];
  venue: {
    id: string;
    name: string;
    address: string | null;
    city: string | null;
    phone: string | null;
    email: string | null;
    description: string | null;
    openingHours: string | null;
    membershipsEnabled: boolean;
  } | null;
  /** All active courts of the club — the booking grid shows them side by side, like the web. */
  courts: VenueCourt[];
}

export async function fetchCourtPage(courtId: string): Promise<CourtPage | null> {
  const { data: court, error } = await supabase.from('courts').select('*').eq('id', courtId).maybeSingle();
  if (error) throw error;
  if (!court) return null;

  let venue: CourtPage['venue'] = null;
  let courts: VenueCourt[] = [{ id: court.id, name: court.name, sports: bookableSports(court), pricePerHour: court.price_per_hour ?? 0 }];
  if (court.venue_id) {
    const [{ data: v }, { data: siblings }] = await Promise.all([
      supabase.from('venues').select('id, name, address, city, phone, email, description, opening_hours, memberships_enabled').eq('id', court.venue_id).maybeSingle(),
      supabase.from('courts').select('id, name, sport_type, sport_types, price_per_hour').eq('venue_id', court.venue_id).neq('is_active', false).in('sport_type', ACTIVE_SPORTS).order('name'),
    ]);
    if (v) {
      venue = {
        id: v.id,
        name: v.name,
        address: v.address,
        city: v.city,
        phone: v.phone,
        email: v.email,
        description: v.description,
        openingHours: v.opening_hours,
        membershipsEnabled: !!v.memberships_enabled,
      };
    }
    if (siblings?.length) {
      courts = siblings.map(s => ({ id: s.id, name: s.name, sports: bookableSports(s), pricePerHour: s.price_per_hour ?? 0 }));
    }
  }

  return {
    courtId: court.id,
    name: court.name,
    rating: court.rating ?? 0,
    reviews: court.review_count ?? 0,
    images: court.images?.length ? court.images : ['https://images.unsplash.com/photo-1624880357913-a8539238245b?w=800&q=80'],
    amenities: court.amenities ?? [],
    venue,
    courts,
  };
}

/** Slot grid per court for one date (mirrors CourtDetails.fetchSlots). */
export async function fetchSlotGrid(courts: VenueCourt[], date: string): Promise<Record<string, SlotItem[]>> {
  if (!courts.length) return {};
  const ids = courts.map(c => c.id);
  const dayOfWeek = new Date(`${date}T12:00:00`).getDay();

  const [schedules, slots] = await Promise.all([
    supabase.from('court_schedules').select('court_id, open_time, close_time, price').in('court_id', ids).eq('day_of_week', dayOfWeek),
    supabase
      .from('slots')
      .select('id, court_id, start_time, end_time, is_available, price_override, extra_hour_price')
      .in('court_id', ids)
      .gte('start_time', `${date}T00:00:00`)
      .lte('start_time', `${date}T23:59:59`),
  ]);
  if (schedules.error) throw schedules.error;
  if (slots.error) throw slots.error;

  const slotIds = (slots.data ?? []).map(s => s.id);
  const gameBySlotId: Record<string, string> = {};
  if (slotIds.length) {
    const { data: games, error } = await supabase
      .from('games')
      .select('id, slot_id')
      .in('slot_id', slotIds)
      .not('status', 'in', '("expired","cancelled")')
      .eq('is_open', true);
    if (error) throw error;
    for (const g of games ?? []) if (g.slot_id) gameBySlotId[g.slot_id] = g.id;
  }

  const scheduleByCourt = Object.fromEntries((schedules.data ?? []).map(s => [s.court_id, s]));
  return Object.fromEntries(
    courts.map(c => {
      const schedule = scheduleByCourt[c.id];
      return [
        c.id,
        buildSlotGrid({
          slots: (slots.data ?? []).filter(s => s.court_id === c.id) as RawSlot[],
          schedulePrice: schedule?.price ?? null,
          fallbackPrice: c.pricePerHour,
          gameBySlotId,
        }),
      ];
    }),
  );
}

export interface OpenGameAtSlot {
  id: string;
  maxPlayers: number;
  currentPlayers: number;
  sport: string | null;
}

/** Open games on a date keyed by slot id, for the "Jogos Abertos" tab (mirrors CourtDetails). */
export async function fetchOpenGamesBySlot(courtIds: string[], date: string): Promise<Record<string, OpenGameAtSlot>> {
  if (!courtIds.length) return {};
  const { data, error } = await supabase
    .from('games')
    .select('id, slot_id, max_players, current_players, sport_type')
    .in('court_id', courtIds)
    .eq('is_open', true)
    .gte('scheduled_at', `${date}T00:00:00`)
    .lte('scheduled_at', `${date}T23:59:59`);
  if (error) throw error;
  const bySlot: Record<string, OpenGameAtSlot> = {};
  for (const g of data ?? []) {
    if (g.slot_id) bySlot[g.slot_id] = { id: g.id, maxPlayers: g.max_players ?? 0, currentPlayers: g.current_players ?? 0, sport: g.sport_type };
  }
  return bySlot;
}
