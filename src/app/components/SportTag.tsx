// Modalidade da partida (a que o jogador escolheu), com ícone próprio e nas cores
// do app, igual em todas as telas. Port no app: mobile/src/components/SportTag.tsx
import type { ReactNode } from 'react';
import { Calendar, Trophy } from 'lucide-react';
import { sportLabel } from '@/app/lib/gameConfig';
import { wallDate } from '@/app/lib/wallClock';

/** Raquete de beach tennis (sem cordas, com furos) e bolinha. */
function BeachRacket({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <g transform="rotate(45 12 12)">
        <ellipse cx="12" cy="7" rx="5.5" ry="6.5" />
        <path d="M12 13.5V23" />
        <path d="M10 6h.01M14 6h.01M12 9h.01" />
      </g>
      <circle cx="19" cy="19" r="1.75" />
    </svg>
  );
}

/** Bola de futevôlei: gomos com o pentágono no centro (a de vôlei é de faixas). */
function FootvolleyBall({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <circle cx="12" cy="12" r="10" />
      <path d="M12 7.2l4.6 3.3-1.8 5.4H9.2l-1.8-5.4z" fill="currentColor" />
      <path d="M12 7.2V2M16.6 10.5l4.9-1.6M14.8 15.9l3.1 4.2M9.2 15.9l-3.1 4.2M7.4 10.5L2.5 8.9" />
    </svg>
  );
}

export function SportIcon({ sport, className }: { sport: string | null | undefined; className?: string }) {
  if (sport === 'beach_tennis') return <BeachRacket className={className} />;
  if (sport === 'futevolei') return <FootvolleyBall className={className} />;
  return <Trophy className={className} aria-hidden />;
}

/** Selo compacto, para listas e cards pequenos. */
export function SportTag({ sport }: { sport: string | null | undefined }) {
  if (!sport) return null;
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold whitespace-nowrap bg-violet-50 text-violet-700">
      <SportIcon sport={sport} className="w-3 h-3" />{sportLabel(sport)}
    </span>
  );
}

/** Faixa no topo do card: a modalidade de um lado, a situação do outro. `large` nas telas de revisão e confirmação. */
export function SportStrip({ sport, right, large = false }: { sport: string | null | undefined; right?: ReactNode; large?: boolean }) {
  return (
    <div className={`flex items-center justify-between gap-3 border-b border-violet-100 bg-violet-50 ${large ? 'px-5 py-2.5' : 'px-4 py-2'}`}>
      <div className="flex items-center gap-2 min-w-0">
        {large ? (
          <span className="w-8 h-8 rounded-full bg-violet-600 text-white flex items-center justify-center flex-shrink-0">
            <SportIcon sport={sport} className="w-[18px] h-[18px]" />
          </span>
        ) : sport ? <SportIcon sport={sport} className="w-4 h-4 text-violet-600 flex-shrink-0" /> : <Calendar className="w-4 h-4 text-violet-600 flex-shrink-0" />}
        <div className="min-w-0">
          {large && <p className="text-[11px] leading-tight text-gray-500">Modalidade</p>}
          <p className={`font-bold truncate ${large ? 'text-base leading-tight text-gray-900' : 'text-sm text-violet-700'}`}>{sport ? sportLabel(sport) : 'Reserva de quadra'}</p>
        </div>
      </div>
      {right && <div className="flex flex-shrink-0 items-center">{right}</div>}
    </div>
  );
}

/** Dia da partida em destaque, à esquerda do card. */
export function DateTile({ iso }: { iso: string }) {
  return (
    <div className="w-12 flex-shrink-0 self-start rounded-lg bg-gray-100 py-1 text-center">
      <p className="text-[10px] leading-tight text-gray-500 first-letter:uppercase">{wallDate(iso, { weekday: 'short' }).replace('.', '')}</p>
      <p className="text-lg font-bold text-gray-900 leading-tight">{wallDate(iso, { day: 'numeric' })}</p>
      <p className="text-[10px] leading-tight text-gray-500 first-letter:uppercase">{wallDate(iso, { month: 'short' }).replace('.', '')}</p>
    </div>
  );
}
