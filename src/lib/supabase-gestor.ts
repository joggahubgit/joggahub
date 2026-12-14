import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { sessionGuardFetch } from './sessionGuard'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error('Missing Supabase environment variables. Copy .env.example to .env and fill in your values.')
}

// Separate storageKey so gestor session doesn't collide with the player app session
export const supabase: SupabaseClient = createClient(supabaseUrl, supabaseAnonKey, {
  auth: { storageKey: 'sb-gestor-auth' },
  global: { fetch: sessionGuardFetch(() => supabase) },
})
