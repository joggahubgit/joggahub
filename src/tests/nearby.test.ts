import { describe, expect, it } from 'vitest';
import { distanceKm, distanceLabel, sortForPlayer, toCoords, type VenuePlace } from '@/app/lib/nearby';

const me = { lat: -23.5505, lng: -46.6333 }; // Sé, São Paulo
const v = (venueId: string, coords: [number, number] | null, venueCity = 'São Paulo'): VenuePlace =>
  ({ venueId, venueCity, venueCoords: coords && { lat: coords[0], lng: coords[1] } });
const near = v('near', [-23.56, -46.64]);
const mid = v('mid', [-23.517, -46.602]);
const far = v('far', [-23.9608, -46.3336], 'Santos');
const unknown = v('unknown', null);
const unknownRio = v('rio', null, 'Rio de Janeiro');
const ids = (l: VenuePlace[]) => l.map(x => x.venueId);

describe('sortForPlayer', () => {
  it('puts clubs where the player has played first, even when farther', () => {
    expect(ids(sortForPlayer([near, mid, far], { played: { far: 1 }, coords: me, city: '' }))).toEqual(['far', 'near', 'mid']);
  });
  it('then the closest ones, with unknown locations last', () => {
    expect(ids(sortForPlayer([unknown, far, mid, near], { played: {}, coords: me, city: 'São Paulo, SP' }))).toEqual(['near', 'mid', 'far', 'unknown']);
  });
  it('without a position, uses the city in the profile', () => {
    expect(ids(sortForPlayer([unknownRio, far, unknown, mid], { played: {}, coords: null, city: 'sao paulo, SP' }))).toEqual(['unknown', 'mid', 'rio', 'far']);
  });
  it('keeps the given (date) order on ties and for known clubs', () => {
    const a = { ...near, n: 1 }, b = { ...mid, n: 2 }, c = { ...near, n: 3 };
    expect(sortForPlayer([b, a, c], { played: {}, coords: me, city: '' }).map(x => x.n)).toEqual([1, 3, 2]);
    expect(sortForPlayer([b, a, c], { played: { near: 5, mid: 1 }, coords: me, city: '' }).map(x => x.n)).toEqual([2, 1, 3]);
    expect(sortForPlayer([b, a, c], { played: {}, coords: null, city: '' }).map(x => x.n)).toEqual([2, 1, 3]);
  });
});

describe('distance', () => {
  it('measures São Paulo–Santos at about 55 km', () => {
    expect(distanceKm(me, far.venueCoords!)).toBeGreaterThan(50);
    expect(distanceKm(me, far.venueCoords!)).toBeLessThan(60);
  });
  it('formats in Portuguese', () => {
    expect(distanceLabel(me, me)).toBe('100 m');
    expect(distanceLabel(me, near.venueCoords)).toBe('1,3 km');
    expect(distanceLabel(me, far.venueCoords)).toMatch(/^5\d km$/);
    expect(distanceLabel(null, me)).toBe('');
    expect(distanceLabel(me, null)).toBe('');
  });
  it('reads coordinates from the database', () => {
    expect(toCoords('-23.5', '-46.6')).toEqual({ lat: -23.5, lng: -46.6 });
    expect(toCoords(null, -46)).toBeNull();
  });
});
