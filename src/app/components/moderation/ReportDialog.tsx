import { useState } from 'react';
import { Flag, Loader2, X, CheckCircle2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { sendReport } from '@/lib/moderation';
import { REPORT_REASONS, REPORT_SENT_MESSAGE, type ReportReason } from '@/app/lib/moderation';

interface Props {
  /** O que está sendo denunciado: uma mensagem do chat ou o perfil de alguém. */
  target: { messageId?: string; reportedUserId?: string; name: string };
  onClose: () => void;
}

/** Janela de denúncia: escolhe o motivo, detalhes opcionais e envia. */
export default function ReportDialog({ target, onClose }: Props) {
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);

  async function submit() {
    if (!reason || busy) return;
    setBusy(true);
    setError('');
    try {
      await sendReport(supabase, { reason, messageId: target.messageId, reportedUserId: target.messageId ? undefined : target.reportedUserId, details: details.trim() || undefined });
      setSent(true);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center" onClick={onClose}>
      <div className="bg-white w-full max-w-md rounded-t-2xl sm:rounded-2xl p-5" onClick={e => e.stopPropagation()} role="dialog" aria-modal="true">
        <div className="flex items-center justify-between mb-3">
          <h3 className="font-bold text-gray-900 flex items-center gap-2">
            <Flag className="w-4 h-4 text-red-600" />
            {target.messageId ? 'Denunciar mensagem' : `Denunciar ${target.name}`}
          </h3>
          <button onClick={onClose} aria-label="Fechar" className="text-gray-400 hover:text-gray-600"><X className="w-5 h-5" /></button>
        </div>

        {sent ? (
          <div className="text-center py-4">
            <CheckCircle2 className="w-10 h-10 text-green-600 mx-auto mb-2" />
            <p className="text-sm text-gray-700 mb-4">{REPORT_SENT_MESSAGE}</p>
            <button onClick={onClose} className="w-full bg-violet-600 text-white py-2.5 rounded-xl font-semibold">Fechar</button>
          </div>
        ) : (
          <>
            <p className="text-sm text-gray-500 mb-3">Qual o problema?</p>
            <div className="space-y-2 mb-3">
              {REPORT_REASONS.map(r => (
                <label key={r.id} className={`flex items-center gap-3 px-3 py-2.5 rounded-xl border cursor-pointer ${reason === r.id ? 'border-violet-500 bg-violet-50' : 'border-gray-200'}`}>
                  <input type="radio" name="report-reason" checked={reason === r.id} onChange={() => setReason(r.id)} className="accent-violet-600" />
                  <span className="text-sm text-gray-800">{r.label}</span>
                </label>
              ))}
            </div>
            <textarea
              value={details}
              onChange={e => setDetails(e.target.value)}
              maxLength={1000}
              rows={3}
              placeholder="Detalhes (opcional)"
              className="w-full px-3 py-2 border-2 border-gray-200 rounded-xl text-sm focus:border-violet-500 focus:outline-none mb-2"
            />
            {error && <p className="text-xs text-red-600 mb-2">{error}</p>}
            <button
              onClick={submit}
              disabled={!reason || busy}
              className="w-full bg-red-600 text-white py-2.5 rounded-xl font-semibold disabled:opacity-40 flex items-center justify-center gap-2"
            >
              {busy && <Loader2 className="w-4 h-4 animate-spin" />} Enviar denúncia
            </button>
          </>
        )}
      </div>
    </div>
  );
}
