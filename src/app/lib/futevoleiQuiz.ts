/**
 * 5-question quiz that sets a player's starting level in futevôlei or beach
 * tennis (onboarding
 * and Profile, before any rating exists). Modelled on Playtomic's padel level
 * table, on the same 0.5–7.0 scale as player_ratings.
 *
 * Each answer is worth 0–4 points (options are listed in that order), 0–20 in
 * total → 0.5 + 0.5 per 2 points, capped at 5.5 — the most anyone can
 * self-declare (declare_initial_rating enforces it too). 6.0+ only comes from
 * playing. Shared with the mobile app (mobile/src/lib/shared.ts) — no imports.
 */

export interface QuizQuestion {
  key: string;
  title: string;
  /** Points = index (0–4). */
  options: string[];
}

export const FUTEVOLEI_QUIZ: QuizQuestion[] = [
  {
    key: 'tempo',
    title: 'Há quanto tempo você joga futevôlei?',
    options: ['Nunca joguei', 'Menos de 6 meses', 'De 6 meses a 2 anos', 'De 2 a 5 anos', 'Mais de 5 anos'],
  },
  {
    key: 'frequencia',
    title: 'Com que frequência você joga ou treina?',
    options: [
      'Raramente',
      'De vez em quando, sem aula',
      'Toda semana, ou já fiz aulas',
      '2 ou mais vezes por semana, com aula ou treino',
      'Treino regular com professor ou equipe',
    ],
  },
  {
    key: 'dominio',
    title: 'Quando a bola vem do outro lado, você…',
    options: [
      'Ainda tenho dificuldade de dominar',
      'Domino bolas lentas, mas erro bastante',
      'Recebo e passo para o parceiro na maioria das vezes',
      'Recebo bolas rápidas e coloco onde o parceiro quer',
      'Domino qualquer bola, até ataques fortes, com precisão',
    ],
  },
  {
    key: 'ataque',
    title: 'Como é o seu ataque?',
    options: [
      'Só passo a bola para o outro lado',
      'Ataco com o pé, mas sem direção',
      'Faço chapada ou pingo com alguma direção',
      'Vario chapada, pingo e cabeça, e procuro o ponto fraco',
      'Shark attack ou chilena, com ataques fortes e decisivos',
    ],
  },
  {
    key: 'partidas',
    title: 'Como são as suas partidas?',
    options: [
      'Nunca joguei uma partida de verdade',
      'Racha com amigos',
      'Partidas competitivas no meu nível, pensando em saque e posicionamento',
      'Já joguei torneios amadores',
      'Jogo torneios com frequência ou já fui ao pódio',
    ],
  },
];

/** Same structure and points as FUTEVOLEI_QUIZ (quizRating works for both). */
export const BEACH_TENNIS_QUIZ: QuizQuestion[] = [
  {
    key: 'tempo',
    title: 'Há quanto tempo você joga beach tennis?',
    options: ['Nunca joguei', 'Menos de 6 meses', 'De 6 meses a 2 anos', 'De 2 a 5 anos', 'Mais de 5 anos'],
  },
  FUTEVOLEI_QUIZ[1],
  {
    key: 'dominio',
    title: 'Quando a bola vem do outro lado, você…',
    options: [
      'Ainda tenho dificuldade de devolver',
      'Devolvo bolas lentas, mas erro bastante',
      'Mantenho a bola em jogo na maioria das vezes',
      'Devolvo bolas rápidas e escolho onde colocar',
      'Defendo até smashes fortes, com precisão',
    ],
  },
  {
    key: 'ataque',
    title: 'Como é o seu ataque?',
    options: [
      'Só passo a bola para o outro lado',
      'Ataco na rede, mas sem direção',
      'Faço voleio ou smash com alguma direção',
      'Vario smash, gancho e curtinha, e procuro o ponto fraco',
      'Smash, gancho e saque fortes e decisivos',
    ],
  },
  FUTEVOLEI_QUIZ[4],
];

export const quizFor = (sport: string) => (sport === 'beach_tennis' ? BEACH_TENNIS_QUIZ : FUTEVOLEI_QUIZ);

export const QUIZ_MAX_SELF_RATING = 5.5;

/**
 * Starting rating from the answers (points per question, null = unanswered).
 * Returns null until every question is answered.
 */
export function quizRating(answers: (number | null)[]): { points: number; rating: number } | null {
  if (answers.length !== FUTEVOLEI_QUIZ.length || answers.some(a => a === null)) return null;
  const pts = answers as number[];
  const points = pts.reduce((s, a) => s + a, 0);
  let rating = Math.min(QUIZ_MAX_SELF_RATING, 0.5 + Math.floor(points / 2) * 0.5);
  if (pts[0] === 0) rating = Math.min(rating, 1.0); // never played → at most 1.0
  if (pts[4] <= 1) rating = Math.min(rating, 3.5);  // never played a tournament → at most 3.5
  return { points, rating };
}

/** Matches the K factor in submit-game-result / process-game-transitions: 0.8 below 5 matches, 0.5 below 15, then 0.25. */
export const LEVEL_SPEED_HINT =
  'Ele se ajusta sozinho conforme você joga partidas competitivas: muda mais nas 5 primeiras e se estabiliza depois da 15ª.';

/**
 * Onboarding with more than one sport: once the current quiz is answered, the
 * next sport still unanswered (null = nothing left, or current not finished).
 */
export function nextQuizSport(sports: string[], current: string, answers: Record<string, (number | null)[]>): string | null {
  if (!quizRating(answers[current] ?? [])) return null;
  return sports.find(s => s !== current && !quizRating(answers[s] ?? [])) ?? null;
}

/** Category for any rating on the 0.5–7.0 scale (Playtomic-style bands). */
export function levelCategory(rating: number): string {
  if (rating < 1.5) return 'Iniciação';
  if (rating < 2.5) return 'Iniciação / Intermediário';
  if (rating < 4.0) return 'Intermediário';
  if (rating < 5.0) return 'Intermediário alto';
  if (rating < 5.5) return 'Intermediário avançado';
  if (rating < 7.0) return 'Avançado';
  return 'Elite';
}

/** 3.5 → "3,5" */
export function formatLevel(rating: number): string {
  return rating.toFixed(1).replace('.', ',');
}
