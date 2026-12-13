import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { GAME_TYPES, gameTypeLabel, isFriendly } from '../app/lib/gameConfig';

describe('competitiva × amistosa', () => {
  it('só "casual" é amistosa; tipo ausente ou desconhecido conta para o ranking', () => {
    expect(GAME_TYPES.filter(isFriendly)).toEqual(['casual']);
    for (const v of [undefined, null, '', 'x']) expect(gameTypeLabel(v)).toBe('Competitiva');
    expect(gameTypeLabel('casual')).toBe('Amistosa');
  });
  it('o servidor segue a mesma regra', () => {
    const server = readFileSync('supabase/functions/_shared/checkout.ts', 'utf8');
    expect(server).toContain("(v === 'casual' ? 'casual' : 'competitive')");
  });
});
