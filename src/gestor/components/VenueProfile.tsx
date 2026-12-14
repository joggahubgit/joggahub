import { useState, useEffect, useRef } from 'react';
import { Save, MapPin, Phone, Clock, Mail, Check, X, Upload, Camera, Pencil, AlertCircle, Plus, Trash2, Calendar, ToggleLeft, ToggleRight } from 'lucide-react';
import { ACTIVE_SPORTS, courtSports } from '@/app/lib/gameConfig';
import { isValidDay, parseWeeklyHours, weeklyHoursText, type WeeklyHours } from '@/app/lib/openingHours';
import { supabase } from '@/lib/supabase-gestor';
import { CreateSchedule } from './CreateSchedule';
import { OpeningHoursEditor } from './OpeningHoursEditor';

interface Props {
  venue: any;
  onVenueUpdated: (venue: any) => void;
}

const AMENITIES = ['Banheiro', 'Vestiário', 'Churrasqueira', 'Área para Festa', 'Estacionamento', 'Lanchonete', 'Iluminação'];
const SPORT_TYPES = [
  { id: 'society', label: 'Society' },
  { id: 'futsal', label: 'Futsal' },
  { id: 'football', label: 'Futebol' },
  { id: 'futevolei', label: 'Futevôlei' },
  { id: 'beach_tennis', label: 'Beach Tennis' },
  { id: 'padel', label: 'Padel' },
  { id: 'volleyball', label: 'Vôlei' },
  { id: 'basketball', label: 'Basquete' },
];

async function uploadPhoto(file: File, venueId: string, index: number): Promise<string | null> {
  const ext = file.name.split('.').pop();
  const path = `${venueId}/${Date.now()}_${index}.${ext}`;
  const { error } = await supabase.storage.from('venue-photos').upload(path, file, { upsert: true });
  if (error) { console.error('Upload error:', error); return null; }
  const { data } = supabase.storage.from('venue-photos').getPublicUrl(path);
  return data.publicUrl;
}

/** Parse a stored phone like "+55 (11) 99999-9999" into parts */
function parsePhone(raw: string) {
  const ddiMatch = raw.match(/^(\+\d+)/);
  const dddMatch = raw.match(/\((\d{1,3})\)/);
  const numMatch = raw.replace(/^(\+\d+)\s*/, '').replace(/\(\d+\)\s*/, '');
  return {
    ddi: ddiMatch?.[1] ?? '+55',
    ddd: dddMatch?.[1] ?? '',
    number: numMatch.trim(),
  };
}

function formatDdd(v: string) { return v.replace(/\D/g, '').slice(0, 2); }
function formatPhoneNumber(v: string, ddi: string) {
  const d = v.replace(/\D/g, '');
  if (ddi === '+55') {
    const s = d.slice(0, 9);
    return s.length > 5 ? `${s.slice(0, 5)}-${s.slice(5)}` : s;
  }
  return d.slice(0, 10);
}
function formatCep(v: string) {
  const d = v.replace(/\D/g, '').slice(0, 8);
  return d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d;
}

export function VenueProfile({ venue, onVenueUpdated }: Props) {
  const [isEditing, setIsEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [courts, setCourts] = useState<any[]>([]);

  // ── Venue form fields ─────────────────────────────────────
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [description, setDescription] = useState('');
  const [hours, setHours] = useState<WeeklyHours | null>(null);

  // Phone parts
  const [phoneDdi, setPhoneDdi] = useState('+55');
  const [phoneDdd, setPhoneDdd] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const phone = !phoneNumber ? '' : phoneDdd ? `${phoneDdi} (${phoneDdd}) ${phoneNumber}` : `${phoneDdi} ${phoneNumber}`;

  // Address parts
  const [cep, setCep] = useState('');
  const [cepLoading, setCepLoading] = useState(false);
  const [cepError, setCepError] = useState('');
  const [addressStreet, setAddressStreet] = useState('');
  const [addressNumber, setAddressNumber] = useState('');
  const [addressNeighborhood, setAddressNeighborhood] = useState('');
  const [city, setCity] = useState('');
  const address = [addressStreet, addressNumber, addressNeighborhood].filter(Boolean).join(', ');

  // ── Photos ────────────────────────────────────────────────
  const [images, setImages] = useState<string[]>([]);
  const [newPhotos, setNewPhotos] = useState<File[]>([]);
  const [newPreviews, setNewPreviews] = useState<string[]>([]);
  const photoRef = useRef<HTMLInputElement>(null);

  // ── Schedule modal ────────────────────────────────────────
  const [scheduleCourtId, setScheduleCourtId] = useState<string | null>(null);

  // ── Courts (editable list) ────────────────────────────────
  const [editCourts, setEditCourts] = useState<{
    id?: string; name: string; sports: string[];
    isActive: boolean; isNew?: boolean; toDelete?: boolean;
  }[]>([]);

  // ── Amenities ─────────────────────────────────────────────
  const [amenities, setAmenities] = useState<string[]>([]);

  useEffect(() => {
    if (venue?.id) fetchCourts();
  }, [venue?.id]);

  async function fetchCourts() {
    const { data } = await supabase.from('courts').select('*').eq('venue_id', venue.id).order('name');
    if (data?.length) {
      setCourts(data);
      const allImages = [...new Set(data.flatMap((c: any) => c.images ?? []))];
      const allAmenities = [...new Set(data.flatMap((c: any) => c.amenities ?? []))];
      setImages(allImages);
      setAmenities(allAmenities);
    } else {
      setCourts([]);
    }
  }

  // ── Missing field detection ───────────────────────────────
  const missingFields: string[] = [];
  if (!venue?.phone) missingFields.push('Telefone');
  if (!venue?.address) missingFields.push('Endereço');
  if (!venue?.opening_hours) missingFields.push('Horário de funcionamento');
  if (!venue?.description) missingFields.push('Descrição');
  if (courts.length === 0) missingFields.push('Quadras');

  // ── Start edit ────────────────────────────────────────────
  function startEdit() {
    setName(venue?.name ?? '');
    setEmail(venue?.email ?? '');
    setDescription(venue?.description ?? '');
    setHours(parseWeeklyHours(venue?.weekly_hours));
    setSaveError('');

    // Parse phone
    const parsed = parsePhone(venue?.phone ?? '');
    setPhoneDdi(parsed.ddi);
    setPhoneDdd(parsed.ddd);
    setPhoneNumber(parsed.number);

    // Address: best effort — put existing address in street field
    setAddressStreet(venue?.address ?? '');
    setAddressNumber('');
    setAddressNeighborhood('');
    setCity(venue?.city ?? '');
    setCep('');
    setCepError('');

    // Courts
    setEditCourts(courts.map(c => ({
      id: c.id,
      name: c.name ?? '',
      sports: courtSports(c),
      isActive: c.is_active !== false,
    })));

    setNewPhotos([]);
    setNewPreviews([]);
    setIsEditing(true);
  }

  function cancelEdit() {
    setIsEditing(false);
    setNewPhotos([]);
    setNewPreviews([]);
    setCepError('');
  }

  // ── CEP lookup ────────────────────────────────────────────
  async function handleCepBlur() {
    const raw = cep.replace(/\D/g, '');
    if (raw.length !== 8) return;
    setCepLoading(true);
    setCepError('');
    try {
      const res = await fetch(`https://viacep.com.br/ws/${raw}/json/`);
      const data = await res.json();
      if (data.erro) { setCepError('CEP não encontrado.'); return; }
      setAddressStreet(data.logradouro ?? '');
      setAddressNeighborhood(data.bairro ?? '');
      setCity(data.localidade ?? '');
    } catch {
      setCepError('Erro ao buscar CEP.');
    } finally {
      setCepLoading(false);
    }
  }

  // ── Photo handlers ────────────────────────────────────────
  function handlePhotoAdd(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    const remaining = 4 - images.length - newPhotos.length;
    const toAdd = files.slice(0, remaining);
    setNewPhotos(prev => [...prev, ...toAdd]);
    setNewPreviews(prev => [...prev, ...toAdd.map(f => URL.createObjectURL(f))]);
  }
  function removeExistingPhoto(idx: number) { setImages(prev => prev.filter((_, i) => i !== idx)); }
  function removeNewPhoto(idx: number) {
    setNewPhotos(prev => prev.filter((_, i) => i !== idx));
    setNewPreviews(prev => prev.filter((_, i) => i !== idx));
  }

  // ── Court handlers ────────────────────────────────────────
  function addCourt() {
    setEditCourts(prev => [...prev, { name: '', sports: ['futevolei'], isActive: true, isNew: true }]);
  }
  function updateCourt(idx: number, field: 'name' | 'isActive', value: string | boolean) {
    setEditCourts(prev => prev.map((c, i) => i === idx ? { ...c, [field]: value } : c));
  }
  function toggleSport(idx: number, sport: string) {
    setEditCourts(prev => prev.map((c, i) => i !== idx ? c : {
      ...c, sports: c.sports.includes(sport) ? c.sports.filter(s => s !== sport) : [...c.sports, sport],
    }));
  }
  function markDeleteCourt(idx: number) {
    const c = editCourts[idx];
    if (c.isNew) {
      setEditCourts(prev => prev.filter((_, i) => i !== idx));
    } else {
      setEditCourts(prev => prev.map((ec, i) => i === idx ? { ...ec, toDelete: true } : ec));
    }
  }

  // ── Amenities ─────────────────────────────────────────────
  function toggleAmenity(a: string) {
    setAmenities(prev => prev.includes(a) ? prev.filter(x => x !== a) : [...prev, a]);
  }

  // ── Save ──────────────────────────────────────────────────
  async function handleSave() {
    if (!venue?.id) return;
    if (hours?.some(d => d && !isValidDay(d))) { setSaveError('Confira o horário de funcionamento: o fechamento precisa ser depois da abertura.'); return; }
    const noSport = editCourts.findIndex(c => !c.toDelete && c.sports.length === 0);
    if (noSport >= 0) { setSaveError(`Escolha pelo menos uma modalidade para "${editCourts[noSport].name || `Quadra ${noSport + 1}`}".`); return; }
    setSaveError('');
    setSaving(true);

    // Upload new photos
    const uploadedUrls: string[] = [];
    for (let i = 0; i < newPhotos.length; i++) {
      const url = await uploadPhoto(newPhotos[i], venue.id, images.length + i);
      if (url) uploadedUrls.push(url);
    }
    const finalImages = [...images, ...uploadedUrls];

    // Update venue
    const { data: updatedVenue, error: venueError } = await supabase
      .from('venues')
      .update({
        name, email, phone, address, city, description,
        ...(hours ? { weekly_hours: hours, opening_hours: weeklyHoursText(hours) } : {}),
      })
      .eq('id', venue.id)
      .select().single();
    if (venueError) { setSaveError(`Não foi possível salvar: ${venueError.message}`); setSaving(false); return; }

    // Process courts
    const courtErrors: string[] = [];
    for (let i = 0; i < editCourts.length; i++) {
      const c = editCourts[i];
      // A principal precisa ser uma das ativas: é por ela que os jogadores encontram a quadra.
      // Preço fica nos horários e o piso é sempre areia por enquanto: não se editam aqui.
      const main = c.sports.find(s => ACTIVE_SPORTS.includes(s)) ?? c.sports[0];
      const sportFields = { sport_type: main, sport_types: [main, ...c.sports.filter(s => s !== main)] };
      let error: { message: string } | null = null;
      if (c.toDelete && c.id) {
        ({ error } = await supabase.from('courts').update({ is_active: false }).eq('id', c.id));
      } else if (c.isNew) {
        ({ error } = await supabase.from('courts').insert({
          venue_id: venue.id,
          name: c.name.trim() || `Quadra ${i + 1}`,
          ...sportFields,
          surface: 'Areia',
          is_active: c.isActive,
          amenities,
          images: finalImages,
        }));
      } else if (c.id) {
        ({ error } = await supabase.from('courts').update({
          name: c.name.trim(),
          ...sportFields,
          is_active: c.isActive,
          amenities,
          images: finalImages,
        }).eq('id', c.id));
      }
      if (error) courtErrors.push(`${c.name || `Quadra ${i + 1}`} (${error.message})`);
    }
    if (courtErrors.length) {
      setSaveError(`Não foi possível salvar: ${courtErrors.join(', ')}`);
      setSaving(false);
      return;
    }

    setImages(finalImages);
    setNewPhotos([]);
    setNewPreviews([]);
    await fetchCourts();
    onVenueUpdated(updatedVenue);
    setIsEditing(false);
    setSaving(false);
  }

  const mainPhoto = images[0] ?? null;
  const initials = (venue?.name ?? 'JH').split(' ').map((w: string) => w[0]).join('').toUpperCase().slice(0, 2);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold text-gray-900">Perfil do Clube</h1>
          <p className="text-gray-500 text-sm mt-1">Informações visíveis para os jogadores</p>
        </div>
        {!isEditing ? (
          <button onClick={startEdit}
            className="flex items-center gap-2 px-5 py-2.5 bg-purple-600 text-white rounded-xl hover:bg-purple-700 transition-colors font-semibold shadow-md text-sm">
            <Pencil className="w-4 h-4" /> Editar Perfil
          </button>
        ) : (
          <div className="flex gap-2">
            <button onClick={cancelEdit}
              className="px-4 py-2.5 border-2 border-gray-300 text-gray-700 rounded-xl hover:bg-gray-50 font-semibold text-sm">
              Cancelar
            </button>
            <button onClick={handleSave} disabled={saving}
              className="flex items-center gap-2 px-5 py-2.5 bg-purple-600 text-white rounded-xl hover:bg-purple-700 font-semibold shadow-md text-sm disabled:opacity-60">
              <Save className="w-4 h-4" />
              {saving ? 'Salvando...' : 'Salvar'}
            </button>
          </div>
        )}
      </div>

      {saveError && isEditing && (
        <p role="alert" className="text-sm text-red-700 bg-red-50 border-2 border-red-200 rounded-2xl px-4 py-3">{saveError}</p>
      )}

      {/* Incomplete profile banner */}
      {missingFields.length > 0 && !isEditing && (
        <div className="bg-amber-50 border-2 border-amber-200 rounded-2xl p-4 flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="font-semibold text-amber-800 text-sm">Perfil incompleto</p>
            <p className="text-amber-700 text-xs mt-0.5">
              Preencha os campos: <span className="font-medium">{missingFields.join(', ')}</span>
            </p>
          </div>
          <button onClick={startEdit}
            className="text-amber-800 font-semibold text-xs bg-amber-100 px-3 py-1.5 rounded-lg hover:bg-amber-200 transition-colors whitespace-nowrap">
            Completar agora
          </button>
        </div>
      )}

      {/* Hero card */}
      <div className="relative rounded-2xl overflow-hidden shadow-xl h-56 md:h-72">
        {mainPhoto ? (
          <img src={mainPhoto} alt={venue?.name} className="w-full h-full object-cover" />
        ) : (
          <div className="w-full h-full bg-gradient-to-br from-purple-600 to-purple-800" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent" />
        <div className="absolute bottom-0 left-0 right-0 p-6 text-white">
          <div className="flex items-end gap-4">
            <div className="w-16 h-16 md:w-20 md:h-20 rounded-2xl bg-white/20 backdrop-blur flex items-center justify-center font-bold text-2xl border-2 border-white/30 flex-shrink-0">
              {initials}
            </div>
            <div>
              <h2 className="text-2xl md:text-3xl font-bold">{venue?.name ?? 'Minha Quadra'}</h2>
              <div className="flex flex-wrap items-center gap-3 mt-1 text-white/80 text-sm">
                {venue?.address && <span className="flex items-center gap-1"><MapPin className="w-3.5 h-3.5" />{venue.address}{venue.city ? `, ${venue.city}` : ''}</span>}
                {venue?.phone && <span className="flex items-center gap-1"><Phone className="w-3.5 h-3.5" />{venue.phone}</span>}
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">

        {/* ── LEFT: Basic info ── */}
        <div className="bg-white rounded-2xl border-2 border-gray-100 p-6 shadow-sm space-y-4">
          <h3 className="text-lg font-bold text-gray-900">Informações Básicas</h3>

          {isEditing ? (
            <div className="space-y-4">
              {/* Nome */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Nome do Clube</label>
                <input type="text" value={name} onChange={e => setName(e.target.value)}
                  className="w-full px-4 py-2.5 border-2 border-gray-200 rounded-xl focus:ring-2 focus:ring-purple-500 focus:border-purple-500 outline-none text-sm" />
              </div>

              {/* Email */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Email</label>
                <input type="email" value={email} onChange={e => setEmail(e.target.value)}
                  className="w-full px-4 py-2.5 border-2 border-gray-200 rounded-xl focus:ring-2 focus:ring-purple-500 focus:border-purple-500 outline-none text-sm" />
              </div>

              {/* Telefone */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Telefone</label>
                <div className="flex gap-2">
                  <select value={phoneDdi} onChange={e => { setPhoneDdi(e.target.value); setPhoneNumber(''); }}
                    className="px-2 py-2.5 border-2 border-gray-200 rounded-xl focus:ring-2 focus:ring-purple-500 outline-none bg-white text-sm flex-shrink-0">
                    <option value="+55">🇧🇷 +55</option>
                    <option value="+353">🇮🇪 +353</option>
                  </select>
                  <div className="relative w-20 flex-shrink-0">
                    <span className="absolute left-2 top-1/2 -translate-y-1/2 text-gray-400 text-sm pointer-events-none">(</span>
                    <input type="text" inputMode="numeric" value={phoneDdd} onChange={e => setPhoneDdd(formatDdd(e.target.value))}
                      placeholder="11"
                      className="w-full pl-5 pr-4 py-2.5 border-2 border-gray-200 rounded-xl focus:ring-2 focus:ring-purple-500 outline-none text-sm text-center" />
                    <span className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 text-sm pointer-events-none">)</span>
                  </div>
                  <input type="text" inputMode="numeric" value={phoneNumber}
                    onChange={e => setPhoneNumber(formatPhoneNumber(e.target.value, phoneDdi))}
                    placeholder={phoneDdi === '+55' ? '9 9999-9999' : '000 000 0000'}
                    className="flex-1 px-3 py-2.5 border-2 border-gray-200 rounded-xl focus:ring-2 focus:ring-purple-500 outline-none text-sm" />
                </div>
              </div>

              {/* CEP */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">CEP</label>
                <div className="relative">
                  <input type="text" inputMode="numeric" value={cep}
                    onChange={e => setCep(formatCep(e.target.value))}
                    onBlur={handleCepBlur}
                    placeholder="00000-000" maxLength={9}
                    className="w-full px-4 py-2.5 border-2 border-gray-200 rounded-xl focus:ring-2 focus:ring-purple-500 outline-none text-sm pr-24" />
                  {cepLoading && <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-gray-400">buscando...</span>}
                </div>
                {cepError && <p className="text-red-500 text-xs mt-1">{cepError}</p>}
              </div>

              {/* Rua + Número */}
              <div className="flex gap-2">
                <div className="flex-1">
                  <label className="block text-sm font-medium text-gray-700 mb-1">Rua</label>
                  <input type="text" value={addressStreet} onChange={e => setAddressStreet(e.target.value)}
                    placeholder="Preenchido pelo CEP"
                    className="w-full px-3 py-2.5 border-2 border-gray-200 rounded-xl focus:ring-2 focus:ring-purple-500 outline-none text-sm" />
                </div>
                <div className="w-24 flex-shrink-0">
                  <label className="block text-sm font-medium text-gray-700 mb-1">Número</label>
                  <input type="text" value={addressNumber} onChange={e => setAddressNumber(e.target.value)}
                    placeholder="123"
                    className="w-full px-3 py-2.5 border-2 border-gray-200 rounded-xl focus:ring-2 focus:ring-purple-500 outline-none text-sm" />
                </div>
              </div>

              {/* Bairro + Cidade */}
              <div className="flex gap-2">
                <div className="flex-1">
                  <label className="block text-sm font-medium text-gray-700 mb-1">Bairro</label>
                  <input type="text" value={addressNeighborhood} onChange={e => setAddressNeighborhood(e.target.value)}
                    placeholder="Preenchido pelo CEP"
                    className="w-full px-3 py-2.5 border-2 border-gray-200 rounded-xl focus:ring-2 focus:ring-purple-500 outline-none text-sm" />
                </div>
                <div className="flex-1">
                  <label className="block text-sm font-medium text-gray-700 mb-1">Cidade</label>
                  <input type="text" value={city} onChange={e => setCity(e.target.value)}
                    placeholder="Preenchido pelo CEP"
                    className="w-full px-3 py-2.5 border-2 border-gray-200 rounded-xl focus:ring-2 focus:ring-purple-500 outline-none text-sm bg-gray-50" />
                </div>
              </div>

              {/* Horário de funcionamento */}
              <div>
                <p className="block text-sm font-medium text-gray-700 mb-1">Horário de funcionamento</p>
                <OpeningHoursEditor value={hours} onChange={setHours} />
                <p className="text-xs text-gray-400 mt-1">Aparece para os jogadores. Os horários de reserva continuam sendo criados na Agenda.</p>
              </div>

              {/* Descrição */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Descrição</label>
                <textarea value={description} onChange={e => setDescription(e.target.value)} rows={3}
                  placeholder="Ex: Clube com 2 quadras de futevôlei e 1 de beach tennis, vestiário, estacionamento e lanchonete. Atendemos de segunda a domingo das 7h às 23h."
                  className="w-full px-4 py-2.5 border-2 border-gray-200 rounded-xl focus:ring-2 focus:ring-purple-500 outline-none text-sm resize-none placeholder:text-gray-300 placeholder:text-xs" />
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {[
                { icon: <Mail className="w-4 h-4 text-purple-500" />, label: 'Email', value: venue?.email },
                { icon: <Phone className="w-4 h-4 text-purple-500" />, label: 'Telefone', value: venue?.phone },
                { icon: <MapPin className="w-4 h-4 text-purple-500" />, label: 'Endereço', value: venue?.address ? `${venue.address}${venue.city ? ', ' + venue.city : ''}` : null },
                { icon: <Clock className="w-4 h-4 text-purple-500" />, label: 'Horário de funcionamento', value: venue?.opening_hours },
              ].map(({ icon, label, value }) => (
                <div key={label} className={`flex items-start gap-3 p-3 rounded-xl ${value ? 'bg-gray-50' : 'bg-amber-50 border border-amber-100'}`}>
                  <div className="mt-0.5">{icon}</div>
                  <div>
                    <p className="text-xs text-gray-500 font-medium">{label}</p>
                    {value
                      ? <p className="text-sm text-gray-900 font-semibold whitespace-pre-line">{value}</p>
                      : <p className="text-xs text-amber-600 font-medium">Não preenchido</p>
                    }
                  </div>
                </div>
              ))}
              {venue?.description ? (
                <div className="p-3 bg-gray-50 rounded-xl">
                  <p className="text-xs text-gray-500 font-medium mb-1">Descrição</p>
                  <p className="text-sm text-gray-700">{venue.description}</p>
                </div>
              ) : (
                <div className="p-3 bg-amber-50 border border-amber-100 rounded-xl">
                  <p className="text-xs text-gray-500 font-medium">Descrição</p>
                  <p className="text-xs text-amber-600 font-medium mt-0.5">Não preenchida</p>
                </div>
              )}
            </div>
          )}
        </div>

        {/* ── RIGHT ── */}
        <div className="space-y-4">

          {/* Photos */}
          <div className="bg-white rounded-2xl border-2 border-gray-100 p-6 shadow-sm">
            <h3 className="text-lg font-bold text-gray-900 mb-4">Fotos</h3>
            <input ref={photoRef} type="file" accept="image/*" multiple className="hidden" onChange={handlePhotoAdd} />
            <div className="grid grid-cols-3 gap-2">
              {images.map((src, i) => (
                <div key={i} className="relative rounded-xl overflow-hidden h-24 group">
                  <img src={src} className="w-full h-full object-cover" />
                  {i === 0 && <span className="absolute bottom-1 left-1 bg-black/60 text-white text-xs px-1.5 py-0.5 rounded font-medium">Principal</span>}
                  {isEditing && (
                    <button onClick={() => removeExistingPhoto(i)}
                      className="absolute top-1 right-1 bg-red-600 text-white rounded-full p-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
              ))}
              {newPreviews.map((src, i) => (
                <div key={`new-${i}`} className="relative rounded-xl overflow-hidden h-24 group">
                  <img src={src} className="w-full h-full object-cover" />
                  <span className="absolute bottom-1 left-1 bg-purple-600/80 text-white text-xs px-1.5 py-0.5 rounded font-medium">Nova</span>
                  <button onClick={() => removeNewPhoto(i)}
                    className="absolute top-1 right-1 bg-red-600 text-white rounded-full p-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ))}
              {isEditing && (images.length + newPhotos.length) < 4 && (
                <button onClick={() => photoRef.current?.click()}
                  className="h-24 border-2 border-dashed border-gray-300 rounded-xl flex flex-col items-center justify-center gap-1 hover:border-purple-400 hover:bg-purple-50 transition-all">
                  <Upload className="w-5 h-5 text-gray-400" />
                  <span className="text-xs text-gray-400">Adicionar</span>
                </button>
              )}
              {!isEditing && images.length === 0 && (
                <div className="col-span-3 h-24 border-2 border-dashed border-gray-200 rounded-xl flex flex-col items-center justify-center gap-1">
                  <Camera className="w-6 h-6 text-gray-300" />
                  <span className="text-xs text-gray-400">Sem fotos</span>
                </div>
              )}
            </div>
          </div>

          {/* Courts */}
          <div className="bg-white rounded-2xl border-2 border-gray-100 shadow-sm overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b-2 border-gray-100">
              <h3 className="text-lg font-bold text-gray-900">
                Quadras
                <span className="ml-2 text-sm font-normal text-gray-400">
                  {isEditing
                    ? `${editCourts.filter(c => !c.toDelete).length} quadra${editCourts.filter(c => !c.toDelete).length !== 1 ? 's' : ''}`
                    : `${courts.filter(c => c.is_active).length} ativa${courts.filter(c => c.is_active).length !== 1 ? 's' : ''} · ${courts.length} total`}
                </span>
              </h3>
              {isEditing && (
                <button onClick={addCourt}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-purple-600 text-white rounded-xl text-sm font-semibold hover:bg-purple-700 transition-colors">
                  <Plus className="w-4 h-4" /> Adicionar
                </button>
              )}
            </div>

            {isEditing ? (
              <div className="p-4 space-y-3">
                {editCourts.map((c, idx) => c.toDelete ? null : (
                  <div key={idx} className={`border-2 rounded-xl p-4 space-y-3 ${c.isActive ? 'border-gray-200' : 'border-gray-100 bg-gray-50 opacity-60'}`}>
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-purple-600 uppercase tracking-wide">
                        Quadra {idx + 1}{!c.isActive && <span className="ml-1.5 text-gray-400 normal-case font-normal">(inativa)</span>}
                      </span>
                      <div className="flex items-center gap-2">
                        <button onClick={() => updateCourt(idx, 'isActive', !c.isActive)}
                          title={c.isActive ? 'Desativar' : 'Ativar'}
                          className="text-gray-400 hover:text-gray-600 transition-colors">
                          {c.isActive
                            ? <ToggleRight className="w-5 h-5 text-green-500" />
                            : <ToggleLeft className="w-5 h-5" />}
                        </button>
                        {editCourts.filter(ec => !ec.toDelete).length > 1 && (
                          <button onClick={() => markDeleteCourt(idx)}
                            className="text-gray-300 hover:text-red-500 transition-colors">
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-gray-600 mb-1">Nome</label>
                      <input type="text" value={c.name} onChange={e => updateCourt(idx, 'name', e.target.value)}
                        placeholder="Ex: Quadra de Areia 1"
                        className="w-full px-3 py-2.5 border-2 border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-500 focus:border-purple-500 text-sm" />
                    </div>

                    <div>
                      <p className="block text-xs font-semibold text-gray-600 mb-1">Modalidades <span className="font-normal text-gray-400">(pode marcar mais de uma)</span></p>
                      <div className="flex flex-wrap gap-2">
                        {SPORT_TYPES.filter(t => ACTIVE_SPORTS.includes(t.id) || courtSports(courts.find(x => x.id === c.id)).includes(t.id)).map(t => {
                          const on = c.sports.includes(t.id);
                          return (
                            <button key={t.id} type="button" aria-pressed={on} onClick={() => toggleSport(idx, t.id)}
                              className={`px-3 py-1.5 rounded-full text-sm font-medium border-2 transition-all ${
                                on ? 'border-purple-600 bg-purple-600 text-white' : 'border-gray-200 text-gray-500 hover:border-purple-400'}`}>
                              {on && <Check className="w-3 h-3 inline mr-1" />}{t.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                ))}

                {editCourts.filter(c => !c.toDelete).length === 0 && (
                  <button onClick={addCourt}
                    className="w-full py-8 border-2 border-dashed border-gray-300 rounded-xl flex flex-col items-center gap-2 text-gray-400 hover:border-purple-400 hover:text-purple-500 transition-all">
                    <Plus className="w-6 h-6" />
                    <span className="text-sm font-medium">Adicionar primeira quadra</span>
                  </button>
                )}
              </div>
            ) : courts.length === 0 ? (
              <div className="p-6">
                <div className="py-6 border-2 border-dashed border-amber-200 rounded-xl text-center bg-amber-50">
                  <p className="text-sm text-amber-700 font-medium">Nenhuma quadra cadastrada</p>
                  <button onClick={startEdit} className="mt-2 text-xs text-purple-600 font-semibold hover:underline">
                    Clique em Editar Perfil para adicionar
                  </button>
                </div>
              </div>
            ) : (
              <div className="divide-y-2 divide-gray-100">
                {courts.map(c => (
                  <div key={c.id} className={`flex items-center gap-3 px-5 py-4 ${!c.is_active ? 'opacity-50' : ''}`}>
                    <div className="w-9 h-9 rounded-xl bg-purple-100 flex items-center justify-center flex-shrink-0 font-bold text-purple-600 text-sm">
                      {c.name.replace(/\D/g, '') || c.name[0]?.toUpperCase() || '?'}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="font-bold text-gray-900 text-sm truncate">{c.name}</p>
                      <p className="text-xs text-gray-500 mt-0.5">
                        {courtSports(c).map(s => SPORT_TYPES.find(t => t.id === s)?.label ?? s).join(' · ')}
                        {!c.is_active && <span className="ml-1.5 text-amber-500 font-semibold">Inativa</span>}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 flex-shrink-0">
                      <button
                        onClick={() => setScheduleCourtId(c.id)}
                        title="Configurar horários"
                        className="p-1.5 rounded-xl text-gray-400 hover:bg-purple-50 hover:text-purple-600 transition-colors"
                      >
                        <Calendar className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {!isEditing && courts.length > 0 && (
              <div className="px-5 py-2.5 border-t-2 border-gray-100 bg-gray-50 flex items-center gap-1.5 text-[11px] text-gray-400">
                <Calendar className="w-3 h-3" />
                Clique em <Calendar className="w-3 h-3 text-purple-500 inline-block mx-0.5" /> para configurar horários de cada quadra
              </div>
            )}
          </div>

          {/* Amenities */}
          <div className="bg-white rounded-2xl border-2 border-gray-100 p-6 shadow-sm">
            <h3 className="text-lg font-bold text-gray-900 mb-3">Comodidades</h3>
            <div className="flex flex-wrap gap-2">
              {AMENITIES.map(a => {
                const active = amenities.includes(a);
                return (
                  <button key={a} type="button"
                    onClick={() => isEditing && toggleAmenity(a)}
                    className={`px-3 py-1.5 rounded-full text-sm font-medium border-2 transition-all ${
                      active ? 'border-purple-600 bg-purple-600 text-white' : 'border-gray-200 text-gray-500'
                    } ${isEditing ? 'cursor-pointer hover:border-purple-400' : 'cursor-default'}`}>
                    {active && <Check className="w-3 h-3 inline mr-1" />}
                    {a}
                  </button>
                );
              })}
            </div>
            {!isEditing && amenities.length === 0 && (
              <p className="text-sm text-gray-400 mt-2">Nenhuma comodidade cadastrada.</p>
            )}
          </div>
        </div>
      </div>

      {/* Schedule modal */}
      {scheduleCourtId && venue?.id && (
        <CreateSchedule
          venueId={venue.id}
          initialCourtId={scheduleCourtId}
          onClose={() => setScheduleCourtId(null)}
          onSaved={() => setScheduleCourtId(null)}
        />
      )}
    </div>
  );
}
