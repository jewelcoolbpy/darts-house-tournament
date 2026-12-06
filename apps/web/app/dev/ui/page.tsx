'use client';

import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Segmented } from '@/components/ui/segmented';
import { Select } from '@/components/ui/select';
import { Sheet } from '@/components/ui/sheet';
import { WizardSteps } from '@/components/ui/wizard-steps';

// 開発用デザイン検証ページ（本番ナビには出さない）。参照画像と見比べる用。
const SWATCHES: { name: string; v: string }[] = [
  { name: 'Background', v: '#ECF6F7' },
  { name: 'Surface', v: '#FFFFFF' },
  { name: 'Primary', v: '#09ADB4' },
  { name: 'Primary Soft', v: '#58BEC4' },
  { name: 'Accent Surface', v: '#DDF1F1' },
  { name: 'Text', v: '#24383D' },
  { name: 'Text 2', v: '#526D70' },
  { name: 'Border', v: '#CFDFE1' },
  { name: 'Success', v: '#269D87' },
  { name: 'Warning', v: '#C58D38' },
  { name: 'Error', v: '#D46868' },
  { name: 'Info', v: '#408CA7' },
];

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-[var(--radius-card)] bg-surface p-4 shadow-[var(--shadow-card)]">
      <h2 className="mb-3 text-[13px] font-semibold text-muted">{title}</h2>
      {children}
    </section>
  );
}

export default function UiGalleryPage() {
  const [seg, setSeg] = useState('a');
  const [sel, setSel] = useState('x');
  const [chk, setChk] = useState(true);
  const [sheet, setSheet] = useState(false);

  return (
    <div className="mx-auto flex max-w-[720px] flex-col gap-5 px-4 py-6">
      <h1 className="text-[22px] font-semibold text-fg">UI Gallery（デザイン検証）</h1>

      <Card title="Colors">
        <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
          {SWATCHES.map((s) => (
            <div key={s.name}>
              <div className="h-12 rounded-[var(--radius-input)] border border-line" style={{ backgroundColor: s.v }} />
              <p className="mt-1 text-[11px] text-fg">{s.name}</p>
              <p className="tnum text-[10px] text-muted">{s.v}</p>
            </div>
          ))}
        </div>
      </Card>

      <Card title="Typography">
        <p className="text-[32px] font-semibold text-fg">主要数値 72</p>
        <p className="text-[22px] font-semibold text-fg">ページタイトル</p>
        <p className="text-[16px] font-medium text-fg">セクションタイトル</p>
        <p className="text-[15px] text-fg">本文テキスト（Manrope + Noto Sans JP）</p>
        <p className="text-[12px] text-muted">補足情報・ラベル</p>
      </Card>

      <Card title="Buttons">
        <div className="flex flex-wrap gap-3">
          <Button variant="primary" size="lg">主要ボタン</Button>
          <Button variant="secondary" size="lg">セカンダリ</Button>
          <Button variant="ghost" size="lg">ゴースト</Button>
          <Button variant="danger" size="lg">危険操作</Button>
          <Button variant="primary" size="lg" disabled>無効</Button>
        </div>
      </Card>

      <Card title="Input / Select / Checkbox">
        <div className="flex flex-col gap-3">
          <input
            placeholder="入力欄"
            className="h-11 rounded-[var(--radius-input)] border border-line bg-surface px-3 text-[15px] text-fg outline-none focus:border-accent"
            style={{ boxShadow: 'var(--shadow-sm)' }}
          />
          <Select label="選択" value={sel} onChange={setSel} options={[{ value: 'x', label: 'オプション X' }, { value: 'y', label: 'オプション Y' }]} className="max-w-[240px]" />
          <label className="flex items-center gap-2 text-[15px] text-fg">
            <Checkbox checked={chk} onChange={setChk} label="チェック" /> チェックボックス
          </label>
        </div>
      </Card>

      <Card title="Segmented">
        <Segmented label="seg" value={seg} onChange={setSeg} options={[{ value: 'a', label: 'シングルス' }, { value: 'b', label: 'ダブルス' }, { value: 'c', label: 'トリオス' }]} />
      </Card>

      <Card title="Step Indicator">
        <WizardSteps steps={['人数・台数', 'ロビン編成', 'ペア入力', '割当て']} current={1} />
      </Card>

      <Card title="Status">
        <div className="flex flex-wrap gap-2 text-[13px]">
          <span className="rounded-[var(--radius-round)] bg-accent px-3 py-1 font-bold text-accent-fg">第12試合</span>
          <span className="flex items-center gap-1 text-live-text"><span className="size-1.5 rounded-full" style={{ backgroundColor: 'var(--live-solid)' }} /> 試合中</span>
          <span className="rounded-[var(--radius-round)] bg-accent-surface px-2.5 py-0.5 font-bold text-accent-text">勝</span>
          <span className="rounded-[var(--radius-round)] bg-surface-2 px-2.5 py-0.5 font-bold text-muted">負</span>
          <span className="text-warning-text">未払い</span>
          <span className="text-danger-text">エラー</span>
        </div>
      </Card>

      <Card title="Sheet">
        <Button variant="secondary" onClick={() => setSheet(true)}>ボトムシートを開く</Button>
        {sheet && (
          <Sheet open onClose={() => setSheet(false)} labelledBy="g-sheet">
            <h3 id="g-sheet" className="text-[17px] font-semibold text-fg">ボトムシート</h3>
            <p className="mt-2 text-[14px] text-muted">白背景・角丸24・淡いスクリム。</p>
            <Button variant="primary" size="lg" className="mt-4 w-full" onClick={() => setSheet(false)}>閉じる</Button>
          </Sheet>
        )}
      </Card>
    </div>
  );
}
