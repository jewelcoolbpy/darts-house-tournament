import { describe, expect, it } from 'vitest';

import { DomainError } from '../errors';
import { at, get } from './at';

describe('at', () => {
  it('要素を返す', () => {
    expect(at([10, 20, 30], 1)).toBe(20);
  });

  it('範囲外は DomainError', () => {
    expect(() => at([1], 5)).toThrow(DomainError);
  });
});

describe('get', () => {
  it('値を返す', () => {
    expect(get(new Map([['a', 1]]), 'a')).toBe(1);
  });

  it('キーが無ければ DomainError', () => {
    expect(() => get(new Map<string, number>(), 'a')).toThrow(DomainError);
  });
});
