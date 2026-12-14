// Formulário da arena no /admin: os mesmos campos do Perfil do Clube (gestor),
// mais preço por quadra e os dados de repasse. Usado no cadastro e na edição.
import { useState, type ReactNode } from 'react';
import { Plus, Trash2, Upload, X } from 'lucide-react';
import { ACTIVE_SPORTS, courtSports } from '@/app/lib/gameConfig';
import { isValidDay, parseWeeklyHours, weeklyHoursText, type WeeklyHours } from '@/app/lib/openingHours';
import {
  AMENITIES, MAX_PHOTOS, isCepOk, isEmail, joinAddress, joinPhone, orderedSports, parsePhone, splitAddress, uploadVenuePhoto,
} from '@/app/lib/venueFields';
import { AddressFields, Chips, PhoneFields, sportOptions } from '@/app/components/venue/VenueFields';
import { OpeningHoursEditor } from '@/gestor/components/OpeningHoursEditor';
import { supabaseAdmin as supabase } from '@/lib/supabase-admin';

export interface Court {
  id: string; name: string; sport_type: string; sport_types: string[] | null; price_per_hour: number; is_active: boolean;
  amenities: string[] | null; images: string[] | null;
}
export interface Venue {
  id: string; name: string; city: string | null; address: string | null; cep: string | null; phone: string | null; email: string | null;
  description: string | null; weekly_hours: unknown; opening_hours: string | null;
  created_at: string; admin_name: string | null; admin_email: string | null; admin_last_sign_in: string | null; is_public?: boolean; memberships_enabled?: boolean;
  courts: Court[];
  payout: { schedule: 'per_game' | 'weekly'; pix_key: string | null; account_holder: string | null; document: string | null; membership_fee_percent?: number };
  month_club_paid: number; month_items: number;
}

const input = 'w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-gray-900/20';
const label = 'block text-xs font-semibold text-gray-500 mb-1';
const CHIP_ON = 'bg-gray-900 border-gray-900 text-white';

const DEFAULT_MEMBERSHIP_FEE = 8;
/** "7,5" → "7.5"; null se não for uma taxa de 0 a 50. */
function parseFee(text: string) {
  const t = text.trim().replace('%', '').trim().replace(',', '.');
  return /^\d{1,2}(\.\d{1,2})?$/.test(t) && Number(t) <= 50 ? t : null;
}
/** "180,50" → 180.5; vazio = 0; NaN se não for um preço. */
const parsePrice = (text: string) => {
  const t = text.trim().replace(',', '.');
  return t === '' ? 0 : /^\d+(\.\d{1,2})?$/.test(t) ? Number(t) : NaN;
};

interface CourtDraft { key: string; id?: string; name: string; sports: string[]; offered: string[]; price: string; active: boolean }
let nextKey = 0;
const newCourt = (n: number, like?: CourtDraft): CourtDraft => ({
  key: `novo-${nextKey++}`, name: `Quadra ${n}`, sports: like ? like.sports.filter(s => ACTIVE_SPORTS.includes(s)) : ['futevolei'],
  offered: ACTIVE_SPORTS, price: like?.price ?? '', active: true,
});
const union = (courts: Court[], key: 'amenities' | 'images') => [...new Set(courts.flatMap(c => c[key] ?? []))];

export function useVenueForm(venue?: Venue) {
  const [f, setF] = useState(() => ({
    name: venue?.name ?? '', publicEmail: venue?.email ?? '', description: venue?.description ?? '',
    gestorName: venue?.admin_name ?? '', loginEmail: venue?.admin_email ?? '',
    schedule: venue?.payout.schedule ?? 'per_game', pixKey: venue?.payout.pix_key ?? '',
    accountHolder: venue?.payout.account_holder ?? '', document: venue?.payout.document ?? '',
    fee: String(venue?.payout.membership_fee_percent ?? DEFAULT_MEMBERSHIP_FEE).replace('.', ','),
  }));
  const [phone, setPhone] = useState(() => parsePhone(venue?.phone));
  const [address, setAddress] = useState(() => splitAddress(venue));
  const [hours, setHours] = useState<WeeklyHours | null>(() => parseWeeklyHours(venue?.weekly_hours));
  const [amenities, setAmenities] = useState(() => union(venue?.courts ?? [], 'amenities'));
  const [amenitiesTouched, setAmenitiesTouched] = useState(false);
  const [images, setImages] = useState(() => union(venue?.courts ?? [], 'images'));
  const [imagesTouched, setImagesTouched] = useState(false);
  const [photos, setPhotos] = useState<{ file: File; url: string }[]>([]);
  const [courts, setCourts] = useState<CourtDraft[]>(() => venue
    ? venue.courts.map(c => ({
      key: c.id, id: c.id, name: c.name, sports: courtSports(c), offered: [...new Set([...ACTIVE_SPORTS, ...courtSports(c)])],
      price: String(c.price_per_hour ?? 0).replace('.', ','), active: c.is_active,
    }))
    : [newCourt(1)]);

  /** Primeira coisa a corrigir, ou null. */
  function error(): string | null {
    const hasManager = !venue || !!venue.admin_email;
    if (f.name.trim().length < 3) return 'Dê um nome à arena.';
    if (hasManager && f.gestorName.trim().length < 2) return 'Informe o nome do gestor.';
    if (hasManager && !isEmail(f.loginEmail)) return 'Confira o email de login do gestor.';
    if (f.publicEmail.trim() && !isEmail(f.publicEmail)) return 'Confira o email público.';
    if (!isCepOk(address.cep)) return 'Confira o CEP: são 8 números.';
    if (hours?.some(d => d && !isValidDay(d))) return 'Confira o horário de funcionamento: o fechamento precisa ser depois da abertura.';
    for (const c of courts) {
      if (c.name.trim().length < 2) return 'Toda quadra precisa de um nome.';
      if (!c.sports.length) return `Escolha a modalidade de "${c.name}".`;
      if (Number.isNaN(parsePrice(c.price))) return `Confira o preço por hora de "${c.name}".`;
    }
    if (parseFee(f.fee) === null) return 'A taxa das mensalidades vai de 0% a 50%.';
    return null;
  }

  /** Campos com os nomes do banco. */
  const data = () => ({
    name: f.name.trim(), email: f.publicEmail.trim(), description: f.description.trim(), phone: joinPhone(phone),
    cep: address.cep, address: joinAddress(address), city: address.city.trim(),
    ...(hours ? { weekly_hours: hours, opening_hours: weeklyHoursText(hours) } : {}),
    courts: courts.map(c => {
      const sports = orderedSports(c.sports);
      return { ...(c.id ? { id: c.id } : {}), name: c.name.trim(), sport_type: sports[0], sport_types: sports, price_per_hour: parsePrice(c.price), is_active: c.active };
    }),
    // Na edição só vão se mudaram: salvar aplica a todas as quadras da arena
    ...(!venue || amenitiesTouched ? { amenities } : {}),
  });

  /** Envia as fotos novas; devolve a lista final, ou null se as fotos não mudaram. */
  async function uploadPhotos(venueId: string): Promise<string[] | null> {
    if (!photos.length && !imagesTouched) return null;
    const urls: string[] = [];
    for (let i = 0; i < photos.length; i++) {
      const url = await uploadVenuePhoto(supabase, photos[i].file, venueId, images.length + i);
      if (!url) throw new Error('Não foi possível enviar as fotos. Tente de novo.');
      urls.push(url);
    }
    return [...images, ...urls];
  }

  return {
    venue, f, set: (patch: Partial<typeof f>) => setF(x => ({ ...x, ...patch })),
    phone, setPhone, address, setAddress, hours, setHours, courts, setCourts,
    amenities, toggleAmenity: (a: string) => { setAmenitiesTouched(true); setAmenities(x => (x.includes(a) ? x.filter(y => y !== a) : [...x, a])); },
    images, removeImage: (i: number) => { setImagesTouched(true); setImages(x => x.filter((_, j) => j !== i)); },
    photos, setPhotos, error, data, uploadPhotos, fee: () => parseFee(f.fee),
  };
}
type Form = ReturnType<typeof useVenueForm>;

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{title}</p>
      {children}
    </section>
  );
}
function Field({ name, value, onChange, hint, ...rest }: { name: string; value: string; onChange: (v: string) => void; hint?: string; type?: string; placeholder?: string }) {
  return (
    <div>
      <label className={label}>{name}</label>
      <input className={input} aria-label={name} value={value} onChange={e => onChange(e.target.value)} {...rest} />
      {hint && <p className="text-[11px] text-gray-400 mt-1">{hint}</p>}
    </div>
  );
}

export function ArenaFields({ form: { f, set, phone, setPhone, address, setAddress, hours, setHours } }: { form: Form }) {
  return (
    <Section title="Dados da arena">
      <Field name="Nome da arena" value={f.name} onChange={v => set({ name: v })} placeholder="Ex.: Arena Beach Pinheiros" />
      <Field name="Email público" type="email" value={f.publicEmail} onChange={v => set({ publicEmail: v })} placeholder="contato@arena.com.br" hint="Aparece para os jogadores na página da arena." />
      <PhoneFields value={phone} onChange={setPhone} input={input} label={label} />
      <AddressFields value={address} onChange={setAddress} input={input} label={label} />
      <div>
        <label className={label}>Descrição</label>
        <textarea className={`${input} resize-none`} aria-label="Descrição" rows={3} value={f.description} onChange={e => set({ description: e.target.value })}
          placeholder="Ex.: 2 quadras de futevôlei e 1 de beach tennis, vestiário e estacionamento." />
      </div>
      <div>
        <p className={label}>Horário de funcionamento</p>
        <OpeningHoursEditor value={hours} onChange={setHours} />
      </div>
    </Section>
  );
}

export function ManagerFields({ form: { f, set, venue } }: { form: Form }) {
  if (venue && !venue.admin_email) return <Section title="Gestor"><p className="text-sm text-gray-400">Esta arena não tem gestor.</p></Section>;
  return (
    <Section title="Gestor">
      <Field name="Nome do gestor" value={f.gestorName} onChange={v => set({ gestorName: v })} />
      <Field name="Email de login" type="email" value={f.loginEmail} onChange={v => set({ loginEmail: v })}
        hint={venue
          ? 'É com ele que o gestor entra no painel. Se mudar, avise o gestor: a senha continua a mesma.'
          : 'Não aparece para os jogadores. Se ainda não tem conta, criamos uma com senha inicial. Se já tem, vale a senha atual.'} />
    </Section>
  );
}

export function PayoutFields({ form: { f, set, venue } }: { form: Form }) {
  return (
    <Section title="Repasse">
      <div>
        <label className={label}>Regra</label>
        <select className={input} aria-label="Regra de repasse" value={f.schedule} onChange={e => set({ schedule: e.target.value as typeof f.schedule })}>
          <option value="per_game">Por partida (logo depois que acontece)</option>
          <option value="weekly">Semanal (segunda, jogos da semana anterior)</option>
        </select>
      </div>
      <Field name="Chave PIX" value={f.pixKey} onChange={v => set({ pixKey: v })} placeholder="CNPJ, email, telefone ou chave aleatória" />
      <div className="grid grid-cols-2 gap-2">
        <Field name="Titular da conta" value={f.accountHolder} onChange={v => set({ accountHolder: v })} />
        <Field name="CPF/CNPJ do titular" value={f.document} onChange={v => set({ document: v })} />
      </div>
      <div>
        <label className={label}>Taxa JoggaHub nas mensalidades</label>
        <div className="relative w-28">
          <input className={`${input} pr-8`} inputMode="decimal" aria-label="Taxa JoggaHub nas mensalidades (%)" value={f.fee} onChange={e => set({ fee: e.target.value })} />
          <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-gray-400">%</span>
        </div>
        <p className="text-[11px] text-gray-400 mt-1">
          Descontada do valor que o clube recebe por mensalidade. {venue && 'Mudar aqui vale só para novas assinaturas. '}
          Reservas, jogos, cursos e day use não mudam: 8% + R$ 2,50, pagos pelo jogador.
        </p>
      </div>
    </Section>
  );
}

export function CourtFields({ form: { courts, setCourts, venue } }: { form: Form }) {
  const change = (key: string, patch: Partial<CourtDraft>) => setCourts(cs => cs.map(c => (c.key === key ? { ...c, ...patch } : c)));
  return (
    <Section title="Quadras">
      {courts.map(c => (
        <div key={c.key} className={`border border-gray-200 rounded-xl p-3 space-y-2 ${c.active ? '' : 'bg-gray-50'}`}>
          <div className="flex items-center gap-2">
            <input className={`${input} flex-1 min-w-0 ${c.active ? '' : 'text-gray-400'}`} aria-label="Nome da quadra" value={c.name} onChange={e => change(c.key, { name: e.target.value })} placeholder="Nome da quadra" />
            <input className={`${input} !w-28`} aria-label="Preço por hora" inputMode="decimal" value={c.price} onChange={e => change(c.key, { price: e.target.value })} placeholder="R$/hora" />
            {c.id ? (
              <button type="button" onClick={() => change(c.key, { active: !c.active })}
                className={`text-xs font-semibold px-2 py-1 rounded-lg ${c.active ? 'text-red-600 hover:bg-red-50' : 'text-green-700 hover:bg-green-50'}`}>
                {c.active ? 'Desativar' : 'Reativar'}
              </button>
            ) : (venue || courts.length > 1) && (
              <button type="button" aria-label="Remover quadra" onClick={() => setCourts(cs => cs.filter(x => x.key !== c.key))} className="p-2 text-gray-400 hover:text-red-500"><Trash2 className="w-4 h-4" /></button>
            )}
          </div>
          <Chips options={sportOptions(c.offered)} selected={c.sports} on={CHIP_ON}
            onToggle={s => change(c.key, { sports: c.sports.includes(s) ? c.sports.filter(x => x !== s) : [...c.sports, s] })} />
        </div>
      ))}
      <button type="button" onClick={() => setCourts(cs => [...cs, newCourt(cs.length + 1, cs[cs.length - 1])])}
        className="text-sm font-semibold text-gray-700 flex items-center gap-1"><Plus className="w-4 h-4" />Adicionar quadra</button>
      <p className="text-[11px] text-gray-400">
        Pode marcar mais de uma modalidade por quadra.{venue && ' Quadra desativada some para os jogadores; reservas já feitas continuam valendo.'}
      </p>
    </Section>
  );
}

export function PhotosAndAmenities({ form: { images, removeImage, photos, setPhotos, amenities, toggleAmenity } }: { form: Form }) {
  const free = MAX_PHOTOS - images.length - photos.length;
  const thumb = (src: string, tag: string | null, remove: () => void) => (
    <div key={src} className="relative rounded-xl overflow-hidden h-20 w-28">
      <img src={src} alt="" className="w-full h-full object-cover" />
      {tag && <span className="absolute bottom-1 left-1 bg-black/60 text-white text-[10px] px-1.5 py-0.5 rounded">{tag}</span>}
      <button type="button" aria-label="Remover foto" onClick={remove} className="absolute top-1 right-1 bg-black/60 text-white rounded-full p-0.5 hover:bg-red-600"><X className="w-3.5 h-3.5" /></button>
    </div>
  );
  return (
    <Section title="Fotos e comodidades">
      <div className="flex flex-wrap gap-2">
        {images.map((src, i) => thumb(src, i === 0 ? 'Principal' : null, () => removeImage(i)))}
        {photos.map((p, i) => thumb(p.url, 'Nova', () => setPhotos(ps => ps.filter((_, j) => j !== i))))}
        {free > 0 && (
          <label className="h-20 w-28 border border-dashed border-gray-300 rounded-xl flex flex-col items-center justify-center gap-1 text-gray-400 cursor-pointer hover:border-gray-500">
            <Upload className="w-4 h-4" /><span className="text-xs">Adicionar</span>
            <input type="file" accept="image/*" multiple className="hidden" aria-label="Adicionar fotos" onChange={e => {
              const files = [...(e.target.files ?? [])].slice(0, free);
              e.target.value = '';
              setPhotos(ps => [...ps, ...files.map(file => ({ file, url: URL.createObjectURL(file) }))]);
            }} />
          </label>
        )}
      </div>
      {/* O que não está na lista (cadastro antigo) também aparece, para poder desmarcar */}
      <Chips options={[...new Set([...AMENITIES, ...amenities])].map(a => ({ id: a, label: a }))} selected={amenities} on={CHIP_ON} onToggle={toggleAmenity} />
    </Section>
  );
}
