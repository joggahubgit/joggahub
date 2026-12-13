import { ACTIVE_SPORTS, TEAM_SPORTS, teamSportLabel } from '@/app/lib/gameConfig';

const OPTIONS = TEAM_SPORTS.filter(s => ACTIVE_SPORTS.includes(s));

/** Futevôlei | Beach Tennis — each sport has its own rating, ranking and level quiz. */
export function SportTabs({ value, onChange, options = OPTIONS }: { value: string; onChange: (sport: string) => void; options?: string[] }) {
  return (
    <div className="flex gap-1 bg-gray-100 rounded-xl p-1" role="tablist">
      {options.map(s => (
        <button
          key={s}
          role="tab"
          aria-selected={value === s}
          onClick={() => onChange(s)}
          className={`flex-1 py-2 rounded-lg text-sm font-semibold transition-colors ${value === s ? 'bg-white text-violet-600 shadow-sm' : 'text-gray-500'}`}
        >
          {teamSportLabel(s)}
        </button>
      ))}
    </div>
  );
}
