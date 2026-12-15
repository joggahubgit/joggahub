/** Edge functions answer errors as { error } in the body, which supabase-js hides behind .context. */
export async function readFnError(error: unknown, fallback: string) {
  try {
    const body = await (error as { context?: Response }).context?.json();
    if (body?.error) return String(body.error);
  } catch { /* not JSON */ }
  return fallback;
}
