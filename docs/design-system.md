# Design System — Darts House Tournament

このファイルがUIの唯一の基準。新規・変更時は必ず本書と参照画像（`design-reference/`）を確認し、
`apps/web/styles/tokens.css` のトークン経由で実装する（色・余白・角丸・影・文字の直書き禁止）。

## 1. コンセプト
参照画像（金融アプリ）に忠実な、**ターコイズ #09ADB4 × 白 × 淡いミント #ECF6F7** の軽量フィンテック系UI。
Soft Minimal / Clean Fintech / Mobile-first / Soft Elevation / Rounded / 控えめな階層。フラット基調で必要な箇所にのみ柔らかい立体感。黒・赤・ネオン・金属・ゲーミング調にしない。**ライト単一テーマ（ダークは廃止）**。

## 2. 参照画像（`design-reference/`）
- `primary-ui-reference.jpg`：全画面のビジュアル基準（白カード/淡ミント背景/ターコイズ操作/大きな数値/柔らかい影/細線アイコン/整理されたリスト/丸角ボトムバー）。
- `navigation-color-reference.png`：ターコイズ確定色・3項目ナビ（ロビン/決勝/マイ）・選択の #58BEC4 円。
- `legacy-wrap-issue.png`：修正対象（折返し不具合）。デザイン参照ではない。

## 3. カラー（確定色は無断変更禁止）
| 用途 | 値 | トークン |
|---|---|---|
| ページ背景 | `#ECF6F7` | `--c-bg` / `--bg-app` |
| 面(カード/白プルダウン) | `#FFFFFF` | `--c-surface` / `--bg-subtle` |
| Primary(確定) | `#09ADB4` | `--c-primary` / `--accent-solid` |
| On Primary(確定) | `#FFFFFF` | `--c-on-primary` / `--accent-contrast` |
| Primary Soft(確定・選択ナビ円) | `#58BEC4` | `--c-primary-soft` / `--accent-line` |
| Primary Light(補助のみ) | `#38C5C0` | `--c-primary-light` |
| Accent Surface(淡背景/未選択ステップ) | `#DDF1F1` | `--c-accent-surface` / `--accent-bg` |
| Text Primary | `#24383D` | `--c-text` / `--text` |
| Text Secondary | `#526D70` | `--c-text-2` / `--text-muted` |
| Border | `#CFDFE1` | `--c-border` / `--border` |
| Divider | `#E2ECEC` | `--c-divider` / `--border-subtle` |
| 強調テキスト(ターコイズ文字) | `#078087` | `--c-primary-text` / `--accent-text` |

ステータス：Success `#269D87`(live) / Warning `#C58D38` / Error `#D46868` / Info `#408CA7` / Disabled `#C8D8D9`。意味のある箇所だけ。色のみに依存せず文字・アイコンでも判別可能に。

**アクセシビリティ**：#09ADB4 + 白 ≈ 2.75:1（WCAG AA 未達）。確定色のため維持し、未達は報告・別途承認の上で改善。その他は可能な限りAA。

## 4. タイポグラフィ
英数 **Manrope**（`--font-latin`）＋日本語 **Noto Sans JP**（`--font-jp`）。next/font 自己ホスト。
主要数値32–40/600、ページタイトル22–24/600、セクション16–18/500–600、本文14–15/400、ラベル/補足12–13、ナビ11–12。主要ターコイズボタン・強調ラベルは700白。数値は `.tnum`（tabular-nums）。全文字を太字にしない。

## 5. 角丸（役割ごと・トークン）
入力/セレクト 8（`--radius-input`）/ ボタン・セグメント 10（`--radius-button`/`--radius-segment`）/ 小カード12・標準14・大18（`--radius-card-sm/card/card-lg`）/ モーダル22 / シート24 / ナビ20 / 丸 50%。同役割で角丸を混在させない。過剰なピル多用禁止。

## 6. 影（淡い青緑。真っ黒の強い影は禁止）
`--shadow-sm` `0 2px 6px rgba(40,100,105,.06)` / `--shadow-card` `0 6px 16px /.08` / `--shadow-raised` `0 10px 24px /.12` / `--shadow-primary` `0 4px 10px rgba(9,173,180,.20)`。全要素への多重影（強ニューモーフィズム）禁止。表の全セルに影を付けない。

## 7. 余白（4px基準）
4/8/12/16/20/24/32/40（`--space-*`）。画面左右16–20、カード内16–20、セクション間20–24。情報密度（管理テーブル等）は確保。

## 8. アイコン
lucide-react のアウトライン。線幅・サイズを統一。必要に応じ淡ミントの丸背景。絵文字をUI主要アイコンにしない。ライブラリ混在禁止。

## 9. コンポーネント（`apps/web/components/ui`）
- **Button**（`button.tsx`）：primary=ターコイズ/白700/影、secondary=白+境界、danger、ghost。角丸10、`whitespace-nowrap`、通常色は不変・ホバーは影。参加者側タップ48px以上。
- **Segmented**（`segmented.tsx`）：角丸10、選択=ターコイズ白太字、ラベル`nowrap`、幅不足時は親で縦積み。
- **Select**（`select.tsx`）：白背景・境界#CFDFE1・角丸8・右シェブロン・選択値1行。ロビン選択はこれ（横並びトグル不可）。
- **Checkbox**（`checkbox.tsx`）：選択=ターコイズ、タップ44px。エントリー/支払い確認用。
- **Step Indicator**（`wizard-steps.tsx`）：現在=36px/数字18px白太字、完了=24px白チェック、未完了=24px淡背景。36px固定高で中心を揃え、`aria-current="step"`。
- **Sheet/Modal**（`sheet.tsx`）：白・角丸24（シート上部）/22（モーダル）、淡いスクリム、背景タップ可否を制御。結果入力も共通化。
- **Card**：白＋必要時のみ柔影。関連情報は1カードに整理（全部を個別カードにしない）。

## 10. ヘッダー・ナビ
ヘッダー：タイトル＋必要な戻る/操作。管理は右上「結果入力」を維持。
参加者ボトムナビ：3項目（ロビン/決勝/マイ）、背景#09ADB4、白アイコン+ラベル、選択円#58BEC4、独立した丸角バー(20px)、固定・safe-area考慮・被り防止、各ラベル1行。短縮ラベルは「決勝」、ページタイトルは「決勝トーナメント」。

## 11. レスポンシブ
Mobile-first。検証幅 320/375/390/430/768/1024/1280/1440。参加者はスマホ最優先、PCは最大幅・カラム。管理はPCの広さを活用。
**折返し禁止**（ボタン/タブ/ナビ/短ラベル/台番号/スコア/数字/短見出し）。幅不足はラベルと操作欄を縦配置等で解決し、無条件nowrap・重要ラベル省略・ページ横スクロールは禁止。表（星取/ブラケット/タイムテーブル）の横スクロールは許容。

## 12. グラデーション
`--grad-primary` `linear-gradient(145deg,#43CFC5,#09ADB4)` を特別な強調（大会開始/完了等）に限定。ナビ・主要ボタン・現在ステップ・強調ラベルは確定単色#09ADB4（グラデ禁止）。全カードへのグラデ・無関係色・強光沢・ネオン・過剰ガラスは禁止。

## 13. ライト/ダーク
ライト単一（ダーク廃止）。`prefers-color-scheme` のダーク上書きは置かない。

## 14. 検証
Playwright でビュー別スクショ→参照画像比較（色調/ターコイズの使い方/白とミントの面積/角丸/影/文字と余白/アイコン線幅/ナビ/入力）。実CSSで #09ADB4・白太字・選択ステップ36px・白プルダウン・#58BEC4 を確認。コントラスト未達は隠さず報告。`pnpm lint/typecheck/test/test:e2e/build`。

## 15. 禁止事項（要約）
確定色の無断変更／全カードグラデ・ネオン・強光沢・ガラス過多／黒い強い影・全セル影／折返し・重要ラベル省略・ページ横スクロール／画面ごとの色・余白・角丸の直書き／金融用途の残高・決済・イラストの流用。
