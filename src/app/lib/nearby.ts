// Ordem das sugestões da Home (site e app): primeiro os clubes onde o jogador
// já jogou, depois os mais próximos dele. Sem imports: compartilhado com o app.

export interface Coords { lat: number; lng: number }

/** Onde o clube fica. lat/lng ficam vazios até o endereço ser localizado. */
export interface VenuePlace {
  venueId: string;
  venueCity: string;
  venueCoords: Coords | null;
}

/** O que sabemos do jogador: clubes onde já jogou (id → nº de vezes), posição e cidade do perfil. */
export interface PlayerPlace {
  played: Record<string, number>;
  coords: Coords | null;
  city: string;
}

export function toCoords(lat: unknown, lng: unknown): Coords | null {
  if (lat == null || lng == null) return null;
  const c = { lat: Number(lat), lng: Number(lng) };
  return Number.isFinite(c.lat) && Number.isFinite(c.lng) ? c : null;
}

/** Distância em linha reta, em km. */
export function distanceKm(a: Coords, b: Coords): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2
    + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** "800 m", "3,2 km", "15 km" — ou '' quando falta a posição do jogador ou do clube. */
export function distanceLabel(player: Coords | null, venue: Coords | null): string {
  if (!player || !venue) return '';
  const km = distanceKm(player, venue);
  if (km < 0.95) return `${Math.max(100, Math.round(km * 10) * 100)} m`;
  return km < 9.95 ? `${km.toFixed(1).replace('.', ',')} km` : `${Math.round(km)} km`;
}

// "São Paulo, SP" (perfil) e "São Paulo" (clube) são a mesma cidade
const cityKey = (s: string) =>
  s.split(',')[0].normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

/**
 * 1º clubes onde já jogou; 2º os mais próximos; 3º sem distância conhecida, os
 * da cidade do jogador; 4º os demais. Empate mantém a ordem recebida (data).
 */
export function sortForPlayer<T extends VenuePlace>(items: T[], player: PlayerPlace): T[] {
  const city = cityKey(player.city);
  const keyed = items.map((item, i) => ({
    item, i,
    played: player.played[item.venueId] ? 0 : 1,
    km: player.coords && item.venueCoords ? distanceKm(player.coords, item.venueCoords) : Infinity,
    otherCity: city && cityKey(item.venueCity) === city ? 0 : 1,
  }));
  return keyed
    .sort((a, b) => a.played - b.played
      // Entre clubes já conhecidos vale a ordem recebida: todos são "da casa"
      || (a.played === 0 ? a.i - b.i : 0)
      || (a.km === b.km ? 0 : a.km - b.km)
      || a.otherCity - b.otherCity
      || a.i - b.i)
    .map(k => k.item);
}
