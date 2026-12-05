'use client';

import { useMemo, useState } from 'react';

import { Button } from '@/components/ui/button';
import { Segmented } from '@/components/ui/segmented';
import { Stepper } from '@/components/ui/stepper';
import { buildPairs, createRng, roundRobinPlan } from '@darts/domain';
import { t } from '@/lib/messages';

type TeamType = '1' | '2' | '3';
const MEMBERS = ['山田', '佐藤', '鈴木', '高橋', '田中', '伊藤'];

interface GroupSetting {
  name: string;
  size: number;
  k: number;
}

const INITIAL: GroupSetting[] = [
  { name: 'A', size: 4, k: 3 },
  { name: 'B', size: 5, k: 4 },
  { name: 'C', size: 6, k: 3 },
  { name: 'D', size: 7, k: 3 },
];

export default function GroupsSetupPage() {
  const [teamType, setTeamType] = useState<TeamType>('2');
  const [groups, setGroups] = useState<GroupSetting[]>(INITIAL);

  const sample = MEMBERS.slice(0, Number(teamType)).join(' / ');

  const update = (i: number, patch: Partial<GroupSetting>) =>
    setGroups((gs) =>
      gs.map((g, j) => {
        if (j !== i) return g;
        const next = { ...g, ...patch };
        next.k = Math.min(next.k, Math.max(1, next.size - 1));
        return next;
      }),
    );

  return (
    <div className="flex flex-col gap-7">
      <h1 className="text-[20px] font-semibold text-fg">{t.admin.groups.title}</h1>

      {/* チーム編成 */}
      <section className="grid gap-3 border-y border-line-subtle py-5">
        <div className="flex items-center justify-between gap-4">
          <span className="text-[15px] text-fg">{t.admin.groups.teamType}</span>
          <div className="w-[260px]">
            <Segmented
              label={t.admin.groups.teamType}
              value={teamType}
              onChange={(v) => setTeamType(v)}
              options={[
                { value: '1', label: t.admin.groups.single },
                { value: '2', label: t.admin.groups.double },
                { value: '3', label: t.admin.groups.trio },
              ]}
            />
          </div>
        </div>
        <p className="text-[13px] text-muted">{t.admin.groups.sample(sample)}</p>
      </section>

      {/* 組ごとの設定 */}
      <section className="grid gap-5 md:grid-cols-2">
        {groups.map((g, i) => (
          <GroupCard key={g.name} g={g} onSize={(v) => update(i, { size: v })} onK={(v) => update(i, { k: v })} />
        ))}
      </section>

      <div className="max-w-[560px]">
        <Button variant="primary" size="lg" className="w-full">
          {t.admin.groups.confirm}
        </Button>
      </div>
    </div>
  );
}

function GroupCard({
  g,
  onSize,
  onK,
}: {
  g: GroupSetting;
  onSize: (v: number) => void;
  onK: (v: number) => void;
}) {
  const maxK = Math.max(1, g.size - 1);
  const isFull = g.k >= maxK;
  const plan = useMemo(() => roundRobinPlan(g.size, g.k), [g.size, g.k]);

  // 当たる相手（席ペア）を決定的に求める
  const played = useMemo(() => {
    const set = new Set<string>();
    for (const [a, b] of buildPairs(g.size, g.k, createRng(1), { shuffleSeats: false })) set.add(`${a},${b}`);
    return set;
  }, [g.size, g.k]);

  return (
    <div className="rounded-[var(--radius-md)] border border-line-subtle p-4">
      <div className="flex items-baseline justify-between">
        <h2 className="text-[17px] font-semibold text-fg">{g.name}組</h2>
        {isFull && <span className="text-[12px] font-medium text-accent-text">{t.admin.groups.fullRobin}</span>}
      </div>

      <div className="mt-3 grid gap-3">
        <Stepper label={t.admin.groups.size} value={g.size} min={2} max={8} onChange={onSize} suffix={t.admin.groups.sizeUnit} />
        <Stepper
          label={t.admin.groups.matches}
          value={g.k}
          min={1}
          max={maxK}
          onChange={onK}
          suffix={t.admin.groups.matchesUnit}
        />
      </div>

      <p className="tnum mt-3 text-[13px] text-fg">{t.admin.groups.summary(plan.totalMatches, plan.crossesPerRow)}</p>

      {/* プレビュー行列（斜線＝試合が当たらない） */}
      <p className="mt-4 mb-2 text-[12px] text-muted">{t.admin.groups.preview}</p>
      <div className="overflow-x-auto">
        <table className="border-collapse">
          <tbody>
            {Array.from({ length: g.size }, (_, r) => (
              <tr key={r}>
                <th className="tnum pr-2 text-right text-[11px] font-normal text-muted">{r + 1}</th>
                {Array.from({ length: g.size }, (_, c) => {
                  const noMatch = r === c || !(played.has(`${Math.min(r, c)},${Math.max(r, c)}`));
                  return (
                    <td key={c} className="size-6 border border-line-subtle p-0">
                      {noMatch ? (
                        <span
                          className="block h-full w-full"
                          style={{
                            backgroundImage:
                              'repeating-linear-gradient(135deg, var(--border) 0, var(--border) 1px, transparent 1px, transparent 5px)',
                          }}
                          aria-hidden
                        />
                      ) : null}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
