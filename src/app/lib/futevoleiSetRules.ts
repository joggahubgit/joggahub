/**
 * Set scoring rules for the 2v2 sports — best of 3 sets.
 *
 * Futevôlei: sets 1–2 to 18 points, set 3 (decider) to 15, minimum 2-point
 * winning margin (running score, no cap).
 *
 * Beach tennis: sets to 6 games with a 2-game margin, 7–5, or 7–6 (tie-break
 * at 6–6). Set 3 is either a normal set or a super tie-break to 10 points with
 * a 2-point margin.
 *
 * Mirrored in supabase/functions/_shared/setRules.ts (submit-game-result and
 * process-game-transitions) — keep both in sync.
 */
export interface SetScore {
  a: number;
  b: number;
}

export function setTarget(setIndex: number): number {
  return setIndex < 2 ? 18 : 15;
}

/** Whether a single set's final score could actually occur under the win-by-2 rule. */
export function isValidSetScore(a: number, b: number, target: number): boolean {
  if (!Number.isInteger(a) || !Number.isInteger(b) || a < 0 || b < 0) return false;
  const winner = Math.max(a, b);
  const diff = Math.abs(a - b);
  if (diff < 2) return false;
  if (winner === target) return true;
  if (winner > target) return diff === 2;
  return false; // winner hasn't reached the threshold yet — set can't be over
}

/** Whether a set score is possible for the sport at that position in the match. */
export function isValidSet(sport: string, a: number, b: number, setIndex: number): boolean {
  if (sport !== 'beach_tennis') return isValidSetScore(a, b, setTarget(setIndex));
  if (!Number.isInteger(a) || !Number.isInteger(b) || a < 0 || b < 0) return false;
  const winner = Math.max(a, b);
  const loser = Math.min(a, b);
  if (winner === 6 && loser <= 4) return true;
  if (winner === 7 && (loser === 5 || loser === 6)) return true;
  return setIndex === 2 && isValidSetScore(a, b, 10); // super tie-break
}

/** Message for an impossible set score. */
export function setRuleMessage(sport: string, setIndex: number): string {
  if (sport !== 'beach_tennis') return `Placar impossível — set vai até ${setTarget(setIndex)}, com vantagem mínima de 2`;
  return setIndex < 2
    ? 'Placar impossível — o set termina em 6 (vantagem de 2), 7×5 ou 7×6'
    : 'Placar impossível — use um set normal ou super tie-break até 10, com vantagem de 2';
}

/** One-line summary of the match format. */
export function matchRuleSummary(sport: string): string {
  return sport === 'beach_tennis'
    ? 'Melhor de 3 sets de 6 games. O 3º pode ser super tie-break até 10.'
    : 'Melhor de 3 sets — 18 pontos (15 no 3º), vantagem mínima de 2.';
}

export type MatchOutcome =
  | { status: 'invalid' }
  | { status: 'draw' }
  | { status: 'confirmed'; winningTeam: 'a' | 'b' };

/** Derives the match outcome from 1–3 set scores, or 'invalid' if any set is impossible. */
export function deriveOutcome(sets: SetScore[], sport = 'futevolei'): MatchOutcome {
  if (!Array.isArray(sets) || sets.length < 1 || sets.length > 3) return { status: 'invalid' };

  let setsA = 0;
  let setsB = 0;
  for (let i = 0; i < sets.length; i++) {
    const s = sets[i];
    if (!s || typeof s.a !== 'number' || typeof s.b !== 'number') return { status: 'invalid' };
    if (!isValidSet(sport, s.a, s.b, i)) return { status: 'invalid' };
    if (s.a > s.b) setsA++; else setsB++;
  }

  if (sets.length === 1) {
    return { status: 'confirmed', winningTeam: setsA > setsB ? 'a' : 'b' };
  }
  if (setsA >= 2) return { status: 'confirmed', winningTeam: 'a' };
  if (setsB >= 2) return { status: 'confirmed', winningTeam: 'b' };
  return { status: 'draw' }; // e.g. 1–1 after 2 sets with no decider played
}
