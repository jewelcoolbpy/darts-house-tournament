/** クラス名を結合する（falsy を除外）。外部ライブラリは使わない */
export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}
