'use client';

import { useEffect, useState } from 'react';

import { BracketView } from '@/components/bracket/bracket-view';
import { Score } from '@/components/ui/score';
import { Segmented } from '@/components/ui/segmented';
import { cx } from '@/lib/cx';
import { getSnapshot, type BracketNode } from '@/lib/demo';
import { t } from '@/lib/messages';

const ORDER = ['準々決勝', '準決勝', '3位決定戦', '決勝'];

export default function BracketPage() {
  const snap = getSnapshot();
  const [view, setView] = useState<'chart' | 'list'>('chart');
  // ?b=16 で 16チーム・BYE 2 のサンプルを表示（確認用）
  const [sample16, setSample16] = useState(false);
  useEffect(() => {
    // URL の ?b=16 を一度だけ読む（外部状態の同期・ハイドレーション後）
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSample16(new URLSearchParams(window.location.search).get('b') === '16');
  }, []);
  const nodes = sample16 ? snap.bracket16 : snap.bracket;
  const myId = sample16 ? null : snap.myTeamId;

  const listOrder = sample16 ? ['1回戦', '準々決勝', '準決勝', '3位決定戦', '決勝'] : ORDER;
  const rounds = listOrder.map((label) => ({
    label,
    matches: nodes.filter((m) => m.roundLabel === label),
  })).filter((r) => r.matches.length > 0);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-[20px] font-semibold text-fg">{t.bracket.title}</h1>
        <div className="w-56">
          <Segmented
            label="表示"
            value={view}
            onChange={setView}
            options={[
              { value: 'chart', label: t.bracket.chart },
              { value: 'list', label: t.bracket.byRoundList },
            ]}
          />
        </div>
      </div>

      {view === 'chart' ? (
        <BracketView nodes={nodes} myTeamId={myId} slug={snap.slug} />
      ) : (
        <div className="flex flex-col gap-5">
          {rounds.map((round) => (
            <section key={round.label}>
              <h2 className="mb-1 text-[13px] font-medium text-muted">{round.label}</h2>
              <ul className="divide-y divide-line-subtle border-y border-line-subtle">
                {round.matches.map((m) => (
                  <li key={m.id} className="flex items-center justify-between gap-2 py-3">
                    <TeamLine m={m} side="a" />
                    <Score a={m.legsA} b={m.legsB} />
                    <TeamLine m={m} side="b" align="right" />
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

function TeamLine({ m, side, align }: { m: BracketNode; side: 'a' | 'b'; align?: 'right' }) {
  const id = side === 'a' ? m.teamAId : m.teamBId;
  const name = side === 'a' ? m.teamA : m.teamB;
  const win = m.winnerTeamId !== null && m.winnerTeamId === id;
  const lose = m.winnerTeamId !== null && !win && id !== null;
  return (
    <span className={cx('min-w-0 flex-1', align === 'right' && 'text-right')}>
      <span className={cx('clip text-[13px]', win ? 'font-semibold text-fg' : lose ? 'text-muted' : 'text-fg')}>
        {id === null ? t.bracket.tbd : name}
      </span>
    </span>
  );
}
