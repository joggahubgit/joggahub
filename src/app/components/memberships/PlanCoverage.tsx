// O que o plano do clube cobre num curso / day use, e o pagamento das aulas que
// ele deixou de cobrir. A conta é do servidor (membership_class_quote).
import { useEffect, useState } from 'react';
import { AlertTriangle, Crown } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { MEMBERSHIPS_ENABLED } from '../../lib/features';
import { classServiceFee, formatBRL } from '../../lib/classSchedule';
import { dueDeadlineLabel, quoteMissText, type ClassQuote, type PlanUsage } from '../../lib/membershipPlans';
import { payDueLessons } from '../../lib/memberships';

/** Colunas extras de class_enrollments, só onde as mensalidades existem. */
export const DUE_COLUMNS = MEMBERSHIPS_ENABLED ? ', due_lessons, due_amount, due_deadline' : '';

export interface DueFields { id: string; due_lessons?: number; due_amount?: number; due_deadline?: string | null }

/**
 * Fora do curso: quanto o plano cobriria. Dentro: quais aulas ele cobre.
 * ready = já dá para cobrar sem risco de ignorar o plano do aluno.
 */
export function useClassPlan(classId: string | undefined, userId: string | undefined, enrollment: { id: string; status: string } | null, loaded: boolean) {
  const [quote, setQuote] = useState<ClassQuote | null>(null);
  const [usage, setUsage] = useState<PlanUsage[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>(MEMBERSHIPS_ENABLED ? 'loading' : 'ready');
  const [key, setKey] = useState(0);
  const activeId = enrollment?.status === 'active' ? enrollment.id : null;

  useEffect(() => {
    if (!MEMBERSHIPS_ENABLED || !classId || !loaded) return;
    let alive = true;
    setState('loading');
    (async () => {
      const q = !activeId && userId ? await supabase.rpc('my_class_quote', { p_class_id: classId }) : null;
      const u = activeId
        ? await supabase.from('membership_usage').select('session_id, lapsed_at, reverted_at').eq('enrollment_id', activeId).is('reverted_at', null)
        : null;
      if (!alive) return;
      const error = q?.error ?? u?.error;
      if (error) console.error('[plan coverage]', error);
      setQuote((q?.data as ClassQuote) ?? null);
      setUsage((u?.data as PlanUsage[]) ?? []);
      setState(error ? 'error' : 'ready');
    })();
    return () => { alive = false; };
  }, [classId, userId, activeId, loaded, key]);

  return { quote, usage, ready: state === 'ready', failed: state === 'error', refresh: () => setKey(k => k + 1) };
}

/** Quanto pagar agora, com o plano (se houver). */
export function priceWithPlan(fullPrice: number, quote: ClassQuote | null) {
  const covered = quote?.covered ?? 0;
  const free = !!quote && covered === quote.total;
  const price = covered > 0 ? Number(quote!.due) : fullPrice;
  const fee = free ? 0 : classServiceFee(price);
  return { covered, free, price, fee, total: Math.round((price + fee) * 100) / 100 };
}

/** Linha do plano na barra de pagamento. */
export function PlanLine({ quote }: { quote: ClassQuote | null }) {
  if (!quote) return null;
  const { covered, total, plan, kind } = quote;
  const miss = quoteMissText(quote);
  return (
    <p className={`text-xs mb-2 flex gap-1.5 ${covered ? 'text-violet-700' : 'text-gray-500'}`}>
      <Crown className="w-3.5 h-3.5 flex-shrink-0 mt-px" />
      <span>
        {covered === total
          ? <><b>Incluído no seu plano {plan}.</b> Usa {kind === 'day_use' ? '1 day use' : total === 1 ? '1 aula' : `${total} aulas`} do seu saldo.</>
          : covered > 0
            ? <><b>{covered} de {total} aulas no seu plano {plan}.</b> Você paga {total - covered === 1 ? 'só a outra' : `só as outras ${total - covered}`}: {miss}</>
            : <>Seu plano {plan} não cobre: {miss}</>}
      </span>
    </p>
  );
}

/** Aulas que o plano deixou de cobrir: pagar para continuar. */
export function DueLessonsBanner({ enrollment, classId, dayUse, title }: { enrollment: DueFields; classId: string; dayUse: boolean; title?: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const n = enrollment.due_lessons ?? 0;
  if (!n) return null;
  const amount = Number(enrollment.due_amount);
  const fee = classServiceFee(amount);

  async function pay() {
    setBusy(true);
    setError('');
    try {
      await payDueLessons(supabase, enrollment.id, dayUse ? `/day-use/${classId}` : `/aulas/${classId}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4">
      {title && <p className="font-semibold text-amber-900 mb-1">{title}</p>}
      <p className="flex gap-2 text-sm text-amber-900">
        <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0" />
        <span>
          Seu plano não cobre mais {dayUse ? 'este day use' : n === 1 ? '1 aula deste curso' : `${n} aulas deste curso`}.{' '}
          {enrollment.due_deadline
            ? <>Pague até <b>{dueDeadlineLabel(enrollment.due_deadline)}</b> para manter a vaga. Se você não pagar, ela é cancelada.</>
            : <>O prazo para pagar pelo app passou. Combine com o clube.</>}
        </span>
      </p>
      {enrollment.due_deadline && <>
      <button onClick={pay} disabled={busy} className="mt-3 w-full bg-violet-600 text-white py-2.5 rounded-xl font-semibold text-sm disabled:opacity-60">
        {busy ? 'Abrindo pagamento…' : `Pagar ${formatBRL(amount + fee)}`}
      </button>
      <p className="mt-1.5 text-xs text-amber-800">{formatBRL(amount)} + taxa {formatBRL(fee)}</p>
      </>}
      {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
    </div>
  );
}
