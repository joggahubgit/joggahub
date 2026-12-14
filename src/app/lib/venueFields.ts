// Campos do perfil da arena, iguais no painel do gestor e no /admin.
import type { SupabaseClient } from '@supabase/supabase-js';
import { ACTIVE_SPORTS } from './gameConfig';

export const AMENITIES = ['Banheiro', 'Vestiário', 'Churrasqueira', 'Área para Festa', 'Estacionamento', 'Lanchonete', 'Iluminação'];
export const SPORT_TYPES = [
  { id: 'society', label: 'Society' },
  { id: 'futsal', label: 'Futsal' },
  { id: 'football', label: 'Futebol' },
  { id: 'futevolei', label: 'Futevôlei' },
  { id: 'beach_tennis', label: 'Beach Tennis' },
  { id: 'padel', label: 'Padel' },
  { id: 'volleyball', label: 'Vôlei' },
  { id: 'basketball', label: 'Basquete' },
];
export const MAX_PHOTOS = 4;

/** A principal vem primeiro e precisa ser uma das ativas: é por ela que os jogadores encontram a quadra. */
export function orderedSports(sports: string[]): string[] {
  const main = sports.find(s => ACTIVE_SPORTS.includes(s)) ?? sports[0];
  return main ? [main, ...sports.filter(s => s !== main)] : [];
}

export const isEmail = (v: string) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v.trim());

// ── Telefone ────────────────────────────────────────────────
export interface PhoneParts { ddi: string; ddd: string; number: string }

/** "+55 (11) 99999-9999" → partes. Aceita também só os dígitos com DDD. */
export function parsePhone(raw: string | null | undefined): PhoneParts {
  const text = raw ?? '';
  const ddi = text.match(/^(\+\d+)/)?.[1] ?? '+55';
  const ddd = text.match(/\((\d{1,3})\)/)?.[1] ?? '';
  const number = text.replace(/^(\+\d+)\s*/, '').replace(/\(\d+\)\s*/, '').trim();
  const digits = number.replace(/\D/g, '');
  if (!ddd && ddi === '+55' && (digits.length === 10 || digits.length === 11)) {
    return { ddi, ddd: digits.slice(0, 2), number: formatPhoneNumber(digits.slice(2), ddi) };
  }
  return { ddi, ddd, number };
}
export const joinPhone = ({ ddi, ddd, number }: PhoneParts) =>
  !number ? '' : ddd ? `${ddi} (${ddd}) ${number}` : `${ddi} ${number}`;
export const formatDdd = (v: string) => v.replace(/\D/g, '').slice(0, 2);
export function formatPhoneNumber(v: string, ddi: string) {
  const d = v.replace(/\D/g, '');
  if (ddi !== '+55') return d.slice(0, 10);
  const s = d.slice(0, 9);
  const cut = s.length === 9 ? 5 : 4;
  return s.length > cut ? `${s.slice(0, cut)}-${s.slice(cut)}` : s;
}

// ── Endereço ────────────────────────────────────────────────
export interface AddressParts { cep: string; street: string; number: string; neighborhood: string; city: string }

export function formatCep(v: string) {
  const d = v.replace(/\D/g, '').slice(0, 8);
  return d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d;
}
/** Vazio ou completo. */
export const isCepOk = (cep: string) => cep === '' || /^\d{5}-\d{3}$/.test(cep);

/** O banco guarda "rua, número, bairro" num texto só. O que não tiver esse formato fica inteiro em "rua". */
export function splitAddress(venue: { cep?: string | null; address?: string | null; city?: string | null } | null | undefined): AddressParts {
  const address = venue?.address ?? '';
  const base = { cep: formatCep(venue?.cep ?? ''), city: venue?.city ?? '' };
  const parts = address.split(', ');
  if (parts.length === 3 && /^\d/.test(parts[1])) return { ...base, street: parts[0], number: parts[1], neighborhood: parts[2] };
  return { ...base, street: address, number: '', neighborhood: '' };
}
export const joinAddress = (a: AddressParts) => [a.street, a.number, a.neighborhood].map(x => x.trim()).filter(Boolean).join(', ');

export interface CepResult { street: string; neighborhood: string; city: string }
export async function lookupCep(cep: string): Promise<CepResult | null> {
  const res = await fetch(`https://viacep.com.br/ws/${cep.replace(/\D/g, '')}/json/`);
  if (!res.ok) throw new Error(`viacep ${res.status}`);
  const d = await res.json();
  return d.erro ? null : { street: d.logradouro ?? '', neighborhood: d.bairro ?? '', city: d.localidade ?? '' };
}

const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
/** Preenche pelo CEP. Se a rua já é a mesma, mantém o que estava escrito (com o número). */
export function applyCep(a: AddressParts, found: CepResult): AddressParts {
  const city = found.city || a.city;
  // Sem o "Rua"/"Avenida" da frente, que pode estar abreviado
  const core = plain(found.street).split(' ').slice(1).join(' ') || plain(found.street);
  if (!core || plain(a.street).includes(core)) return { ...a, city };
  return { ...a, city, street: found.street, number: '', neighborhood: found.neighborhood };
}

// ── Fotos ───────────────────────────────────────────────────
export async function uploadVenuePhoto(client: SupabaseClient, file: File, venueId: string, index: number): Promise<string | null> {
  const path = `${venueId}/${Date.now()}_${index}.${file.name.split('.').pop()}`;
  const { error } = await client.storage.from('venue-photos').upload(path, file, { upsert: true });
  if (error) { console.error('Upload error:', error); return null; }
  return client.storage.from('venue-photos').getPublicUrl(path).data.publicUrl;
}
