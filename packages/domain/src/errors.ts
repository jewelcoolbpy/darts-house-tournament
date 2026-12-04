/**
 * ドメイン層のエラー。
 *
 * 文言は持たず、code と details だけを返す（UI文言は apps/web/lib/messages.ts に集約する）。
 * 例: code='group_capacity_exceeded', details={ shortage: 2 } → UI が「あと2チーム入りません」を組む。
 */
export type DomainErrorCode =
  | 'invalid_argument'
  | 'group_capacity_exceeded'
  | 'pair_validation_failed'
  | 'invalid_match_result'
  | 'unresolved_tie'
  | 'not_enough_teams'
  | 'unsupported_seeding'
  | 'seeding_constraint_unsatisfiable'
  | 'bracket_validation_failed';

export class DomainError extends Error {
  readonly code: DomainErrorCode;
  readonly details: Readonly<Record<string, unknown>>;

  constructor(code: DomainErrorCode, details: Readonly<Record<string, unknown>> = {}) {
    super(`${code} ${JSON.stringify(details)}`);
    this.name = 'DomainError';
    this.code = code;
    this.details = details;
  }
}

export function assert(
  condition: boolean,
  code: DomainErrorCode,
  details: Readonly<Record<string, unknown>> = {},
): void {
  if (!condition) throw new DomainError(code, details);
}
