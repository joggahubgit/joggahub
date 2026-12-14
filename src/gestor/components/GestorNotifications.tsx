import { useState, useEffect, useRef } from 'react';
import { Bell, X, Calendar, DollarSign, XCircle, Users, Loader2, GraduationCap, Crown } from 'lucide-react';
import { supabase } from '@/lib/supabase-gestor';
import { GestorBookingDetail } from './GestorBookingDetail';
import { CLASSES_ENABLED, MEMBERSHIPS_ENABLED } from '@/app/lib/features';

type NotifType = 'new_booking' | 'payment_confirmed' | 'booking_cancelled' | 'player_joined' | 'class_enrolled' | 'class_left' | 'member_joined' | 'member_left';

interface NotifItem {
  id: string;
  type: NotifType;
  title: string;
  message: string;
  timestamp: string;
  bookingId?: string;
  classId?: string;
}

const STORAGE_KEY = 'gestor_notif_last_seen';

function timeAgo(iso: string) {
  const diff = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (diff < 60) return 'agora';
  if (diff < 3600) return `${Math.floor(diff / 60)} min atrás`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h atrás`;
  return `${Math.floor(diff / 86400)}d atrás`;
}

function slotLabel(isoStart: string) {
  const d = new Date(isoStart);
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) +
    ' às ' + d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

function iconFor(type: NotifType) {
  switch (type) {
    case 'new_booking':       return { Icon: Calendar,   color: 'bg-purple-100 text-purple-600' };
    case 'payment_confirmed': return { Icon: DollarSign, color: 'bg-green-100 text-green-600' };
    case 'booking_cancelled': return { Icon: XCircle,    color: 'bg-red-100 text-red-500' };
    case 'player_joined':     return { Icon: Users,      color: 'bg-blue-100 text-blue-600' };
    case 'class_enrolled':    return { Icon: GraduationCap, color: 'bg-amber-100 text-amber-600' };
    case 'class_left':        return { Icon: XCircle,    color: 'bg-red-100 text-red-500' };
    case 'member_joined':     return { Icon: Crown,      color: 'bg-purple-100 text-purple-600' };
    case 'member_left':       return { Icon: XCircle,    color: 'bg-red-100 text-red-500' };
  }
}

interface Props { venueId: string; onOpenClass?: (classId: string) => void; onOpenPlans?: () => void; }

/** Inscrições e desistências nos cursos do clube (últimos 14 dias). */
async function loadClassItems(venueId: string, since: Date): Promise<NotifItem[]> {
  if (!CLASSES_ENABLED) return [];
  const { data } = await supabase
    .from('class_enrollments')
    .select('id, class_id, player_id, status, created_at, cancelled_at, classes!inner(title, status, venue_id, kind)')
    .eq('classes.venue_id', venueId)
    .gte('created_at', since.toISOString())
    .order('created_at', { ascending: false })
    .limit(50);
  const rows = (data ?? []) as any[];
  if (!rows.length) return [];
  const { data: profiles } = await supabase.from('profiles').select('id, name').in('id', [...new Set(rows.map(r => r.player_id))]);
  const names: Record<string, string> = {};
  (profiles ?? []).forEach(p => { names[p.id] = p.name ?? 'Aluno'; });
  const out: NotifItem[] = [];
  for (const r of rows) {
    const who = names[r.player_id] ?? 'Aluno';
    const du = r.classes.kind === 'day_use';
    out.push({ id: `class-in-${r.id}`, type: 'class_enrolled', title: du ? 'Novo jogador no day use' : 'Novo aluno no curso', message: `${who} · ${r.classes.title}`, timestamp: r.created_at, classId: r.class_id });
    // Desistência do aluno (cancelamento do curso pelo clube não gera aviso aqui)
    if (r.status === 'cancelled' && r.cancelled_at && r.classes.status === 'active') {
      out.push({ id: `class-out-${r.id}`, type: 'class_left', title: du ? 'Jogador saiu do day use' : 'Aluno desistiu do curso', message: `${who} · ${r.classes.title}`, timestamp: r.cancelled_at, classId: r.class_id });
    }
  }
  return out;
}

/** Assinaturas novas e encerradas dos planos do clube (últimos 14 dias). */
async function loadMembershipItems(venueId: string, since: Date): Promise<NotifItem[]> {
  if (!MEMBERSHIPS_ENABLED) return [];
  const from = since.toISOString();
  const { data } = await supabase.from('memberships').select('id, player_id, terms, status, created_at, canceled_at')
    .eq('venue_id', venueId).neq('status', 'pending').or(`created_at.gte.${from},canceled_at.gte.${from}`)
    .order('created_at', { ascending: false }).limit(50);
  const rows = (data ?? []) as any[];
  if (!rows.length) return [];
  const { data: profiles } = await supabase.from('profiles').select('id, name').in('id', [...new Set(rows.map(r => r.player_id))]);
  const names = Object.fromEntries((profiles ?? []).map(p => [p.id, p.name]));
  const out: NotifItem[] = [];
  for (const r of rows) {
    const message = `${names[r.player_id] ?? 'Aluno'} · ${r.terms?.name ?? 'Plano'}`;
    if (r.created_at >= from) out.push({ id: `member-in-${r.id}`, type: 'member_joined', title: 'Novo membro do clube', message, timestamp: r.created_at });
    if (r.canceled_at) out.push({ id: `member-out-${r.id}`, type: 'member_left', title: 'Plano encerrado', message, timestamp: r.canceled_at });
  }
  return out;
}

export function GestorNotifications({ venueId, onOpenClass, onOpenPlans }: Props) {
  const [open, setOpen]       = useState(false);
  const [items, setItems]     = useState<NotifItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedBookingId, setSelectedBookingId] = useState<string | null>(null);
  const [lastSeen, setLastSeen] = useState<Date>(() => {
    const stored = localStorage.getItem(STORAGE_KEY);
    return stored ? new Date(stored) : new Date(0);
  });
  const panelRef = useRef<HTMLDivElement>(null);
  const loadRef = useRef<(silent?: boolean) => Promise<void>>(load);
  loadRef.current = load;

  // Initial load + realtime
  useEffect(() => {
    if (!venueId) return;
    loadRef.current();

    let channel: ReturnType<typeof supabase.channel> | null = null;
    const poll = setInterval(() => loadRef.current(true), 15_000);

    // Ensure JWT is on the realtime connection before subscribing so RLS has auth.uid()
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session?.access_token) supabase.realtime.setAuth(session.access_token);
      channel = supabase
        .channel(`gestor-notif-${venueId}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'bookings' },     () => loadRef.current(true))
        .on('postgres_changes', { event: '*', schema: 'public', table: 'slots' },        () => loadRef.current(true))
        .on('postgres_changes', { event: '*', schema: 'public', table: 'games' },        () => loadRef.current(true))
        .on('postgres_changes', { event: '*', schema: 'public', table: 'game_players' }, () => loadRef.current(true))
        .subscribe();
    });

    return () => { if (channel) supabase.removeChannel(channel); clearInterval(poll); };
  }, [venueId]);

  // Close panel on outside click
  useEffect(() => {
    if (!open) return;
    function onDown(e: MouseEvent) {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  async function load(silent = false) {
    if (!silent) setLoading(true);
    try {
      const since = new Date();
      since.setDate(since.getDate() - 14);

      // Courts
      const { data: courts } = await supabase.from('courts').select('id, name').eq('venue_id', venueId);
      if (!courts?.length) { setItems([]); return; }
      const courtMap: Record<string, string> = {};
      courts.forEach(c => { courtMap[c.id] = c.name; });

      const [classItems, memberItems] = await Promise.all([loadClassItems(venueId, since), loadMembershipItems(venueId, since)]);

      // Latest bookings of slots from the last 14 days on. Filtered by court in the
      // database: a list of slot ids would be refused (a club has over a thousand).
      const { data: bookingRows, error: bookingErr } = await supabase
        .from('bookings')
        .select('id, slot_id, created_by, total_price, payment_status, status, created_at, slots!inner(court_id, start_time)')
        .in('slots.court_id', courts.map(c => c.id))
        .gte('slots.start_time', since.toISOString())
        .order('created_at', { ascending: false })
        .limit(60);
      if (bookingErr) throw bookingErr;
      // many-to-one embed: PostgREST returns an object, the generated type says array
      const bookings = (bookingRows ?? []).map(b => ({ ...b, slot: b.slots as unknown as { court_id: string; start_time: string } }));

      // Profiles
      const uids = [...new Set(bookings.map(b => b.created_by))];
      const profileMap: Record<string, string> = {};
      if (uids.length) {
        const { data: profiles } = await supabase.from('profiles').select('id, name').in('id', uids);
        (profiles ?? []).forEach(p => { profileMap[p.id] = p.name ?? '—'; });
      }

      // Open-game player joins for venue courts (last 14 days)
      const { data: games } = await supabase
        .from('games')
        .select('id, court_id, scheduled_at')
        .in('court_id', courts.map(c => c.id))
        .eq('is_open', true)
        .gte('scheduled_at', since.toISOString());

      const gpItems: NotifItem[] = [];
      if (games?.length) {
        const gameMap: Record<string, { court_id: string; scheduled_at: string }> = {};
        games.forEach(g => { gameMap[g.id] = g; });
        const { data: gp } = await supabase
          .from('game_players')
          .select('game_id, player_name, joined_at')
          .in('game_id', games.map(g => g.id))
          .gte('joined_at', since.toISOString())
          .order('joined_at', { ascending: false })
          .limit(50);
        (gp ?? []).forEach(p => {
          const g = gameMap[p.game_id];
          if (!g) return;
          gpItems.push({
            id: `gp-${p.game_id}-${p.player_name}`,
            type: 'player_joined',
            title: 'Jogador entrou em partida aberta',
            message: `${p.player_name} · ${courtMap[g.court_id] ?? '—'} · ${slotLabel(g.scheduled_at)}`,
            timestamp: p.joined_at,
          });
        });
      }

      // Build booking items
      const bookingItems: NotifItem[] = bookings.map(b => {
        const slot = b.slot;
        const court = slot ? (courtMap[slot.court_id] ?? '—') : '—';
        const player = profileMap[b.created_by] ?? 'Jogador';
        const when = slot ? slotLabel(slot.start_time) : '—';

        if (b.status === 'cancelled') {
          return {
            id: `cancelled-${b.id}`,
            type: 'booking_cancelled' as const,
            title: 'Reserva cancelada',
            message: `${player} · ${court} · ${when}`,
            timestamp: b.created_at,
            bookingId: b.id,
          };
        }
        if (b.payment_status === 'paid') {
          return {
            id: `paid-${b.id}`,
            type: 'payment_confirmed' as const,
            title: 'Pagamento confirmado',
            message: `${player} · ${court} · R$ ${(b.total_price ?? 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
            timestamp: b.created_at,
            bookingId: b.id,
          };
        }
        return {
          id: `new-${b.id}`,
          type: 'new_booking' as const,
          title: 'Nova reserva',
          message: `${player} · ${court} · ${when}`,
          timestamp: b.created_at,
          bookingId: b.id,
        };
      });

      const all = [...bookingItems, ...gpItems, ...classItems, ...memberItems]
        .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
        .slice(0, 50);
      setItems(all);
    } finally {
      if (!silent) setLoading(false);
    }
  }

  function handleOpen() {
    setOpen(v => {
      if (!v) {
        const now = new Date().toISOString();
        localStorage.setItem(STORAGE_KEY, now);
        setLastSeen(new Date(now));
      }
      return !v;
    });
  }

  const unreadCount = items.filter(n => new Date(n.timestamp) > lastSeen).length;

  return (
    <div className="relative" ref={panelRef}>
      {/* Bell button */}
      <button
        onClick={handleOpen}
        className="relative p-2 hover:bg-gray-100 rounded-xl transition-colors"
        aria-label="Notificações"
      >
        <Bell className="w-5 h-5 text-gray-600" />
        {unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 w-4 h-4 bg-red-500 text-white text-[10px] font-bold rounded-full flex items-center justify-center leading-none">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {/* Panel */}
      {open && (
        <div className="absolute right-0 top-11 w-80 sm:w-96 bg-white rounded-2xl shadow-2xl border border-gray-100 z-50 overflow-hidden">
          {/* Header */}
          <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
            <div>
              <h3 className="font-bold text-gray-900">Notificações</h3>
              {unreadCount > 0 && (
                <p className="text-xs text-gray-500">{unreadCount} nova{unreadCount !== 1 ? 's' : ''}</p>
              )}
            </div>
            <button onClick={() => setOpen(false)} className="p-1.5 hover:bg-gray-100 rounded-lg transition-colors">
              <X className="w-4 h-4 text-gray-500" />
            </button>
          </div>

          {/* List */}
          <div className="max-h-[420px] overflow-y-auto divide-y divide-gray-50">
            {loading && (
              <div className="flex justify-center py-10">
                <Loader2 className="w-5 h-5 animate-spin text-gray-400" />
              </div>
            )}

            {!loading && items.length === 0 && (
              <div className="flex flex-col items-center py-12 text-gray-400 gap-2">
                <Bell className="w-10 h-10 text-gray-200" />
                <p className="text-sm font-medium">Nenhuma atividade recente</p>
                <p className="text-xs text-center px-6">Novas reservas e pagamentos aparecerão aqui.</p>
              </div>
            )}

            {!loading && items.map(item => {
              const isNew = new Date(item.timestamp) > lastSeen;
              const { Icon, color } = iconFor(item.type);
              const isMember = item.type === 'member_joined' || item.type === 'member_left';
              const clickable = !!item.bookingId || (!!item.classId && !!onOpenClass) || (isMember && !!onOpenPlans);
              return (
                <div
                  key={item.id}
                  onClick={() => {
                    if (item.bookingId) {
                      setOpen(false);
                      setSelectedBookingId(item.bookingId);
                    } else if (item.classId && onOpenClass) {
                      setOpen(false);
                      onOpenClass(item.classId);
                    } else if (isMember && onOpenPlans) {
                      setOpen(false);
                      onOpenPlans();
                    }
                  }}
                  className={`flex gap-3 px-5 py-4 transition-colors ${isNew ? 'bg-purple-50/60' : 'hover:bg-gray-50'} ${clickable ? 'cursor-pointer hover:bg-purple-50' : ''}`}
                >
                  <div className={`w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 ${color}`}>
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <p className={`text-sm font-semibold leading-tight ${isNew ? 'text-gray-900' : 'text-gray-700'}`}>
                        {item.title}
                      </p>
                      {isNew && <span className="w-2 h-2 bg-purple-500 rounded-full flex-shrink-0 mt-1" />}
                    </div>
                    <p className="text-xs text-gray-500 mt-0.5 truncate">{item.message}</p>
                    <p className="text-xs text-gray-400 mt-1">{timeAgo(item.timestamp)}</p>
                  </div>
                </div>
              );
            })}
          </div>

          {items.length > 0 && (
            <div className="px-5 py-3 border-t border-gray-100 text-center">
              <p className="text-xs text-gray-400">Últimos 14 dias · {items.length} evento{items.length !== 1 ? 's' : ''}</p>
            </div>
          )}
        </div>
      )}

      {selectedBookingId && (
        <GestorBookingDetail
          bookingId={selectedBookingId}
          onClose={() => setSelectedBookingId(null)}
          onChanged={() => { load(); setSelectedBookingId(null); }}
        />
      )}
    </div>
  );
}
