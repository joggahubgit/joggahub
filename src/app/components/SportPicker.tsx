import { teamSportLabel } from '@/app/lib/gameConfig';

/** Required choice on courts with more than one sport; nothing comes preselected. */
export default function SportPicker({ sports, value, onChange }: { sports: string[]; value: string | null; onChange: (s: string) => void }) {
  if (sports.length < 2) return null;
  return (
    <div>
      <p className="text-sm font-semibold text-gray-700 mb-2">O que vocês vão jogar?</p>
      <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Modalidade">
        {sports.map(s => (
          <button
            key={s}
            type="button"
            role="radio"
            aria-checked={value === s}
            onClick={() => onChange(s)}
            className={`flex items-center gap-2.5 p-3 rounded-xl border-2 text-left transition-all ${value === s ? 'border-violet-500 bg-violet-50' : 'border-gray-200 hover:border-gray-300'}`}
          >
            <div className={`w-4 h-4 rounded-full border-2 flex-shrink-0 ${value === s ? 'border-violet-600 bg-violet-600' : 'border-gray-300'}`} />
            <span className="font-semibold text-sm text-gray-900">{teamSportLabel(s)}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
