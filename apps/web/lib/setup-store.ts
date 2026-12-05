/**
 * 大会作成ウィザードの確定内容を保存する（デモ用・localStorage）。
 * 本番では SECURITY DEFINER の RPC に置き換える。ブラウザ専用。
 */
export interface SetupBlock {
  robins: number;
  teams: number;
  advance: number;
}
export interface SetupPair {
  players: string[];
  rt: (number | null)[];
}
export interface SetupConfig {
  boards: number;
  teamType: 1 | 2 | 3;
  blocks: SetupBlock[];
  pairs: SetupPair[];
  /** pairIndex -> robinIndex */
  assignment: Record<number, number>;
}

const KEY = 'dht:setup:v1';

export function saveConfig(config: SetupConfig): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(config));
  } catch {
    // 保存失敗は無視（プライベートモード等）
  }
}

export function loadConfig(): SetupConfig | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return null;
    const c = JSON.parse(raw) as SetupConfig;
    if (!Array.isArray(c.blocks) || !Array.isArray(c.pairs)) return null;
    return c;
  } catch {
    return null;
  }
}

export function clearConfig(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    // 無視
  }
}
