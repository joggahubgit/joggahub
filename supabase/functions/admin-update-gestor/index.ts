// Administração: muda o nome e o email de login do gestor de uma arena, ou gera
// uma senha nova (devolvida UMA vez para o admin repassar).
// O email de login só existe na conta (auth); não é o email público da arena.
// A senha só muda com resetPassword. Só administradores do JoggaHub.
//
// Entrada: { venueId, name?, email?, resetPassword? }

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { corsHeaders, json } from '../_shared/checkout.ts';
import { tempPassword } from '../_shared/tempPassword.ts';

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) return json({ error: 'Unauthorized' }, 401);
    const userClient = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_ANON_KEY') ?? '',
      { global: { headers: { Authorization: authHeader } } });
    const { data: isAdmin } = await userClient.rpc('is_platform_admin');
    if (isAdmin !== true) return json({ error: 'Acesso restrito à administração do JoggaHub.' }, 403);

    const body = await req.json().catch(() => ({}));
    if (typeof body.venueId !== 'string') return json({ error: 'Arena não informada.' }, 400);
    const name = body.name == null ? null : String(body.name).trim();
    const email = body.email == null ? null : String(body.email).trim().toLowerCase();
    if (name !== null && name.length < 2) return json({ error: 'Informe o nome do gestor.' }, 400);
    if (email !== null && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ error: 'Email de login inválido.' }, 400);

    const db = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '');
    const { data: venue } = await db.from('venues').select('admin_id').eq('id', body.venueId).maybeSingle();
    if (!venue?.admin_id) return json({ error: 'Esta arena não tem gestor.' }, 400);

    if (email) {
      const { data: owner } = await db.rpc('admin_find_user_by_email', { p_email: email });
      if (owner && owner !== venue.admin_id) return json({ error: 'Já existe outra conta com esse email de login.' }, 400);
      if (!owner) {
        const { error } = await db.auth.admin.updateUserById(venue.admin_id, { email, email_confirm: true });
        if (error) return json({ error: `Não foi possível mudar o email de login: ${error.message}` }, 400);
      }
    }
    if (name) {
      const { error } = await db.from('profiles').update({ name }).eq('id', venue.admin_id);
      if (error) return json({ error: `Não foi possível mudar o nome do gestor: ${error.message}` }, 400);
    }
    if (body.resetPassword === true) {
      const password = tempPassword();
      const { data, error } = await db.auth.admin.updateUserById(venue.admin_id, { password });
      if (error) return json({ error: `Não foi possível gerar a senha: ${error.message}` }, 400);
      return json({ ok: true, gestorEmail: data.user.email, tempPassword: password });
    }
    return json({ ok: true });
  } catch (e) {
    console.error('[admin-update-gestor]', e);
    return json({ error: 'Não foi possível salvar os dados do gestor.' }, 500);
  }
});
