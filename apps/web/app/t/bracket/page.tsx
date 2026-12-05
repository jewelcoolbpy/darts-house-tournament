'use client';

import { useEffect, useState } from 'react';

import { BracketView } from '@/components/bracket/bracket-view';
import { getSnapshot } from '@/lib/demo';
import { t } from '@/lib/messages';

export default function BracketPage() {
  const snap = getSnapshot();
  // ?b=16 で 16チーム・BYE 2 のサンプルを表示（確認用）
  const [sample16, setSample16] = useState(false);
  useEffect(() => {
    // URL の ?b=16 を一度だけ読む（外部状態の同期・ハイドレーション後）
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSample16(new URLSearchParams(window.location.search).get('b') === '16');
  }, []);
  const nodes = sample16 ? snap.bracket16 : snap.bracket;
  const myId = sample16 ? null : snap.myTeamId;

  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-[20px] font-semibold text-fg">{t.bracket.title}</h1>
      <BracketView nodes={nodes} myTeamId={myId} slug={snap.slug} />
    </div>
  );
}
