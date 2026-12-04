'use client';

import { useMemo, useState } from 'react';

import { Button } from '@/components/ui/button';
import { Stepper } from '@/components/ui/stepper';
import { buildTimetable, type TimetableBoard, type TimetableMatch } from '@darts/domain';
import { getSnapshot } from '@/lib/demo';
import { t } from '@/lib/messages';

function fmt(ms: number): string {
  const d = new Date(ms);
  return `${d.getUTCHours().toString().padStart(2, '0')}:${d.getUTCMinutes().toString().padStart(2, '0')}`;
}

export default function TimetablePage() {
  const snap = getSnapshot();
  const [boards, setBoards] = useState(4);
  const [minutes, setMinutes] = useState(12);
  const startAt = Date.UTC(2026, 11, 6, 19, 30);

  const ttMatches: TimetableMatch[] = useMemo(
    () => snap.matches.map((m) => ({ id: m.id, teamA: m.teamAId ?? '', teamB: m.teamBId ?? '', groupId: m.groupName })),
    [snap],
  );

  const tt = useMemo(() => {
    const bs: TimetableBoard[] = Array.from({ length: boards }, (_, i) => ({ id: `b${i + 1}`, groupIds: null }));
    return buildTimetable(ttMatches, bs, { startAt, minutesPerMatch: minutes });
  }, [ttMatches, boards, minutes, startAt]);

  // 巡×台のグリッド
  const idToTeams = new Map(snap.matches.map((m) => [m.id, m]));
  const byRound = new Map<number, Map<string, string>>();
  for (const s of tt.slots) {
    if (!byRound.has(s.round)) byRound.set(s.round, new Map());
    const m = idToTeams.get(s.matchId);
    byRound.get(s.round)?.set(s.boardId, m ? `${m.groupName}組 ${seat(snap, m.teamAId)}-${seat(snap, m.teamBId)} #${m.seqNo}` : '');
  }
  const boardIds = Array.from({ length: boards }, (_, i) => `b${i + 1}`);

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-[20px] font-semibold text-fg">{t.admin.timetable.title}</h1>

      <section className="grid max-w-[560px] gap-4 border-y border-line-subtle py-5">
        <Stepper label={t.admin.timetable.boards} value={boards} min={1} max={16} onChange={setBoards} suffix="台" />
        <Stepper label={t.admin.timetable.minutes} value={minutes} min={5} max={30} onChange={setMinutes} suffix={t.admin.timetable.minutesUnit} />
        <div className="flex items-center justify-between">
          <span className="text-[15px] text-fg">{t.admin.timetable.start}</span>
          <span className="tnum text-[17px] font-medium text-fg">{fmt(startAt)}</span>
        </div>
      </section>

      <p className="tnum text-[15px] text-fg">{t.admin.timetable.summary(tt.rounds, fmt(tt.endAt))}</p>

      <section className="overflow-x-auto" tabIndex={0} role="group" aria-label="進行表（横スクロール）">
        <table className="border-collapse text-[13px]">
          <thead>
            <tr>
              <th className="sticky left-0 z-10 border border-line-subtle bg-canvas px-3 py-2 text-left text-muted">
                {t.admin.timetable.round}
              </th>
              {boardIds.map((b, i) => (
                <th key={b} className="border border-line-subtle px-3 py-2 font-medium text-muted">
                  {i + 1}番台
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: tt.rounds }, (_, r) => r + 1).map((round) => (
              <tr key={round}>
                <th className="sticky left-0 z-10 border border-line-subtle bg-canvas px-3 py-2 text-left">
                  <span className="tnum font-semibold text-fg">{round}</span>
                  <span className="tnum ml-2 text-muted">{fmt(startAt + (round - 1) * minutes * 60000)}</span>
                </th>
                {boardIds.map((b) => (
                  <td key={b} className="tnum border border-line-subtle px-3 py-2 text-center text-fg">
                    {byRound.get(round)?.get(b) ?? ''}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <div className="max-w-[560px]">
        <Button variant="primary" size="lg" className="w-full">
          {t.admin.timetable.confirm}
        </Button>
      </div>
    </div>
  );
}

function seat(snap: ReturnType<typeof getSnapshot>, teamId: string | null): number {
  if (!teamId) return 0;
  for (const g of snap.groups) {
    const i = g.teamIds.indexOf(teamId);
    if (i >= 0) return i + 1;
  }
  return 0;
}
