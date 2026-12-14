// Arenas: lista, cadastro de arena nova e edição de tudo o que o gestor edita,
// mais dados bancários (PIX), regra de repasse e taxa das mensalidades.
import { useCallback, useEffect, useState } from 'react';
import { Building2, ChevronDown, ChevronUp, Loader2, Plus, X, Copy, CheckCircle, KeyRound } from 'lucide-react';
import { supabaseAdmin as supabase } from '@/lib/supabase-admin';
import { brl } from './shared';
import { ArenaFields, CourtFields, ManagerFields, PayoutFields, PhotosAndAmenities, useVenueForm, type Venue } from './VenueForm';

/** Chama uma função do servidor; o erro sai com a mensagem que ela devolveu. */
async function invoke<T>(name: string, body: object): Promise<T> {
  const { data, error } = await supabase.functions.invoke(name, { body });
  if (error) {
    const res = await (error as { context?: Response }).context?.json?.().catch(() => null);
    throw new Error(res?.error ?? error.message);
  }
  return data as T;
}
async function updateVenue(id: string, data: object) {
  const { error } = await supabase.rpc('admin_update_venue', { p_venue: id, p_data: data });
  if (error) throw new Error(error.message);
}

/** Texto para mandar ao gestor; a senha só existe nesta tela. */
function AccessMessage({ intro, email, password }: { intro: string; email: string; password: string | null }) {
  const [copied, setCopied] = useState(false);
  const text = `Olá! ${intro}\n\nAcesse o painel do gestor: ${window.location.origin}/gestor\nEmail: ${email}${password ? `\nSenha: ${password}` : '\nUse a senha que você já tem.'}`;
  return (
    <>
      <pre className="bg-gray-50 border border-gray-200 rounded-xl p-4 text-sm whitespace-pre-wrap font-sans">{text}</pre>
      <button type="button" onClick={() => navigator.clipboard.writeText(text).then(() => setCopied(true))} className="px-4 py-2 rounded-lg bg-gray-900 text-white text-sm font-semibold flex items-center gap-1.5">
        <Copy className="w-4 h-4" />{copied ? 'Copiado!' : 'Copiar mensagem'}
      </button>
    </>
  );
}

interface NewAccess { gestorEmail: string; tempPassword: string }
function ManagerPassword({ venueId, access, setAccess }: { venueId: string; access: NewAccess | null; setAccess: (a: NewAccess) => void }) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  async function generate() {
    setBusy(true); setErr('');
    try {
      setAccess(await invoke<NewAccess>('admin-update-gestor', { venueId, resetPassword: true }));
    } catch (e) {
      setErr((e as Error).message);
    }
    setBusy(false); setConfirming(false);
  }

  return (
    <div className="space-y-2 !mt-3">
      {confirming ? (
        <div className="border border-gray-200 rounded-xl p-3 space-y-2">
          <p className="text-sm text-gray-700">A senha atual deixa de funcionar. Gerar uma nova?</p>
          <div className="flex gap-2">
            <button type="button" onClick={() => setConfirming(false)} disabled={busy} className="px-3 py-1.5 rounded-lg border border-gray-200 text-xs font-semibold">Voltar</button>
            <button type="button" onClick={generate} disabled={busy} className="px-3 py-1.5 rounded-lg bg-gray-900 text-white text-xs font-semibold disabled:opacity-60">{busy ? 'Gerando…' : 'Sim, gerar'}</button>
          </div>
        </div>
      ) : (
        <button type="button" onClick={() => setConfirming(true)} className="px-3 py-1.5 rounded-lg border border-gray-200 text-xs font-semibold flex items-center gap-1.5 hover:bg-gray-50">
          <KeyRound className="w-3.5 h-3.5" />Gerar nova senha
        </button>
      )}
      {err && <p role="alert" className="text-sm text-red-600">{err}</p>}
      {access && !confirming && (
        <>
          <p className="text-xs text-gray-500">Envie ao gestor. A senha só aparece agora; depois, só gerando outra.</p>
          <AccessMessage key={access.tempPassword} intro="Aqui está sua nova senha do JoggaHub." email={access.gestorEmail} password={access.tempPassword} />
        </>
      )}
    </div>
  );
}

export default function VenuesTab() {
  const [venues, setVenues] = useState<Venue[] | null>(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    const { data, error: e } = await supabase.rpc('admin_venues');
    if (e) { setError(e.message); setVenues(v => v ?? []); return; }
    setError('');
    setVenues((data as Venue[]) ?? []);
  }, []);
  useEffect(() => { load(); }, [load]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-2xl font-bold text-gray-900">Arenas</h2>
        <button onClick={() => setCreating(true)} className="flex items-center gap-2 bg-gray-900 text-white px-4 py-2.5 rounded-xl text-sm font-semibold hover:bg-black">
          <Plus className="w-4 h-4" />Cadastrar arena
        </button>
      </div>
      {error && <div className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-xl p-3">{error}</div>}
      {venues === null ? (
        <p className="flex items-center justify-center gap-2 text-gray-400 py-16"><Loader2 className="w-5 h-5 animate-spin" />Carregando…</p>
      ) : venues.map(v => (
        <VenueRow key={v.id} v={v} expanded={open === v.id} onToggle={() => setOpen(o => (o === v.id ? null : v.id))} reload={load} />
      ))}
      {creating && <CreateVenueModal onClose={() => setCreating(false)} onCreated={load} />}
    </div>
  );
}

function VenueRow({ v, expanded, onToggle, reload }: { v: Venue; expanded: boolean; onToggle: () => void; reload: () => Promise<void> }) {
  // Depois de salvar, o formulário recomeça dos dados do banco (quadra nova já com id)
  const [version, setVersion] = useState(0);
  const [msg, setMsg] = useState('');
  // Fica aqui para a senha não sumir quando o formulário recomeça
  const [access, setAccess] = useState<NewAccess | null>(null);
  const active = v.courts.filter(c => c.is_active).length;

  return (
    <div className="bg-white rounded-2xl border border-gray-200">
      <button onClick={() => { setMsg(''); onToggle(); }} className="w-full text-left p-5 flex flex-wrap items-center gap-4">
        <div className="w-10 h-10 rounded-xl bg-gray-100 flex items-center justify-center"><Building2 className="w-5 h-5 text-gray-500" /></div>
        <div className="flex-1 min-w-[200px]">
          <p className="font-bold text-gray-900">{v.name}</p>
          <p className="text-xs text-gray-500">{v.city || 'Sem cidade'} · {active} {active === 1 ? 'quadra ativa' : 'quadras ativas'} · gestor {v.admin_name || v.admin_email || '—'}</p>
        </div>
        {v.is_public === false && <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-gray-200 text-gray-700">Escondida do público</span>}
        {v.memberships_enabled && <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-gray-200 text-gray-700">Mensalidades ativadas</span>}
        {!v.payout.pix_key && <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-amber-100 text-amber-700">Sem chave PIX</span>}
        <div className="text-right">
          <p className="text-[11px] text-gray-400 uppercase tracking-wide">Clube no mês</p>
          <p className="font-semibold tabular-nums">{brl(Number(v.month_club_paid))}</p>
        </div>
        {expanded ? <ChevronUp className="w-5 h-5 text-gray-400" /> : <ChevronDown className="w-5 h-5 text-gray-400" />}
      </button>
      {expanded && (
        <VenueEditor key={version} v={v} msg={msg} setMsg={setMsg} reload={reload} access={access} setAccess={setAccess}
          onSaved={async () => { await reload(); setMsg('Dados salvos.'); setVersion(n => n + 1); }} />
      )}
    </div>
  );
}

function VenueEditor({ v, msg, setMsg, reload, onSaved, access, setAccess }: {
  access: NewAccess | null; setAccess: (a: NewAccess) => void;
  v: Venue; msg: string; setMsg: (m: string) => void; reload: () => Promise<void>; onSaved: () => Promise<void>;
}) {
  const form = useVenueForm(v);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  async function save() {
    const problem = form.error();
    setMsg('');
    setErr(problem ?? '');
    if (problem) return;
    setBusy(true);
    try {
      const { f } = form;
      const login = f.loginEmail.trim().toLowerCase();
      const manager = {
        ...(f.gestorName.trim() !== (v.admin_name ?? '') ? { name: f.gestorName.trim() } : {}),
        ...(login !== (v.admin_email ?? '').toLowerCase() ? { email: login } : {}),
      };
      const images = await form.uploadPhotos(v.id);
      if (v.admin_email && Object.keys(manager).length) await invoke('admin-update-gestor', { venueId: v.id, ...manager });
      await updateVenue(v.id, {
        ...form.data(), ...(images ? { images } : {}),
        schedule: f.schedule, pix_key: f.pixKey, account_holder: f.accountHolder, document: f.document, membership_fee_percent: form.fee(),
      });
      await onSaved();
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  }

  async function togglePublic() {
    setErr(''); setMsg('');
    const { error } = await supabase.rpc('admin_set_venue_public', { p_venue: v.id, p_public: v.is_public === false });
    if (error) { setErr(error.message); return; }
    setMsg(v.is_public === false ? 'Arena visível ao público.' : 'Arena escondida do público.');
    await reload();
  }

  async function toggleMemberships() {
    setErr(''); setMsg('');
    const { error } = await supabase.rpc('admin_set_venue_memberships', { p_venue: v.id, p_enabled: !v.memberships_enabled });
    if (error) { setErr(error.message); return; }
    setMsg(v.memberships_enabled ? 'Mensalidades desativadas.' : 'Mensalidades ativadas.');
    await reload();
  }

  return (
    <div className="border-t border-gray-100">
      <div className="p-5 grid lg:grid-cols-2 gap-6">
        <div className="space-y-6">
          <div className="flex items-center justify-between gap-3 rounded-xl border border-gray-200 p-3">
            <div>
              <p className="text-sm font-semibold text-gray-900">{v.is_public === false ? 'Escondida do público' : 'Visível ao público'}</p>
              <p className="text-xs text-gray-500">{v.is_public === false
                ? 'Não aparece na busca nem nas listas, e não aceita pagamento pelo app.'
                : 'Aparece na busca e recebe reservas pelo app.'}</p>
            </div>
            <button onClick={togglePublic} className="text-xs font-semibold px-3 py-1.5 rounded-lg border border-gray-200 hover:bg-gray-50 flex-shrink-0">
              {v.is_public === false ? 'Mostrar' : 'Esconder'}
            </button>
          </div>
          <div className="flex items-center justify-between gap-3 rounded-xl border border-gray-200 p-3">
            <div>
              <p className="text-sm font-semibold text-gray-900">Mensalidades {v.memberships_enabled ? 'ativadas' : 'desativadas'}</p>
              <p className="text-xs text-gray-500">{v.memberships_enabled
                ? 'O gestor cria planos e os jogadores assinam pelo app.'
                : 'Ninguém novo assina. Quem já é membro continua normalmente.'}</p>
            </div>
            <button onClick={toggleMemberships} className="text-xs font-semibold px-3 py-1.5 rounded-lg border border-gray-200 hover:bg-gray-50 flex-shrink-0">
              {v.memberships_enabled ? 'Desativar' : 'Ativar'}
            </button>
          </div>
          <ArenaFields form={form} />
        </div>
        <div className="space-y-6">
          <div>
            <ManagerFields form={form} />
            {v.admin_email && <ManagerPassword venueId={v.id} access={access} setAccess={setAccess} />}
          </div>
          <PayoutFields form={form} />
          <CourtFields form={form} />
          <PhotosAndAmenities form={form} />
        </div>
      </div>
      <div className="border-t border-gray-100 px-5 py-4 flex flex-wrap items-center gap-3">
        <button onClick={save} disabled={busy} className="px-4 py-2 rounded-lg bg-gray-900 text-white text-sm font-semibold disabled:opacity-60">{busy ? 'Salvando…' : 'Salvar dados'}</button>
        {msg && !err && <span className="text-sm text-green-700 flex items-center gap-1"><CheckCircle className="w-4 h-4" />{msg}</span>}
        {err && <span role="alert" className="text-sm text-red-600">{err}</span>}
        <span className="text-[11px] text-gray-400 ml-auto">
          Último acesso do gestor: {v.admin_last_sign_in ? new Date(v.admin_last_sign_in).toLocaleDateString('pt-BR') : 'nunca'} · cadastrada em {new Date(v.created_at).toLocaleDateString('pt-BR')}
        </span>
      </div>
    </div>
  );
}

// ── Cadastrar arena nova ────────────────────────────────────────────────────
interface Created { venueId: string; gestorEmail: string; tempPassword: string | null; existingAccount: boolean; warning?: string | null }

function CreateVenueModal({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const form = useVenueForm();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [done, setDone] = useState<Created | null>(null);

  async function submit() {
    const problem = form.error();
    setErr(problem ?? '');
    if (problem) return;
    setBusy(true);
    const { f } = form;
    let created: Created;
    try {
      created = await invoke<Created>('admin-create-venue', {
        ...form.data(), gestorName: f.gestorName, gestorEmail: f.loginEmail,
        schedule: f.schedule, pixKey: f.pixKey, accountHolder: f.accountHolder, document: f.document, membershipFeePercent: form.fee(),
      });
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
      return;
    }
    // A arena já existe: se a foto falhar, avisa sem perder a senha inicial
    try {
      const images = await form.uploadPhotos(created.venueId);
      if (images) await updateVenue(created.venueId, { images });
    } catch {
      created = { ...created, warning: [created.warning, 'As fotos não foram salvas. Abra a arena na lista e envie de novo.'].filter(Boolean).join(' ') };
    }
    setBusy(false);
    setDone(created);
    onCreated();
  }

  return (
    // Clicar fora não fecha: o formulário é longo e perderia tudo (inclusive a senha inicial)
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl w-full max-w-2xl max-h-[92vh] flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
          <h3 className="text-lg font-bold">Cadastrar arena</h3>
          <button onClick={onClose} aria-label="Fechar janela" className="p-1.5 hover:bg-gray-100 rounded-lg"><X className="w-5 h-5 text-gray-500" /></button>
        </div>

        {done ? (
          <div className="p-6 space-y-4">
            <p className="flex items-center gap-2 text-green-700 font-semibold"><CheckCircle className="w-5 h-5" />Arena cadastrada!</p>
            {done.warning && <p className="bg-amber-50 border border-amber-200 text-amber-800 text-sm rounded-xl p-3">{done.warning}</p>}
            <p className="text-sm text-gray-600">Envie estes dados de acesso ao gestor (WhatsApp ou email). {done.tempPassword ? 'A senha inicial só aparece agora.' : 'O gestor já tinha conta e vai usar a senha dele.'}</p>
            <AccessMessage intro="Sua arena já está no JoggaHub." email={done.gestorEmail} password={done.tempPassword} />
            <button onClick={onClose} className="px-4 py-2 rounded-lg border border-gray-200 text-sm font-semibold">Fechar</button>
          </div>
        ) : (
          <>
            <div className="overflow-y-auto flex-1 p-6 space-y-6">
              <ArenaFields form={form} />
              <ManagerFields form={form} />
              <CourtFields form={form} />
              <PhotosAndAmenities form={form} />
              <PayoutFields form={form} />
            </div>
            <div className="px-6 py-4 border-t border-gray-100 flex items-center justify-end gap-2">
              {err && <p role="alert" className="text-sm text-red-600 mr-auto">{err}</p>}
              <button onClick={onClose} className="px-4 py-2 rounded-lg border border-gray-200 text-sm font-semibold">Cancelar</button>
              <button onClick={submit} disabled={busy} className="px-4 py-2 rounded-lg bg-gray-900 text-white text-sm font-semibold disabled:opacity-60 flex-shrink-0">
                {busy ? 'Cadastrando…' : 'Cadastrar arena'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
