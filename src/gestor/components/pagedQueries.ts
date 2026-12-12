/**
 * O banco devolve no máximo 1000 linhas por consulta e recusa listas de ids muito
 * longas: buscar em páginas, consultar em blocos e nunca seguir em frente com erro.
 */
const PAGE = 1000;
export const CHUNK = 100;

type Result = PromiseLike<{ data: unknown; error: { message: string } | null }>;

export async function fetchPaged<T>(query: (from: number, to: number) => Result): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await query(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    const rows = (data as T[]) ?? [];
    out.push(...rows);
    if (rows.length < PAGE) return out;
  }
}

export async function fetchByIds<T>(ids: string[], query: (chunk: string[]) => Result): Promise<T[]> {
  const chunks: string[][] = [];
  for (let i = 0; i < ids.length; i += CHUNK) chunks.push(ids.slice(i, i + CHUNK));
  const parts = await Promise.all(chunks.map(async chunk => {
    const { data, error } = await query(chunk);
    if (error) throw new Error(error.message);
    return (data as T[]) ?? [];
  }));
  return parts.flat();
}
