import { Clock } from 'lucide-react';
import { DEFAULT_DAY_HOURS, WEEK_ORDER, isValidDay, type DayHours, type WeeklyHours } from '@/app/lib/openingHours';

const DAY_NAMES = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
const TIMES = Array.from({ length: 48 }, (_, i) => `${String(Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`);

/** Horário de funcionamento por dia. `null` = o clube ainda não informou. */
export function OpeningHoursEditor({ value, onChange }: { value: WeeklyHours | null; onChange: (v: WeeklyHours) => void }) {
  if (!value) {
    return (
      <button type="button" onClick={() => onChange(DAY_NAMES.map(() => ({ ...DEFAULT_DAY_HOURS })))}
        className="w-full flex items-center justify-center gap-2 py-3 border-2 border-dashed border-gray-300 rounded-xl text-sm font-semibold text-purple-600 hover:border-purple-400 hover:bg-purple-50 transition-colors">
        <Clock className="w-4 h-4" /> Informar horário de funcionamento
      </button>
    );
  }

  const setDay = (day: number, hours: DayHours | null) => onChange(value.map((d, i) => (i === day ? hours : d)));
  const firstOpen = WEEK_ORDER.find(d => value[d]);
  const select = 'min-w-0 flex-1 px-2 py-1.5 border-2 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-purple-500';

  return (
    <div className="border-2 border-gray-200 rounded-xl divide-y divide-gray-100">
      {WEEK_ORDER.map(day => {
        const hours = value[day];
        const invalid = hours && !isValidDay(hours);
        const border = invalid ? 'border-red-400' : 'border-gray-200';
        return (
          <div key={day} className="px-3 py-2">
            <div className="flex items-center gap-2 min-h-9">
              <label className="flex items-center gap-2 w-24 flex-shrink-0 cursor-pointer">
                <input type="checkbox" checked={!!hours} className="w-4 h-4 accent-purple-600"
                  onChange={e => setDay(day, e.target.checked ? { ...(firstOpen != null ? value[firstOpen]! : DEFAULT_DAY_HOURS) } : null)} />
                <span className={`text-sm font-medium ${hours ? 'text-gray-900' : 'text-gray-400'}`}>{DAY_NAMES[day]}</span>
              </label>
              {hours ? (
                <>
                  <select aria-label={`${DAY_NAMES[day]}: abre`} value={hours.open} className={`${select} ${border}`}
                    onChange={e => setDay(day, { ...hours, open: e.target.value })}>
                    {TIMES.map(t => <option key={t}>{t}</option>)}
                  </select>
                  <span className="text-xs text-gray-400">às</span>
                  <select aria-label={`${DAY_NAMES[day]}: fecha`} value={hours.close} className={`${select} ${border}`}
                    onChange={e => setDay(day, { ...hours, close: e.target.value })}>
                    {TIMES.map(t => <option key={t}>{t}</option>)}
                  </select>
                </>
              ) : <span className="text-sm text-gray-400">Fechado</span>}
            </div>
            {invalid && <p className="text-xs text-red-600 mt-1">O fechamento precisa ser depois da abertura.</p>}
            {hours && day === firstOpen && (
              <button type="button" onClick={() => onChange(value.map(d => (d ? { ...hours } : null)))}
                className="text-xs font-semibold text-purple-600 hover:underline mt-1">
                Usar este horário em todos os dias abertos
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}
