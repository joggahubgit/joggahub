// Posição aproximada (rua) de um endereço, pelo OpenStreetMap — o mesmo serviço
// do "usar minha localização" da cidade. Só para o endereço público dos clubes.
import { toCoords, type Coords } from './nearby';

export async function geocodeAddress(address: string, city: string): Promise<Coords | null> {
  if (!address.trim() || !city.trim()) return null;
  const q = `${address.replace(/[·—]/g, ',')}, ${city}`;
  try {
    const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=br&q=${encodeURIComponent(q)}`);
    if (!res.ok) return null;
    const [hit] = await res.json();
    return hit ? toCoords(hit.lat, hit.lon) : null;
  } catch {
    return null;
  }
}
