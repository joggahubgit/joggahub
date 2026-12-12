import { useState, useEffect } from 'react';
import {
  X, Trash2, AlertTriangle, Loader2, Check,
  CalendarIcon, Users, CreditCard, Bell,
  ChevronRight, XCircle,
} from 'lucide-react';
import { supabase } from '@/lib/supabase-gestor';
import { classSlotIds } from './classSlots';
import { brNow, wallNowIso } from '@/app/lib/wallClock';
import { inTimeWindow, planRemoval, type PlanBooking, type PlanGame, type PlanSlot, type RemovalPlan, type SessionKind } from './removeSlotsPlan';

interface Props {
  onClose: () => void;
  onSaved?: () => void;
  venueId: string | null;
}

const weekDays = [
  { id: 'seg', label: 'Seg', js: 1 },
  { id: 'ter', label: 'Ter', js: 2 },
  { id: 'qua', label: 'Qua', js: 3 },
  { id: 'qui', label: 'Qui', js: 4 },
  { id: 'sex', label: 'Sex', js: 5 },
  { id: 'sab', label: 'Sáb', js: 6 },
  { id: 'dom', label: 'Dom', js: 0 },
];

const quickHours = [
  '00:00','06:00','07:00','08:00','09:00','10:00','11:00','12:00',
  '13:00','14:00','15:00','16:00','17:00','18:00',
  '19:00','20:00','21:00','22:00','23:00','23:59',
];

function isoToday() {
  const d = brNow();
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}

function isoOffset(days: number) {
  const d = brNow();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}

interface Preview {
  total: number;
  withPendingBookings: number;
  withPaidBookings: number;
  withGames: number;
  freeSlots: number;   // no booking, no game
  kept: number;        // past sessions, or sessions that start outside the filter
}

// O banco devolve no máximo 1000 linhas por consulta e recusa listas de ids muito
// longas: buscar em páginas, consultar em blocos e nunca seguir em frente com erro.
const PAGE = 1000;
const CHUNK = 100;

async function fetchPaged<T>(query: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await query(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    const rows = (data as T[]) ?? [];
    out.push(...rows);
    if (rows.length < PAGE) return out;
  }
}

async function fetchByIds<T>(ids: string[], query: (chunk: string[]) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; i < ids.length; i += CHUNK) {
    const { data, error } = await query(ids.slice(i, i + CHUNK));
    if (error) throw new Error(error.message);
    out.push(...((data as T[]) ?? []));
  }
  return out;
}

type Step = 'filter' | 'preview' | 'executing' | 'done';

interface ExecutionResult {
  deletedSlots: number;
  cancelledBookings: number;
  cancelledPaidBookings: number;
  cancelledGames: number;
  errors: string[];
}

/** Quantos horários cada tipo de reserva/partida ocupa (uma reserva de 1h30 ocupa três). */
function slotCounts(plan: RemovalPlan): Record<SessionKind, number> {
  const out: Record<SessionKind, number> = { pending: 0, paid: 0, game: 0 };
  plan.sessions.forEach(s => { out[s.kind] += s.slotIds.length; });
  return out;
}

export function RemoveSlots({ onClose, onSaved, venueId }: Props) {
  const [courts, setCourts] = useState<{ id: string; name: string }[]>([]);
  const [selectedCourtId, setSelectedCourtId] = useState<string>('all');
  const [startDate, setStartDate] = useState(isoOffset(-180));
  const [endDate, setEndDate] = useState(isoOffset(365));
  const [selectedDays, setSelectedDays] = useState<string[]>(weekDays.map(d => d.id));
  const [timeFrom, setTimeFrom] = useState('00:00');
  const [timeTo, setTimeTo] = useState('23:59');

  // What to cancel
  const [cancelPendingBookings, setCancelPendingBookings] = useState(false);
  const [cancelPaidBookings, setCancelPaidBookings] = useState(false);
  const [cancelGames, setCancelGames] = useState(false);

  const [step, setStep] = useState<Step>('filter');
  const [preview, setPreview] = useState<Preview | null>(null);
  const [slotsByKind, setSlotsByKind] = useState<Record<SessionKind, number>>({ pending: 0, paid: 0, game: 0 });
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [result, setResult] = useState<ExecutionResult | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!venueId) return;
    supabase.from('courts').select('id, name').eq('venue_id', venueId).neq('is_active', false).then(({ data }) => {
      if (data?.length) { setCourts(data); }
    });
  }, [venueId]);

  function getAffectedDates(): string[] {
    const dates: string[] = [];
    const from = new Date(startDate + 'T00:00:00');
    const to = new Date(endDate + 'T00:00:00');
    from.setHours(0, 0, 0, 0); to.setHours(0, 0, 0, 0);
    if (to < from) return dates;
    for (let d = new Date(from); d <= to; d.setDate(d.getDate() + 1)) {
      const dayId = weekDays.find(w => w.js === d.getDay())?.id;
      if (dayId && selectedDays.includes(dayId)) dates.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
    }
    return dates;
  }

  /** Lê do banco o que está no filtro e separa livres, reservas/partidas e histórico. */
  async function loadPlan(): Promise<RemovalPlan> {
    const dates = new Set(getAffectedDates());
    const courtIds = selectedCourtId === 'all' ? courts.map(c => c.id) : [selectedCourtId];
    if (!dates.size || !courtIds.length) return { free: [], sessions: [], kept: [] };

    const slotRows = await fetchPaged<PlanSlot>((from, to) => supabase
      .from('slots').select('id, court_id, start_time')
      .in('court_id', courtIds)
      .gte('start_time', `${startDate}T00:00:00`)
      .lte('start_time', `${endDate}T23:59:59`)
      .order('start_time').order('id').range(from, to));
    const inFilter = slotRows.filter(s => dates.has(s.start_time.substring(0, 10)) && inTimeWindow(s.start_time, timeFrom, timeTo));

    // Horários de aula ficam de fora: só saem cancelando o curso (seção Aulas)
    const classIds = await classSlotIds(inFilter.map(s => s.id));
    const slots = inFilter.filter(s => !classIds.has(s.id));
    if (!slots.length) return { free: [], sessions: [], kept: [] };

    const ids = slots.map(s => s.id);
    const gameFields = 'id, slot_id, booking_id, court_id, status, scheduled_at, scheduled_end_at';
    const [bookings, gamesOnSlots, gamesInPeriod] = await Promise.all([
      fetchByIds<PlanBooking>(ids, chunk => supabase.from('bookings').select('id, slot_id, payment_status, status').in('slot_id', chunk)),
      fetchByIds<PlanGame>(ids, chunk => supabase.from('games').select(gameFields).in('slot_id', chunk)),
      // Partidas do período: cobrem os horários seguintes de uma reserva de 1h30/2h
      fetchPaged<PlanGame>((from, to) => supabase
        .from('games').select(gameFields)
        .in('court_id', courtIds)
        .gt('scheduled_end_at', `${startDate}T00:00:00`)
        .lte('scheduled_at', `${endDate}T23:59:59`)
        .order('id').range(from, to)),
    ]);
    const games = [...new Map([...gamesOnSlots, ...gamesInPeriod].map(g => [g.id, g])).values()];
    return planRemoval(slots, bookings, games, wallNowIso().substring(0, 16));
  }

  async function loadPreview() {
    if (selectedDays.length === 0) return;
    setLoadingPreview(true); setError(''); setConfirmed(false);
    try {
      const plan = await loadPlan();
      const count = (kind: SessionKind) => plan.sessions.filter(s => s.kind === kind).length;
      setSlotsByKind(slotCounts(plan));
      setPreview({
        total: plan.free.length + plan.kept.length + plan.sessions.reduce((n, s) => n + s.slotIds.length, 0),
        withPendingBookings: count('pending'),
        withPaidBookings: count('paid'),
        withGames: count('game'),
        freeSlots: plan.free.length,
        kept: plan.kept.length,
      });
      setStep('preview');
    } catch (e) {
      console.error('[RemoveSlots] preview', e);
      setError('Não foi possível carregar os horários. Nada foi removido. Tente novamente.');
    } finally {
      setLoadingPreview(false);
    }
  }

  function getDeletableCount(): number {
    if (!preview) return 0;
    let count = preview.freeSlots;
    if (cancelPendingBookings) count += slotsByKind.pending;
    if (cancelPaidBookings) count += slotsByKind.paid;
    if (cancelGames) count += slotsByKind.game;
    return count;
  }

  async function handleExecute() {
    if (!confirmed || !preview) return;
    setStep('executing');
    setError('');

    // Lê tudo de novo: alguém pode ter reservado depois da prévia
    let plan: RemovalPlan;
    try {
      plan = await loadPlan();
    } catch (e) {
      console.error('[RemoveSlots] execute', e);
      setError('Não foi possível conferir as reservas. Nada foi removido. Tente novamente.');
      setStep('preview');
      return;
    }

    const errors: string[] = [];
    let cancelledBookings = 0;
    let cancelledPaidBookings = 0;
    let cancelledGames = 0;
    let deletedSlots = 0;
    const toDelete = [...plan.free];
    const cancelKind: Record<SessionKind, boolean> = { pending: cancelPendingBookings, paid: cancelPaidBookings, game: cancelGames };

    for (const session of plan.sessions) {
      if (!cancelKind[session.kind]) continue; // reserva/partida mantida, com todos os horários dela
      const { error: fnErr } = session.bookingId
        ? await supabase.functions.invoke('cancel-booking', { body: { bookingId: session.bookingId } })
        : await supabase.functions.invoke('cancel-game', { body: { gameId: session.gameId } });
      if (fnErr) {
        const body = await (fnErr as any).context?.json?.().catch(() => null);
        errors.push(body?.error ?? fnErr.message ?? 'Erro ao cancelar uma reserva');
        continue; // não cancelou: os horários ficam
      }
      if (session.bookingId) {
        cancelledBookings++;
        if (session.kind === 'paid') cancelledPaidBookings++;
      } else {
        cancelledGames++;
      }
      toDelete.push(...session.slotIds);
    }

    for (let i = 0; i < toDelete.length; i += CHUNK) {
      const batch = toDelete.slice(i, i + CHUNK);
      // Reservas e partidas já canceladas ainda apontam para o horário. Desligar antes:
      // apagar o horário apagaria junto a reserva cancelada e a partida dela (histórico).
      const { error: bookingErr } = await supabase.from('bookings').update({ slot_id: null }).in('slot_id', batch).eq('status', 'cancelled');
      const { error: gameErr } = await supabase.from('games').update({ slot_id: null }).in('slot_id', batch).in('status', ['cancelled', 'expired']);
      if (bookingErr || gameErr) {
        console.error('[RemoveSlots] unlink', bookingErr ?? gameErr);
        errors.push(`${batch.length} horários não puderam ser removidos. Tente novamente.`);
        continue;
      }
      const { data: removed, error: delErr } = await supabase.from('slots').delete().in('id', batch).select('id');
      if (delErr) {
        console.error('[RemoveSlots] delete', delErr);
        errors.push(`${batch.length} horários não puderam ser removidos. Tente novamente.`);
      } else {
        deletedSlots += removed?.length ?? 0;
      }
    }

    setResult({ deletedSlots, cancelledBookings, cancelledPaidBookings, cancelledGames, errors });
    setStep('done'); // a agenda recarrega ao fechar, depois de ver o resumo
  }

  function handleClose() {
    if (step === 'executing') return;
    if (step === 'done' && onSaved) onSaved();
    else onClose();
  }

  const deletable = getDeletableCount();

  return (
    <div className="fixed inset-0 bg-black/50 flex items-end sm:items-center justify-center z-50 p-0 sm:p-4">
      <div className="bg-white rounded-t-3xl sm:rounded-2xl w-full sm:max-w-2xl max-h-[92vh] overflow-y-auto shadow-2xl">

        {/* Header */}
        <div className="sticky top-0 bg-white border-b border-gray-100 px-5 py-4 flex items-center justify-between z-10">
          <div>
            <h3 className="text-lg font-bold text-gray-900">Cancelamento em Bloco</h3>
            <p className="text-sm text-gray-500 mt-0.5">Cancele reservas e remova horários em lote</p>
          </div>
          <button onClick={handleClose} className="p-2 hover:bg-gray-100 rounded-xl transition-colors">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-5 py-5 space-y-5">

          {/* ── STEP: FILTER ── */}
          {(step === 'filter' || step === 'preview') && (
            <>
              {/* Quadra */}
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">Quadra</label>
                <div className="flex flex-wrap gap-2">
                  <button onClick={() => { setSelectedCourtId('all'); setStep('filter'); setPreview(null); setConfirmed(false); }}
                    className={`px-4 py-2 rounded-xl font-semibold text-sm border-2 transition-colors ${
                      selectedCourtId === 'all' ? 'bg-red-600 text-white border-red-600' : 'bg-white text-gray-700 border-gray-200 hover:border-red-300'
                    }`}>
                    Todas
                  </button>
                  {courts.map(c => (
                    <button key={c.id} onClick={() => { setSelectedCourtId(c.id); setStep('filter'); setPreview(null); setConfirmed(false); }}
                      className={`px-4 py-2 rounded-xl font-semibold text-sm border-2 transition-colors ${
                        selectedCourtId === c.id ? 'bg-red-600 text-white border-red-600' : 'bg-white text-gray-700 border-gray-200 hover:border-red-300'
                      }`}>
                      {c.name}
                    </button>
                  ))}
                </div>
              </div>

              {/* Período */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-2">Data inicial</label>
                  <div className="relative">
                    <CalendarIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                    <input type="date" value={startDate}
                      onChange={e => { setStartDate(e.target.value); setStep('filter'); setPreview(null); }}
                      className="w-full pl-9 pr-3 py-2.5 border-2 border-gray-200 rounded-xl text-sm focus:outline-none focus:border-red-400" />
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-2">Data final</label>
                  <div className="relative">
                    <CalendarIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                    <input type="date" value={endDate} min={startDate}
                      onChange={e => { setEndDate(e.target.value); setStep('filter'); setPreview(null); }}
                      className="w-full pl-9 pr-3 py-2.5 border-2 border-gray-200 rounded-xl text-sm focus:outline-none focus:border-red-400" />
                  </div>
                </div>
              </div>

              {/* Dias */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-sm font-semibold text-gray-700">Dias da semana</label>
                  <div className="flex gap-3 text-xs">
                    <button onClick={() => { setSelectedDays(weekDays.map(d => d.id)); setStep('filter'); setPreview(null); }} className="text-red-600 font-semibold">Todos</button>
                    <button onClick={() => { setSelectedDays([]); setStep('filter'); setPreview(null); }} className="text-gray-400 font-semibold">Nenhum</button>
                  </div>
                </div>
                <div className="grid grid-cols-7 gap-1.5">
                  {weekDays.map(day => (
                    <button key={day.id}
                      onClick={() => {
                        setSelectedDays(prev => prev.includes(day.id) ? prev.filter(d => d !== day.id) : [...prev, day.id]);
                        setStep('filter'); setPreview(null);
                      }}
                      className={`py-2.5 rounded-xl text-xs font-bold transition-all ${
                        selectedDays.includes(day.id) ? 'bg-red-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                      }`}>
                      {day.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Horário */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-2">Das</label>
                  <select value={timeFrom} onChange={e => { setTimeFrom(e.target.value); setStep('filter'); setPreview(null); }}
                    className="w-full px-3 py-2.5 border-2 border-gray-200 rounded-xl text-sm focus:outline-none focus:border-red-400">
                    {quickHours.map(h => <option key={h} value={h}>{h}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-2">Até</label>
                  <select value={timeTo} onChange={e => { setTimeTo(e.target.value); setStep('filter'); setPreview(null); }}
                    className="w-full px-3 py-2.5 border-2 border-gray-200 rounded-xl text-sm focus:outline-none focus:border-red-400">
                    {quickHours.map(h => <option key={h} value={h}>{h}</option>)}
                  </select>
                </div>
              </div>

              {/* Buscar */}
              <button onClick={loadPreview} disabled={loadingPreview || selectedDays.length === 0 || courts.length === 0}
                className="w-full py-3 rounded-xl bg-gray-900 text-white font-semibold hover:bg-gray-800 transition-colors text-sm flex items-center justify-center gap-2 disabled:opacity-50">
                {loadingPreview
                  ? <><Loader2 className="w-4 h-4 animate-spin" /> Buscando horários...</>
                  : <><ChevronRight className="w-4 h-4" /> Ver horários afetados</>}
              </button>

              {error && <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-xl px-3 py-2">{error}</p>}

              {/* ── PREVIEW ── */}
              {step === 'preview' && preview && (
                <div className="space-y-4">
                  <div className="border-t border-gray-100 pt-5">
                    <p className="text-sm font-bold text-gray-900 mb-3">
                      {preview.total} horário{preview.total !== 1 ? 's' : ''} encontrado{preview.total !== 1 ? 's' : ''}
                    </p>

                    {/* Breakdown cards */}
                    <div className="space-y-2.5">

                      {/* Free slots — always deleted */}
                      {preview.freeSlots > 0 && (
                        <div className="flex items-center gap-3 p-3.5 bg-gray-50 border border-gray-200 rounded-xl">
                          <div className="w-8 h-8 bg-gray-200 rounded-lg flex items-center justify-center flex-shrink-0">
                            <Trash2 className="w-4 h-4 text-gray-500" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-semibold text-gray-700">Horários livres / bloqueados</p>
                            <p className="text-xs text-gray-500">Serão removidos automaticamente</p>
                          </div>
                          <span className="text-sm font-bold text-gray-700 bg-gray-200 px-2.5 py-1 rounded-full">
                            {preview.freeSlots}
                          </span>
                        </div>
                      )}

                      {/* Pending bookings */}
                      {preview.withPendingBookings > 0 && (
                        <div className={`flex items-start gap-3 p-3.5 rounded-xl border-2 transition-colors cursor-pointer ${
                          cancelPendingBookings ? 'bg-orange-50 border-orange-300' : 'bg-white border-gray-200 hover:border-orange-200'
                        }`} onClick={() => setCancelPendingBookings(v => !v)}>
                          <input type="checkbox" checked={cancelPendingBookings}
                            onChange={e => setCancelPendingBookings(e.target.checked)}
                            onClick={e => e.stopPropagation()}
                            className="w-4 h-4 mt-0.5 accent-orange-600 flex-shrink-0" />
                          <div className="w-8 h-8 bg-orange-100 rounded-lg flex items-center justify-center flex-shrink-0">
                            <AlertTriangle className="w-4 h-4 text-orange-500" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-semibold text-gray-800">Reservas com pagamento pendente</p>
                            <p className="text-xs text-gray-500 mt-0.5 flex items-center gap-1">
                              <Bell className="w-3 h-3" /> Jogadores serão notificados
                            </p>
                          </div>
                          <span className="text-sm font-bold text-orange-600 bg-orange-100 px-2.5 py-1 rounded-full flex-shrink-0">
                            {preview.withPendingBookings}
                          </span>
                        </div>
                      )}

                      {/* Paid bookings */}
                      {preview.withPaidBookings > 0 && (
                        <div className={`flex items-start gap-3 p-3.5 rounded-xl border-2 transition-colors cursor-pointer ${
                          cancelPaidBookings ? 'bg-red-50 border-red-300' : 'bg-white border-gray-200 hover:border-red-200'
                        }`} onClick={() => setCancelPaidBookings(v => !v)}>
                          <input type="checkbox" checked={cancelPaidBookings}
                            onChange={e => setCancelPaidBookings(e.target.checked)}
                            onClick={e => e.stopPropagation()}
                            className="w-4 h-4 mt-0.5 accent-red-600 flex-shrink-0" />
                          <div className="w-8 h-8 bg-red-100 rounded-lg flex items-center justify-center flex-shrink-0">
                            <CreditCard className="w-4 h-4 text-red-500" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-semibold text-gray-800">Reservas pagas</p>
                            <p className="text-xs text-gray-500 mt-0.5 flex items-center gap-1">
                              <Bell className="w-3 h-3" /> Notificados · Reembolso manual necessário
                            </p>
                          </div>
                          <span className="text-sm font-bold text-red-600 bg-red-100 px-2.5 py-1 rounded-full flex-shrink-0">
                            {preview.withPaidBookings}
                          </span>
                        </div>
                      )}

                      {/* Games */}
                      {preview.withGames > 0 && (
                        <div className={`flex items-start gap-3 p-3.5 rounded-xl border-2 transition-colors cursor-pointer ${
                          cancelGames ? 'bg-blue-50 border-blue-300' : 'bg-white border-gray-200 hover:border-blue-200'
                        }`} onClick={() => setCancelGames(v => !v)}>
                          <input type="checkbox" checked={cancelGames}
                            onChange={e => setCancelGames(e.target.checked)}
                            onClick={e => e.stopPropagation()}
                            className="w-4 h-4 mt-0.5 accent-blue-600 flex-shrink-0" />
                          <div className="w-8 h-8 bg-blue-100 rounded-lg flex items-center justify-center flex-shrink-0">
                            <Users className="w-4 h-4 text-blue-500" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-semibold text-gray-800">Partidas abertas</p>
                            <p className="text-xs text-gray-500 mt-0.5 flex items-center gap-1">
                              <Bell className="w-3 h-3" /> Jogadores notificados · Reembolso Stripe automático
                            </p>
                          </div>
                          <span className="text-sm font-bold text-blue-600 bg-blue-100 px-2.5 py-1 rounded-full flex-shrink-0">
                            {preview.withGames}
                          </span>
                        </div>
                      )}
                    </div>

                    {preview.kept > 0 && (
                      <p className="text-xs text-gray-500 mt-3">
                        {preview.kept} horário{preview.kept !== 1 ? 's ficam' : ' fica'} na agenda: já {preview.kept !== 1 ? 'passaram' : 'passou'} e {preview.kept !== 1 ? 'têm' : 'tem'} histórico, ou {preview.kept !== 1 ? 'fazem' : 'faz'} parte de uma partida que começa antes da faixa escolhida.
                      </p>
                    )}

                    {/* Total to delete */}
                    <div className="mt-4 flex items-center justify-between p-4 bg-red-50 border-2 border-red-200 rounded-xl">
                      <span className="font-bold text-red-800">Serão removidos</span>
                      <span className="text-2xl font-black text-red-600">{deletable}</span>
                    </div>

                    {deletable === 0 && preview.withPendingBookings + preview.withPaidBookings + preview.withGames > 0 && (
                      <p className="text-sm text-gray-500 text-center mt-2">
                        Marque as opções acima para incluir horários com reservas ou partidas.
                      </p>
                    )}

                    {deletable > 0 && (
                      <>
                        {cancelPaidBookings && (
                          <div className="mt-3 flex items-start gap-2 bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-3">
                            <AlertTriangle className="w-4 h-4 text-amber-500 flex-shrink-0 mt-0.5" />
                            <p className="text-xs text-amber-800">
                              <strong>{preview.withPaidBookings} reserva{preview.withPaidBookings > 1 ? 's pagas' : ' paga'}</strong> {preview.withPaidBookings > 1 ? 'precisam' : 'precisa'} de reembolso manual após o cancelamento.
                            </p>
                          </div>
                        )}

                        <label className="flex items-start gap-3 cursor-pointer select-none mt-3 bg-white rounded-xl p-3.5 border-2 border-red-200">
                          <input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)}
                            className="w-4 h-4 mt-0.5 accent-red-600 flex-shrink-0" />
                          <span className="text-sm font-semibold text-red-800">
                            Confirmo a remoção de {deletable} horário{deletable > 1 ? 's' : ''}
                            {(cancelPendingBookings && preview.withPendingBookings > 0) || (cancelPaidBookings && preview.withPaidBookings > 0)
                              ? ` e cancelamento de ${(cancelPendingBookings ? preview.withPendingBookings : 0) + (cancelPaidBookings ? preview.withPaidBookings : 0)} reserva${((cancelPendingBookings ? preview.withPendingBookings : 0) + (cancelPaidBookings ? preview.withPaidBookings : 0)) > 1 ? 's' : ''}`
                              : ''}
                            {cancelGames && preview.withGames > 0
                              ? ` e ${preview.withGames} partida${preview.withGames > 1 ? 's' : ''}`
                              : ''}
                          </span>
                        </label>

                        <div className="flex gap-3 mt-4">
                          <button onClick={onClose}
                            className="flex-1 py-3 rounded-xl border-2 border-gray-200 font-semibold text-gray-700 hover:bg-gray-50 transition-colors text-sm">
                            Cancelar
                          </button>
                          <button onClick={handleExecute} disabled={!confirmed || deletable === 0}
                            className="flex-1 py-3 rounded-xl bg-red-600 text-white font-bold hover:bg-red-700 transition-colors text-sm disabled:opacity-50 flex items-center justify-center gap-2">
                            <XCircle className="w-4 h-4" />
                            Executar
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              )}
            </>
          )}

          {/* ── STEP: EXECUTING ── */}
          {step === 'executing' && (
            <div className="flex flex-col items-center justify-center py-14 gap-4">
              <Loader2 className="w-10 h-10 animate-spin text-red-500" />
              <p className="text-base font-bold text-gray-800">Processando cancelamentos...</p>
              <p className="text-sm text-gray-500 text-center">
                Notificando jogadores e liberando horários.
              </p>
            </div>
          )}

          {/* ── STEP: DONE ── */}
          {step === 'done' && result && (
            <div className="space-y-4">
              <div className="bg-green-50 rounded-2xl p-6 border border-green-100 text-center">
                <div className="w-14 h-14 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-3">
                  <Check className="w-8 h-8 text-green-600" />
                </div>
                <p className="text-lg font-bold text-green-800">{result.errors.length > 0 ? 'Concluído com erros' : 'Concluído!'}</p>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between p-3.5 bg-gray-50 rounded-xl border border-gray-100">
                  <div className="flex items-center gap-2.5">
                    <Trash2 className="w-4 h-4 text-gray-500" />
                    <span className="text-sm font-medium text-gray-700">Horários removidos</span>
                  </div>
                  <span className="font-bold text-gray-900">{result.deletedSlots}</span>
                </div>
                {result.cancelledBookings > 0 && (
                  <div className="flex items-center justify-between p-3.5 bg-orange-50 rounded-xl border border-orange-100">
                    <div className="flex items-center gap-2.5">
                      <XCircle className="w-4 h-4 text-orange-500" />
                      <span className="text-sm font-medium text-orange-800">Reservas canceladas</span>
                    </div>
                    <span className="font-bold text-orange-700">{result.cancelledBookings}</span>
                  </div>
                )}
                {result.cancelledGames > 0 && (
                  <div className="flex items-center justify-between p-3.5 bg-blue-50 rounded-xl border border-blue-100">
                    <div className="flex items-center gap-2.5">
                      <Users className="w-4 h-4 text-blue-500" />
                      <span className="text-sm font-medium text-blue-800">Partidas canceladas</span>
                    </div>
                    <span className="font-bold text-blue-700">{result.cancelledGames}</span>
                  </div>
                )}
                {result.cancelledPaidBookings > 0 && (
                  <div className="flex items-start gap-2.5 p-3.5 bg-amber-50 rounded-xl border border-amber-200">
                    <AlertTriangle className="w-4 h-4 text-amber-500 mt-0.5 flex-shrink-0" />
                    <p className="text-sm text-amber-800">
                      Lembre-se de processar os reembolsos manualmente para as reservas pagas canceladas.
                    </p>
                  </div>
                )}
                {result.errors.length > 0 && (
                  <div className="p-3.5 bg-red-50 rounded-xl border border-red-200">
                    <p className="text-sm font-semibold text-red-800 mb-1">Alguns erros ocorreram:</p>
                    {result.errors.slice(0, 3).map((e, i) => (
                      <p key={i} className="text-xs text-red-600">{e}</p>
                    ))}
                  </div>
                )}
              </div>

              <button onClick={handleClose}
                className="w-full py-3.5 rounded-2xl bg-gray-900 text-white font-bold hover:bg-gray-800 transition-colors">
                Fechar
              </button>
            </div>
          )}

        </div>
      </div>
    </div>
  );
}
