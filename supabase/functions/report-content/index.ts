// Denúncia de mensagem do chat ou de perfil (Apple, diretriz 1.2).
// Grava em content_reports e avisa o JoggaHub por email (REPORTS_EMAIL, ou
// info@joggahub.com). Quem denuncia só consegue denunciar mensagem que ele
// mesmo pode ler (participante da partida): a leitura é feita com a sessão
// dele, então as regras do banco valem. Limite: 20 denúncias por dia.
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { UserError, corsHeaders, json } from '../_shared/checkout.ts';

const REASONS: Record<string, string> = {
  ofensivo: 'Conteúdo ofensivo ou impróprio',
  assedio: 'Assédio ou ameaça',
  spam: 'Spam ou propaganda',
  golpe: 'Golpe ou fraude',
  outro: 'Outro motivo',
};
const DAILY_LIMIT = 20;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const esc = (s: unknown) =>
  String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) return json({ error: 'Unauthorized' }, 401);
    const userClient = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_ANON_KEY') ?? '',
      { global: { headers: { Authorization: authHeader } } });
    const { data: { user }, error: authError } = await userClient.auth.getUser();
    if (authError || !user) return json({ error: 'Unauthorized' }, 401);

    const body = await req.json().catch(() => ({}));
    const reason = String(body.reason ?? '');
    if (!REASONS[reason]) throw new UserError('Escolha um motivo.');
    const details = body.details ? String(body.details).trim().slice(0, 1000) : null;
    const messageId = body.messageId ? String(body.messageId) : null;
    let reportedUserId = body.reportedUserId ? String(body.reportedUserId) : null;
    if (messageId && !UUID.test(messageId)) throw new UserError('Mensagem inválida.');
    if (reportedUserId && !UUID.test(reportedUserId)) throw new UserError('Jogador inválido.');
    if (!messageId && !reportedUserId) throw new UserError('Nada para denunciar.');

    const db = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '');

    // Limite diário por pessoa
    const since = new Date(Date.now() - 24 * 3600_000).toISOString();
    const { count } = await db.from('content_reports').select('id', { count: 'exact', head: true })
      .eq('reporter_id', user.id).gte('created_at', since);
    if ((count ?? 0) >= DAILY_LIMIT) throw new UserError('Você já enviou muitas denúncias hoje. Escreva para info@joggahub.com.');

    // Mensagem: só se a pessoa consegue lê-la (regras do banco, com a sessão dela)
    let messageBody: string | null = null;
    let gameId: string | null = null;
    if (messageId) {
      const { data: msg } = await userClient.from('game_messages')
        .select('id, game_id, sender_id, body').eq('id', messageId).maybeSingle();
      if (!msg) throw new UserError('Mensagem não encontrada.');
      messageBody = msg.body;
      gameId = msg.game_id;
      reportedUserId = msg.sender_id;
    }
    if (reportedUserId === user.id) throw new UserError('Você não pode denunciar você mesmo.');

    const { data: reported } = reportedUserId
      ? await db.from('profiles').select('id, name').eq('id', reportedUserId).maybeSingle()
      : { data: null };
    if (reportedUserId && !reported) throw new UserError('Jogador não encontrado.');
    const { data: reporter } = await db.from('profiles').select('name').eq('id', user.id).maybeSingle();

    const { data: report, error: insErr } = await db.from('content_reports').insert({
      reporter_id: user.id,
      reported_user_id: reportedUserId,
      message_id: messageId,
      game_id: gameId,
      message_body: messageBody,
      reason,
      details,
    }).select('id').single();
    if (insErr) throw new Error(insErr.message);

    // Aviso por email (se falhar, a denúncia já está gravada)
    try {
      const to = Deno.env.get('REPORTS_EMAIL') || 'info@joggahub.com';
      const html = `
        <h2>Nova denúncia no JoggaHub</h2>
        <p><b>Motivo:</b> ${esc(REASONS[reason])}</p>
        <p><b>Denunciado:</b> ${esc(reported?.name ?? '—')} (${esc(reportedUserId)})</p>
        <p><b>Quem denunciou:</b> ${esc(reporter?.name ?? '—')} (${esc(user.id)})</p>
        ${messageBody !== null ? `<p><b>Mensagem:</b></p><blockquote>${esc(messageBody)}</blockquote><p>Partida: ${esc(gameId)}</p>` : '<p>Denúncia do perfil.</p>'}
        ${details ? `<p><b>Detalhes:</b> ${esc(details)}</p>` : ''}
        <p>Denúncia ${esc(report.id)}. Analise em até 24 horas: remova o conteúdo e, se for o caso, bloqueie a conta.</p>`;
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${Deno.env.get('RESEND_API_KEY') ?? ''}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: 'JoggaHub <confirmacao@joggahub.com>', to, subject: `Denúncia: ${REASONS[reason]}`, html }),
      });
      if (!res.ok) console.error('[report-content] email falhou', res.status, await res.text());
    } catch (e) {
      console.error('[report-content] email falhou', e);
    }

    return json({ ok: true });
  } catch (error) {
    if (!(error instanceof UserError)) console.error('[report-content]', error);
    return json({ error: error instanceof Error ? error.message : 'Erro ao enviar denúncia' }, 400);
  }
});
