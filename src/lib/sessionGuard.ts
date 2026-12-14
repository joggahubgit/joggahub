import type { SupabaseClient } from '@supabase/supabase-js'

const EXPIRED_KEY = 'joggahub_login_expired'

/**
 * Login encerrado no servidor (senha trocada, conta removida): as telas continuam
 * abrindo até o token vencer, mas reservar e pagar falha com "Unauthorized".
 * Quando isso acontece, sai da conta neste navegador para a pessoa entrar de novo.
 */
export function sessionGuardFetch(client: () => SupabaseClient): typeof fetch {
  return async (input, init) => {
    const res = await fetch(input, init)
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    if (res.status === 401 && url.includes('/functions/v1/')) void dropDeadSession(client())
    return res
  }
}

async function dropDeadSession(db: SupabaseClient) {
  const { data: { session } } = await db.auth.getSession()
  if (!session) return
  // Marcado antes: o próprio getUser já pode encerrar o login e abrir a tela de entrada
  sessionStorage.setItem(EXPIRED_KEY, '1')
  const { error } = await db.auth.getUser(session.access_token)
  // Só quando o servidor diz que a sessão acabou; falha de rede não desloga ninguém
  if (!error || (error.status !== 401 && error.status !== 403 && error.name !== 'AuthSessionMissingError')) {
    sessionStorage.removeItem(EXPIRED_KEY)
    return
  }
  await db.auth.signOut({ scope: 'local' })
}

/** Para a tela de entrada explicar por que a pessoa foi parar lá. */
export const loginExpired = () => sessionStorage.getItem(EXPIRED_KEY) === '1'
export const clearLoginExpired = () => sessionStorage.removeItem(EXPIRED_KEY)
