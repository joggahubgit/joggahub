import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { isValidSet, isValidSetScore, setTarget, deriveOutcome } from '../app/lib/futevoleiSetRules';

describe('setTarget', () => {
  it('sets 1 and 2 go to 18', () => {
    expect(setTarget(0)).toBe(18);
    expect(setTarget(1)).toBe(18);
  });
  it('set 3 (decider) goes to 15', () => {
    expect(setTarget(2)).toBe(15);
  });
});

describe('isValidSetScore', () => {
  it('accepts a clean win at exactly the threshold with a comfortable lead', () => {
    expect(isValidSetScore(18, 10, 18)).toBe(true);
    expect(isValidSetScore(18, 16, 18)).toBe(true);
  });

  it('rejects reaching the threshold with less than a 2-point lead', () => {
    expect(isValidSetScore(18, 17, 18)).toBe(false);
    expect(isValidSetScore(18, 18, 18)).toBe(false);
  });

  it('accepts a deuce-extended finish with exactly a 2-point gap beyond the threshold', () => {
    expect(isValidSetScore(19, 17, 18)).toBe(true);
    expect(isValidSetScore(20, 18, 18)).toBe(true);
    expect(isValidSetScore(25, 23, 18)).toBe(true);
  });

  it('rejects a deuce-extended finish with a gap other than 2 (impossible — set would already have ended)', () => {
    expect(isValidSetScore(21, 18, 18)).toBe(false);
    expect(isValidSetScore(20, 17, 18)).toBe(false);
  });

  it('rejects a score below the threshold entirely', () => {
    expect(isValidSetScore(15, 10, 18)).toBe(false);
    expect(isValidSetScore(17, 15, 18)).toBe(false);
  });

  it('rejects negative or non-integer scores', () => {
    expect(isValidSetScore(-1, 5, 18)).toBe(false);
    expect(isValidSetScore(18.5, 10, 18)).toBe(false);
  });

  it('applies the 15-point decider threshold the same way', () => {
    expect(isValidSetScore(15, 12, 15)).toBe(true);
    expect(isValidSetScore(15, 14, 15)).toBe(false);
    expect(isValidSetScore(17, 15, 15)).toBe(true);
    expect(isValidSetScore(18, 15, 15)).toBe(false); // gap 3 past threshold — impossible
  });
});

describe('deriveOutcome', () => {
  it('a single valid set decides the match outright', () => {
    expect(deriveOutcome([{ a: 18, b: 10 }])).toEqual({ status: 'confirmed', winningTeam: 'a' });
    expect(deriveOutcome([{ a: 10, b: 18 }])).toEqual({ status: 'confirmed', winningTeam: 'b' });
  });

  it('team A sweeps 2-0', () => {
    expect(deriveOutcome([{ a: 18, b: 10 }, { a: 18, b: 12 }]))
      .toEqual({ status: 'confirmed', winningTeam: 'a' });
  });

  it('1-1 after two sets with no decider is a draw', () => {
    expect(deriveOutcome([{ a: 18, b: 10 }, { a: 12, b: 18 }]))
      .toEqual({ status: 'draw' });
  });

  it('decided 2-1 in the third set', () => {
    expect(deriveOutcome([{ a: 18, b: 10 }, { a: 12, b: 18 }, { a: 15, b: 9 }]))
      .toEqual({ status: 'confirmed', winningTeam: 'a' });
    expect(deriveOutcome([{ a: 18, b: 10 }, { a: 12, b: 18 }, { a: 9, b: 15 }]))
      .toEqual({ status: 'confirmed', winningTeam: 'b' });
  });

  it('any impossible set score makes the whole match invalid', () => {
    expect(deriveOutcome([{ a: 21, b: 18 }])).toEqual({ status: 'invalid' });
    expect(deriveOutcome([{ a: 18, b: 10 }, { a: 21, b: 18 }])).toEqual({ status: 'invalid' });
  });

  it('rejects more than 3 sets or zero sets', () => {
    expect(deriveOutcome([])).toEqual({ status: 'invalid' });
    expect(deriveOutcome([
      { a: 18, b: 10 }, { a: 10, b: 18 }, { a: 15, b: 9 }, { a: 18, b: 10 },
    ])).toEqual({ status: 'invalid' });
  });
});

describe('beach tennis', () => {
  const bt = 'beach_tennis';
  it('accepts real set scores and rejects impossible ones', () => {
    for (const [a, b] of [[6, 0], [6, 4], [7, 5], [7, 6], [4, 6]]) expect(isValidSet(bt, a, b, 0)).toBe(true);
    for (const [a, b] of [[6, 5], [5, 3], [7, 4], [8, 6], [10, 8], [18, 10], [6, 6]]) expect(isValidSet(bt, a, b, 0)).toBe(false);
  });
  it('third set can be a normal set or a super tie-break to 10', () => {
    for (const [a, b] of [[6, 3], [10, 8], [10, 2], [12, 10]]) expect(isValidSet(bt, a, b, 2)).toBe(true);
    for (const [a, b] of [[10, 9], [12, 9], [9, 7]]) expect(isValidSet(bt, a, b, 2)).toBe(false);
  });
  it('derives the winner with its own rules', () => {
    const sets = [{ a: 6, b: 4 }, { a: 3, b: 6 }, { a: 10, b: 7 }];
    expect(deriveOutcome(sets, bt)).toEqual({ status: 'confirmed', winningTeam: 'a' });
    expect(deriveOutcome(sets)).toEqual({ status: 'invalid' }); // futevôlei rules stay the default
  });
});

describe('server copy', () => {
  it('matches this file', () => {
    const body = (p: string) => {
      const s = readFileSync(p, 'utf8').replace(/\r\n/g, '\n');
      return s.slice(s.indexOf('export interface SetScore'));
    };
    expect(body('supabase/functions/_shared/setRules.ts')).toBe(body('src/app/lib/futevoleiSetRules.ts'));
  });
});
