import { useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  ArrowLeft, MapPin, Clock, CreditCard, Shield,
  Loader2, ChevronRight, CalendarDays, Users, Lock, Trophy,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { calcFees } from '@/app/lib/checkout';
import { GAME_TYPE_HINT, gameTypeLabel, getMinPlayersForSport, getMaxPlayersForSport, type GameType } from '@/app/lib/gameConfig';
import ScheduledHoldNotice from './payments/ScheduledHoldNotice';
import { SportStrip } from './SportTag';
import { scheduledHold } from '../lib/classSchedule';
import { wallMs, wallNowMs } from '../lib/wallClock';
import { formatBRL } from '@/app/lib/classSchedule';

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('pt-BR', {
    weekday: 'long', day: 'numeric', month: 'long',
  });
}

export default function PrivateGameReview() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();

  const {
    slotId, price, time, endTime, courtId, courtName, venueName, date,
    maxPlayers, payMode, courtSport,
    startTime, endTimeISO, duration, isDynamic, gameType,
  } = (location.state as any) ?? {};

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  if (!user) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center px-6">
        <div className="text-center space-y-4">
          <p className="text-gray-600">Nenhum horário selecionado.</p>
          <button onClick={() => navigate(-1)} className="bg-violet-600 text-white px-6 py-3 rounded-xl font-semibold">
            Voltar
          </button>
        </div>
      </div>
    );
  }

  const courtPrice = Number(price) || 0;
  const minSplitPlayers = getMinPlayersForSport(courtSport ?? '');
  const maxSplitPlayers = getMaxPlayersForSport(courtSport ?? '');
  const players = Number(maxPlayers) || maxSplitPlayers;

  // Split: organizer authorizes full court price as hold; display shows minimum share
  const myShare = payMode === 'split' ? courtPrice / minSplitPlayers : courtPrice;
  const { base, fee, total } = calcFees(myShare);
  // For split: the hold = full court price + service fee
  const { total: holdTotal } = payMode === 'split' ? calcFees(courtPrice) : { total };
  const formattedDate = date ? formatDate(date) : '';
  const origin = window.location.origin;

  // Cutoff for split = 2h before (capture), for full = 24h before (capture + cancel lock)
  const cutoffHours = payMode === 'full' ? 24 : 2;
  const deadlineLabel = (() => {
    if (!date || !time) return '';
    // Prazo já passou (reserva em cima da hora): a cobrança é feita logo após reservar
    if (wallMs(`${date}T${time}:00`) - cutoffHours * 3600_000 <= wallNowMs()) {
      return `logo após a reserva (faltam menos de ${cutoffHours}h)`;
    }
    const start = new Date(date + 'T' + time + ':00');
    start.setHours(start.getHours() - cutoffHours);
    const dayMonth = start.toLocaleDateString('pt-BR', { day: 'numeric', month: 'long' });
    const hhmm = `${String(start.getHours()).padStart(2, '0')}:${String(start.getMinutes()).padStart(2, '0')}`;
    return `${dayMonth} às ${hhmm}`;
  })();

  async function handleCheckout() {
    setLoading(true);
    setError('');
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        setError('Sessão expirada. Faça login novamente.');
        setLoading(false);
        return;
      }

      const successParams = new URLSearchParams({
        mode: 'private_game',
        slotId: slotId ?? '',
        courtId: courtId ?? '',
        userId: user!.id,
        courtName: courtName ?? '',
        venueName: venueName ?? '',
        date: date ?? '',
        time: time ?? '',
        endTime: endTime ?? '',
        maxPlayers: String(players),
        payMode: payMode ?? 'full',
        courtPrice: String(courtPrice),
        courtSport: courtSport ?? '',
        price: String(total),
        // Dynamic slot params (no pre-created slotId)
        ...(isDynamic && startTime ? { startTime, endTimeISO: endTimeISO ?? '', isDynamic: 'true' } : {}),
        // For split: after checkout we partially capture only the organizer's share
        ...(payMode === 'split' && { organizerShare: String(total) }),
      });

      // Stripe replaces {CHECKOUT_SESSION_ID} in the success URL at redirect time
      const successUrl = `${origin}/payment-success?${successParams}&session_id={CHECKOUT_SESSION_ID}`;
      const cancelUrl = `${origin}/court-details/${courtId}`;

      const timeToMins = (hhmm: string) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };
      const durationMins = endTime ? timeToMins(endTime) - timeToMins(time) : 90;

      const { data, error: fnErr } = await supabase.functions.invoke('create-slot-checkout-session', {
        body: {
          slotId,
          courtId,
          userId: user!.id,
          courtName,
          venueName,
          date: formattedDate,
          time,
          endTime,
          durationMins,
          maxPlayers: players,
          // Court without pre-created slots: the server creates the slot after payment
          ...(!slotId && isDynamic && startTime ? { startTime } : {}),
          // For split: authorize full court price (hold); for full: charge organizer's amount directly
          price: payMode === 'split' ? holdTotal : total,
          payMode: payMode ?? 'full',
          gameType,
          courtSport,
          successUrl,
          cancelUrl,
        },
      });

      if (fnErr) {
        let detail = fnErr.message ?? 'Erro desconhecido';
        try {
          const body = await (fnErr as any).context?.json();
          if (body?.error) detail = body.error;
          else if (body?.message) detail = body.message;
        } catch {
          try {
            const text = await (fnErr as any).context?.text?.();
            if (text) detail = text;
          } catch { /* ignore */ }
        }
        console.error('[checkout] fnErr:', fnErr, 'detail:', detail);
        throw new Error(detail);
      }
      if (!data?.url) throw new Error('URL de pagamento não encontrada');

      window.location.href = data.url;
    } catch (e: any) {
      setError(e.message ?? 'Erro ao iniciar pagamento. Tente novamente.');
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-gray-50 pb-8">

      {/* Header */}
      <div className="bg-violet-600 text-white px-6 pt-12 pb-6">
        <button onClick={() => navigate(-1)} className="mb-4 flex items-center gap-2 opacity-80 hover:opacity-100">
          <ArrowLeft className="w-5 h-5" />
          <span className="text-sm font-medium">Voltar</span>
        </button>
        <div className="flex items-center gap-2 mb-1">
          <Lock className="w-4 h-4 opacity-80" />
          <p className="text-xs font-bold uppercase tracking-widest opacity-70">Revisão · Partida Privada</p>
        </div>
        <h1 className="text-2xl font-bold">{courtName}</h1>
        {venueName && (
          <p className="text-sm opacity-75 flex items-center gap-1 mt-1">
            <MapPin className="w-3.5 h-3.5" />{venueName}
          </p>
        )}
      </div>

      <div className="px-5 py-6 space-y-4 max-w-md mx-auto">

        {/* Game details card */}
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
          {courtSport && <SportStrip sport={courtSport} large />}
          <div className="px-5 py-4 border-b border-gray-100">
            <p className="text-xs font-bold text-gray-400 uppercase tracking-wide mb-3">Detalhes da partida</p>
            <div className="space-y-3">
              {formattedDate && (
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 bg-violet-100 rounded-lg flex items-center justify-center flex-shrink-0">
                    <CalendarDays className="w-4 h-4 text-violet-600" />
                  </div>
                  <span className="text-sm font-semibold text-gray-800 inline-block first-letter:uppercase">{formattedDate}</span>
                </div>
              )}
              {time && (
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 bg-violet-100 rounded-lg flex items-center justify-center flex-shrink-0">
                    <Clock className="w-4 h-4 text-violet-600" />
                  </div>
                  <span className="text-sm font-semibold text-gray-800">
                    {time}{endTime ? ` – ${endTime}` : ''}
                  </span>
                </div>
              )}
              {gameType && (
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 bg-violet-100 rounded-lg flex items-center justify-center flex-shrink-0">
                    <Trophy className="w-4 h-4 text-violet-600" />
                  </div>
                  <div>
                    <span className="text-sm font-semibold text-gray-800">{gameTypeLabel(gameType)}</span>
                    <p className="text-xs text-gray-400 mt-0.5">{GAME_TYPE_HINT[gameType as GameType]}</p>
                  </div>
                </div>
              )}
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 bg-violet-100 rounded-lg flex items-center justify-center flex-shrink-0">
                  <Users className="w-4 h-4 text-violet-600" />
                </div>
                <div>
                  <span className="text-sm font-semibold text-gray-800">
                    {payMode === 'split'
                      ? (minSplitPlayers === maxSplitPlayers
                        ? `${minSplitPlayers} jogadores`
                        : `Mínimo ${minSplitPlayers} · Máximo ${maxSplitPlayers} jogadores`)
                      : `${players} jogadores`}
                  </span>
                  <p className="text-xs text-gray-400 mt-0.5">
                    {payMode === 'split' ? 'Mais jogadores = menos por pessoa' : 'Você paga o valor completo'}
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Price breakdown */}
          <div className="px-5 py-4 space-y-2">
            <p className="text-xs font-bold text-gray-400 uppercase tracking-wide mb-3">Resumo de valores</p>
            {payMode === 'split' ? (
              <>
                <div className="flex justify-between text-sm">
                  <span className="text-gray-600">Valor da quadra</span>
                  <span className="font-semibold text-gray-900">{formatBRL(courtPrice)}</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-gray-600">Sua parte mínima (÷ {minSplitPlayers})</span>
                  <span className="font-semibold text-gray-900">{formatBRL(base)}</span>
                </div>
              </>
            ) : (
              <div className="flex justify-between text-sm">
                <span className="text-gray-600">Valor da quadra</span>
                <span className="font-semibold text-gray-900">{formatBRL(base)}</span>
              </div>
            )}
            <div className="flex justify-between text-sm">
              <span className="text-gray-600">Taxa de serviço (8% + R$ 2,50)</span>
              <span className="font-semibold text-gray-900">{formatBRL(fee)}</span>
            </div>
            <div className="flex justify-between pt-3 mt-1 border-t border-gray-100">
              <div>
                <span className="font-bold text-gray-900">Bloqueio no cartão</span>
                {payMode === 'full' && (
                  <p className="text-xs text-gray-400 mt-0.5">Cobrado 24h antes da partida</p>
                )}
              </div>
              <div className="text-right">
                <span className="text-xl font-black text-violet-600">{formatBRL((payMode === 'split' ? total : holdTotal))}</span>
                {payMode === 'split' && (
                  <p className="text-xs text-gray-400 mt-0.5">{formatBRL(holdTotal)} retidos como garantia</p>
                )}
              </div>
            </div>
          </div>
        </div>


        {/* Hold info */}
        {payMode === 'full' && (
          <div className="bg-blue-50 rounded-2xl p-3.5 border border-blue-100 space-y-1.5">
            <p className="text-xs text-blue-900 leading-relaxed">
              Retemos <strong>{formatBRL(holdTotal)}</strong> no seu cartão como garantia. A cobrança acontece apenas 24h antes da partida.
            </p>
            {deadlineLabel && (
              <p className="text-xs text-blue-700 leading-relaxed">
                Cobrança e bloqueio de cancelamento: <strong>{deadlineLabel}</strong>.
              </p>
            )}
          </div>
        )}
        {payMode === 'split' && (
          <div className="bg-blue-50 rounded-2xl p-3.5 border border-blue-100 space-y-1.5">
            <p className="text-xs text-blue-900 leading-relaxed">
              Retemos <strong>{formatBRL(holdTotal)}</strong> no seu cartão como garantia. Outros jogadores entram via link e cada um autoriza sua parte mínima.
            </p>
            {deadlineLabel && (
              <p className="text-xs text-blue-700 leading-relaxed">
                2h antes do jogo (<strong>{deadlineLabel}</strong>) o valor é ajustado pelo número real de jogadores e cobrado de cada um.
              </p>
            )}
          </div>
        )}

        <ScheduledHoldNotice startIso={`${date}T${time}`} amount={holdTotal}
          chargeText={payMode === 'full' ? 'cobrado 24h antes da partida' : 'o valor final é cobrado 2h antes da partida'} />

        {/* Security badge */}
        <div className="bg-violet-50 rounded-2xl p-4 border border-violet-100">
          <div className="flex items-start gap-3">
            <Shield className="w-5 h-5 text-violet-600 flex-shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-violet-800">Pagamento 100% seguro</p>
              <p className="text-xs text-violet-600 mt-0.5">
                Processado pelo Stripe. Seus dados são criptografados e protegidos.
              </p>
            </div>
          </div>
        </div>

        {/* Payment methods */}
        <div className="flex items-center justify-center gap-2 text-gray-400">
          <CreditCard className="w-4 h-4" />
          <span className="text-xs font-medium">Cartão de crédito ou débito</span>
        </div>

        {error && (
          <div className="p-4 bg-red-50 border border-red-200 text-red-700 text-sm rounded-xl">
            {error}
          </div>
        )}

        {/* CTA */}
        <button
          onClick={handleCheckout}
          disabled={loading}
          className="w-full bg-violet-600 text-white py-4 rounded-2xl font-bold text-lg hover:bg-violet-700 transition-colors shadow-lg disabled:opacity-60 flex items-center justify-center gap-2"
        >
          {loading
            ? <><Loader2 className="w-5 h-5 animate-spin" /> Aguarde...</>
            : <><CreditCard className="w-5 h-5" /> Garantir reserva · {formatBRL(holdTotal)} <ChevronRight className="w-5 h-5" /></>}
        </button>

        <p className="text-center text-xs text-gray-400">
          Você será redirecionado para a página segura do Stripe
        </p>
        <p className="text-center text-xs text-gray-400 -mt-1">
          {scheduledHold(`${date}T${time}`).scheduled
            ? <>Cartão salvo agora · {formatBRL(holdTotal)} reservados em {scheduledHold(`${date}T${time}`).holdOn}</>
            : <>{formatBRL(holdTotal)} retidos agora · cobrança real {payMode === 'full' ? '24h antes' : '2h antes'}</>}
        </p>

      </div>
    </div>
  );
}
