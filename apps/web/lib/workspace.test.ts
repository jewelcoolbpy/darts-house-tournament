import { describe, expect, it } from 'vitest';

import { validateScore } from '@darts/domain';

describe('ワークスペース疎通', () => {
  it('apps/web から packages/domain のドメイン関数を呼べる', () => {
    expect(validateScore({ type: 'first_to', legs: 2 }, 2, 1).ok).toBe(true);
  });
});
