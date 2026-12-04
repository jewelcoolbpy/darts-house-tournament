import { DomainError } from '../errors';

/**
 * 配列・Map アクセスの存在チェックを1か所に集約する。
 *
 * tsconfig の noUncheckedIndexedAccess により配列アクセスは T | undefined になる。
 * 呼び出し側に undefined 判定を散らすと分岐が増えて読みにくいので、ここで例外にする。
 * 「構造上必ず存在する」前提が崩れたときに静かに 0 や null を返さないための防御でもある。
 */
export function at<T>(items: readonly T[], index: number): T {
  const value = items[index];
  if (value === undefined) {
    throw new DomainError('invalid_argument', { reason: 'index_out_of_range', index });
  }
  return value;
}

export function get<K, V>(map: ReadonlyMap<K, V>, key: K): V {
  const value = map.get(key);
  if (value === undefined) {
    throw new DomainError('invalid_argument', { reason: 'key_not_found', key: String(key) });
  }
  return value;
}
