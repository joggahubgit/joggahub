/**
 * Game configuration constants.
 *
 * FUTSAL_TEMP_MIN_PLAYERS is a temporary override for testing the full game
 * lifecycle (confirmation → pending_results → completed).
 *
 * To revert: change FUTSAL_TEMP_MIN_PLAYERS back to the production value (e.g. 8)
 * or remove the futsal-specific override in PaymentSuccess.tsx.
 */

/** Platform fee applied to every transaction. */
export const PLATFORM_FEE_PERCENT = 0.08;
export const PLATFORM_FEE_FIXED = 2.50;

/** Minimum players required to confirm any game. */
export const DEFAULT_MIN_PLAYERS = 10;

/**
 * Player count rules per sport. Football-family sports fill a full pickup
 * game (10-18); futevôlei and beach tennis are always a closed 2v2 — min and
 * max are both 4, no rotation/waitlist. Any sport not listed falls back to the generic
 * small-group default (4 min / 8 max) used before per-sport rules existed.
 */
const SPORT_PLAYER_RULES: Record<string, { min: number; max: number }> = {
  football: { min: 10, max: 18 },
  society: { min: 10, max: 18 },
  futsal: { min: 10, max: 18 },
  futevolei: { min: 4, max: 4 },
  beach_tennis: { min: 4, max: 4 },
};
const FALLBACK_PLAYER_RULE = { min: 4, max: 8 };

function playerRuleForSport(sportType: string) {
  return SPORT_PLAYER_RULES[sportType] ?? FALLBACK_PLAYER_RULE;
}

/**
 * Sports offered in the app right now. Public lists (courts, games, classes)
 * and the sport pickers for new courts only show these; to bring Society or
 * Futsal back, add 'society' / 'futsal' / 'football' here. Courts of other
 * sports keep working in the gestor panel — they are only hidden from players.
 */
export const ACTIVE_SPORTS = ['futevolei', 'beach_tennis'];

/** Sports played 2v2 with Time A / Time B, set scores and a player rating. Mirrored in _shared/setRules.ts. */
export const TEAM_SPORTS = ['futevolei', 'beach_tennis'];
export const hasTeams = (sportType: string | null | undefined) => TEAM_SPORTS.includes(sportType ?? '');

/** Lower-case name for the middle of a sentence ("partida de futevôlei"). */
export const teamSportName = (sportType: string | null | undefined) =>
  sportType === 'beach_tennis' ? 'beach tennis' : 'futevôlei';
export const teamSportLabel = (sportType: string | null | undefined) =>
  sportType === 'beach_tennis' ? 'Beach Tennis' : 'Futevôlei';

/** Which sport's rating to show first: the one the player has played most. */
export function mainTeamSport(ratings: { sport_type: string; matches_played: number }[]): string {
  const rows = ratings.filter(r => hasTeams(r.sport_type)).sort((a, b) => b.matches_played - a.matches_played);
  return rows[0]?.sport_type ?? TEAM_SPORTS[0];
}

/** Hours before game start within which a player cannot self-cancel. */
export const PLAYER_CANCEL_CUTOFF_HOURS = 24;

/**
 * Hours before game start at which split-payment holds are captured by the cron
 * (process-game-transitions, blocks O and S), and at which new players can no
 * longer join. Must match those blocks' cutoff — entry has to close here because
 * per-player price is fixed at join time and never redistributed once the group
 * has been captured, so a later join would overcharge past the court's total price.
 */
export const CAPTURE_CUTOFF_HOURS = 2;

/** Minutes after game end before automatic transition to pending_results. */
export const PENDING_RESULTS_DELAY_MINUTES = 5;

/** Hours after game end before auto-closing without XP (result window). */
export const RESULT_WINDOW_HOURS = 12;

/** XP awarded to every participant on game completion. */
export const XP_PARTICIPATION = 15;

/** Additional XP awarded to the MVP. */
export const XP_MVP_BONUS = 30;

/** Returns the minimum players needed to confirm a game by sport type. */
export function getMinPlayersForSport(sportType: string): number {
  return playerRuleForSport(sportType).min;
}

/** Returns the maximum players allowed in a game by sport type. */
export function getMaxPlayersForSport(sportType: string): number {
  return playerRuleForSport(sportType).max;
}
