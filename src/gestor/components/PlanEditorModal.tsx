// Gestor cria ou edita um plano de mensalidade. Nada vem incluído por padrão:
// o que o clube não marcar continua pago à parte, como qualquer jogador.
import { useState } from 'react';
import { AlertCircle, Crown, Plus, Trash2, X } from 'lucide-react';
import { supabase } from '@/lib/supabase-gestor';
import { formatBRL } from '@/app/lib/classSchedule';
import { ACTIVE_SPORTS, sportLabel } from '@/app/lib/gameConfig';
import {
  brToday, clubNet, draftFromPlan, parseMoney, planErrors, planExcludesText, planIncludes, planRow,
  type MembershipPlan, type PlanDraft,
} from '@/app/lib/membershipPlans';

interface Props {
  venueId: string;
  /** Taxa JoggaHub combinada com este clube (%). */
  feePercent: number;
  plan: MembershipPlan | null;
  /** Já teve algum membro (mesmo encerrado): não dá para excluir, só desativar. */
  hasMembers: boolean;
  nextOrder: number;
  onClose: () => void;
  onSaved: (msg: string) => void;
}

const input = 'w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-purple-400';
const label = 'text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1.5 block';
const TERMS = ['4', '6', '8', '12'];

function Toggle({ on, onChange, title, hint }: { on: boolean; onChange: (v: boolean) => void; title: string; hint?: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)} className="w-full flex items-center justify-between gap-3 text-left">
      <span>
        <span className="block text-sm font-semibold text-gray-900">{title}</span>
        {hint && <span className="block text-xs text-gray-500">{hint}</span>}
      </span>
      <span className={`w-10 h-6 rounded-full p-0.5 flex-shrink-0 transition-colors ${on ? 'bg-purple-600' : 'bg-gray-300'}`}>
        <span className={`block w-5 h-5 bg-white rounded-full shadow transition-transform ${on ? 'translate-x-4' : ''}`} />
      </span>
    </button>
  );
}

const chip = (on: boolean) =>
  `px-3 py-1.5 rounded-full text-xs font-semibold border ${on ? 'bg-purple-600 border-purple-600 text-white' : 'bg-white border-gray-200 text-gray-600 hover:bg-gray-50'}`;

export function PlanEditorModal({ venueId, feePercent, plan, hasMembers, nextOrder, onClose, onSaved }: Props) {
  const [d, setD] = useState<PlanDraft>(() => draftFromPlan(plan));
  const [touched, setTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [serverError, setServerError] = useState('');
  const set = (patch: Partial<PlanDraft>) => setD(prev => ({ ...prev, ...patch }));

  const errors = planErrors(d);
  const setPrice = (i: number, patch: Partial<PlanDraft['prices'][number]>) =>
    set({ prices: d.prices.map((p, j) => (j === i ? { ...p, ...patch } : p)) });
  const used = d.prices.map(p => p.months);
  const nextTerm = !used.includes('0') ? '0' : TERMS.find(t => !used.includes(t)) ?? '';

  async function save() {
    setTouched(true);
    setServerError('');
    if (errors.length) return;
    setSaving(true);
    const row = { ...planRow(d), updated_at: new Date().toISOString() };
    const { data, error } = plan
      ? await supabase.from('membership_plans').update(row).eq('id', plan.id).select('id')
      : await supabase.from('membership_plans').insert({ ...row, venue_id: venueId, sort_order: nextOrder }).select('id');
    setSaving(false);
    if (error || !data?.length) {
      console.error('[plan] save', error);
      setServerError('Não foi possível salvar o plano. Tente de novo.');
      return;
    }
    onSaved(plan ? 'Plano atualizado. Quem já é membro continua com as condições em que assinou.' : 'Plano criado.');
  }

  async function remove() {
    if (!plan) return;
    setSaving(true);
    const { data, error } = await supabase.from('membership_plans').delete().eq('id', plan.id).select('id');
    setSaving(false);
    if (error || !data?.length) {
      setConfirmDelete(false);
      setServerError('Este plano já tem assinaturas e não pode ser excluído. Desative para ele sair do app.');
      return;
    }
    onSaved('Plano excluído.');
  }

  const row = planRow(d);
  const includes = planIncludes(row, sportLabel);

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl w-full max-w-lg max-h-[92vh] flex flex-col shadow-2xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
          <div>
            <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2"><Crown className="w-5 h-5 text-purple-600" />{plan ? 'Editar plano' : 'Novo plano'}</h2>
            <p className="text-xs text-gray-400 mt-0.5">O aluno assina pelo app e o cartão é cobrado todo mês.</p>
          </div>
          <button onClick={onClose} aria-label="Fechar" className="p-2 hover:bg-gray-100 rounded-lg"><X className="w-5 h-5 text-gray-500" /></button>
        </div>

        <div className="overflow-y-auto flex-1 px-6 py-5 space-y-5">
          <div className="space-y-3">
            <div>
              <label className={label} htmlFor="plan-name">Nome</label>
              <input id="plan-name" value={d.name} onChange={e => set({ name: e.target.value })} maxLength={60} placeholder="Ex.: Ritmo de Treino" className={input} />
            </div>
            <div>
              <label className={label} htmlFor="plan-desc">Descrição (opcional)</label>
              <textarea id="plan-desc" value={d.description} onChange={e => set({ description: e.target.value })} maxLength={400} rows={2}
                placeholder="Ex.: para quem treina duas vezes por semana" className={`${input} resize-none`} />
            </div>
          </div>

          <div>
            <span className={label}>Preço por mês</span>
            <div className="space-y-2">
              {d.prices.map((p, i) => {
                const value = parseMoney(p.price);
                return (
                  <div key={i}>
                    <div className="flex items-center gap-2">
                      <select aria-label="Período" value={p.months === '0' ? '0' : 'term'} onChange={e => setPrice(i, { months: e.target.value === '0' ? '0' : TERMS.find(t => !used.includes(t)) ?? '' })}
                        className={`${input} flex-1 min-w-0`}>
                        <option value="0">Sem fidelidade</option>
                        <option value="term">Com fidelidade</option>
                      </select>
                      {p.months !== '0' && (
                        <div className="relative w-28">
                          <input aria-label="Meses de fidelidade" type="number" min={2} max={24} value={p.months} onChange={e => setPrice(i, { months: e.target.value === '0' ? '' : e.target.value })} className={`${input} pr-14`} />
                          <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-gray-400 pointer-events-none">meses</span>
                        </div>
                      )}
                      <div className="relative w-28">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-gray-400 pointer-events-none">R$</span>
                        <input aria-label="Preço por mês" inputMode="decimal" value={p.price} onChange={e => setPrice(i, { price: e.target.value })} placeholder="0,00" className={`${input} pl-9`} />
                      </div>
                      <button type="button" aria-label="Remover período" disabled={d.prices.length === 1} onClick={() => set({ prices: d.prices.filter((_, j) => j !== i) })}
                        className="p-2 text-gray-400 hover:text-red-500 disabled:opacity-30"><Trash2 className="w-4 h-4" /></button>
                    </div>
                    {value >= 5 && <p className="text-xs text-gray-400 mt-1">O clube recebe {formatBRL(clubNet(value, feePercent))} (taxa JoggaHub de {String(feePercent).replace('.', ',')}%).</p>}
                  </div>
                );
              })}
            </div>
            {d.prices.length < 8 && (
              <button type="button" onClick={() => set({ prices: [...d.prices, { months: nextTerm, price: '' }] })}
                className="mt-2 flex items-center gap-1.5 text-sm font-semibold text-purple-700 hover:text-purple-800">
                <Plus className="w-4 h-4" /> Adicionar período
              </button>
            )}
            <p className="text-xs text-gray-500 mt-2">Sempre pago mês a mês. Com fidelidade, o aluno só pode sair no fim do período.</p>
          </div>

          <div className="border border-gray-200 rounded-xl p-4 space-y-3">
            <Toggle on={d.includes_classes} onChange={v => set({ includes_classes: v })} title="Incluir aulas com professor" hint="O aluno usa o saldo do plano para entrar nos cursos." />
            {d.includes_classes && (
              <>
                <div className="grid grid-cols-3 gap-2">
                  {([['classes_per_day', 'Por dia'], ['classes_per_week', 'Por semana'], ['classes_per_month', 'Por mês']] as const).map(([k, l]) => (
                    <div key={k}>
                      <label className="text-xs text-gray-500 mb-1 block" htmlFor={k}>{l}</label>
                      <input id={k} type="number" min={1} value={d[k]} onChange={e => set({ [k]: e.target.value })} placeholder="Sem limite" className={input} />
                    </div>
                  ))}
                </div>
                <div>
                  <span className="text-xs text-gray-500 mb-1.5 block">Modalidades</span>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={() => set({ sports: [] })} className={chip(!d.sports.length)}>Todas</button>
                    {ACTIVE_SPORTS.map(s => (
                      <button key={s} type="button" onClick={() => set({ sports: d.sports.includes(s) ? d.sports.filter(x => x !== s) : [...d.sports, s] })} className={chip(d.sports.includes(s))}>
                        {sportLabel(s)}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>

          <div className="border border-gray-200 rounded-xl p-4">
            <span className="block text-sm font-semibold text-gray-900 mb-2">Day use</span>
            <div className="flex flex-wrap items-center gap-2">
              {([['none', 'Não incluso'], ['limited', 'Quantidade por mês'], ['unlimited', 'Ilimitado']] as const).map(([v, l]) => (
                <button key={v} type="button" onClick={() => set({ day_use: v })} className={chip(d.day_use === v)}>{l}</button>
              ))}
              {d.day_use === 'limited' && (
                <input aria-label="Day uses por mês" type="number" min={1} value={d.day_use_per_month} onChange={e => set({ day_use_per_month: e.target.value })} placeholder="Ex.: 2" className={`${input} !w-20 !py-1.5`} />
              )}
            </div>
          </div>

          <div className="border border-gray-200 rounded-xl p-4 space-y-3">
            <Toggle on={d.discount} onChange={v => set({ discount: v })} title="Desconto no primeiro mês" hint="Só para quem nunca assinou um plano do clube." />
            {d.discount && (
              <>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-xs text-gray-500 mb-1 block" htmlFor="disc-pct">Desconto (%)</label>
                    <input id="disc-pct" type="number" min={1} max={90} value={d.discount_percent} onChange={e => set({ discount_percent: e.target.value })} placeholder="Ex.: 50" className={input} />
                  </div>
                  <div>
                    <label className="text-xs text-gray-500 mb-1 block" htmlFor="disc-until">Vale até (opcional)</label>
                    <input id="disc-until" type="date" min={brToday()} value={d.discount_until} onChange={e => set({ discount_until: e.target.value })} className={input} />
                  </div>
                </div>
                <Toggle on={d.discount_needs_term} onChange={v => set({ discount_needs_term: v })} title="Só nos períodos com fidelidade" hint="Evita que alguém pague o mês com desconto e saia." />
              </>
            )}
          </div>

          <Toggle on={d.is_active} onChange={v => set({ is_active: v })} title="Aparece no app" hint="Desligado, ninguém novo assina. Quem já é membro continua." />

          {includes.length > 0 && (
            <div className="bg-purple-50 border border-purple-100 rounded-xl p-3 text-sm text-purple-900 space-y-1">
              {includes.map(l => <p key={l}>{l}</p>)}
              <p className="text-xs text-purple-700">{planExcludesText(row)}</p>
            </div>
          )}

          {touched && errors.length > 0 && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 space-y-1">
              {errors.map(e => <p key={e} className="text-sm text-amber-800 flex gap-2"><AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />{e}</p>)}
            </div>
          )}
          {serverError && <p className="text-sm text-red-600">{serverError}</p>}

          {plan && !hasMembers && (
            confirmDelete ? (
              <div className="flex items-center justify-between gap-3 text-sm">
                <span className="text-gray-700">Excluir este plano de vez?</span>
                <span className="flex gap-2">
                  <button type="button" onClick={() => setConfirmDelete(false)} className="px-3 py-1.5 rounded-lg border border-gray-200 text-gray-600">Não</button>
                  <button type="button" onClick={remove} disabled={saving} className="px-3 py-1.5 rounded-lg bg-red-600 text-white font-semibold">Excluir</button>
                </span>
              </div>
            ) : (
              <button type="button" onClick={() => setConfirmDelete(true)} className="text-sm text-red-600 hover:underline">Excluir plano</button>
            )
          )}
        </div>

        <div className="px-6 py-4 border-t border-gray-100 flex gap-3">
          <button onClick={onClose} className="flex-1 py-2.5 rounded-xl border border-gray-200 text-gray-600 font-semibold text-sm hover:bg-gray-50">Cancelar</button>
          <button onClick={save} disabled={saving} className="flex-1 py-2.5 rounded-xl bg-purple-600 text-white font-semibold text-sm hover:bg-purple-700 disabled:opacity-50">
            {saving ? 'Salvando...' : plan ? 'Salvar' : 'Criar plano'}
          </button>
        </div>
      </div>
    </div>
  );
}
