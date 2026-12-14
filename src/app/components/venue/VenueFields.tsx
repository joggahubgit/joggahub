// Campos do perfil da arena usados pelo gestor e pelo /admin. Cada tela passa as
// próprias classes; as regras (máscara, busca do CEP) ficam aqui.
import { useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { Check } from 'lucide-react';
import {
  SPORT_TYPES, applyCep, formatCep, formatDdd, formatPhoneNumber, lookupCep, type AddressParts, type PhoneParts,
} from '@/app/lib/venueFields';

interface Look { input: string; label: string }

export function PhoneFields({ value, onChange, input, label }: Look & { value: PhoneParts; onChange: (v: PhoneParts) => void }) {
  const set = (patch: Partial<PhoneParts>) => onChange({ ...value, ...patch });
  return (
    <div>
      <label className={label}>Telefone</label>
      <div className="flex gap-2">
        <select aria-label="Código do país" value={value.ddi} onChange={e => set({ ddi: e.target.value, number: '' })} className={`${input} !w-28 flex-shrink-0 bg-white`}>
          <option value="+55">🇧🇷 +55</option>
          <option value="+353">🇮🇪 +353</option>
        </select>
        <input type="text" inputMode="numeric" aria-label="DDD" value={value.ddd} onChange={e => set({ ddd: formatDdd(e.target.value) })}
          placeholder="DDD" className={`${input} !w-16 flex-shrink-0 text-center`} />
        <input type="text" inputMode="numeric" aria-label="Número do telefone" value={value.number} onChange={e => set({ number: formatPhoneNumber(e.target.value, value.ddi) })}
          placeholder={value.ddi === '+55' ? '99999-9999' : '000 000 0000'} className={`${input} flex-1 min-w-0`} />
      </div>
    </div>
  );
}

export function AddressFields({ value, onChange, input, label }: Look & { value: AddressParts; onChange: Dispatch<SetStateAction<AddressParts>> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // O CEP já salvo não é buscado de novo: apagaria o que o clube escreveu
  const last = useRef(value.cep);
  const set = (patch: Partial<AddressParts>) => onChange(a => ({ ...a, ...patch }));

  async function changeCep(text: string) {
    const cep = formatCep(text);
    set({ cep });
    setError('');
    if (cep.length !== 9 || cep === last.current) return;
    last.current = cep;
    setBusy(true);
    try {
      const found = await lookupCep(cep);
      if (last.current !== cep) return;
      if (found) onChange(a => applyCep(a, found));
      else setError('CEP não encontrado. Confira ou preencha o endereço à mão.');
    } catch {
      if (last.current === cep) setError('Não foi possível buscar o CEP. Preencha o endereço à mão.');
    } finally {
      if (last.current === cep) setBusy(false);
    }
  }

  const field = (key: 'street' | 'number' | 'neighborhood' | 'city', name: string, placeholder: string, className: string) => (
    <div className={className}>
      <label className={label}>{name}</label>
      <input type="text" aria-label={name} value={value[key]} onChange={e => set({ [key]: e.target.value })} placeholder={placeholder} className={input} />
    </div>
  );

  return (
    <>
      <div>
        <label className={label}>CEP</label>
        <div className="relative w-44">
          <input type="text" inputMode="numeric" aria-label="CEP" value={value.cep} onChange={e => changeCep(e.target.value)} placeholder="00000-000" maxLength={9} className={input} />
          {busy && <span className="absolute left-full ml-2 top-1/2 -translate-y-1/2 text-xs text-gray-400">buscando...</span>}
        </div>
        {error && <p className="text-red-600 text-xs mt-1">{error}</p>}
      </div>
      <div className="flex gap-2">
        {field('street', 'Rua', 'Preenchido pelo CEP', 'flex-1 min-w-0')}
        {field('number', 'Número', '123', 'w-24 flex-shrink-0')}
      </div>
      <div className="flex gap-2">
        {field('neighborhood', 'Bairro', 'Preenchido pelo CEP', 'flex-1 min-w-0')}
        {field('city', 'Cidade', 'Preenchido pelo CEP', 'flex-1 min-w-0')}
      </div>
    </>
  );
}

/** Opções que se marcam e desmarcam (modalidades, comodidades). */
export function Chips({ options, selected, onToggle, on }: {
  options: { id: string; label: string }[]; selected: string[]; onToggle: (id: string) => void;
  /** Classes da opção marcada. */
  on: string;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map(o => {
        const active = selected.includes(o.id);
        return (
          <button key={o.id} type="button" aria-pressed={active} onClick={() => onToggle(o.id)}
            className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${active ? on : 'border-gray-200 bg-white text-gray-500 hover:border-gray-400'}`}>
            {active && <Check className="w-3 h-3 inline mr-1" />}{o.label}
          </button>
        );
      })}
    </div>
  );
}
export const sportOptions = (allowed: string[]) => SPORT_TYPES.filter(t => allowed.includes(t.id));
