import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { sessionGuardFetch } from './sessionGuard'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

// Sessão própria da administração (não mistura com a conta de jogador nem com
// a do gestor no mesmo navegador). A permissão é conferida no servidor.
export const supabaseAdmin: SupabaseClient = createClient(supabaseUrl, supabaseAnonKey, {
  auth: { storageKey: 'sb-admin-auth' },
  global: { fetch: sessionGuardFetch(() => supabaseAdmin) },
})
