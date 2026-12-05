'use client';

import { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';

import { Button } from '@/components/ui/button';
import { Segmented } from '@/components/ui/segmented';
import { Stepper } from '@/components/ui/stepper';
import { buildPairs, createRng } from '@darts/domain';
import { t } from '@/lib/messages';
import { PUBLIC_URL } from '@/lib/site.config';

type TeamType = '1' | '2' | '3';
type Mode = 'full' | 'mirror';
const MEMBERS = ['山田', '佐藤', '鈴木', '高橋', '田中', '伊藤'];

interface GroupSetting {
  name: string;
  size: number;
  mode: Mode;
}

const INITIAL: GroupSetting[] = [
  { name: 'A', size: 4, mode: 'full' },
  { name: 'B', size: 5, mode: 'full' },
  { name: 'C', size: 6, mode: 'mirror' },
  { name: 'D', size: 7, mode: 'mirror' },
];

export default function GroupsSetupPage() {
  const [teamType, setTeamType] = useState<TeamType>('2');
  const [groups, setGroups] = useState<GroupSetting[]>(INITIAL);
  const [advance, setAdvance] = useState(2);
  const [published, setPublished] = useState(false);
  const [qr, setQr] = useState<string | null>(null);
  const entryUrl = `${PUBLIC_URL}t/entry/?s=demo`;
  useEffect(() => {
    if (!published) return;
    void QRCode.toDataURL(entryUrl, { margin: 1, width: 240, color: { dark: '#0b0b0b', light: '#ffffff' } }).then(setQr);
  }, [published, entryUrl]);

  const setGroupCount = (n: number) =>
    setGroups((prev) => {
      if (n <= prev.length) return prev.slice(0, n);
      const next = [...prev];
      for (let i = prev.length; i < n; i++) {
        next.push({ name: String.fromCharCode(65 + i), size: 5, mode: 'full' });
      }
      return next;
    });

  const sample = MEMBERS.slice(0, Number(teamType)).join(' / ');
  const update = (i: number, patch: Partial<GroupSetting>) =>
    setGroups((gs) => gs.map((g, j) => (j === i ? { ...g, ...patch } : g)));

  return (
    <div className="flex flex-col gap-7">
      <h1 className="text-[20px] font-semibold text-fg">{t.admin.groups.title}</h1>

      {/* 全体設定：ロビン数・決勝進出数 */}
      <section className="grid max-w-[560px] gap-3 border-y border-line-subtle py-5">
        <Stepper label={t.admin.groups.groupCount} value={groups.length} min={2} max={8} onChange={setGroupCount} suffix={t.admin.groups.groupCountUnit} />
        <Stepper label={t.admin.groups.advance} value={advance} min={1} max={4} onChange={setAdvance} suffix={t.admin.groups.advanceUnit} />
        <p className="tnum text-[13px] text-accent-text">{t.admin.groups.advanceSummary(groups.length * advance)}</p>
      </section>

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
          <GroupCard key={g.name} g={g} onSize={(v) => update(i, { size: v })} onMode={(v) => update(i, { mode: v })} />
        ))}
      </section>

      {!published ? (
        <div className="max-w-[560px]">
          <Button variant="primary" size="lg" className="w-full" onClick={() => setPublished(true)}>
            {t.admin.groups.publish}
          </Button>
        </div>
      ) : (
        <section className="max-w-[560px] rounded-[var(--radius-md)] border border-line-subtle p-5">
          <p className="text-[15px] font-semibold text-accent-text">{t.admin.groups.published}</p>
          <p className="mt-1 text-[13px] text-muted">{t.admin.groups.qrTitle}</p>
          <div className="mt-4 flex items-center gap-5">
            {qr && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={qr} alt="受付エントリーのQRコード" width={160} height={160} className="rounded-[var(--radius-sm)] bg-white p-2" />
            )}
            <div className="min-w-0 flex-1">
              <p className="text-[12px] text-muted">{t.admin.groups.urlLabel}</p>
              <p className="mt-1 break-all text-[13px] text-fg">{entryUrl}</p>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}

function GroupCard({ g, onSize, onMode }: { g: GroupSetting; onSize: (v: number) => void; onMode: (v: Mode) => void }) {
  // 当たる相手（席ペア）を決定的に求める
  const played = useMemo(() => {
    const set = new Set<string>();
    const pairs = buildPairs(g.size, g.size - 1, createRng(1), {
      shuffleSeats: false,
      exclude: g.mode === 'mirror' ? 'mirror' : 'none',
    });
    for (const [a, b] of pairs) set.add(`${a},${b}`);
    return set;
  }, [g.size, g.mode]);

  const total = played.size;

  return (
    <div className="rounded-[var(--radius-md)] border border-line-subtle p-4">
      <h2 className="text-[17px] font-semibold text-fg">{g.name}組</h2>

      <div className="mt-3 grid gap-3">
        <Stepper label={t.admin.groups.size} value={g.size} min={2} max={8} onChange={onSize} suffix={t.admin.groups.sizeUnit} />
        <div className="flex items-center justify-between gap-3">
          <span className="text-[15px] text-fg">{t.admin.groups.mode}</span>
          <div className="w-[220px]">
            <Segmented
              label={t.admin.groups.mode}
              value={g.mode}
              onChange={onMode}
              options={[
                { value: 'full', label: t.admin.groups.fullRobin },
                { value: 'mirror', label: t.admin.groups.mirror },
              ]}
            />
          </div>
        </div>
      </div>

      <p className="tnum mt-3 text-[13px] text-fg">
        {g.mode === 'mirror' ? t.admin.groups.summaryMirror(total) : t.admin.groups.summaryFull(total)}
      </p>

      {/* プレビュー行列（斜線＝試合が当たらない） */}
      <p className="mt-4 mb-2 text-[12px] text-muted">{t.admin.groups.preview}</p>
      <div className="overflow-x-auto">
        <table className="border-collapse">
          <tbody>
            {Array.from({ length: g.size }, (_, r) => (
              <tr key={r}>
                <th className="tnum pr-2 text-right text-[11px] font-normal text-muted">{r + 1}</th>
                {Array.from({ length: g.size }, (_, c) => {
                  const noMatch = r === c || !played.has(`${Math.min(r, c)},${Math.max(r, c)}`);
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
