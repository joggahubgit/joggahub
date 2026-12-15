/**
 * Login com Google e Apple (o site tem Google; a Apple exige a opção dela no
 * iPhone quando há outro login social — App Store 4.8).
 *
 * Google: abre no navegador do sistema com PKCE. O retorno traz só um código de
 * uso único, trocado aqui com um segredo que nunca sai do aparelho — outro app
 * que registrasse o mesmo link joggahub:// não conseguiria entrar na conta.
 * Apple: tela nativa do iPhone; o Supabase confere o token assinado pela Apple.
 */
import * as AppleAuthentication from 'expo-apple-authentication';
import * as Crypto from 'expo-crypto';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { getEnv } from '@/lib/env';
import { supabase } from '@/lib/supabase';

const hex = (bytes: Uint8Array) => Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
const randomSecret = () => hex(Crypto.getRandomBytes(32));

/** false = a pessoa fechou a tela sem entrar. */
export async function signInWithGoogle(): Promise<boolean> {
  const { supabaseUrl, supabaseAnonKey } = getEnv();
  const redirectTo = Linking.createURL('auth/callback');
  const verifier = randomSecret();
  const digest = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, verifier, { encoding: Crypto.CryptoEncoding.BASE64 });
  const challenge = digest.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const authorize = `${supabaseUrl}/auth/v1/authorize?${new URLSearchParams({
    provider: 'google', redirect_to: redirectTo, code_challenge: challenge, code_challenge_method: 's256',
  })}`;

  const result = await WebBrowser.openAuthSessionAsync(authorize, redirectTo);
  if (result.type !== 'success') return false;
  const { queryParams } = Linking.parse(result.url);
  if (queryParams?.error === 'access_denied') return false;
  const code = queryParams?.code;
  if (typeof code !== 'string') throw new Error('Não foi possível entrar com o Google. Tente de novo.');

  const res = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=pkce`, {
    method: 'POST',
    headers: { apikey: supabaseAnonKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ auth_code: code, code_verifier: verifier }),
  });
  const tokens = await res.json().catch(() => null);
  if (!res.ok || !tokens?.access_token) throw new Error('Não foi possível entrar com o Google. Tente de novo.');
  const { error } = await supabase.auth.setSession({ access_token: tokens.access_token, refresh_token: tokens.refresh_token });
  if (error) throw error;
  return true;
}

/** false = a pessoa fechou a tela sem entrar. */
export async function signInWithApple(): Promise<boolean> {
  const rawNonce = randomSecret();
  let credential: AppleAuthentication.AppleAuthenticationCredential;
  try {
    credential = await AppleAuthentication.signInAsync({
      requestedScopes: [AppleAuthentication.AppleAuthenticationScope.FULL_NAME, AppleAuthentication.AppleAuthenticationScope.EMAIL],
      nonce: await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, rawNonce),
    });
  } catch (e) {
    if ((e as { code?: string }).code === 'ERR_REQUEST_CANCELED') return false;
    throw new Error('Não foi possível entrar com a Apple. Tente de novo.');
  }
  if (!credential.identityToken) throw new Error('Não foi possível entrar com a Apple. Tente de novo.');
  const { data, error } = await supabase.auth.signInWithIdToken({ provider: 'apple', token: credential.identityToken, nonce: rawNonce });
  if (error) throw error;

  // A Apple só manda o nome na primeira vez: grava no perfil se ainda não houver um
  const name = [credential.fullName?.givenName, credential.fullName?.familyName].filter(Boolean).join(' ');
  if (name && data.user) await supabase.from('profiles').update({ name }).eq('id', data.user.id).is('name', null);
  return true;
}
