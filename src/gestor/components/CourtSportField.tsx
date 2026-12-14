// Modalidade de uma reserva, curso ou day use. Só aparece em quadra com mais de uma.
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase-gestor';
import { bookableSports, teamSportLabel } from '@/app/lib/gameConfig';

export function useCourtSport(court: { id: string; sport_type: string; sport_types: string[] | null } | undefined) {
  const [chosen, setChosen] = useState<string | null>(null);
  useEffect(() => setChosen(null), [court?.id]);

  const sports = bookableSports(court);
  const needed = sports.length > 1;
  return {
    sports, needed, chosen, choose: setChosen,
    missing: needed && !chosen,
    /** O curso nasce com a modalidade principal da quadra; grava a escolhida. */
    async saveOnClass(classId: string) {
      if (!needed || !chosen || chosen === court?.sport_type) return;
      const { error } = await supabase.rpc('set_class_sport', { p_class_id: classId, p_sport: chosen });
      if (error) alert(`Criado, mas não foi possível marcar como ${teamSportLabel(chosen)}: ${error.message}`);
    },
  };
}

export function CourtSportField({ court, labelClass }: { court: ReturnType<typeof useCourtSport>; labelClass: string }) {
  if (!court.needed) return null;
  return (
    <div>
      <label className={labelClass}>Modalidade</label>
      <div className="flex gap-2" role="radiogroup" aria-label="Modalidade">
        {court.sports.map(s => (
          <button key={s} type="button" role="radio" aria-checked={court.chosen === s} onClick={() => court.choose(s)}
            className={`flex-1 py-2.5 rounded-xl border-2 text-sm font-semibold transition-all ${
              court.chosen === s ? 'bg-purple-600 text-white border-purple-600' : 'border-gray-200 text-gray-600 hover:border-purple-300'
            }`}>
            {teamSportLabel(s)}
          </button>
        ))}
      </div>
    </div>
  );
}
