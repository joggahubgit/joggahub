// "Minhas assinaturas": planos do jogador, troca de cartão e término.
// Também é para onde o Stripe volta depois de assinar ou trocar o cartão.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, Check, CheckCircle, Crown, Loader2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/app/contexts/AuthContext';
import { formatBRL } from '@/app/lib/classSchedule';
import { sportLabel } from '@/app/lib/gameConfig';
import { DueLessonsBanner, type DueFields } from './PlanCoverage';
import {
  MEMBERSHIP_COLUMNS, balanceLines, shortDay, discountedPrice, graceEndsAt, inCommitment, membershipDate, membershipIsUsable, membershipStatusLabel, periodLabel,
  planIncludes, type Membership, type MembershipTone, type PlanBalance, type PlanTerms,
} from '@/app/lib/membershipPlans';
import { changeMembershipCard, endMembership, resumeMembership, syncMembershipSession } from '@/app/lib/memberships';
import BottomNav from '../BottomNav';

type Row = Membership & { venues: { name: string } | null; membership_payments: { id: string; amount: number; paid_at: string }[]; balance?: PlanBalance | null };
type DueRow = DueFields & { classes: { id: string; kind: string; title: string } | null };

const TONE: Record<MembershipTone, string> = {
  ok: 'bg-green-50 text-green-700', warn: 'bg-amber-50 text-amber-700', bad: 'bg-red-50 text-red-600', off: 'bg-gray-100 text-gray-500',
};

export default function MyMembershipsPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const sessionId = params.get('session_id');
  const [rows, setRows] = useState<Row[] | null>(null);
  const [due, setDue] = useState<DueRow[]>([]);
  const [loadError, setLoadError] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirming, setConfirming] = useState(!!sessionId);
  const handled = useRef<string | null>(null);

  const load = useCallback(async () => {
    if (!user) return;
    const [{ data, error }, { data: dueRows }] = await Promise.all([
      supabase.from('memberships')
        .select(`${MEMBERSHIP_COLUMNS}, venues(name), membership_payments(id, amount, paid_at)`)
        .eq('player_id', user.id).neq('status', 'pending')
        .order('created_at', { ascending: false }).order('paid_at', { referencedTable: 'membership_payments', ascending: false }),
      supabase.from('class_enrollments').select('id, due_lessons, due_amount, due_deadline, classes(id, kind, title)')
        .eq('player_id', user.id).eq('status', 'active').gt('due_lessons', 0),
    ]);
    if (error) console.error('[memberships]', error);
    setLoadError(!!error);
    const list = (data as unknown as Row[]) ?? [];
    const current = list.filter(m => m.status !== 'canceled');
    const balances = await Promise.all(current.map(m => supabase.rpc('membership_balance', { p_membership_id: m.id })));
    current.forEach((m, i) => { m.balance = balances[i].data as PlanBalance | null; });
    setDue((dueRows as unknown as DueRow[]) ?? []);
    setRows(list);
  }, [user?.id]);

  useEffect(() => { load(); }, [load]);

  // Volta do Stripe: o servidor confirma na hora; se demorar, tenta por ~20s
  useEffect(() => {
    if (!sessionId || !user || handled.current === sessionId) return;
    handled.current = sessionId;
    (async () => {
      setConfirming(true);
      let result: { ok: boolean; text: string } = { ok: false, text: 'O pagamento ainda está sendo confirmado. Você recebe um aviso assim que o plano for ativado.' };
      for (let i = 0; i < 10; i++) {
        try {
          const r = await syncMembershipSession(supabase, sessionId);
          if (r.status !== 'open') {
            result = r.status === 'card'
              ? r.error ? { ok: false, text: r.error } : { ok: true, text: 'Cartão atualizado.' }
              : { ok: true, text: 'Assinatura confirmada. Boas-vindas ao clube!' };
            break;
          }
        } catch (e) {
          result = { ok: false, text: (e as Error).message };
        }
        await new Promise(r => setTimeout(r, 2000));
      }
      setNotice(result);
      setConfirming(false);
      setParams({}, { replace: true });
      load();
    })();
  }, [sessionId, user?.id, load, setParams]);

  const live = rows?.filter(r => r.status !== 'canceled') ?? [];
  const ended = rows?.filter(r => r.status === 'canceled') ?? [];

  return (
    <div className="min-h-screen bg-gray-50 pb-24">
      <div className="bg-white border-b border-gray-200 px-6 py-4 flex items-center gap-4">
        <button onClick={() => navigate('/menu')} aria-label="Voltar" className="text-gray-600 hover:text-gray-900"><ArrowLeft className="w-6 h-6" /></button>
        <h1 className="text-xl font-bold text-gray-900">Minhas assinaturas</h1>
      </div>

      <div className="px-4 py-4 space-y-3 max-w-2xl mx-auto">
        {confirming && (
          <div className="bg-white border border-gray-200 rounded-2xl px-4 py-3 flex items-center gap-3 text-sm text-gray-700">
            <Loader2 className="w-5 h-5 animate-spin text-violet-600" /> Confirmando com o banco...
          </div>
        )}
        {notice && (
          <div role="status" className={`rounded-2xl px-4 py-3 flex gap-3 text-sm border ${notice.ok ? 'bg-green-50 border-green-200 text-green-800' : 'bg-amber-50 border-amber-200 text-amber-900'}`}>
            {notice.ok ? <CheckCircle className="w-5 h-5 flex-shrink-0" /> : <AlertTriangle className="w-5 h-5 flex-shrink-0" />}{notice.text}
          </div>
        )}

        {due.map(d => d.classes && (
          <DueLessonsBanner key={d.id} enrollment={d} classId={d.classes.id} dayUse={d.classes.kind === 'day_use'} title={d.classes.title} />
        ))}

        {rows === null ? (
          <p className="text-center text-sm text-gray-400 py-10">Carregando...</p>
        ) : loadError ? (
          <p className="text-center text-sm text-red-600 py-10">Não foi possível carregar. Recarregue a página.</p>
        ) : !rows.length && !confirming ? (
          <div className="text-center py-12">
            <Crown className="w-10 h-10 text-gray-300 mx-auto mb-3" />
            <p className="text-sm text-gray-500">Você ainda não assina nenhum plano.</p>
            <p className="text-sm text-gray-500">Os planos ficam na aba "Planos" da página de cada quadra.</p>
          </div>
        ) : (
          <>
            {live.map(m => <MembershipCard key={m.id} m={m} onChanged={text => { setNotice({ ok: true, text }); load(); }} />)}
            {ended.length > 0 && (
              <div className="pt-2">
                <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Encerradas</p>
                <div className="bg-white rounded-2xl border border-gray-200 divide-y divide-gray-100">
                  {ended.map(m => (
                    <div key={m.id} className="px-4 py-3 text-sm flex justify-between gap-3">
                      <span className="text-gray-700 min-w-0 truncate">{m.terms?.name} · {m.venues?.name}</span>
                      <span className="text-gray-400 flex-shrink-0">{m.canceled_at ? membershipDate(m.canceled_at) : ''}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>
      <BottomNav />
    </div>
  );
}

function Balance({ terms, balance }: { terms: PlanTerms; balance: PlanBalance }) {
  const lines = balanceLines(terms, balance);
  if (!lines.length) return null;
  return (
    <div className="mt-3 bg-violet-50 rounded-xl p-3 space-y-2">
      {lines.map(l => (
        <div key={l.label}>
          <div className="flex justify-between text-sm">
            <span className="text-gray-700">{l.label}</span>
            <span className="text-gray-900"><b>{l.left}</b> de {l.limit} {l.left === 1 ? 'restante' : 'restantes'}</span>
          </div>
          <div className="mt-1 h-1.5 rounded-full bg-violet-200 overflow-hidden"><div className="h-full bg-violet-600" style={{ width: `${(l.left / l.limit) * 100}%` }} /></div>
        </div>
      ))}
      <p className="text-xs text-gray-500">O saldo do mês recomeça em {shortDay(balance.month_end)}. Cada aula conta no mês e na semana da data dela.</p>
    </div>
  );
}

function MembershipCard({ m, onChanged }: { m: Row; onChanged: (text: string) => void }) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState<'card' | 'end' | 'resume' | null>(null);
  const [error, setError] = useState('');
  const st = membershipStatusLabel(m);
  const committed = inCommitment(m);
  const price = Number(m.price_monthly);
  const endDate = committed ? m.commitment_ends_at : m.current_period_end;

  async function run(kind: 'card' | 'end' | 'resume', fn: () => Promise<unknown>, done?: string) {
    setBusy(kind);
    setError('');
    try {
      await fn();
      if (done) { setAsking(false); setBusy(null); onChanged(done); }
    } catch (e) {
      setError((e as Error).message);
      setBusy(null);
    }
  }

  return (
    <div className="bg-white rounded-2xl border border-gray-200 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-bold text-gray-900">{m.terms?.name ?? 'Plano'}</h2>
          <p className="text-sm text-gray-500">{m.venues?.name}</p>
        </div>
        <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full flex-shrink-0 ${TONE[st.tone]}`}>{st.label}</span>
      </div>

      {m.status === 'past_due' && m.past_due_since && (
        <div className="mt-3 bg-amber-50 border border-amber-200 rounded-xl p-3 text-sm text-amber-900">
          <p>
            O banco recusou a mensalidade de {formatBRL(price)}.{' '}
            {membershipIsUsable(m)
              ? `Atualize o cartão até ${membershipDate(graceEndsAt(m.past_due_since).toISOString())} para não perder os benefícios.`
              : 'Os benefícios estão suspensos até o pagamento.'}
          </p>
          <button onClick={() => run('card', () => changeMembershipCard(supabase, m.id))} disabled={!!busy}
            className="mt-2 w-full py-2.5 rounded-xl bg-violet-600 text-white font-semibold text-sm disabled:opacity-60">
            {busy === 'card' ? 'Abrindo...' : 'Atualizar cartão e pagar'}
          </button>
        </div>
      )}

      {m.terms && m.balance && membershipIsUsable(m) && <Balance terms={m.terms} balance={m.balance} />}

      {m.terms && (
        <ul className="mt-3 space-y-1">
          {planIncludes(m.terms, sportLabel).map(l => (
            <li key={l} className="flex gap-2 text-sm text-gray-700"><Check className="w-4 h-4 text-violet-600 flex-shrink-0 mt-0.5" />{l}</li>
          ))}
        </ul>
      )}

      <dl className="mt-3 pt-3 border-t border-gray-100 space-y-1 text-sm">
        <div className="flex justify-between"><dt className="text-gray-500">Mensalidade</dt><dd className="text-gray-900">{formatBRL(price)}</dd></div>
        <div className="flex justify-between"><dt className="text-gray-500">Período</dt><dd className="text-gray-900">{periodLabel(m.commitment_months)}</dd></div>
        {m.commitment_ends_at && <div className="flex justify-between"><dt className="text-gray-500">{committed ? 'Fidelidade até' : 'Fidelidade cumprida em'}</dt><dd className="text-gray-900">{membershipDate(m.commitment_ends_at)}</dd></div>}
        {m.status === 'active' && m.current_period_end && (!m.ends_at || new Date(m.ends_at) > new Date(m.current_period_end)) && (
          <div className="flex justify-between"><dt className="text-gray-500">Próxima cobrança</dt><dd className="text-gray-900">{membershipDate(m.current_period_end)}</dd></div>
        )}
      </dl>

      {m.membership_payments.length > 0 && (
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer text-gray-500">Pagamentos ({m.membership_payments.length})</summary>
          {m.membership_payments.map(p => (
            <div key={p.id} className="flex justify-between py-1"><span className="text-gray-600">{membershipDate(p.paid_at)}</span><span className="text-gray-900">{formatBRL(Number(p.amount))}</span></div>
          ))}
        </details>
      )}
      {m.membership_payments.length <= 1 && m.first_month_discount ? (
        <p className="mt-2 text-xs text-gray-500">Primeiro mês com {m.first_month_discount}% de desconto: {formatBRL(discountedPrice(price, m.first_month_discount))}.</p>
      ) : null}

      {error && <p className="mt-3 text-sm text-red-600">{error}</p>}

      {asking ? (
        <div className="mt-3 bg-gray-50 rounded-xl p-3 text-sm text-gray-700 space-y-3">
          <p>
            {m.status === 'past_due' ? 'Seu plano termina agora e a mensalidade em aberto deixa de ser cobrada.'
              : committed ? `Seu plano tem fidelidade até ${membershipDate(m.commitment_ends_at!)}. As mensalidades continuam até lá e o plano termina nessa data, sem renovar.`
                : `Você usa o plano até ${endDate ? membershipDate(endDate) : 'o fim do mês pago'} e não é mais cobrado.`}
            {' '}Aulas já marcadas para depois disso passam a ser pagas à parte.
          </p>
          <div className="flex gap-2">
            <button onClick={() => setAsking(false)} disabled={!!busy} className="flex-1 py-2.5 rounded-xl border border-gray-200 bg-white font-semibold">Voltar</button>
            <button onClick={() => run('end', () => endMembership(supabase, m.id, 'member'), 'Término confirmado.')} disabled={!!busy}
              className="flex-1 py-2.5 rounded-xl bg-red-600 text-white font-semibold disabled:opacity-60">{busy === 'end' ? 'Aguarde...' : committed ? 'Não renovar' : 'Encerrar'}</button>
          </div>
        </div>
      ) : (
        <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm font-semibold">
          {m.status === 'active' && (
            <button onClick={() => run('card', () => changeMembershipCard(supabase, m.id))} disabled={!!busy} className="text-violet-700">{busy === 'card' ? 'Abrindo...' : 'Trocar cartão'}</button>
          )}
          {!m.ends_at && !(m.status === 'past_due' && committed) && (
            <button onClick={() => setAsking(true)} className="text-gray-500">{committed ? 'Não renovar' : 'Encerrar plano'}</button>
          )}
          {m.ends_at && m.canceled_by === 'member' && (
            <button onClick={() => run('resume', () => resumeMembership(supabase, m.id, 'member'), 'Seu plano continua normalmente.')} disabled={!!busy} className="text-violet-700">{busy === 'resume' ? 'Aguarde...' : 'Continuar com o plano'}</button>
          )}
          {m.ends_at && m.canceled_by === 'club' && <span className="font-normal text-gray-500">Término marcado pelo clube.</span>}
        </div>
      )}
    </div>
  );
}
