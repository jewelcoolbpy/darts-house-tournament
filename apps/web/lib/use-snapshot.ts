'use client';

import { useEffect, useState } from 'react';

import { buildFromConfig, getSnapshot, type Snapshot } from './demo';
import { loadConfig } from './setup-store';

/**
 * 画面で使う Snapshot を返す。
 * 初期描画（SSG・クライアント初回）はデフォルトのデモ、マウント後に
 * ウィザードの確定内容（localStorage）があればそれで作った大会に差し替える。
 * これでハイドレーション不整合を避ける。
 */
export function useSnapshot(): Snapshot {
  const [snap, setSnap] = useState<Snapshot>(() => getSnapshot());
  useEffect(() => {
    const cfg = loadConfig();
    if (cfg && Object.keys(cfg.assignment ?? {}).length > 0) {
      try {
        // 外部状態（localStorage）をマウント後に一度だけ反映
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setSnap(buildFromConfig(cfg));
      } catch {
        // 設定が壊れていればデフォルトのまま
      }
    }
  }, []);
  return snap;
}
