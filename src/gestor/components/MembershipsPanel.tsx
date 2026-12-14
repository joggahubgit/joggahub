// Aba "Planos" do gestor: planos de mensalidade do clube e os membros.
import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle, Crown, Pencil, Plus, Users, X } from 'lucide-react';
import { supabase } from '@/lib/supabase-gestor';
import { formatBRL } from '@/app/lib/classSchedule';
import { sportLabel } from '@/app/lib/gameConfig';
import {
  MEMBERSHIP_COLUMNS, MEMBERSHIP_FEE_PERCENT, balanceLines, shortDay, type PlanBalance, PLAN_COLUMNS, clubNet, firstMonthDiscount, brToday, inCommitment, membershipDate, membershipStatusLabel,
  periodLabel, planIncludes, sortPrices, type Membership, type MembershipPlan, type MembershipTone,
} from '@/app/lib/membershipPlans';
import { endMembership, resumeMembership } from '@/app/lib/memberships';
import { PlanEditorModal } from './PlanEditorModal';

type Member = Membership & { fee_percent: number; name: string };

const TONE: Record<MembershipTone, string> = {
  ok: 'bg-green-50 text-green-700', warn: 'bg-amber-50 text-amber-700', bad: 'bg-red-50 text-red-600', off: 'bg-gray-100 text-gray-500',
};
const net = (m: Member) => clubNet(Number(m.price_monthly), Number(m.fee_percent));

export function MembershipsPanel({ venueId, enabled }: { venueId: string; enabled: boolean }) {
  const [view, setView] = useState<'plans' | 'members'>('plans');
  const [plans, setPlans] = useState<MembershipPlan[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [feePercent, setFeePercent] = useState(MEMBERSHIP_FEE_PERCENT);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<MembershipPlan | 'new' | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [flash, setFlash] = useState('');

  const load = useCallback(async () => {
    const [p, m, s] = await Promise.all([
      supabase.from('membership_plans').select(PLAN_COLUMNS).eq('venue_id', venueId).order('sort_order').order('created_at'),
      supabase.from('memberships').select(`${MEMBERSHIP_COLUMNS}, fee_percent`).eq('venue_id', venueId).neq('status', 'pending').order('created_at', { ascending: false }),
      supabase.from('venue_payout_settings').select('membership_fee_percent').eq('venue_id', venueId).maybeSingle(),
    ]);
    setLoading(false);
    if (p.error || m.error) {
      console.error('[memberships] load', p.error ?? m.error);
      setError('Não foi possível carregar os planos. Recarregue a página.');
      return;
    }
    setError('');
    setFeePercent(Number(s.data?.membership_fee_percent ?? MEMBERSHIP_FEE_PERCENT));
    setPlans(p.data as unknown as MembershipPlan[]);
    const rows = m.data as unknown as Member[];
    const ids = [...new Set(rows.map(r => r.player_id))];
    const { data: profiles } = ids.length ? await supabase.from('profiles').select('id, name').in('id', ids) : { data: [] };
    const names = Object.fromEntries((profiles ?? []).map(x => [x.id, x.name]));
    setMembers(rows.map(r => ({ ...r, name: names[r.player_id] ?? 'Aluno' })));
  }, [venueId]);

  useEffect(() => { load(); }, [load]);

  const live = members.filter(m => m.status !== 'canceled');
  const member = members.find(m => m.id === selected);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-gray-900">Planos</h2>
          <p className="text-sm text-gray-500">Mensalidades do clube. O aluno assina pelo app e o cartão é cobrado todo mês.</p>
        </div>
        {enabled && <button onClick={() => setEditing('new')}
          className="flex items-center gap-2 bg-purple-600 text-white px-4 py-2.5 rounded-xl font-semibold text-sm hover:bg-purple-700 shadow-sm">
          <Plus className="w-4 h-4" /> Novo plano
        </button>}
      </div>

      {!enabled && (
        <p className="bg-amber-50 border border-amber-200 text-amber-800 text-sm rounded-xl px-4 py-3">
          As assinaturas novas estão pausadas pela JoggaHub. Quem já é membro continua com o plano e a cobrança normais.
        </p>
      )}

      {flash && (
        <div className="flex items-center gap-2 bg-green-50 border border-green-200 text-green-800 text-sm rounded-xl px-4 py-3">
          <CheckCircle className="w-4 h-4 flex-shrink-0" /> {flash}
        </div>
      )}
      {error && <p className="text-sm text-red-600">{error}</p>}

      <div className="flex gap-2">
        {([['plans', 'Planos'], ['members', `Membros (${live.length})`]] as const).map(([v, l]) => (
          <button key={v} onClick={() => setView(v)}
            className={`px-3 py-1.5 rounded-full text-xs font-semibold ${view === v ? 'bg-gray-900 text-white' : 'bg-white border border-gray-200 text-gray-600 hover:bg-gray-50'}`}>
            {l}
          </button>
        ))}
      </div>

      {loading ? (
        <p className="text-gray-400 text-sm py-8 text-center">Carregando...</p>
      ) : view === 'plans' ? (
        <PlanList plans={plans} live={live} enabled={enabled} onEdit={setEditing} />
      ) : (
        <MemberList members={members} onOpen={setSelected} />
      )}

      {editing && (
        <PlanEditorModal
          venueId={venueId}
          feePercent={feePercent}
          plan={editing === 'new' ? null : editing}
          hasMembers={editing !== 'new' && members.some(m => m.plan_id === editing.id)}
          nextOrder={plans.reduce((n, p) => Math.max(n, p.sort_order + 1), 0)}
          onClose={() => setEditing(null)}
          onSaved={msg => { setEditing(null); setFlash(msg); load(); }}
        />
      )}
      {member && (
        <MemberModal member={member} onClose={() => setSelected(null)} onChanged={msg => { setSelected(null); setFlash(msg); load(); }} />
      )}
    </div>
  );
}

function PlanList({ plans, live, enabled, onEdit }: { plans: MembershipPlan[]; live: Member[]; enabled: boolean; onEdit: (p: MembershipPlan) => void }) {
  if (!plans.length) {
    return (
      <div className="bg-white rounded-2xl border-2 border-dashed border-gray-200 py-12 text-center">
        <Crown className="w-10 h-10 text-gray-300 mx-auto mb-3" />
        <p className="text-gray-500 text-sm">Nenhum plano ainda. Crie o primeiro em "Novo plano".</p>
      </div>
    );
  }
  const today = brToday();
  return (
    <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-3 items-start">
      {plans.map(p => {
        const count = live.filter(m => m.plan_id === p.id).length;
        const discount = Math.max(...p.prices.map(x => firstMonthDiscount(p, x.months, today)), 0);
        return (
          <button key={p.id} onClick={() => onEdit(p)}
            className="text-left bg-white rounded-2xl border border-gray-200 p-4 hover:shadow-md hover:border-purple-200 transition-all">
            <div className="flex items-start justify-between gap-2">
              <p className="font-bold text-gray-900">{p.name}</p>
              <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full flex-shrink-0 ${p.is_active && enabled ? TONE.ok : TONE.off}`}>{!p.is_active ? 'Desativado' : enabled ? 'No app' : 'Pausado'}</span>
            </div>
            <div className="mt-2 space-y-0.5">
              {planIncludes(p, sportLabel).map(l => <p key={l} className="text-xs text-gray-600">{l}</p>)}
            </div>
            <div className="mt-3 divide-y divide-gray-100 border-y border-gray-100">
              {sortPrices(p.prices).map(x => (
                <div key={x.months} className="flex justify-between py-1.5 text-sm">
                  <span className="text-gray-500">{periodLabel(x.months)}</span>
                  <span className="font-semibold text-gray-900">{formatBRL(Number(x.price))}<span className="text-xs font-normal text-gray-400">/mês</span></span>
                </div>
              ))}
            </div>
            {discount > 0 && (
              <p className="mt-2 text-xs font-semibold text-purple-700">
                {discount}% no primeiro mês{p.first_month_discount_until ? ` até ${membershipDate(`${p.first_month_discount_until}T12:00:00Z`)}` : ''}
              </p>
            )}
            <div className="mt-3 flex items-center justify-between text-xs text-gray-500">
              <span className="flex items-center gap-1.5"><Users className="w-3.5 h-3.5 text-gray-400" />{count} {count === 1 ? 'membro' : 'membros'}</span>
              <span className="flex items-center gap-1 text-purple-700 font-semibold"><Pencil className="w-3 h-3" />Editar</span>
            </div>
          </button>
        );
      })}
    </div>
  );
}

function MemberList({ members, onOpen }: { members: Member[]; onOpen: (id: string) => void }) {
  const [filter, setFilter] = useState<'live' | 'late' | 'ended'>('live');
  const live = members.filter(m => m.status !== 'canceled');
  const late = members.filter(m => m.status === 'past_due');
  const shown = filter === 'live' ? live : filter === 'late' ? late : members.filter(m => m.status === 'canceled');
  // Quem já marcou a saída e quem está com pagamento recusado não entra na previsão
  const expected = live.filter(m => m.status === 'active' && !m.ends_at).reduce((n, m) => n + net(m), 0);

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-3 gap-3">
        {([['Membros', String(live.length)], ['Próximo mês', formatBRL(expected)], ['Recusados', String(late.length)]] as const).map(([l, v]) => (
          <div key={l} className="bg-white rounded-2xl border border-gray-200 px-4 py-3">
            <p className="text-xs text-gray-500">{l}</p>
            <p className="text-lg font-bold text-gray-900">{v}</p>
          </div>
        ))}
      </div>
      <p className="text-xs text-gray-400">"Próximo mês" já desconta a taxa JoggaHub e não conta quem vai sair.</p>
      <div className="flex gap-4 border-b border-gray-200">
        {([['live', 'Em andamento'], ['late', 'Pagamento recusado'], ['ended', 'Encerrados']] as const).map(([v, l]) => (
          <button key={v} onClick={() => setFilter(v)}
            className={`pb-2 text-sm font-semibold border-b-2 -mb-px ${filter === v ? 'border-purple-600 text-purple-700' : 'border-transparent text-gray-500'}`}>{l}</button>
        ))}
      </div>
      {!shown.length ? (
        <p className="text-gray-400 text-sm py-8 text-center">{filter === 'live' ? 'Nenhum membro ainda. Quem assinar pelo app aparece aqui.' : 'Nada por aqui.'}</p>
      ) : (
        <div className="bg-white rounded-2xl border border-gray-200 divide-y divide-gray-100">
          {shown.map(m => {
            const st = membershipStatusLabel(m);
            return (
              <button key={m.id} onClick={() => onOpen(m.id)} className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left hover:bg-gray-50">
                <span className="min-w-0">
                  <span className="block font-semibold text-sm text-gray-900 truncate">{m.name}</span>
                  <span className="block text-xs text-gray-500 truncate">{m.terms?.name} · {periodLabel(m.commitment_months)} · {formatBRL(Number(m.price_monthly))}/mês</span>
                </span>
                <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full flex-shrink-0 ${TONE[st.tone]}`}>{st.label}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

interface Payment { id: string; amount: number; fee: number; paid_at: string }

function MemberModal({ member: m, onClose, onChanged }: { member: Member; onClose: () => void; onChanged: (msg: string) => void }) {
  const [payments, setPayments] = useState<Payment[] | null>(null);
  const [balance, setBalance] = useState<PlanBalance | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const st = membershipStatusLabel(m);
  const live = m.status === 'active' || m.status === 'past_due';

  useEffect(() => {
    supabase.from('membership_payments').select('id, amount, fee, paid_at').eq('membership_id', m.id).order('paid_at', { ascending: false })
      .then(({ data }) => setPayments(data ?? []));
    supabase.rpc('membership_balance', { p_membership_id: m.id }).then(({ data }) => setBalance(data as PlanBalance | null));
  }, [m.id]);

  async function run(fn: () => Promise<unknown>, msg: string) {
    setBusy(true);
    setError('');
    try {
      await fn();
      onChanged(msg);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  const rows: [string, string][] = [
    ['Plano', m.terms?.name ?? '—'],
    ['Período', periodLabel(m.commitment_months)],
    ['Mensalidade', `${formatBRL(Number(m.price_monthly))} (clube recebe ${formatBRL(net(m))})`],
    ['Membro desde', membershipDate(m.created_at)],
    ...(m.commitment_ends_at ? [['Fidelidade até', membershipDate(m.commitment_ends_at)] as [string, string]] : []),
    ...(m.status === 'active' && !m.ends_at && m.current_period_end ? [['Próxima cobrança', membershipDate(m.current_period_end)] as [string, string]] : []),
    ...(m.ends_at ? [[m.status === 'canceled' ? 'Encerrado em' : 'Termina em', `${membershipDate(m.ends_at)}${m.canceled_by ? ` (pelo ${m.canceled_by === 'club' ? 'clube' : 'aluno'})` : ''}`] as [string, string]] : []),
  ];

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl w-full max-w-md max-h-[92vh] flex flex-col shadow-2xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
          <div className="min-w-0">
            <h3 className="text-lg font-bold text-gray-900 truncate">{m.name}</h3>
            <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${TONE[st.tone]}`}>{st.label}</span>
          </div>
          <button onClick={onClose} aria-label="Fechar" className="p-2 hover:bg-gray-100 rounded-lg"><X className="w-5 h-5 text-gray-500" /></button>
        </div>
        <div className="overflow-y-auto px-6 py-4 space-y-4">
          <dl className="space-y-1.5 text-sm">
            {rows.map(([k, v]) => (
              <div key={k} className="flex justify-between gap-4"><dt className="text-gray-500">{k}</dt><dd className="text-gray-900 text-right">{v}</dd></div>
            ))}
          </dl>
          {m.terms && (
            <div className="bg-gray-50 rounded-xl p-3 text-xs text-gray-600 space-y-0.5">
              {planIncludes(m.terms, sportLabel).map(l => <p key={l}>{l}</p>)}
            </div>
          )}
          {live && m.terms && balance && (
            <div>
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1.5">Saldo até {shortDay(balance.month_end)}</p>
              {balanceLines(m.terms, balance).map(l => (
                <div key={l.label} className="flex justify-between text-sm py-0.5"><span className="text-gray-600">{l.label}</span><span className="text-gray-900">{l.left} de {l.limit} restantes</span></div>
              ))}
              {m.terms.includes_day_use && !m.terms.day_use_per_month && (
                <div className="flex justify-between text-sm py-0.5"><span className="text-gray-600">Day use usados</span><span className="text-gray-900">{balance.day_use} (ilimitado)</span></div>
              )}
            </div>
          )}
          <div>
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1.5">Mensalidades pagas</p>
            {payments === null ? <p className="text-sm text-gray-400">Carregando...</p>
              : !payments.length ? <p className="text-sm text-gray-400">Nenhuma ainda.</p>
                : payments.map(p => (
                  <div key={p.id} className="flex justify-between text-sm py-1">
                    <span className="text-gray-600">{membershipDate(p.paid_at)}</span>
                    <span className="text-gray-900">{formatBRL(Number(p.amount))} <span className="text-xs text-gray-400">· clube {formatBRL(Number(p.amount) - Number(p.fee))}</span></span>
                  </div>
                ))}
          </div>
          {error && <p className="text-sm text-red-600">{error}</p>}
          {live && confirming && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-sm text-amber-900 space-y-3">
              <p className="flex gap-2"><AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                {m.status === 'past_due'
                  ? 'O plano termina agora e a mensalidade em aberto deixa de ser cobrada.'
                  : `O plano vale até ${m.current_period_end ? membershipDate(m.current_period_end) : 'o fim do mês pago'} e não é mais cobrado.${inCommitment(m) ? ' A fidelidade deixa de valer.' : ''} O aluno é avisado.`}
              </p>
              <div className="flex gap-2">
                <button onClick={() => setConfirming(false)} disabled={busy} className="flex-1 py-2 rounded-lg border border-amber-300 bg-white font-semibold">Voltar</button>
                <button onClick={() => run(() => endMembership(supabase, m.id, 'club'), `Plano de ${m.name} encerrado.`)} disabled={busy}
                  className="flex-1 py-2 rounded-lg bg-red-600 text-white font-semibold disabled:opacity-50">{busy ? 'Encerrando...' : 'Encerrar plano'}</button>
              </div>
            </div>
          )}
          {live && !confirming && (
            !m.ends_at
              ? <button onClick={() => setConfirming(true)} className="text-sm text-red-600 hover:underline">Encerrar o plano deste aluno</button>
              : m.canceled_by === 'club' && (
                <button onClick={() => run(() => resumeMembership(supabase, m.id, 'club'), `O plano de ${m.name} continua.`)} disabled={busy}
                  className="text-sm text-purple-700 font-semibold hover:underline">{busy ? 'Aguarde...' : 'Desfazer o término'}</button>
              )
          )}
        </div>
      </div>
    </div>
  );
}
