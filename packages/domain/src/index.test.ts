import { describe, expect, it } from 'vitest';

import * as domain from './index';

describe('公開API', () => {
  it('フェーズ1の8関数を export している（設計書 15.2）', () => {
    const exported = [
      'assignGroups',
      'buildPairs',
      'buildRounds',
      'computeStandings',
      'seedBracket',
      'buildBracket',
      'nextMatch',
      'validateScore',
    ] as const;
    for (const name of exported) {
      expect(typeof domain[name], name).toBe('function');
    }
  });

  it('乱数とエラーと既定のタイブレーク順も export している', () => {
    expect(typeof domain.createRng).toBe('function');
    expect(typeof domain.DomainError).toBe('function');
    expect(domain.DEFAULT_TIEBREAKERS).toEqual([
      'wins',
      'losses',
      'legsWon',
      'legsLost',
      'headToHead',
    ]);
  });
});
