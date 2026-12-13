import { GAME_TYPES, GAME_TYPE_HINT, gameTypeLabel, isFriendly, type GameType } from '@/app/lib/gameConfig';

/** Required choice when creating a game; nothing comes preselected. */
export default function GameTypePicker({ value, onChange }: { value: GameType | null; onChange: (t: GameType) => void }) {
  return (
    <div>
      <p className="text-sm font-semibold text-gray-700 mb-2">Qual o tipo de partida?</p>
      <div className="space-y-2" role="radiogroup" aria-label="Tipo de partida">
        {GAME_TYPES.map(t => (
          <button
            key={t}
            type="button"
            role="radio"
            aria-checked={value === t}
            onClick={() => onChange(t)}
            className={`w-full flex items-center gap-3 p-3 rounded-xl border-2 text-left transition-all ${value === t ? 'border-violet-500 bg-violet-50' : 'border-gray-200 hover:border-gray-300'}`}
          >
            <div className={`w-4 h-4 rounded-full border-2 flex-shrink-0 ${value === t ? 'border-violet-600 bg-violet-600' : 'border-gray-300'}`} />
            <div className="flex-1 min-w-0">
              <p className="font-semibold text-sm text-gray-900">{gameTypeLabel(t)}</p>
              <p className="text-xs text-gray-500">{GAME_TYPE_HINT[t]}</p>
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}

export function GameTypeTag({ gameType }: { gameType: string | null | undefined }) {
  return (
    <span className={`inline-block px-2 py-0.5 rounded-full text-xs font-semibold ${isFriendly(gameType) ? 'bg-sky-100 text-sky-700' : 'bg-violet-100 text-violet-700'}`}>
      {gameTypeLabel(gameType)}
    </span>
  );
}
