'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';

import { Button } from '@/components/ui/button';
import { Segmented } from '@/components/ui/segmented';
import { Stepper } from '@/components/ui/stepper';
import { WizardSteps } from '@/components/ui/wizard-steps';
import { saveConfig } from '@/lib/setup-store';
import { PUBLIC_URL } from '@/lib/site.config';
import { cx } from '@/lib/cx';
import { createRng, shuffle } from '@darts/domain';
import { t } from '@/lib/messages';

type TeamType = '1' | '2' | '3';
interface Block {
  robins: number;
  teams: number;
  advance: number;
}
interface Pair {
  players: string[];
  rt: string[];
}

/** 参加チーム数から 5〜6 チームのロビンを自動提案 */
function suggestBlocks(teams: number): Block[] {
  if (teams < 2) return [{ robins: 1, teams: 2, advance: 1 }];
  const n = Math.max(1, Math.round(teams / 5.5));
  const base = Math.floor(teams / n);
  const rem = teams - base * n;
  const sizes = Array.from({ length: n }, (_, i) => base + (i < rem ? 1 : 0));
  const bySize = new Map<number, number>();
  for (const sz of sizes) bySize.set(sz, (bySize.get(sz) ?? 0) + 1);
  return [...bySize.entries()]
    .sort((a, b) => b[0] - a[0])
    .map(([teamsPer, robins]) => ({ robins, teams: teamsPer, advance: Math.max(1, Math.floor(teamsPer / 2)) }));
}

export default function SetupPage() {
  const [step, setStep] = useState(0);

  // 1-1
  const [people, setPeople] = useState(44);
  const [boards, setBoards] = useState(4);
  const [teamType, setTeamType] = useState<TeamType>('2');
  const teams = Math.floor(people / Number(teamType));

  // 1-2
  const [blocks, setBlocks] = useState<Block[]>(() => suggestBlocks(Math.floor(44 / 2)));
  const [autoed, setAutoed] = useState(true);

  // 2-1
  const [pairs, setPairs] = useState<Pair[]>([]);

  // 2-2
  const [assign, setAssign] = useState<Record<number, number>>({}); // pairIndex -> robinIndex
  const [seed, setSeed] = useState(1);
  const [done, setDone] = useState(false);
  const [qr, setQr] = useState<string | null>(null);
  const entryUrl = `${PUBLIC_URL}t/entry/?s=demo`;
  useEffect(() => {
    if (!done) return;
    void QRCode.toDataURL(entryUrl, { margin: 1, width: 240, color: { dark: '#0b0b0b', light: '#ffffff' } }).then(setQr);
  }, [done, entryUrl]);

  const finish = () => {
    saveConfig({
      boards,
      teamType: Number(teamType) as 1 | 2 | 3,
      blocks,
      pairs: pairs.map((p) => ({ players: p.players, rt: p.rt.map((r) => (r.trim() === '' ? null : Number(r))) })),
      assignment: assign,
    });
    setDone(true);
  };

  const robinCapacity = blocks.reduce((s, b) => s + b.robins * b.teams, 0);
  const robinAdvance = blocks.reduce((s, b) => s + b.robins * b.advance, 0);
  const robinCount = blocks.reduce((s, b) => s + b.robins, 0);

  // ブロックからロビン一覧を展開（A, B, C…）
  const robins = useMemo(() => {
    const out: { name: string; capacity: number; advance: number }[] = [];
    let idx = 0;
    for (const b of blocks) {
      for (let r = 0; r < b.robins; r++) {
        out.push({ name: String.fromCharCode(65 + idx), capacity: b.teams, advance: b.advance });
        idx += 1;
      }
    }
    return out;
  }, [blocks]);

  const stepTitles = t.admin.setup.steps;

  const goStep2 = () => {
    if (autoed) {
      setBlocks(suggestBlocks(teams));
      setAutoed(false);
    }
    setStep(1);
  };

  const randomAssign = () => {
    const order = shuffle(
      pairs.map((_, i) => i),
      createRng(seed),
    );
    const next: Record<number, number> = {};
    let ri = 0;
    let filled = 0;
    for (const pi of order) {
      while (ri < robins.length && filled >= robins[ri]!.capacity) {
        ri += 1;
        filled = 0;
      }
      if (ri >= robins.length) break;
      next[pi] = ri;
      filled += 1;
    }
    setAssign(next);
    setSeed((s) => s + 1);
  };

  const pairRt = (p: Pair) => p.rt.reduce((acc, r) => acc + (Number(r) || 0), 0);

  // Rt で各ロビンの合計が均等になるよう配分（Rt降順→合計が最小のロビンへ）
  const balanceAssign = () => {
    const totals = robins.map(() => 0);
    const counts = robins.map(() => 0);
    const next: Record<number, number> = {};
    const order = pairs.map((_, i) => i).sort((a, b) => pairRt(pairs[b]!) - pairRt(pairs[a]!));
    for (const pi of order) {
      let best = -1;
      for (let ri = 0; ri < robins.length; ri++) {
        if (counts[ri]! >= robins[ri]!.capacity) continue;
        if (best < 0 || totals[ri]! < totals[best]!) best = ri;
      }
      if (best < 0) break;
      next[pi] = best;
      totals[best]! += pairRt(pairs[pi]!);
      counts[best]! += 1;
    }
    setAssign(next);
  };

  const assignTo = (pi: number, ri: number | null) =>
    setAssign((prev) => {
      const n = { ...prev };
      if (ri === null) delete n[pi];
      else n[pi] = ri;
      return n;
    });

  const robinTotalRt = (ri: number) => pairs.reduce((acc, p, pi) => acc + (assign[pi] === ri ? pairRt(p) : 0), 0);

  const pairLabel = (p: Pair) => p.players.map((x) => x.trim()).filter(Boolean).join(' / ') || '（未入力）';

  return (
    <div className="mx-auto flex max-w-[640px] flex-col gap-6">
      <h1 className="text-[20px] font-semibold text-fg">{t.admin.setup.title}</h1>
      <WizardSteps steps={stepTitles} current={step} />

      {step === 0 && (
        <section className="grid gap-4 border-y border-line-subtle py-5">
          <Stepper label={t.admin.setup.people} value={people} min={2} max={256} onChange={setPeople} suffix={t.admin.setup.peopleUnit} />
          <Stepper label={t.admin.setup.boards} value={boards} min={1} max={32} onChange={setBoards} suffix={t.admin.setup.boardsUnit} />
          <div className="flex items-center justify-between gap-3">
            <span className="text-[15px] text-fg">{t.admin.setup.teamType}</span>
            <div className="w-[260px]">
              <Segmented
                label={t.admin.setup.teamType}
                value={teamType}
                onChange={(v) => setTeamType(v)}
                options={[
                  { value: '1', label: t.admin.setup.single },
                  { value: '2', label: t.admin.setup.double },
                  { value: '3', label: t.admin.setup.trio },
                ]}
              />
            </div>
          </div>
          <p className="tnum text-[13px] text-accent-text">{t.admin.setup.teamsCount(teams)}</p>
        </section>
      )}

      {step === 1 && (
        <section className="flex flex-col gap-4">
          <p className="text-[14px] text-muted">{t.admin.setup.robinLead}</p>
          {blocks.map((b, i) => (
            <div key={i} className="rounded-[var(--radius-md)] border border-line-subtle p-4">
              <p className="mb-3 text-[14px] font-medium text-fg">{t.admin.setup.block(b.robins, b.teams, b.advance)}</p>
              <div className="grid gap-2.5">
                <Stepper label={t.admin.setup.blockRobins} value={b.robins} min={1} max={16} onChange={(v) => setBlocks((bs) => bs.map((x, j) => (j === i ? { ...x, robins: v } : x)))} suffix="ロビン" />
                <Stepper label={t.admin.setup.blockTeams} value={b.teams} min={2} max={12} onChange={(v) => setBlocks((bs) => bs.map((x, j) => (j === i ? { ...x, teams: v, advance: Math.min(x.advance, v - 1) } : x)))} suffix="チーム" />
                <Stepper label={t.admin.setup.blockAdvance} value={b.advance} min={1} max={Math.max(1, b.teams - 1)} onChange={(v) => setBlocks((bs) => bs.map((x, j) => (j === i ? { ...x, advance: v } : x)))} suffix="進出" />
              </div>
              {blocks.length > 1 && (
                <button type="button" onClick={() => setBlocks((bs) => bs.filter((_, j) => j !== i))} className="mt-2 text-[12px] text-danger-text">
                  {t.admin.setup.removeBlock}
                </button>
              )}
            </div>
          ))}
          <Button variant="secondary" size="md" onClick={() => setBlocks((bs) => [...bs, { robins: 1, teams: 5, advance: 2 }])}>
            {t.admin.setup.addBlock}
          </Button>
          <p className="tnum text-[14px] font-medium text-fg">{t.admin.setup.totals(robinCount, robinCapacity, robinAdvance)}</p>
          {robinCapacity !== teams && <p className="text-[13px] text-warning-text">{t.admin.setup.mismatch(teams, robinCapacity)}</p>}
        </section>
      )}

      {step === 2 && (
        <section className="flex flex-col gap-3">
          <p className="text-[14px] text-muted">{t.admin.setup.pairLead}</p>
          {pairs.map((p, i) => (
            <PairRow
              key={i}
              pair={p}
              teamType={teamType}
              onChange={(np) => setPairs((ps) => ps.map((x, j) => (j === i ? np : x)))}
              onRemove={() => setPairs((ps) => ps.filter((_, j) => j !== i))}
            />
          ))}
          <Button
            variant="secondary"
            size="md"
            onClick={() => setPairs((ps) => [...ps, { players: Array(Number(teamType)).fill(''), rt: Array(Number(teamType)).fill('') }])}
          >
            {t.admin.setup.addPair}
          </Button>
          <p className="tnum text-[13px] text-muted">{t.admin.setup.pairsCount(pairs.length, teams)}</p>
        </section>
      )}

      {step === 3 && (
        <section className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[14px] text-muted">{t.admin.setup.assignLead}</p>
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" size="md" onClick={() => setAssign({})}>{t.admin.setup.clear}</Button>
              <Button variant="secondary" size="md" onClick={randomAssign}>{t.admin.setup.random}</Button>
              <Button variant="primary" size="md" onClick={balanceAssign}>{t.admin.setup.balance}</Button>
            </div>
          </div>
          <p className="text-[12px] text-muted">{t.admin.setup.dndHint}</p>

          {/* 未割当 */}
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => { e.preventDefault(); const pi = Number(e.dataTransfer.getData('text/plain')); if (!Number.isNaN(pi)) assignTo(pi, null); }}
            className="rounded-[var(--radius-md)] border border-dashed border-line p-3"
          >
            <p className="mb-2 text-[13px] font-medium text-muted">{t.admin.setup.unassigned}（{pairs.filter((_, pi) => assign[pi] === undefined).length}）</p>
            <div className="flex flex-wrap gap-2">
              {pairs.map((p, pi) => (assign[pi] === undefined ? <Chip key={pi} pi={pi} label={pairLabel(p)} rt={pairRt(p)} /> : null))}
            </div>
          </div>

          {/* ロビン */}
          <div className="grid gap-3 md:grid-cols-2">
            {robins.map((r, ri) => {
              const members = pairs.map((p, pi) => ({ p, pi })).filter(({ pi }) => assign[pi] === ri);
              const over = members.length > r.capacity;
              return (
                <div
                  key={r.name}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => { e.preventDefault(); const pi = Number(e.dataTransfer.getData('text/plain')); if (!Number.isNaN(pi)) assignTo(pi, ri); }}
                  className="rounded-[var(--radius-md)] border border-line-subtle p-3"
                >
                  <p className="mb-2 text-[14px] font-semibold text-fg">
                    {r.name}組{' '}
                    <span className={cx('text-[12px] font-normal', over ? 'text-danger-text' : 'text-muted')}>
                      （{members.length}/{r.capacity}・上位{r.advance}進出・Rt{robinTotalRt(ri)}）
                    </span>
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {members.length === 0 ? (
                      <span className="text-[12px] text-muted">{t.admin.setup.dropHere}</span>
                    ) : (
                      members.map(({ p, pi }) => <Chip key={pi} pi={pi} label={pairLabel(p)} rt={pairRt(p)} />)
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <Button variant="primary" size="lg" className="w-full" onClick={finish}>
            {t.admin.setup.finish}
          </Button>
        </section>
      )}

      {/* 戻る / 次へ */}
      <div className="flex gap-3">
        {step > 0 && (
          <Button variant="secondary" size="lg" className="flex-1" onClick={() => setStep((s) => s - 1)}>
            {t.admin.setup.back}
          </Button>
        )}
        {step < 3 && (
          <Button variant="primary" size="lg" className="flex-[2]" onClick={step === 0 ? goStep2 : () => setStep((s) => s + 1)}>
            {t.admin.setup.next}
          </Button>
        )}
      </div>

      {done && (
        <section className="rounded-[var(--radius-md)] border border-line-subtle p-5">
          <p className="text-[15px] font-semibold text-accent-text">{t.admin.setup.finished}</p>
          <p className="mt-1 text-[13px] text-muted">{t.admin.groups.qrTitle}</p>
          <div className="mt-4 flex items-center gap-5">
            {qr && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={qr} alt="受付エントリーのQRコード" width={150} height={150} className="rounded-[var(--radius-sm)] bg-white p-2" />
            )}
            <div className="min-w-0 flex-1">
              <p className="text-[12px] text-muted">{t.admin.groups.urlLabel}</p>
              <p className="mt-1 break-all text-[13px] text-fg">{entryUrl}</p>
            </div>
          </div>
          <Link href={{ pathname: '/t/groups/', query: { s: 'demo' } }} className="mt-4 block">
            <Button variant="primary" size="lg" className="w-full">
              {t.admin.setup.view}
            </Button>
          </Link>
        </section>
      )}
    </div>
  );
}

function Chip({ pi, label, rt }: { pi: number; label: string; rt: number }) {
  return (
    <span
      draggable
      onDragStart={(e) => e.dataTransfer.setData('text/plain', String(pi))}
      className="inline-flex cursor-grab items-center gap-1 rounded-full border border-line bg-surface px-2.5 py-1 text-[12px] text-fg active:cursor-grabbing"
    >
      <span className="clip max-w-[140px]">{label}</span>
      {rt > 0 && <span className="tnum text-[10px] text-muted">Rt{rt}</span>}
    </span>
  );
}

function PairRow({
  pair,
  teamType,
  onChange,
  onRemove,
}: {
  pair: Pair;
  teamType: TeamType;
  onChange: (p: Pair) => void;
  onRemove: () => void;
}) {
  const total = pair.rt.reduce((s, r) => s + (Number(r) || 0), 0);
  const hasRt = pair.rt.some((r) => r.trim() !== '');
  const size = Number(teamType);
  return (
    <div className="rounded-[var(--radius-md)] border border-line-subtle p-3">
      <div className="flex flex-col gap-2">
        {Array.from({ length: size }, (_, i) => (
          <div key={i} className="flex items-center gap-2">
            <input
              value={pair.players[i] ?? ''}
              onChange={(e) => onChange({ ...pair, players: pair.players.map((x, j) => (j === i ? e.target.value : x)) })}
              placeholder={t.admin.setup.player(i + 1)}
              className="min-h-[44px] flex-1 rounded-[var(--radius-sm)] border border-line bg-surface px-3 text-[15px] text-fg outline-none focus:border-accent"
            />
            <input
              value={pair.rt[i] ?? ''}
              onChange={(e) => onChange({ ...pair, rt: pair.rt.map((x, j) => (j === i ? e.target.value.replace(/[^0-9.]/g, '') : x)) })}
              inputMode="decimal"
              placeholder={t.admin.setup.rt}
              className="tnum min-h-[44px] w-20 rounded-[var(--radius-sm)] border border-line bg-surface px-2 text-center text-[15px] text-fg outline-none focus:border-accent"
            />
          </div>
        ))}
      </div>
      <div className="mt-2 flex items-center justify-between">
        <span className="tnum text-[12px] text-muted">
          {t.admin.setup.pairRt}：{hasRt ? total : '—'}
        </span>
        <button type="button" onClick={onRemove} className="text-[12px] text-danger-text">
          {t.admin.setup.removeBlock}
        </button>
      </div>
    </div>
  );
}
