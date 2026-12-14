// Volta do Stripe após pagar um curso. O servidor (finalize-checkout ou o
// webhook, o que chegar primeiro) cria a inscrição; aqui só esperamos e mostramos.
import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { CheckCircle, Loader2, XCircle } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import BottomNav from '../BottomNav';
import { SportStrip } from '../SportTag';
import { sportLabel } from '../../lib/gameConfig';
import { classEnrolledEmail, sendEmail } from '../../lib/emailTemplates';
import { CLASS_CAPTURE_HOURS, CLASS_LEAVE_HOURS, formatSessionDate, wallDateTimeLabel } from '../../lib/classSchedule';

/** Email de confirmação para o próprio aluno (só na primeira vez que a inscrição é criada). */
async function sendClassEmail(classId: string, sessionId: string, scheduledHoldAt?: string) {
  try {
    const key = `class_email_${sessionId}`;
    if (localStorage.getItem(key)) return;
    const { data: { user } } = await supabase.auth.getUser();
    if (!user?.email) return;
    const [{ data: c }, { data: s }, { data: e }] = await Promise.all([
      supabase.from('classes').select('kind, sport_type, title, coach_name, venues(name), courts(name)').eq('id', classId).maybeSingle(),
      supabase.from('class_sessions').select('starts_at, ends_at').eq('class_id', classId).order('starts_at'),
      supabase.from('class_enrollments').select('amount_paid, service_fee, payment_held').eq('stripe_session_id', sessionId).maybeSingle(),
    ]);
    if (!c) return;
    const first = s?.[0]?.starts_at;
    const cls = c as any;
    const isDayUse = cls.kind === 'day_use';
    await sendEmail(user.email, isDayUse ? 'Você está no day use! 🏐' : 'Inscrição confirmada no JoggaHub 🎓', classEnrolledEmail({
      dayUse: isDayUse,
      held: !!e?.payment_held,
      holdOn: scheduledHoldAt ? wallDateTimeLabel(scheduledHoldAt) : undefined,
      chargeAt: first ? wallDateTimeLabel(first, CLASS_CAPTURE_HOURS) : undefined,
      leaveUntil: first ? wallDateTimeLabel(first, CLASS_LEAVE_HOURS) : undefined,
      sport: sportLabel(cls.sport_type),
      title: cls.title,
      coach: cls.coach_name,
      venueName: cls.venues?.name ?? '',
      courtName: cls.courts?.name ?? '',
      sessions: (s ?? []).map(x => `${formatSessionDate(x.starts_at.substring(0, 10))} · ${x.starts_at.substring(11, 16)}–${x.ends_at.substring(11, 16)}`),
      total: (Number(e?.amount_paid ?? 0) + Number(e?.service_fee ?? 0)).toFixed(2).replace('.', ','),
    }));
    localStorage.setItem(key, '1');
  } catch (err) {
    console.error('[class email]', err);
  }
}

type State = { kind: 'waiting' }
  | { kind: 'done'; classId: string; dayUse: boolean; sport: string; title: string; held: boolean; due: boolean; chargeAt?: string; leaveUntil?: string; holdOn?: string }
  | { kind: 'failed'; error: string };

export default function ClassPaymentSuccess() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const sessionId = params.get('session_id');
  // Aulas que o plano deixou de cobrir: a inscrição já existia
  const due = params.get('fora_do_plano') === '1';
  const [state, setState] = useState<State>({ kind: 'waiting' });
  const tries = useRef(0);

  useEffect(() => {
    if (!sessionId) { setState({ kind: 'failed', error: 'Pagamento não encontrado.' }); return; }
    let stop = false;
    async function poll() {
      if (stop) return;
      tries.current += 1;
      const { data } = await supabase.functions.invoke('finalize-checkout', { body: { sessionId } });
      if (stop) return;
      if (data?.status === 'done' && data.classId) {
        const [{ data: k }, { data: f }, { data: en }] = await Promise.all([
          supabase.from('classes').select('kind, sport_type, title').eq('id', data.classId).maybeSingle(),
          supabase.from('class_sessions').select('starts_at').eq('class_id', data.classId).order('starts_at').limit(1).maybeSingle(),
          supabase.from('class_enrollments').select('payment_held').eq('stripe_session_id', sessionId).maybeSingle(),
        ]);
        const first = f?.starts_at as string | undefined;
        setState({
          kind: 'done', classId: data.classId, dayUse: k?.kind === 'day_use', sport: k?.sport_type ?? '', title: k?.title ?? '', held: !!en?.payment_held, due,
          holdOn: data.scheduled?.holdAt ? wallDateTimeLabel(data.scheduled.holdAt) : undefined,
          chargeAt: first ? wallDateTimeLabel(first, CLASS_CAPTURE_HOURS) : undefined,
          leaveUntil: first ? wallDateTimeLabel(first, CLASS_LEAVE_HOURS) : undefined,
        });
        // Sempre na primeira confirmação nesta tela (o webhook pode ter criado a inscrição antes)
        if (!due) sendClassEmail(data.classId, sessionId!, data.scheduled?.holdAt);
        return;
      }
      if (data?.status === 'failed') { setState({ kind: 'failed', error: data.error ?? 'Não foi possível concluir a inscrição.' }); return; }
      if (tries.current >= 20) {
        setState({ kind: 'failed', error: 'Seu pagamento está sendo processado. Confira o curso em alguns minutos.' });
        return;
      }
      setTimeout(poll, 1500);
    }
    poll();
    return () => { stop = true; };
  }, [sessionId]);

  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center p-6">
      <div className="bg-white rounded-3xl border border-gray-200 p-8 max-w-sm w-full text-center">
        {state.kind === 'waiting' && (
          <>
            <Loader2 className="w-12 h-12 text-violet-600 animate-spin mx-auto mb-4" />
            <p className="font-bold text-gray-900 text-lg">Confirmando sua inscrição…</p>
            <p className="text-sm text-gray-500 mt-1">Só um instante.</p>
          </>
        )}
        {state.kind === 'done' && (
          <>
            <div className="w-16 h-16 rounded-full bg-green-100 flex items-center justify-center mx-auto mb-4"><CheckCircle className="w-9 h-9 text-green-600" /></div>
            <p className="font-bold text-gray-900 text-xl">{state.due ? 'Pagamento confirmado!' : 'Inscrição confirmada!'}</p>
            <p className="text-sm text-gray-500 mt-1">{state.due ? 'Sua vaga continua garantida.' : state.dayUse ? 'Você está dentro do day use. Bom jogo!' : 'Sua vaga está garantida em todas as aulas.'}</p>
            {state.sport && (
              <div className="mt-4 bg-gray-50 rounded-2xl border border-gray-100 text-left overflow-hidden">
                <SportStrip sport={state.sport} large />
                <p className="px-5 py-3 font-semibold text-gray-900">{state.title}</p>
              </div>
            )}
            <div className="mt-4 bg-gray-50 rounded-2xl p-4 text-left text-sm text-gray-600 space-y-1">
              {state.holdOn
                ? <p><b className="text-gray-900">Nada foi cobrado agora.</b> Seu cartão ficou salvo: em <b className="text-gray-900">{state.holdOn}</b> reservamos o valor, que é cobrado em <b className="text-gray-900">{state.chargeAt}</b>. Se o banco recusar, avisamos e você tem 24h para pagar.</p>
                : state.held
                ? <p>O valor está <b className="text-gray-900">reservado no seu cartão</b> e só será cobrado em <b className="text-gray-900">{state.chargeAt}</b>.</p>
                : <p>O pagamento foi <b className="text-gray-900">cobrado no seu cartão</b>.</p>}
              {!state.due && state.leaveUntil && <p>Desistência sem custo até <b className="text-gray-900">{state.leaveUntil}</b>, pelo app.</p>}
              {!state.due && <p className="text-xs text-gray-400 pt-1">Enviamos os detalhes para o seu email.</p>}
            </div>
            <button onClick={() => navigate(state.dayUse ? `/day-use/${state.classId}` : `/aulas/${state.classId}`, { replace: true })}
              className="mt-6 w-full bg-violet-600 text-white py-3 rounded-xl font-bold">{state.dayUse ? 'Ver o day use' : 'Ver o curso'}</button>
          </>
        )}
        {state.kind === 'failed' && (
          <>
            <XCircle className="w-12 h-12 text-red-500 mx-auto mb-4" />
            <p className="font-bold text-gray-900 text-lg">{due ? 'Pagamento não concluído' : 'Inscrição não concluída'}</p>
            <p className="text-sm text-gray-500 mt-1">{state.error}</p>
            <button onClick={() => navigate('/aulas', { replace: true })}
              className="mt-6 w-full bg-gray-900 text-white py-3 rounded-xl font-bold">Ver cursos</button>
          </>
        )}
      </div>
      <BottomNav />
    </div>
  );
}
