// Shared rules for the checkout functions (create-*-checkout-session, stripe-webhook,
// finalize-checkout). Keep in sync with src/app/lib/gameConfig.ts.

import { bookingPrice, openForWhole } from './courtPricing.ts';

export const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

export function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

/** Version tag written to Stripe metadata by the server-side fulfillment flow. */
export const METADATA_VERSION = '2';

// Mirrors SPORT_PLAYER_RULES in src/app/lib/gameConfig.ts.
const SPORT_PLAYER_RULES: Record<string, { min: number; max: number }> = {
  football: { min: 10, max: 18 },
  society: { min: 10, max: 18 },
  futsal: { min: 10, max: 18 },
  futevolei: { min: 4, max: 4 },
  beach_tennis: { min: 4, max: 4 },
};
const FALLBACK_PLAYER_RULE = { min: 4, max: 8 };
export const playerRule = (sport: string) => SPORT_PLAYER_RULES[sport] ?? FALLBACK_PLAYER_RULE;

/** Mirrors CAPTURE_CUTOFF_HOURS: joins close when split holds are captured. */
export const CAPTURE_CUTOFF_HOURS = 2;

export const SPORT_LABELS: Record<string, string> = {
  football: 'Futebol', society: 'Society', futsal: 'Futsal', futevolei: 'Futevôlei', beach_tennis: 'Beach Tennis',
};

/**
 * Sport of a new game. A court may have several (courts.sport_types): the choice
 * must be one of them. Without a choice (older app versions) it is the main one.
 * Same list as courtSports in src/app/lib/gameConfig.ts.
 */
export function sportForGame(court: { sport_type: string; sport_types?: string[] | null }, requested: unknown): string {
  if (requested == null || requested === '') return court.sport_type;
  const all = court.sport_types ?? [];
  const offered = all.includes(court.sport_type) ? all : [court.sport_type];
  if (!offered.includes(String(requested))) throw new UserError('Esta quadra não tem essa modalidade. Escolha outra.');
  return String(requested);
}

/** Service fee: 8% + R$2,50 per transaction (same as before). */
export const serviceFeeFor = (base: number) => round2(base * 0.08 + 2.5);
export const round2 = (n: number) => Math.round(n * 100) / 100;

/** Same list as BOOKING_DURATIONS in src/app/lib/gameConfig.ts. */
export const durationOrNull = (v: unknown) => ([60, 90, 120].includes(Number(v)) ? Number(v) : null);

/**
 * Only 'competitive' games move ratings and rankings; 'casual' is the friendly one.
 * Anything else (older app/site versions, payments started before this existed)
 * counts, as every game did before the choice was introduced.
 */
export const gameTypeOf = (v: unknown): 'competitive' | 'casual' => (v === 'casual' ? 'casual' : 'competitive');

// ── Wall-clock helpers ───────────────────────────────────────────────────────
// Slot times are stored as wall-clock values in a timestamptz column (see
// src/app/lib/wallClock.ts). We read the "YYYY-MM-DDTHH:MM" text and never
// convert it through a timezone.

export const wallStart = (startTime: string) => `${startTime.substring(0, 16)}:00`;

export function wallAddMinutes(wall: string, minutes: number) {
  const d = new Date(`${wall.substring(0, 16)}:00Z`);
  d.setUTCMinutes(d.getUTCMinutes() + minutes);
  return d.toISOString().substring(0, 19);
}

/**
 * "Agora" em Brasília na mesma convenção dos horários gravados (wall clock).
 * NUNCA compare um horário gravado com Date.now(): o relógio UTC está 3h à
 * frente de Brasília e tudo aconteceria 3h antes do prometido.
 */
export function wallNowMs() {
  const s = new Date().toLocaleString('sv-SE', { timeZone: 'America/Sao_Paulo' }).replace(' ', 'T');
  return Date.parse(`${s}Z`);
}
/** Horário gravado (wall clock, ex.: "2026-11-18T20:00:00+00:00") em ms, sem fuso. */
export const wallMs = (iso: string) => Date.parse(`${iso.substring(0, 19)}Z`);

export function wallLabel(startTime: string) {
  const [y, m, d] = startTime.substring(0, 10).split('-');
  return { date: `${d}/${m}/${y}`, time: startTime.substring(11, 16) };
}

// ── Return URL allowlist ─────────────────────────────────────────────────────
// Stripe redirects the payer to success_url / cancel_url. Only our own web
// origins and the app's deep-link scheme are accepted. Per-project override via
// the ALLOWED_RETURN_URLS secret (comma-separated prefixes), e.g. staging adds
// http://localhost:5173 and exp:// for Expo Go.
const DEFAULT_RETURN_PREFIXES = [
  'https://joggahub.com.br',
  'https://www.joggahub.com.br',
  'joggahub://',
];

function returnPrefixes() {
  const raw = Deno.env.get('ALLOWED_RETURN_URLS');
  return raw ? raw.split(',').map(s => s.trim()).filter(Boolean) : DEFAULT_RETURN_PREFIXES;
}

export function assertReturnUrl(url: unknown, label: string): string {
  if (typeof url !== 'string' || !url) throw new Error(`${label} ausente`);
  const ok = returnPrefixes().some(prefix => {
    if (!url.startsWith(prefix)) return false;
    if (prefix.endsWith('/') || prefix.endsWith(':')) return true;
    // "https://joggahub.com.br" must not match "https://joggahub.com.br.evil.com"
    const next = url.charAt(prefix.length);
    return next === '' || next === '/' || next === '?' || next === '#';
  });
  if (!ok) throw new Error(`${label} não permitida`);
  return url;
}

/** Stripe fills {CHECKOUT_SESSION_ID}; the success screen needs it to finalize. */
export function withSessionId(successUrl: string) {
  if (successUrl.includes('{CHECKOUT_SESSION_ID}')) return successUrl;
  return `${successUrl}${successUrl.includes('?') ? '&' : '?'}session_id={CHECKOUT_SESSION_ID}`;
}

/** Checkout links expire after 30 min (Stripe minimum) so a held slot can't be paid hours later. */
export const checkoutExpiresAt = () => Math.floor(Date.now() / 1000) + 30 * 60;

/** Error that is safe to show to the payer. */
export class UserError extends Error {}

/**
 * Price of the court for a player's booking, from the slot it starts in (first
 * hour + additional hours). Refuses a game that would end after the court closes.
 */
export async function priceBooking(
  // deno-lint-ignore no-explicit-any
  db: any,
  court: { id: string; price_per_hour: number | null },
  slot: { start_time: string; price_override: number | null; extra_hour_price: number | null },
  durationMins: number,
) {
  const startWall = wallStart(slot.start_time);
  const pricePerHour = Number(slot.price_override ?? court.price_per_hour) || 0;
  const extraHour = slot.price_override != null && slot.extra_hour_price != null ? Number(slot.extra_hour_price) : null;
  const courtPrice = bookingPrice(pricePerHour, extraHour, durationMins);
  if (!courtPrice) throw new UserError('Preço da quadra não encontrado');

  const { data: slots, error } = await db.from('slots').select('start_time, end_time')
    .eq('court_id', court.id)
    .lt('start_time', wallAddMinutes(startWall, durationMins)).gt('end_time', startWall);
  if (error) throw new Error(`slots: ${error.message}`);
  if (!openForWhole(slots ?? [], startWall, durationMins)) {
    throw new UserError('A quadra não fica aberta até o fim desta partida. Escolha outro horário ou uma duração menor.');
  }
  return { courtPrice, pricePerHour };
}
