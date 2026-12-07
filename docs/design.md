# ダーツ ハウストーナメント管理Webアプリ 設計書

2026-12-01

## 1. 概要

紙の対戦表をやめ、参加者全員が自分のスマホで「組み合わせ・試合順・結果・順位・トーナメント表」をリアルタイムに見て、試合後にその場で結果を入力できるWebアプリを作る。本書はClaude Codeがそのまま実装に着手できる粒度で、仕様・アルゴリズム・データ構造・実装順序を定義する。

### 1.1 現状の課題と解決策

| 現状の課題 | 本アプリでの解決 |
| --- | --- |
| 紙に手書きで管理している | 全データをクラウドDBで管理し、店舗スタッフは管理画面から操作 |
| 全員が紙まで結果を報告しに行く必要がある | 試合後、参加者が自分のスマホから結果を入力（大会PINで本人確認） |
| 紙がお酒で濡れて読めなくなる | 紙を廃止。店内TV用の「掲示モード」で大画面表示も可能 |
| 紙の前に人が集まり、全員が見られない | 大会URL（QRコード）を開けば、店内のどこからでも閲覧可能 |

### 1.2 ゴール（MVPで必ず実現すること）

1. 離れた場所からでも全員がスマホで大会状況を見られる（ログイン不要・アプリ不要）
2. 試合後、参加者がスマホから結果を入力でき、2秒以内に全員の画面へ反映される
3. 試合進行順が見られ、進行中の試合は色が変わる
4. ロビン数・各ロビン上限人数・1チームあたりの試合数を設定すると、ロビン表と「×（対戦なし）」が自動生成される
5. 勝数・負数・勝ちLEG・負けLEG・直接対決などのルールで順位が自動計算される
6. ロビン順位から決勝トーナメントが自動で組まれ、敗者はグレーアウトされる
7. エントリー方式を2種類サポートする（①参加者のペア自己エントリー＋当日組み合わせ、②店舗が事前に全て入力）

### 1.3 スコープ外（MVPでは作らない）

- ダーツの点数計算（カウントアップ・501の残り点計算など）。スコアラーは既存のマシンやn01を使う前提
- ダブルイリミネーション、敗者復活戦、ハンデ戦（将来拡張として16章に記載）
- 決済・エントリー料金の徴収

### 1.4 ベンチマーク

[n01 Tournament](https://n01darts.com/n01/tournament/) を参考にする。公開ページから確認できたのは、大会のステータスが「準備中 → エントリー受付中 → 組み合わせ作成中 → 進行中 → 完了」の5段階で管理されている点。本アプリも同じ考え方で大会のライフサイクルを状態管理する（4章）。n01の機能詳細はJavaScript描画のため本書作成時に確認できなかったので、実装前に店舗側で実機を触って差分を確認することを推奨する。

本アプリがn01に対して重視する差別化点は次の3つ。

- **ハウストーナメント特化の簡単さ**：店舗スタッフ1人が飲食業務の合間に回せる操作量
- **部分ロビン（×入りロビン表）を標準サポート**：「7チームで各4試合」のような運用を設定だけで実現
- **お店のTVに映す掲示モード**：スマホを見ない人にも状況が伝わる

## 2. 用語定義

コード上の命名もこの表の英語名に統一する。

| 用語 | コード上の名前 | 意味 |
| --- | --- | --- |
| 大会 | tournament | 1回のハウストーナメント。予選ステージと決勝ステージを持つ |
| チーム | team | 試合の単位。ダブルス（2人ペア）が標準。シングルス大会では1人チーム |
| 選手 | player | チームに所属する個人。表示名のみ保持 |
| ステージ | stage | 予選（round\_robin）または決勝（single\_elimination） |
| ロビン / 予選グループ | group | 予選の組。A組・B組…と命名 |
| フルロビン | full round robin | グループ内の全チームと1回ずつ対戦する方式 |
| 部分ロビン | partial round robin | 1チームあたりの試合数がグループ内対戦相手数より少ない方式。対戦しない組み合わせはロビン表で塗りつぶす（記号は置かない） |
| 対戦なし（塗りつぶし） | excluded pair | 部分ロビンで対戦しない組み合わせ。マスを塗りつぶす（記号なし）。対角線（自分自身）は斜線で区別する。なお○＝勝ち・×＝負けなので、対戦なしに×は使わない |
| 試合 | match | 2チームの対戦。LEG数で勝敗を決める |
| LEG | leg | 1ゲーム（501やクリケットなど）。試合は複数LEGで構成される |
| 試合形式 | match format | 「2LEG先取（Best of 3）」または「固定LEG数（例：全3LEG実施）」 |
| 試合順 | match order / sequence | 大会全体で通しの試合番号。進行順として表示する |
| ボード | board | ダーツマシン（台）。試合はボードに割り当てて進行する |
| 不戦勝 / BYE | bye | トーナメントで相手がいない枠。自動で次ラウンドへ進む |
| 不戦敗 / 棄権 | walkover / withdrawal | 途中棄権したチームの残り試合の扱い |
| 大会PIN | input PIN | 結果入力に必要な4〜6桁の数字。店内掲示で参加者に共有する |
| 掲示モード | screen mode | 店内TV向けの自動切替・大きな文字の表示画面 |

## 3. ユーザーロールと権限

参加者にはアカウント登録を求めない。閲覧はURLを知っていれば誰でも可能、結果入力は「大会PIN＋自分のチーム選択」で行う。ログインが必要なのは店舗スタッフだけ。

### 3.1 ロール

| ロール | 認証方法 | できること |
| --- | --- | --- |
| 店舗オーナー | メール＋パスワード（Supabase Auth） | 店舗設定、スタッフ招待、すべての大会操作 |
| 店舗スタッフ | メール＋パスワード（Supabase Auth） | 大会の作成・編集・進行管理・結果修正 |
| 参加者（入力可） | 大会PIN＋自分のチームを選択 → 端末にセッションCookie | 閲覧、自チームの試合結果入力、試合開始ボタン |
| 閲覧者 | 不要（公開URL） | 閲覧のみ |

### 3.2 参加者の本人確認フロー

静的ホスティング（11章）のため、本人確認はサーバーのCookieではなくDBの関数と端末のlocalStorageで行う。

1. 参加者が大会URL（QRコード）を開く。閲覧はこの時点で可能
2. 結果入力しようとすると「大会PIN」の入力を求められる（店内に掲示）
3. ブラウザがDBの `verify_pin(slug, pin, client_id)` を呼ぶ。大会が group_stage / knockout のときだけ受け付ける。PINが正しければ、サーバー側（DB関数内）でランダムな参加者トークンを発行し、そのハッシュと `tournament_id`・有効期限（`event_date` の翌日 05:00 JST）をDBに保存して、トークンの平文だけをブラウザに返す。誤PIN・ロック中は例外ではなく `{ ok:false }` を返し、失敗回数の更新をコミットする
4. ブラウザはトークンを `localStorage` に保存する。以後の結果入力RPCは毎回このトークンを引数で渡す。DB側はトークンのハッシュを照合して本人確認する（PIN再入力不要）
5. 「あなたのチームは？」と一覧から自分のチームを選ぶ。選択結果もlocalStorageに保存し、間違えたら「チームを変更」から選び直せる（トークンは有効なままなのでPIN再入力は不要）

トークンは署名付きCookieの代わりであり、HttpOnly CookieのようにXSSから保護されない。被害を小さくするため、トークンの権限は「1大会・結果入力のみ」に限定し、有効期限を大会当日中に区切る（14章）。

### 3.3 結果入力の権限設定（大会ごとに選択）

| 設定値 | 内容 | 推奨シーン |
| --- | --- | --- |
| own\_team（既定） | 自チームが出場する試合のみ入力可 | 通常のハウストーナメント |
| anyone\_with\_pin | PINを知っていれば誰でもどの試合も入力可 | 審判（マーカー）が入力する運用 |
| admin\_only | スタッフのみ入力可 | 参加者のスマホ操作が難しい大会 |

### 3.4 誤入力・不正入力への対策

- すべての入力・修正は `result_logs` に「誰が・いつ・何を・どう変えたか」を記録する
- 一度確定した結果を参加者が上書きすることはできない。修正はスタッフのみ（参加者には「スタッフに修正を依頼」ボタンを表示し、管理画面に通知）
- 提出前に必ず「相手チームと確認をしてください。結果を提出しますか？」のポップアップを出す。両チームが同じ画面を見て口頭で確認してから「提出する」を押し、提出した時点で確定する（10.5節）。相手チームが自分の端末で承認しないと確定しない仕組みは設けない
- PIN入力は端末ごとに5回失敗で10分ロック（レート制限）

## 4. 大会運営フロー全体像

エントリー方式は2種類あるが、違うのは「チームがどう登録されるか」だけで、組み合わせ作成から先の流れは共通にする。実装も共通部分を1本にし、方式の違いは登録画面と状態遷移の入口だけに閉じ込める。

```mermaid
flowchart TD
  S[大会を作成し、エントリー方式を選ぶ] -->|方法①| E1[参加者がスマホでペアを登録<br>QRコードからエントリーフォームへ]
  E1 --> E2[受付締切・当日の来場チェック<br>来場したチームだけで組む]
  S -->|方法②| A1[店舗が全チームを事前に入力<br>前日までに組み合わせ公開も可]
  E2 --> D[組み合わせ作成：ロビン分けと×を自動配置<br>状態：組み合わせ作成中]
  A1 --> D
  D --> P[確定して公開：全員のスマホに表示]
  P --> G[予選進行：呼び出し → 試合中 → 結果入力<br>状態：予選進行中]
  G -->|全試合が終わるまで繰り返す| G
  G --> F[予選確定：順位を自動計算、同率は抽選]
  F --> B[決勝トーナメントを自動生成して確定]
  B --> K[決勝進行：敗者はグレーアウト<br>状態：決勝進行中]
  K --> Z[優勝決定・大会完了<br>状態：完了]
```

方法①は参加者自身がペアを登録し当日に組み合わせを作り、方法②は店舗が事前に入力して組み合わせまで公開しておける。合流後はどちらも同じ画面・同じ処理で進む。

| 比較項目 | 方法① 自己エントリー＋当日組み合わせ | 方法② 店舗が事前に全入力 |
| --- | --- | --- |
| チームの登録者 | 参加者（エントリーフォーム） | 店舗スタッフ（管理画面・一括貼り付け） |
| 組み合わせを作る時期 | 当日、受付締切後 | 事前（前日までに公開も可） |
| グループ分け | 自動（ランダム／スネーク）＋手動調整 | 自動または手動で自由に |
| 当日欠席への対応 | 来場チェック済みのチームだけで組む | 棄権処理（F-806）で対応 |
| 向いている大会 | 飛び入り参加が多い定例ハウストーナメント | 招待制・事前予約制の大会 |
| 大会ステータスの経路 | 準備中 → エントリー受付中 → 組み合わせ作成中 → … | 準備中 → 組み合わせ作成中 → … |

## 5. 機能要件詳細

機能IDはテストやコミットメッセージで参照する。優先度 Must はMVP必須、Should はMVP後すぐ、Could は将来。

### 5.1 大会作成・設定（管理者）

| ID | 機能 | 優先度 | 仕様 |
| --- | --- | --- | --- |
| F-101 | 大会基本情報 | Must | 大会名、開催日、開始時刻、会場メモ、お知らせ文。公開URLスラッグは自動生成（推測困難な8文字） |
| F-102 | チーム人数 | Must | ダブルス（2人）／シングルス（1人）を選択。既定はダブルス |
| F-103 | エントリー方式 | Must | ①自己エントリー（self\_entry）／②店舗入力（admin\_entry）を選択。②でも後から①の受付を開くことは可能 |
| F-104 | 予選設定 | Must | ロビン数、各ロビンの人数上限、1チームあたり試合数、グループ分け方式（6章） |
| F-105 | 試合形式 | Must | 予選（ロビン）は「N LEG先取」または「固定N LEG」を設定。**決勝トーナメントはLEGを扱わず勝敗のみ**（ユーザー決定 2026-12・選択肢B。F-502参照） |
| F-106 | 順位決定ルール | Must | タイブレーク項目の順序をドラッグで並べ替え（7章）。既定値あり |
| F-107 | 決勝設定 | Must | 各ロビン上位何チームが進出か、ワイルドカード枠、3位決定戦の有無、組み合わせ方式（8章） |
| F-108 | ボード設定 | Must | ボード数と名称（例：1番台〜4番台）。ロビン専用ボードの割当も可（9章） |
| F-109 | 入力権限・PIN | Must | 3.3節の権限、大会PIN（自動生成・変更可） |
| F-110 | 大会の複製 | Should | 過去大会の設定を引き継いで新規作成（毎月の定例大会向け） |

### 5.2 エントリー

| ID | 機能 | 優先度 | 仕様 |
| --- | --- | --- | --- |
| F-201 | 自己エントリーフォーム（方法①） | Must | 公開URL／QRから、チーム名（任意）、選手1名前、選手2名前、レーティング・クラス（任意）、連絡用メモ（任意）を入力。締切日時と定員を設定可 |
| F-202 | エントリー完了画面 | Must | 受付番号と「エントリー内容の確認・取消用URL」を表示。取消は締切まで可 |
| F-203 | 重複チェック | Should | 同じ選手名の組がすでにある場合は警告（登録は可能） |
| F-204 | 店舗による手入力（方法②） | Must | 管理画面でチームを1件ずつ追加・編集・削除 |
| F-205 | 一括貼り付け | Should | 「選手1,選手2」形式のテキストを複数行貼り付けて一括登録（Excel・LINEからのコピペ想定） |
| F-206 | 当日受付（チェックイン） | Must | 各チームに「来場済」フラグ。組み合わせ作成時は来場済のみ対象にするオプション |
| F-207 | キャンセル待ち | Could | 定員超過分を待機リストに入れる |

### 5.3 組み合わせ作成

| ID | 機能 | 優先度 | 仕様 |
| --- | --- | --- | --- |
| F-301 | 自動グループ分け | Must | ランダム／レーティング順スネーク（強さを均等化）／エントリー順。シード値を保存し再現可能にする |
| F-302 | 手動グループ分け | Must | チームをドラッグ&ドロップで別グループへ移動、グループ内で入れ替え。スマホではタップ選択→移動先タップ |
| F-303 | 対戦カード自動生成 | Must | 各グループの人数と試合数から対戦カード（×の位置）を自動生成（6章） |
| F-304 | ×の再抽選 | Should | 「×の位置を引き直す」ボタン。手動で特定の組み合わせを×に指定することも可 |
| F-305 | プレビューと確定 | Must | 確定前は参加者に非公開。「確定して公開」で参加者画面に反映。確定後のグループ変更は、該当グループに結果が1件もない場合のみ可 |
| F-306 | 事前作成（方法②） | Must | 開催日より前に組み合わせまで確定・公開できる。当日欠席が出た場合は F-806 で処理 |

### 5.4 閲覧（参加者・全員）

| ID | 機能 | 優先度 | 仕様 |
| --- | --- | --- | --- |
| F-401 | リアルタイム反映 | Must | 誰かが結果を入力すると全員の画面が2秒以内に自動更新（再読み込み不要） |
| F-402 | 進行状況ビュー | Must | ボードごとの「いま試合中」と「次に呼ばれる試合」を一覧表示 |
| F-403 | ロビン表 | Must | グループタブ切替。行×列のマトリクスに勝敗とLEGスコア、×、進行中セルの強調（10章） |
| F-404 | 順位表 | Must | 順位、チーム、試合数、勝、負、勝ちLEG、負けLEG、LEG差、残り試合数。未消化なら「暫定」と表示 |
| F-405 | 試合一覧（進行順） | Must | 通し番号順。状態で色分け。「自分の試合だけ」フィルタ |
| F-406 | トーナメント表 | Must | ブラケット表示。敗者グレーアウト、勝ち上がり線を強調、進行中の試合を色付け |
| F-407 | マイチーム | Must | 自チームを選ぶと、次の試合（対戦相手・ボード・あと何試合後か）を最上部に固定表示 |
| F-408 | 掲示モード | Should | 店内TV向け。進行状況→各ロビン→トーナメントを15秒ごとに自動切替、大きい文字 |
| F-409 | 呼び出し通知 | Could | 自チームの試合が呼ばれたらブラウザ通知（PWA・許可制） |

### 5.5 結果入力

| ID | 機能 | 優先度 | 仕様 |
| --- | --- | --- | --- |
| F-501 | 試合開始 | Must | 呼び出された試合で参加者またはスタッフが「試合開始」を押すと「進行中」になり色が変わる。設定で「呼び出し＝進行中」にもできる |
| F-502 | スコア入力 | Must | **ロビン**：取ったLEGをLEGごとにラジオで選択し、先取形式は決着したLEG以降を自動グレーアウト（結果としてLEGスコアを記録。星取表 F-403 のLEG列と整合）。**決勝トーナメント**：LEGは扱わず「勝ったチームをタップするだけ」（ユーザー決定 2026-12・選択肢B）。いずれも確認ポップアップ「相手チームと確認をしてください。結果を提出しますか？」（10.5節） |
| F-503 | 入力バリデーション | Must | 先取形式：勝者がちょうど先取数、敗者は先取数未満。固定形式：合計＝固定LEG数（固定LEG数は必ず奇数なので必ず勝敗が付く）。引き分けは存在しない |
| F-504 | 同時入力の競合防止 | Must | 両チームが同時に入力しても先着1件のみ確定。後の入力者には「すでに入力済み：2-1」と表示 |
| F-505 | 確定後の自動処理 | Must | 順位再計算、次の試合の呼び出し候補更新、トーナメントでは勝者を次の枠へ自動配置 |
| F-506 | LEG詳細入力 | Could | LEGごとの勝者・スタッツ（80%・PPD・MPR）入力。タイブレークのスタッツ項目に使える |

### 5.6 進行管理（管理者）

| ID | 機能 | 優先度 | 仕様 |
| --- | --- | --- | --- |
| F-801 | 進行ダッシュボード | Must | ボード一覧（空き／試合中）と待機キュー。空きボードに次の試合を「呼び出し」 |
| F-802 | 自動呼び出し | Should | 試合終了でボードが空いたら、キューの先頭で両チームとも空いている試合を自動で呼び出す |
| F-803 | 結果修正 | Must | 任意の試合の結果を修正・取消。トーナメントで次の試合が開始済みの場合は警告し、先に後続を取り消す必要がある |
| F-804 | 順位の手動決定 | Must | 同率で決着しない場合に、抽選ボタン（乱数・記録付き）または手動並べ替えで確定（7.5節） |
| F-805 | 予選確定→決勝生成 | Must | 全予選試合が終わったら「予選を確定して決勝を作る」。未消化があれば警告 |
| F-806 | 棄権・欠席処理 | Must | チームを棄権にすると、未消化試合を「不戦敗（0-先取数）」または「無効（順位計算から除外）」のどちらかで処理（大会設定で選択） |
| F-807 | QRコード・PIN表示 | Must | 大会URLのQRと大会PINを大きく表示・印刷できる画面 |
| F-808 | 操作ログ閲覧 | Should | result\_logs の時系列表示 |
| F-809 | 結果のエクスポート | Should | 最終順位・全試合結果をCSVでダウンロード |

## 6. ロビン試合割当（バッテン）アルゴリズム

管理者が「ロビン数」「各ロビンの人数上限」「1チームあたり試合数」を選ぶと、各グループの対戦カードが自動で決まり、対戦しない組み合わせはロビン表で塗りつぶす（記号は置かない）。7チームで4試合なら、各行に塗りつぶしが2つ入る（7−1−4＝2）。結果が付いたマスは○（勝ち）／×（負け）で示す。

### 6.1 設定値と入力チェック

| 設定 | 型 | 既定値 | チェック |
| --- | --- | --- | --- |
| ロビン数 G | 整数 1〜16 | 参加数÷5（切上げ） | G × 上限 ≥ 参加チーム数。満たさなければ「あと◯チーム入りません」と表示 |
| 人数上限 C | 整数 3〜12 | 6 | 各グループの実人数 ≤ C |
| 試合数 k | 整数 1〜(n−1) | n−1（フルロビン） | k > n−1 のグループは自動で n−1 に丸めて警告 |
| 人数の配分 | 均等 / 上限まで詰める | 均等 | — |
| 振り分け方 | ランダム / レーティング順スネーク / エントリー順 | ランダム | ランダムは乱数シードを保存し再現可能にする |

人数の配分「均等」は、T チームを G 組に分けるとき、先頭の (T mod G) 組を ⌊T/G⌋+1 人、残りを ⌊T/G⌋ 人にする。例：26チーム・4組 → 7, 7, 6, 6。「上限まで詰める」は先頭から C 人ずつ詰める（例：上限7 → 7, 7, 7, 5）。

設定画面では、確定前にグループごとのプレビューを出す。

| 組 | 人数 n | 試合数 k | 1行あたりの× | グループ内総試合数 |
| --- | --- | --- | --- | --- |
| A | 7 | 4 | 2 | 14 |
| B | 7 | 4 | 2 | 14 |
| C | 6 | 4 | 1 | 12 |
| D | 6 | 4 | 1 | 12 |

総試合数は n × k ÷ 2。1行あたりの×は n − 1 − k。

### 6.2 全員同じ試合数にできないケース

人数 n と試合数 k が両方とも奇数だと、n × k が奇数になり、全員を同じ試合数にすることは数学的に不可能。例：7チームで各3試合。この場合は次の警告を出し、管理者の了承で進める。

> 「A組（7チーム）は全員3試合にできません。1チームだけ2試合になります。」［このまま作成］［試合数を変更］

試合数が少ないチームは順位計算で不利にならないよう、7章の「勝率」基準を自動で有効にする。

### 6.3 生成アルゴリズム（巡回グラフ方式）

チームを円周上に並べ、「隣から順に k/2 人ずつ」と対戦させる方式。必ず解が出て、計算は一瞬で、全員の試合数が揃う。最後に席順をランダムに入れ替えるので、×の位置は毎回変わる。

```ts
// packages/domain/src/roundRobin/buildPairs.ts
// n: グループ人数, k: 1チームあたり試合数, rng: シード付き乱数
// 戻り値: 対戦するペアの配列（チームの席番号 0..n-1）
export function buildPairs(n: number, k: number, rng: Rng): Pair[] {
  if (k >= n - 1) return allPairs(n);            // フルロビン（×なし）
  const edges = new PairSet();
  const half = Math.floor(k / 2);
  for (let i = 0; i < n; i++)
    for (let d = 1; d <= half; d++) edges.add(i, (i + d) % n);
  if (k % 2 === 1) {
    if (n % 2 === 0) {
      // 偶数人数: 真向かいの相手を1人追加
      for (let i = 0; i < n / 2; i++) edges.add(i, i + n / 2);
    } else {
      // 奇数人数×奇数試合: 距離 m=(n-1)/2 の辺がつくる長さnの閉路から
      // 1本おきに (n-1)/2 本だけ追加 → 1チームだけ k-1 試合になる
      const m = (n - 1) / 2;
      let v = 0;
      for (let c = 0; c < m; c++) { edges.add(v, (v + m) % n); v = (v + 2 * m) % n; }
    }
  }
  const seat = shuffle(range(n), rng);          // 席番号をランダムに入れ替え
  return edges.toArray().map(([a, b]) => [seat[a], seat[b]]);
}
```

生成後に必ず検証する：重複ペアなし、自己対戦なし、各チームの試合数が k（奇数×奇数の場合は1チームだけ k−1）。検証に失敗したら例外を投げる（ユニットテストで全ての n=3〜12, k=1〜n−1 を網羅）。

### 6.4 生成例：7チーム・各4試合（席入替え前）

○＝対戦あり、×＝対戦なし、＼＝自分自身。各行に×が2つ、総試合数14。

|  | 1 | 2 | 3 | 4 | 5 | 6 | 7 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | ＼ | ○ | ○ | × | × | ○ | ○ |
| 2 | ○ | ＼ | ○ | ○ | × | × | ○ |
| 3 | ○ | ○ | ＼ | ○ | ○ | × | × |
| 4 | × | ○ | ○ | ＼ | ○ | ○ | × |
| 5 | × | × | ○ | ○ | ＼ | ○ | ○ |
| 6 | ○ | × | × | ○ | ○ | ＼ | ○ |
| 7 | ○ | ○ | × | × | ○ | ○ | ＼ |

### 6.5 手動調整

- 「×を引き直す」：乱数シードを変えて再生成（結果が1件でも入ったグループは不可）
- 「×を手動指定」：ロビン表のセルをタップして ○/× を切替。切替後、各チームの試合数を行末に表示し、k と違うチームを赤字で警告する（保存は可能）
- ×の情報は専用テーブルを持たない。「グループ内の全ペアのうち match が存在しないペア」を×として表示する

## 7. 順位決定アルゴリズム（タイブレーク）

順位は「勝数 → 負数 → 勝ちLEG数 → 負けLEG数 → 直接対決 → 抽選（または管理者決定）」の順で自動決定する。この順序は大会ごとにドラッグで並べ替え・追加・削除できる。決着しなかったチームは同順位として表示し、管理者に「同率あり」を通知する。

### 7.1 集計値

各チームについて、確定済み（completed / walkover）の予選試合から次を集計する。

| 項目 | キー | 定義 |
| --- | --- | --- |
| 試合数 | played | 確定済み試合数 |
| 勝数 | wins | 勝った試合数 |
| 負数 | losses | 負けた試合数 |
| 勝ちLEG数 | legsWon | 全試合で取ったLEGの合計 |
| 負けLEG数 | legsLost | 全試合で取られたLEGの合計 |
| LEG差 | legDiff | legsWon − legsLost |
| 勝率 | winRate | wins ÷ played。played=0 なら 0 |
| LEG取得率 | legRate | legsWon ÷ (legsWon + legsLost) |
| 残り試合 | remaining | 予定試合数 − played |

### 7.2 選択できる順位決定項目

| キー | 表示名 | 比較 | 既定の並び |
| --- | --- | --- | --- |
| wins | 勝数 | 多い方が上 | 1 |
| losses | 負数 | 少ない方が上 | 2 |
| legsWon | 勝ちLEG数 | 多い方が上 | 3 |
| legsLost | 負けLEG数 | 少ない方が上 | 4 |
| headToHead | 直接対決 | 7.3節 | 5 |
| legDiff | LEG差 | 大きい方が上 | 任意 |
| winRate | 勝率 | 高い方が上 | 任意（自動置換あり） |
| legRate | LEG取得率 | 高い方が上 | 任意 |
| stats | スタッツ平均（80%/PPD/MPR） | 高い方が上 | 任意（F-506 実装後） |
| manual | 抽選・管理者決定 | 7.5節 | 常に最後（削除不可） |

自動置換ルール：同じグループ内でチームごとの予定試合数が異なる場合（6.2節のケースや棄権）、wins を winRate、losses を「負け率」、legsWon/legsLost を legRate に自動で置き換える。置き換えたことは順位表の下に注記する。

### 7.3 直接対決の判定

- **2チームが並んだ場合**：その2チームの試合があれば勝者が上（引き分けは存在しない）。対戦していない（対戦なし）なら、この項目では決まらず次の項目へ進む
- **3チーム以上が並んだ場合**：並んだチーム同士の試合だけで「ミニリーグ」を作り、ミニリーグ内の勝数 → ミニリーグ内のLEG差の順で比べる
  - 一部のチームだけが抜け出した場合、残ったチーム同士で直接対決をもう一度やり直す（再帰）。例：3チーム中1チームが抜け出し2チームが残る → その2チームの直接対決を見る
  - 部分ロビンで並んだチーム同士に未対戦（×）の組がある場合、ミニリーグは不完全になる。既定では不完全なミニリーグは使わず次の項目へ進む（設定で「不完全でもミニリーグの勝率で比べる」に変更可）

### 7.4 アルゴリズム

```ts
// packages/domain/src/standings/computeStandings.ts
export function computeStandings(
  teams: TeamId[], matches: MatchResult[], criteria: Criterion[], overrides: RankOverride[]
): StandingRow[] {
  const stats = aggregate(teams, matches);              // 7.1 の集計
  const ordered = resolve(teams, criteria, 0);
  return assignRanks(ordered, stats);                   // 同率は同じ順位番号

  // 並んだチーム集合 tied を、criteria[i] 以降の項目で順序付けする
  function resolve(tied: TeamId[], criteria: Criterion[], i: number): TeamId[][] {
    if (tied.length <= 1) return [tied];
    if (i >= criteria.length) return applyOverrides(tied, overrides); // 決着せず → manual
    const c = criteria[i];
    const buckets = c.key === 'headToHead'
      ? splitByHeadToHead(tied, matches)                // 7.3（内部で再帰）
      : splitByValue(tied, t => stats[t][c.key], c.direction);
    if (buckets.length === 1) return resolve(tied, criteria, i + 1); // この項目では差がつかない
    return buckets.flatMap(b => resolve(b, criteria, i + 1));        // 差がついた塊ごとに次の項目へ
  }
}
```

各チームの順位行には「どの項目で順位が決まったか（decidedBy）」を持たせ、順位表で「直接対決で上位」などと小さく表示する。参加者の「なぜこの順位？」という問い合わせを減らすため。

### 7.5 決着しない場合（抽選・管理者決定）

- 決着しないチームは同じ順位番号（例：「3位タイ」）で表示し、管理画面に「A組 3位タイ（2チーム）」と通知する
- 通知は、その同率が決勝進出ラインにかかる場合は赤（要対応）、かからない場合は灰色（任意）にする
- 管理者の選択肢：
  1. **抽選**：サーバー側で暗号論的乱数を使い順序を決定。結果と実行者・時刻を rank\_overrides に記録し、参加者画面に「抽選で決定」と表示
  2. **手動並べ替え**：その場でじゃんけん・ブル投げ等で決めた結果をドラッグで入力
  3. **順位決定戦を追加**：該当チーム同士の追加試合を作成し、その勝敗で決定（Should）
- 予選の結果が後から修正された場合、rank\_overrides は無効化して再度判定する（管理者に再確認を促す）

### 7.6 具体例：3すくみ

| チーム | 勝 | 負 | 勝ちLEG | 負けLEG | 直接対決 |
| --- | --- | --- | --- | --- | --- |
| A | 3 | 1 | 7 | 4 | Bに2-1で勝ち、Cに1-2で負け |
| B | 3 | 1 | 7 | 4 | Cに2-1で勝ち、Aに1-2で負け |
| C | 3 | 1 | 7 | 4 | Aに2-1で勝ち、Bに1-2で負け |

勝数から負けLEG数まで全て同じで、ミニリーグでも全員1勝1敗・LEG差0。直接対決でも決まらないため「同率」となり、7.5節の抽選または順位決定戦で決める。この例はユニットテストに必ず含める。

## 8. 決勝トーナメント自動生成

予選が確定すると、各ロビンの上位チームから決勝トーナメントを自動で組む。既定は「同じロビン出身のチームができるだけ遅いラウンドまで当たらない」シード配置で、管理者はプレビュー上で入れ替えてから確定する。

### 8.1 設定

| 設定 | 既定値 | 説明 |
| --- | --- | --- |
| 各ロビンの進出数 M | 2 | 各組の上位 M チームが進出 |
| ワイルドカード数 W | 0 | M+1 位のチームのうち、組をまたいで成績上位 W チームを追加で進出させる |
| 組み合わせ方式 | 標準シード | 標準シード / クロス固定 / 抽選 / 手動 |
| 3位決定戦 | なし | ありの場合、準決勝の敗者同士で実施 |
| 試合形式 | 予選と同じ | ラウンドごとに上書き可（例：決勝のみ 3LEG先取） |

進出数 Q = G × M + W。トーナメント枠 S は Q 以上の最小の2のべき乗（例：Q=10 → S=16）。S − Q 枠が BYE（不戦勝）になり、上位シードから順に割り当てる。

### 8.2 組をまたいだ成績比較（シード順の決め方）

シード順は「予選の順位が上のチームほど上位」が原則。同じ順位同士（例：各組の1位同士）は次の順で比べる。組ごとに人数や試合数が違ってもぶれないよう、すべて率で比較する。

1. 勝率（高い方が上）
2. 1試合あたりLEG差（大きい方が上）
3. LEG取得率（高い方が上）
4. 組の名前順（A組が上）。ここまで並んだら抽選でもよいが、運用上は名前順で十分

ワイルドカードも同じ比較で選ぶ。

### 8.3 標準シード方式のアルゴリズム

1. シード表を作る：全組の1位をシード順に並べ、続いて全組の2位、…、最後にワイルドカード
2. 枠番号の標準順序を作る（S=8 なら 1,8,4,5,2,7,3,6 の並び。1位シードと最下位シードが1回戦で当たる一般的な配置）
3. シード表の上から順に枠に入れる。ただし同じ順位帯（tier）のチームは、tier 内の空き枠の中から「同じ組のチームと当たるラウンドが最も遅くなる枠」を選ぶ
4. 2つの枠 p, q（0始まり）が当たるラウンドは floor(log2(p XOR q)) + 1 で計算できる。1なら1回戦、log2(S) なら決勝
5. BYE はシード上位から順に、その相手枠を空にすることで実現する

```ts
// packages/domain/src/bracket/seedBracket.ts
export function meetingRound(p: number, q: number): number {
  return Math.floor(Math.log2(p ^ q)) + 1;
}
// tier ごとに、候補枠のうち「同組チームとの meetingRound の最小値」が最大になる枠を選ぶ。
// 同点ならシード標準順序で先に来る枠を選ぶ（決定的に動くこと）。
```

### 8.4 その他の組み合わせ方式

| 方式 | 内容 | 例（4組×上位2＝8チーム） |
| --- | --- | --- |
| クロス固定 | 組の順番で1位と隣の組の2位を当てる定番の配置 | A1-B2、C1-D2、B1-A2、D1-C2（上半分にA1とC1、下半分にB1とD1） |
| 抽選 | 同組回避のルールを守ったうえでランダム | 毎回変わる。乱数シードを保存 |
| 手動 | 空のブラケットにチームをドラッグで配置 | 店舗独自のルール向け |

### 8.5 確定後の進行

- 確定時に全ラウンドの試合（match）を作り、各試合に「勝者が進む次の試合と枠（next\_match\_id, next\_slot）」を設定する
- BYE の試合は作成と同時に完了扱い（walkover, is\_bye）にし、相手を次のラウンドへ自動で進める
- 結果確定時：勝者を次の試合の該当枠に入れる。3位決定戦ありなら準決勝の敗者を3位決定戦へ入れる
- 敗者は以後のブラケット表示でグレーアウト（文字色を薄く、取り消し線なし、チーム名横に負けたスコア）
- 結果修正時：次の試合がまだ「待機中」なら勝者を差し替えるだけ。次の試合が「試合中」以降なら修正をブロックし、「先に○○戦の結果を取り消してください」と表示する
- ラウンド名は残りチーム数から自動決定：決勝（2）、準決勝（4）、準々決勝（8）、それ以前は「1回戦」「2回戦」…
- 最終結果：優勝・準優勝・3位（3位決定戦なしなら3位タイ2チーム）・ベスト8 … を自動で表示

## 9. 試合進行順・ボード割当

試合順は組み合わせ確定時に「通し番号」として自動で決め、当日はその順番を基本に、空いたボードへ「両チームとも手が空いている一番早い試合」を割り当てていく。進行中の試合は色で区別し、参加者は「自分の試合があと何試合後か」を見られる。

### 9.1 グループ内のラウンド編成

- フルロビン：サークル方式（ベルガー表）で各ラウンドを作る。奇数人数なら各ラウンドで1チームが休み
- 部分ロビン：対戦ペアの一覧から貪欲法でラウンドを作る。各ラウンドでは1チーム1試合まで。ペアの選択順は「残り試合数が多いチームを含むペア」を優先し、全チームの試合消化ペースを揃える
- 同じチームが2ラウンド連続で試合をする回数が最小になるよう、ラウンド内の順番を並べ替える（休憩時間の確保）

### 9.2 大会全体の通し番号

各グループの第1ラウンドを A組→B組→C組… の順に並べ、次に第2ラウンドを同様に並べる。こうして付けた番号が「第◯試合」として表示される進行順になる。決勝トーナメントは確定時に1回戦の上の山から順に番号を続けて振る。

### 9.2b 台数の指定と進行表（タイムテーブル）の自動作成

大会作成ウィザードの最初の方で「回す台数」（1〜16台）、「1試合の目安（分）」、「開始時刻」を入力する。組み合わせ確定時に、台数に合わせて進行表（巡＝ラウンド、台＝ボード、予定開始時刻）を自動で作る。決勝トーナメントも同じ台数で進行表を作る。

進行表のルール:
- 1巡＝最大で台数分の試合。同じチームが同じ巡に2試合入らない
- 同じチームが2巡続けて試合をしないように並べる（無理な場合は連続回数を最小にする）
- グループ専用台（9.3）の設定があれば、その台にはそのグループの試合だけを入れる
- 各試合に「巡」「台」「予定開始時刻」を持たせ、巡の数と終了見込み時刻（開始時刻＋巡数×目安分）を表示する
- 確定前は、台数や目安時間を変えるとその場で作り直してプレビューに反映する

当日は進行表の順番を基本にしつつ、9.4 のルールで空いた台に次の試合を呼ぶ。遅れが出たら予定開始時刻を実績に合わせて自動更新する。

進行表の生成は `packages/domain` の純粋関数 `buildTimetable(matches, boards, options)` で行う（乱数は引数の Rng）。戻り値は各試合に `{ round, boardId, plannedStartAt }` を割り当てた配列と、巡数・終了見込み。

### 9.3 ボード割当モード

| モード | 内容 | 向いている大会 |
| --- | --- | --- |
| 共用（既定） | 全ボードを全グループで共用。空いたボードにキューから次の試合を入れる | ボード数がグループ数より少ない、または多い一般的な大会 |
| グループ専用 | A組は1・2番台、B組は3・4番台のように固定 | グループごとに場所を分けたい大会 |

### 9.4 次に呼ぶ試合の選び方

ボードが空いたとき、待機中（pending）の試合を通し番号順に見て、次の条件を全て満たす最初の試合を候補にする。

1. 両チームとも、他の試合で「呼出中」「試合中」になっていない
2. グループ専用モードなら、そのボードの担当グループの試合である
3. 連戦回避がONなら、直前に試合を終えたチーム（終了から設定分数以内、既定3分）を含む試合は後回し。ただし他に候補がなければ選ぶ
4. トーナメントの試合は、両方の枠のチームが決まっている

自動呼び出し（F-802）がONならこの候補を自動で呼出中にする。OFFなら管理画面に「次の候補」として表示し、スタッフが「呼び出し」を押す。スタッフはキューの任意の試合を手動で先に呼ぶこともできる。

### 9.5 試合の状態と色

| 状態 | キー | 表示色（ライト/ダーク共通の意味） | 誰が変えるか |
| --- | --- | --- | --- |
| 待機 | pending | グレーの枠線のみ | 初期状態 |
| 次の試合 | （派生）キュー上位でボード数ぶん | 青の枠線＋「次」バッジ | 自動計算 |
| 呼出中 | called | 黄色の背景＋ボード名「2番台」 | スタッフ／自動呼び出し |
| 試合中 | in\_progress | オレンジの背景＋ゆっくり点滅するドット | 参加者「試合開始」／スタッフ |
| 終了 | completed | 薄い緑の背景、スコア表示 | 結果入力 |
| 不戦 | walkover | グレーの背景、「不戦」表示 | 棄権処理・BYE |
| 取消 | cancelled | 表示しない（ログのみ） | スタッフ |

状態遷移は pending → called → in\_progress → completed を基本とし、called → pending（呼出取消）、in\_progress → called（開始取消）、completed → pending（結果取消、スタッフのみ）を許す。色だけで区別しないよう、必ず文字ラベル（「試合中」など）も併記する。

### 9.6 「あと何試合後」の計算

マイチーム画面では、自チームの次の試合について「キュー上で前にある呼出可能な試合数 ÷ 稼働ボード数」を切り上げて「およそ◯試合後」と表示する。目安であることを明記する。

## 10. 画面設計

参加者画面はスマホ縦持ち（幅360〜430px）を最優先に設計し、管理画面はスマホとタブレットの両方で使えるようにする。暗いバー店内で片手・酔った状態でも誤操作しないことを設計の基準にする。

### 10.1 共通UIルール

- ダークとライトの両テーマを用意し、端末の設定（prefers-color-scheme）で自動切替（手動スイッチは付けない）。暗い店内ではダークが自動で選ばれる。`<meta name="theme-color">` もテーマごとに設定
- タップ領域は最小48×48px。結果入力の確定ボタンは高さ56px以上・画面下部固定
- 本文16px以上、スコア・順位は20px以上の太字
- 状態は色＋文字ラベルの両方で示す（9.5節）。色覚多様性に配慮し、勝敗は色に加えて「勝」「負」の文字も出す
- 画面上部に「最終更新 20:31:05」と接続状態ドット（緑＝リアルタイム接続中、灰＝再接続中）
- 下部タブナビ：進行 / ロビン / 試合 / トーナメント / マイ

### 10.2 画面一覧（ルーティング）

静的書き出しのため動的ルートは使わず、大会はクエリ文字列で指定する（`?s=<slug>`：参加者画面、`?id=<id>`：管理画面）。`trailingSlash: true` なので各ページは `.../index.html` として配信される。

| ID | パス | 画面 | 利用者 |
| --- | --- | --- | --- |
| P-01 | /t/?s=\<slug\> | 大会トップ（大会名・状態・お知らせ・各タブへの入口） | 全員 |
| P-02 | /t/live/?s=\<slug\> | 進行状況（ボード別の試合中・次の試合） | 全員 |
| P-03 | /t/groups/?s=\<slug\> | ロビン表＋順位表（グループタブ切替） | 全員 |
| P-04 | /t/matches/?s=\<slug\> | 試合一覧（通し番号順、状態フィルタ、自分の試合だけ） | 全員 |
| P-05 | /t/bracket/?s=\<slug\> | 決勝トーナメント表 | 全員 |
| P-06 | /t/me/?s=\<slug\> | マイチーム（次の試合、結果入力への導線） | 参加者 |
| P-07 | /t/report/?s=\<slug\>&m=\<matchId\> | 結果入力 | 参加者・スタッフ |
| P-08 | /t/entry/?s=\<slug\> | エントリーフォーム（方法①） | 誰でも |
| P-09 | /t/screen/?s=\<slug\>&k=\<screen\_token\> | 掲示モード（店内TV） | 店内TV |
| A-01 | /admin/login/ | ログイン | スタッフ |
| A-02 | /admin/ | 大会一覧・新規作成 | スタッフ |
| A-03 | /admin/t/setup/?id=\<id\> | 大会作成ウィザード（基本→形式→予選→決勝→順位ルール→ボード→入力権限） | スタッフ |
| A-04 | /admin/t/entries/?id=\<id\> | エントリー管理（追加・編集・削除・来場チェック・一括貼り付け） | スタッフ |
| A-05 | /admin/t/draw/?id=\<id\> | 組み合わせ作成（グループ分け・×調整・プレビュー・確定公開） | スタッフ |
| A-06 | /admin/t/run/?id=\<id\> | 進行ダッシュボード（ボード・キュー・呼び出し・結果修正・棄権） | スタッフ |
| A-07 | /admin/t/standings/?id=\<id\> | 順位確定・同率処理 | スタッフ |
| A-08 | /admin/t/bracket/?id=\<id\> | 決勝生成・プレビュー・入替・確定 | スタッフ |
| A-09 | /admin/t/share/?id=\<id\> | QR・PIN表示・印刷用 | スタッフ |

### 10.3 ロビン表（P-03）の表示仕様

- 列見出しは「1」「2」…の番号。行見出しは番号＋チーム名。ダブルス・トリオスは名前を縦に積んで中央揃え（横幅を節約）。スマホ幅に収まらない場合は1列目を固定して横スクロール
- 星取表の右端に 勝・負・順位 の列を付ける
- セルは2段表示：上段に記号、下段に行チームから見た LEG 数を「3 - 2」の形（ハイフンの前後に半角スペース、tabular-nums）
  - 試合が当たらないセル（自分自身・対戦なし）：斜線（`--border` の繰り返し斜線ハッチング、記号・数字なし）。どのチームが当たらないかは席順の規則で固定（ランダムにしない）。「裏と当たらない」設定では裏（反対の端：1-6・2-5・3-4）とだけ当たらず、自分自身の対角線と合わせて×（バッテン）になる。「×」記号は負けの意味なので使わない
  - 終了：上段に ○（勝ち）／×（負け）、下段にスコア。勝敗は色でなく文字で示す（勝ち＝太字）
  - 未消化：上段に試合番号「#19」。自分の次の試合はアクセントの枠で強調
  - 呼出中・試合中：9.5節の状態で示し、文字ラベルを併記
- セルをタップすると試合詳細（ボード、開始時刻、入力ボタン）をボトムシートで表示
- 自チームの行と列はアクセント背景（`--accent-bg`）で薄く示す
- 表の下に順位表：順位 / チーム / 勝 / 負 / 勝L / 負L / 残。進出圏内（上位M）は「決勝」の文字ラベル（左端の色帯は使わない）。未確定は「暫定」、同率は「3位タイ」、決定要因（勝ちLEG数で上位など）を小さく添える

### 10.4 トーナメント表（P-05）の表示仕様

初期表示は「線でつながったトーナメント表」。ラウンド別の一覧は第2のセグメント（「トーナメント表／ラウンドごと」）として残す。既定はトーナメント表。

**レイアウトの形（2種）**

- スマホ（〜767px）：左から右へ進む横型。ラウンドの枠を縦に積み、列を右へ送る。最後に「優勝」枠。列ごとにラウンド見出し（1回戦・準々決勝・準決勝・決勝…）を上部に置く。横スクロール（列の左端にスナップ）。右上に「全体を表示」ボタン＝画面幅に収まるよう縮小表示、拡大中は「元の大きさ」に切り替わる
- PC・タブレット（1024px〜）と P-09 掲示モード：左右対称。両側から中央へ収束し、中央に決勝＋優勝を置く

**出場者ピル（カプセル型）**

- 1試合＝出場者2人ぶんのピル（slot a/b）。角丸7pxの枠に出場者を1人ずつ置く（参考：一般的なトーナメント表ジェネレータの見た目）
- ピル内：左にシード表記（例：A1／B2）、右に LEG 数（tabular-nums）
- 進出・自分＝明るい枠（白フチ＋`--text`、自分は `--accent-solid` フチ＋`--accent-text`）。敗退・未定＝`--text-muted`＋細いグレー枠
- 試合中：`--live-solid` の枠＋「試合中 ◯番台」。対戦相手が未確定のスロットは「準決勝1の勝者」のように送り元を書く
- BYE（不戦勝）：「不戦勝」と表示し相手側は空欄、ただし線はつなぐ
- ピルをタップすると下部シートで詳細（ラウンド・結果・ボードなど。自分の試合なら「結果を入力」）

**線（勝ち上がり）**

- 1試合の2ピルを縦バーで束ね、勝者側＋onward を次の勝者ピルへ伸ばす
- 勝ち上がりの線＝**赤**（`--danger-solid` 2.5px）。まだ決まっていない線・敗者側・縦バー＝`--border` 1.5px
- 自分のチームの勝ち上がりだけは **青**（`--accent-solid`）で区別し、名前も `--accent-text`。初期表示でその位置へ自動スクロール

**3位決定戦**：本体のトーナメント表とは分けて、下に別掲する。

**位置計算**：ピルの座標と線の経路（横型・左右対称の2種）は packages/domain の純粋関数 `layoutBracket(matches, options)` で計算する。入力は各試合の round・posInRound・next_slot・decided・winnerSlot。ピルは HTML（スクリーンリーダー・選択可能）、線は1枚の SVG で重ねる。データ構造・DB は変更しない。

### 10.5 結果入力（P-07）の操作仕様

1. マイチーム画面の「結果を入力」または試合カードの「入力」をタップ
2. 大会PIN未認証ならPIN入力→チーム選択（3.2節）
3. 試合情報（第12試合・2番台・A 山田/佐藤 vs B 鈴木/高橋）を表示
4. スコア候補ボタンを並べる。2LEG先取なら「2-0」「2-1」「1-2」「0-2」。左が上段チーム
5. 選択すると確認ポップアップ「相手チームと確認をしてください。結果を提出しますか？」を表示（下表）。両チームでこの画面を見て、スコアと勝者が合っているか口頭で確認する
6. 「提出する」で確定→「提出しました」トースト→ロビン表/トーナメント表に戻る。他の人の画面には2秒以内に反映
7. すでに入力済みなら「この試合は 20:31 に 2-1 で入力済みです」と表示し、修正はスタッフへ依頼ボタン

確認ポップアップの仕様：

| 要素 | 内容 |
| --- | --- |
| 見出し | 相手チームと確認をしてください |
| 試合情報 | 第12試合・2番台 |
| スコア | 両チーム名とLEG数を大きく表示（例：山田/佐藤 2 − 1 鈴木/高橋） |
| 勝者 | 「山田/佐藤 の勝ち」と太字で表示。取り違えを防ぐ |
| 質問文 | 結果を提出しますか？ |
| ボタン | 左「戻る」（グレー）、右「提出する」（強調色・高さ56px以上） |
| 誤操作対策 | 背景タップでは閉じない。送信中は「提出する」を無効化して二度押しを防ぐ |

### 10.6 進行ダッシュボード（A-06）

- 上段：ボードカードを横並び（1番台：試合中 #12 A vs B 経過8分 ／ 2番台：空き［次を呼ぶ］）
- 中段：待機キュー（通し番号順、呼出可能なものを上に、呼出不可の理由「Aが試合中」を表示）
- 下段：最近の結果（修正・取消ボタン付き）と通知（修正依頼、同率発生）
- 主要操作は1タップ＋確認の2ステップ以内

### 10.7 掲示モード（P-09）

- 1920×1080の横長画面向け。ログイン不要だが、URLに表示専用トークンを付ける
- 進行状況 → 各ロビン表 → トーナメント表 を15秒ごとに自動切替（切替間隔は設定可）
- 画面隅に大会URLのQRコードを常時表示

## 11. 技術スタック・システム構成

Next.js（App Router・静的書き出し）＋Supabase（PostgreSQL・Realtime・Auth）＋GitHub Pages の構成とする。リアルタイム同期とリレーショナルなデータが両方必要で、小規模なら無料枠で運用でき、Claude Code が扱い慣れた組み合わせだから。ホスティングは Vercel ではなく GitHub Pages を使う（Vercel の無料 Hobby プランは商用利用不可のため、店舗運営という商用途では使えない）。バージョンは実装開始時点の安定版を使う。

GitHub Pages は静的ファイルしか配信できないため、サーバーを前提にした仕組み（Server Actions・Route Handlers・サーバー側Cookie）は使わない。アプリは静的HTML＋JavaScriptとして書き出し、ブラウザから直接 Supabase を呼ぶ。サーバーが無いぶん、権限確認・入力検証・PIN検証はすべてDB側（SECURITY DEFINER のRPC関数）で行う。

```mermaid
flowchart LR
  subgraph Browser[ブラウザ（静的アプリ＋packages/domain：対戦表・順位・ブラケット）]
    P1[参加者のスマホ：閲覧・結果入力]
    P2[スタッフの端末：管理画面・進行管理]
    P3[店内TV：掲示モード]
  end
  subgraph Pages[GitHub Pages：静的ファイル配信のみ]
    V1[HTML / JS / CSS]
  end
  subgraph Supabase
    S1[PostgreSQL：RLS・公開ビュー・SECURITY DEFINER のRPC] -->|トリガー| S2[Realtime：変更をBroadcast配信]
    S3[Auth：スタッフのログイン（ブラウザでJWT保持）]
  end
  Browser -->|静的ファイル取得 HTTPS| Pages
  Browser -->|anon key で SELECT（公開ビュー）／RPC 呼び出し| S1
  Browser -->|JWT でログイン| S3
  S2 -->|変更通知 → 各ブラウザが最新データを再取得| Browser
```

ブラウザからの書き込みは必ず SECURITY DEFINER のRPCを通って PostgreSQL に届く。RPCが呼び出し元の正当性（スタッフは `auth.uid()` の店舗所属、参加者は参加者トークン）を自分で確認してから書き込む。元テーブルへの直接の INSERT / UPDATE / DELETE はRLSで全て拒否する。変更は Realtime から全ブラウザに通知されて各自が再取得する。対戦表・順位・ブラケットの計算は packages/domain に集約し、ブラウザ内で実行する。ブラウザに渡す秘密情報は Supabase の URL と anon key だけで、service_role key はリポジトリにも Pages にも置かない。

### 11.1 採用技術

| 層 | 技術 | 用途・理由 |
| --- | --- | --- |
| 言語 | TypeScript（strict） | フロント・サーバー・ドメインロジックを同じ言語で書く |
| フレームワーク | Next.js App Router（`output: 'export'` で静的書き出し） | 画面。サーバー機能（Server Actions・Route Handlers）は使わない |
| UI | Tailwind CSS＋shadcn/ui | ダークテーマ、ボトムシート、ダイアログ |
| ドラッグ&ドロップ | dnd-kit | グループ分け・順位手動決定・ブラケット入替（タッチ対応） |
| データ取得 | TanStack Query | キャッシュ。Realtime通知でキャッシュを無効化して再取得 |
| バリデーション | Zod | ブラウザのフォーム検証。DB側のRPCでも必ず再検証する |
| DB | Supabase PostgreSQL | リレーショナルデータ、RLS、公開ビュー、SECURITY DEFINER のRPC関数 |
| Supabase接続 | supabase-js（ブラウザ） | anon key で公開ビューを SELECT、RPC を呼び出し、Realtime を購読 |
| リアルタイム | Supabase Realtime | 大会単位のチャンネルで変更通知を配信 |
| 認証 | Supabase Auth（スタッフ・ブラウザでJWT保持）＋参加者トークン（localStorage） | 3章 |
| ドメインロジック | 純粋なTypeScriptパッケージ（外部依存なし） | 対戦カード生成・順位計算・ブラケット生成・試合順。DBやUIに依存させない。ブラウザ内で実行 |
| テスト | Vitest＋fast-check、Playwright | ドメインの単体・性質テスト、スマホ幅のE2E |
| ホスティング | GitHub Pages | GitHub Actions で静的ビルドして公開（Vercel は Hobby プランが商用不可のため不採用） |
| その他 | qrcode、nanoid | QR生成、公開スラッグ生成 |

### 11.2 設計方針

- **ドメインロジックを分離する**：6〜9章のアルゴリズムはすべて `packages/domain` に純粋関数として実装し、入力と出力を型で定義する。乱数は引数で渡す（テストで再現できるように）
- **順位は保存しない**：順位表は試合結果から毎回計算する。保存するのは管理者の手動決定（rank\_overrides）と、予選確定時のスナップショットだけ。不整合を生まないため
- **書き込みはRPC経由のみ**：ブラウザからDBへの直接の INSERT / UPDATE / DELETE はRLSで全て拒否。書き込みは SECURITY DEFINER のRPC関数だけが行い、関数が呼び出し元の正当性を自分で確認する。サーバーが無いので、権限確認・入力検証はすべてこのRPC内で完結させる（クライアントの申告を信用しない）
- **呼び出し元の確認はDB側で**：スタッフ用RPCは `auth.uid()` が対象大会の店舗に所属するか（store\_members）を確認する。参加者用RPCは参加者トークン（3.2）を必須にし、トークンのハッシュ照合・有効期限・大会一致・入力権限（3.3）を確認する。操作者（result\_logs の actor）はクライアントの申告ではなくこの確認結果から決める
- **結果確定は1つのトランザクション**：結果の保存・勝者の次試合への配置・ログ記録をDB関数 `submit_match_result` 内でまとめて行い、途中失敗で中途半端な状態を残さない
- **読み取りは公開**：公開済み大会のデータは anon キーで SELECT 可能（RLSで公開大会に限定）。参加者のエントリーメモなど非公開列はビューで除外する
- **秘密情報を配布物に置かない**：ブラウザに渡すのは Supabase の URL と anon key だけ。service_role key はリポジトリにも Pages にも置かない。anon key は公開前提の鍵なので、安全性はRLSとRPC内の権限確認だけで担保する
- **RPCの認可を負のテストで守る**：全RPCについて「呼べないはずの立場（anon／別店舗のスタッフ／トークンなし／期限切れトークン／他チームのトークン）から呼ぶと拒否される」ことを pgTAP で網羅的にテストする。RPCの認可ロジックが唯一の防御線なので、新しいRPCを足したら必ずこの負のテストも足す（CLAUDE.md にルール化）
- **XSS対策（トークンを localStorage に置くため）**：GitHub Pages はレスポンスヘッダーを設定できないので、`<meta http-equiv="Content-Security-Policy">` で `script-src` を自サイト（＋Next.jsが要求する最小限）に限定し、`connect-src` を自分の Supabase プロジェクトのURL（と wss）に限定する。`dangerouslySetInnerHTML` は使わない。ユーザー入力（チーム名・お知らせ等）は React の標準エスケープに任せ、生HTML挿入をしない

### 11.3 ディレクトリ構成

```text
darts-house-tournament/
├─ CLAUDE.md                     # Claude Code 向けの開発ルール（15章）
├─ docs/design.md                # 本設計書（Markdownで書き出して配置）
├─ pnpm-workspace.yaml
├─ packages/
│  └─ domain/
│     └─ src/
│        ├─ types.ts                # Team, Match, MatchFormat, Criterion など
│        ├─ rng.ts                  # シード付き乱数（mulberry32 等）
│        ├─ grouping/assignGroups.ts
│        ├─ roundRobin/buildPairs.ts
│        ├─ roundRobin/buildRounds.ts
│        ├─ standings/computeStandings.ts
│        ├─ bracket/seedBracket.ts
│        ├─ bracket/buildBracket.ts
│        ├─ scheduling/nextMatch.ts
        ├─ scheduling/buildTimetable.ts
│        └─ matchFormat/validateScore.ts
├─ apps/
│  └─ web/
│     ├─ next.config.ts             # output:'export'・basePath・trailingSlash・images.unoptimized
│     ├─ app/
│     │  ├─ t/...                   # 参加者画面（P-01〜P-09）。大会は ?s=<slug> で指定（動的ルートは使わない）
│     │  └─ admin/...               # 管理画面（A-01〜A-09）。大会は ?id=<id> で指定
│     ├─ components/
│     ├─ lib/config.ts              # basePath・公開URL・Supabase URL/anon key（設定1か所）
│     ├─ lib/supabase.ts            # supabase-js クライアント（anon key）
│     ├─ lib/rpc.ts                 # RPC 呼び出しのラッパー（権限確認はDB側）
│     ├─ lib/session.ts             # 参加者トークン・チーム選択の localStorage 管理
│     └─ lib/realtime.ts            # 購読とキャッシュ無効化
└─ supabase/
   ├─ migrations/                  # テーブル・RLS・公開ビュー・SECURITY DEFINER のRPC関数
   └─ seed.sql                     # 開発用データ（28チーム・4組の大会など。ローカル／開発用プロジェクト限定）
```

GitHub Pages の公開URLはサブパス（`https://<user>.github.io/darts-house-tournament/`）になるため、`basePath` と公開URLは `apps/web/lib/config.ts` の1か所で定義し、将来アカウント名やリポジトリ名が変わってもそこだけ直せばよいようにする。静的書き出しのため動的ルート（`/t/[slug]`）は使わず、クエリ文字列（`/t/?s=<slug>`、`/admin/t/?id=<id>`）で大会を指定する。

## 12. データモデル

テーブルは17個。中心は matches で、予選・決勝・順位決定戦のすべての試合を1つのテーブルで扱う。×（対戦なし）と順位は保存せず、matches から導出する。参加者トークンと PIN 失敗回数は、静的ホスティング（11章）に伴いサーバーのCookie／セッションを使えないぶんをDBで持つための2テーブル。さらに `group_boards`・`rank_override_items` は、グループ専用ボードと順位手動決定の順序を UUID 配列ではなく中間表（FK＋UNIQUE）で参照整合させるためのテーブル。

### 12.1 テーブル一覧

| テーブル | 役割 | 主なリレーション |
| --- | --- | --- |
| stores | 店舗 | — |
| store\_members | 店舗スタッフ（owner / staff） | stores, auth.users |
| tournaments | 大会と大会設定 | stores |
| teams | チーム（ペア） | tournaments |
| players | 選手 | teams |
| stages | 予選・決勝のステージと設定 | tournaments |
| groups | ロビン（A組、B組…） | stages |
| group\_teams | ロビンへのチーム所属と席番号 | groups, teams |
| boards | ダーツマシン | tournaments |
| matches | 全試合 | stages, groups, teams, boards, 自己参照（next\_match\_id） |
| rank\_overrides | 同率時の抽選・手動決定 | groups |
| result\_logs | 入力・修正・呼び出しの操作履歴 | matches |
| participant\_sessions | 参加者トークン（ハッシュのみ保存・大会当日中の有効期限） | tournaments, teams |
| pin\_attempts | PIN失敗回数（端末識別子＋大会ごと。5回/10分でロック） | tournaments |
| pin\_attempts\_tournament | PIN失敗の大会別補助レート制限 | tournaments |
| group\_boards | グループ専用ボード（配列 board\_ids の正規化） | groups, boards |
| rank\_override\_items | 順位手動決定の順序（配列 ordered\_team\_ids の正規化） | rank\_overrides, teams |

### 12.2 大会ステータス

| status | 表示名 | 参加者画面 | 遷移条件 |
| --- | --- | --- | --- |
| draft | 準備中 | 非公開 | 作成時 |
| entry\_open | エントリー受付中 | エントリーフォームのみ公開 | 方法①で受付開始 |
| drawing | 組み合わせ作成中 | 「準備中」表示 | 受付締切、または方法②で入力完了 |
| group\_stage | 予選進行中 | 全画面公開 | 組み合わせ確定・公開 |
| knockout | 決勝進行中 | 全画面公開 | 決勝トーナメント確定 |
| finished | 完了 | 最終結果を公開 | 決勝戦の結果確定 |

### 12.3 DDL（Supabase マイグレーションの原案）

```sql
create type tournament_status as enum ('draft','entry_open','drawing','group_stage','knockout','finished');
create type match_status as enum ('pending','called','in_progress','completed','walkover','cancelled');

create table stores (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now()
);

create table store_members (
  store_id uuid references stores on delete cascade,
  user_id uuid references auth.users on delete cascade,
  role text not null check (role in ('owner','staff')),
  primary key (store_id, user_id)
);

create table tournaments (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references stores on delete cascade,
  name text not null,
  event_date date not null,
  start_time time,
  notice text,                                   -- お知らせ（参加者画面上部）
  public_slug text not null unique,              -- /t/?s=<slug>
  status tournament_status not null default 'draft',
  team_size smallint not null default 2 check (team_size in (1,2)),
  entry_mode text not null check (entry_mode in ('self_entry','admin_entry')),
  entry_deadline timestamptz,
  entry_capacity int,
  input_permission text not null default 'own_team'
    check (input_permission in ('own_team','anyone_with_pin','admin_only')),
  pin_hash text not null,                        -- 大会PIN（bcrypt等でハッシュ化）
  screen_token text not null,                    -- 掲示モード用
  settings jsonb not null default '{}',          -- 12.4
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table teams (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references tournaments on delete cascade,
  entry_no int not null,                         -- 受付番号
  name text,                                     -- 未入力なら「選手1/選手2」を表示名に
  rating numeric,                                -- スネーク分けに使用（任意）
  checked_in boolean not null default false,
  withdrawn_at timestamptz,
  edit_token_hash text,                          -- 方法①の確認・取消用URLトークン
  private_note text,                             -- 非公開（スタッフのみ）
  created_at timestamptz not null default now(),
  unique (tournament_id, entry_no)
);

create table players (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references teams on delete cascade,
  position smallint not null check (position in (1,2)),
  name text not null,
  unique (team_id, position)
);

create table stages (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references tournaments on delete cascade,
  kind text not null check (kind in ('round_robin','single_elimination')),
  seq smallint not null,
  match_format jsonb not null,                   -- {"type":"first_to","legs":2} / {"type":"fixed","legs":3}（固定は奇数LEG）
  config jsonb not null,                         -- 12.4
  status text not null default 'pending' check (status in ('pending','active','finalized')),
  finalized_at timestamptz,
  standings_snapshot jsonb,                      -- 予選確定時の順位表（決勝生成の根拠）
  unique (tournament_id, seq)
);

create table groups (
  id uuid primary key default gen_random_uuid(),
  stage_id uuid not null references stages on delete cascade,
  name text not null,                            -- 'A','B',...
  seq smallint not null,
  matches_per_team smallint not null,
  -- グループ専用ボードは group_boards 中間表に正規化（配列をやめFK/UNIQUEで整合。null扱い=共用）
  pair_seed bigint not null                      -- 対戦カード生成の乱数シード
);

create table group_teams (
  group_id uuid not null references groups on delete cascade,
  stage_id uuid not null references stages on delete cascade,
  team_id uuid not null references teams on delete cascade,
  seat smallint not null,                        -- ロビン表の並び順
  primary key (group_id, team_id),
  unique (stage_id, team_id)                     -- 1チームは1ステージで1グループのみ
);

create table boards (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references tournaments on delete cascade,
  name text not null,
  seq smallint not null,
  active boolean not null default true
);

create table matches (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references tournaments on delete cascade,
  stage_id uuid not null references stages on delete cascade,
  group_id uuid references groups on delete cascade,      -- 決勝は null
  round_no smallint not null,
  seq_no int not null,                                    -- 大会通しの試合番号
  bracket_pos int,                                        -- 決勝: ラウンド内の位置
  team_a_id uuid references teams,
  team_b_id uuid references teams,
  legs_a smallint, legs_b smallint,
  winner_team_id uuid references teams,
  status match_status not null default 'pending',
  board_id uuid references boards,
  called_at timestamptz, started_at timestamptz, completed_at timestamptz,
  next_match_id uuid references matches,
  next_slot char(1) check (next_slot in ('a','b')),
  loser_next_match_id uuid references matches,            -- 3位決定戦へ
  loser_next_slot char(1) check (loser_next_slot in ('a','b')),
  is_bye boolean not null default false,
  is_playoff boolean not null default false,              -- 順位決定戦
  version int not null default 0,                         -- 楽観ロック
  updated_at timestamptz not null default now(),
  unique (tournament_id, seq_no)
);
create unique index matches_rr_pair_uniq on matches
  (group_id, least(team_a_id, team_b_id), greatest(team_a_id, team_b_id))
  where group_id is not null and is_playoff = false;

create table rank_overrides (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references groups on delete cascade,
  -- 決定した順序は rank_override_items 中間表に正規化（position付き・FKで整合）
  method text not null check (method in ('lottery','manual','playoff')),
  basis_hash text not null,                      -- 決定時点の結果のハッシュ。結果が変われば無効
  decided_by uuid references auth.users,
  created_at timestamptz not null default now()
);

create table result_logs (
  id bigint generated always as identity primary key,
  match_id uuid not null references matches on delete cascade,
  action text not null,                          -- submit/correct/cancel/call/start/walkover
  actor_type text not null check (actor_type in ('staff','player','system')),
  actor_ref text,                                -- user_id または team_id
  before jsonb, after jsonb,
  created_at timestamptz not null default now()
);

-- 参加者トークン（署名付きCookieの代わり。3.2）。平文はDBに残さずハッシュだけを保存する
create extension if not exists pgcrypto;         -- crypt / gen_salt / digest に使う
create table participant_sessions (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references tournaments on delete cascade,
  team_id uuid references teams on delete cascade,  -- 選んだチーム（未選択なら null）
  token_hash text not null,                      -- digest(token,'sha256') のhex。平文は保存しない
  expires_at timestamptz not null,               -- 大会当日中
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  unique (tournament_id, token_hash)
);
create index participant_sessions_lookup on participant_sessions (tournament_id, token_hash);

-- PIN失敗回数（レート制限。端末＋IPの代わりに、ブラウザが送る識別子＋大会で数える。3.4 / 14章）
create table pin_attempts (
  tournament_id uuid not null references tournaments on delete cascade,
  client_id text not null,                       -- ブラウザが持つ識別子（localStorageの乱数。最大64文字）
  failed_count int not null default 0,
  locked_until timestamptz,                      -- ロック解除時刻（5回失敗で now()+10分）
  updated_at timestamptz not null default now(),
  primary key (tournament_id, client_id),
  check (char_length(client_id) between 8 and 64)
);

-- 大会別の補助レート制限（端末別のロックは client_id を変えると回避できるため、大会単位でも数える）
create table pin_attempts_tournament (
  tournament_id uuid primary key references tournaments on delete cascade,
  window_started_at timestamptz not null default now(),
  failed_count int not null default 0,
  locked_until timestamptz
);

-- グループ専用ボード（配列 board_ids の正規化。FK/UNIQUE で整合）
create table group_boards (
  group_id uuid not null references groups on delete cascade,
  board_id uuid not null references boards on delete cascade,
  tournament_id uuid not null references tournaments on delete cascade,
  primary key (group_id, board_id),
  -- board が同じ大会に属することを保証
  foreign key (tournament_id, board_id) references boards (tournament_id, id) on delete cascade
);

-- 順位手動決定の順序（配列 ordered_team_ids の正規化。position 付き）
create table rank_override_items (
  rank_override_id uuid not null references rank_overrides on delete cascade,
  position smallint not null,                    -- 0 始まりの順位
  team_id uuid not null references teams on delete cascade,
  primary key (rank_override_id, team_id),
  unique (rank_override_id, position)
);
```

`participant_sessions` と `pin_attempts`（＋大会別の `pin_attempts_tournament`）は、静的ホスティングでサーバー側セッションを持てないぶんをDBで肩代わりする。トークンの平文はブラウザの localStorage にだけ置き、DBには sha256 ハッシュを保存して照合する（PINのハッシュ化は bcrypt だが、トークンは十分長いランダム値なので sha256 で十分）。
`group_boards` と `rank_override_items` は、グループ専用ボードと順位手動決定の順序を UUID 配列ではなく中間表（FK＋UNIQUE）で参照整合させる。配列だと参照先の削除で孤児UUIDが残るため。

PINのレート制限は二段で受け止める：端末別（`pin_attempts`、同一 client_id で5回/10分ロック）＋大会別（`pin_attempts_tournament`、1大会あたり誤PINが一定回数/時間でロック）。client_id は攻撃者が変更できるため端末別だけでは総当たりを完全には防げない。これは「PINは店内掲示の低リスク情報」として残余リスクを明示的に受容したうえで、大会別の補助制限と bcrypt のコストで緩和する（設計書 14）。トークンの有効期限は「大会当日中」＝ `event_date` の翌日 05:00（Asia/Tokyo）までとする。

### 12.4 設定JSONの型

```ts
// packages/domain/src/types.ts（抜粋）
export type MatchFormat =
  | { type: 'first_to'; legs: number }           // 例: 2LEG先取（legs は先取数）
  | { type: 'fixed'; legs: number };             // 例: 全3LEG実施（legs は必ず奇数＝引き分けなし）

export type CriterionKey =
  'wins' | 'losses' | 'legsWon' | 'legsLost' | 'headToHead' | 'legDiff' | 'winRate' | 'legRate' | 'stats';

export interface RoundRobinConfig {
  groupCount: number;
  capacity: number;
  matchesPerTeam: number;                   // groups.matches_per_team の既定値
  distribution: 'even' | 'fill';
  assignMethod: 'random' | 'snake' | 'entry_order';
  seed: number;
  tiebreakers: CriterionKey[];              // 末尾に manual が暗黙で付く
  allowIncompleteHeadToHead: boolean;
  advancePerGroup: number;                  // M
  wildcards: number;                        // W
}

export interface KnockoutConfig {
  seeding: 'standard' | 'cross' | 'lottery' | 'manual';
  thirdPlace: boolean;
  roundFormats?: Record<number, MatchFormat>;   // ラウンド別の試合形式
}

export interface TournamentSettings {
  withdrawalPolicy: 'walkover_loss' | 'void';   // F-806
  autoCall: boolean;                            // F-802
  callMeansStart: boolean;                      // 呼び出し＝試合中にする
  restMinutes: number;                          // 連戦回避（0で無効）
  checkedInOnly: boolean;                       // 来場済のみで組み合わせ
}
```

### 12.5 RLS（行レベルセキュリティ）の方針

静的ホスティング（11章）のため、ブラウザは anon key または スタッフのJWT で直接 Supabase に接続する。サーバーが無いので、安全性はRLS（読み取りの範囲）とRPC内の権限確認（書き込みの可否）で担保する。

- 全テーブルで RLS を有効化する
- SELECT：元テーブルは anon に一切見せない。公開大会のデータは公開ビュー `public_*` 経由でのみ読ませる。teams.private\_note / edit\_token\_hash、tournaments.pin\_hash / screen\_token、参加者トークンのハッシュなどの非公開列はビューから除外する。公開ビューの可視範囲は大会ステータスで絞る（`public_tournaments` は draft 以外、競技データ〈teams/players/stages/groups/group\_teams/boards/matches/rank\_overrides〉は group\_stage 以降）。スタッフ（authenticated）は `store_members` の所属を条件にしたポリシーで自店舗の元テーブルを SELECT できる
- INSERT / UPDATE / DELETE：anon・authenticated に元テーブルへの直接の書き込み権限とポリシーを一切与えない。書き込みは `public` スキーマの SECURITY DEFINER のRPC関数だけが行う
- RPCの実行権限と呼び出し元の確認：
  - **スタッフ用RPC**（大会作成・組み合わせ・進行管理・結果修正など）は `authenticated` に EXECUTE を与え、関数内で `auth.uid()` が対象大会の店舗に所属するか（store\_members）を確認する。所属していなければ `FORBIDDEN`
  - **参加者用RPC**（試合開始・結果入力など）は `anon`（と `authenticated`）に EXECUTE を与え、引数の参加者トークン（3.2）を関数内で検証する。トークンのハッシュ照合・有効期限・大会一致・入力権限（3.3：own\_team / anyone\_with\_pin / admin\_only）を確認してから書き込む
  - **PIN検証RPC** `verify_pin` は `anon` に EXECUTE を与える。PINのハッシュ照合（pgcrypto）・失敗回数のレート制限・参加者トークンの発行をすべて関数内で行う
  - 操作者（result\_logs の actor\_type / actor\_ref）はクライアントの申告ではなく、関数内の確認結果（`auth.uid()` またはトークンの team\_id）から決める
  - スタッフのJWTと参加者トークンが同時に来たら**スタッフを優先**する（auth.uid が大会の店舗所属なら actor=staff。admin_only でも入力でき own_team 制約もかからない）。所属が無いときだけトークンを参加者として扱う
  - 全RPCの戻り値は `{ ok:true, data } | { ok:false, code, message }` の jsonb に統一する（13.1）。関数シグネチャを変えるときは旧シグネチャを明示的に DROP してから作る（CREATE OR REPLACE では引数・戻り値を変えられない）
  - pgcrypto の関数（crypt / digest / gen_random_bytes）は `search_path=''` 下で完全修飾（`extensions.crypt` 等）で呼ぶ
  - 補助関数（所属判定・トークン検証など、PostgREST から直接呼ばせたくないもの）は `app` スキーマに置き、anon / authenticated に USAGE を与えない

## 13. API・リアルタイム同期

サーバー（Server Actions）は無い。ブラウザが supabase-js を使って、SECURITY DEFINER のRPC関数を直接呼ぶ。複数行を変える処理はRPC内で1トランザクションにする。読み取りは公開ビューから取得し、変更は Supabase Realtime で全端末に通知する。各RPCは呼び出し元の正当性（スタッフは `auth.uid()` の店舗所属、参加者はトークン）を自分で確認し、入力も再検証する（12.5）。

### 13.1 RPC 一覧

ブラウザから `supabase.rpc('<name>', {...})` で呼ぶ。「呼べる人」は EXECUTE 権限とRPC内の確認の両方で担保する。

| RPC | 呼べる人（確認方法） | 内容 | 対応機能 |
| --- | --- | --- | --- |
| create\_tournament / update\_tournament | スタッフ（auth.uid 所属） | 大会と設定の保存 | F-101〜110 |
| submit\_entry / cancel\_entry | 誰でも（anon・edit\_token） | 方法①のエントリー。締切・定員をRPC内で再確認 | F-201〜203 |
| upsert\_team / delete\_team / bulk\_import\_teams / set\_checked\_in | スタッフ（auth.uid 所属） | 方法②の入力、当日受付 | F-204〜206 |
| generate\_draw | スタッフ（auth.uid 所属） | グループ分けと対戦カードを生成し下書き保存（非公開） | F-301〜304 |
| publish\_draw | スタッフ（auth.uid 所属） | 下書きを確定し matches を作成、大会を group\_stage に | F-305 |
| verify\_pin | 誰でも（anon） | PIN照合（pgcrypto）→参加者トークン発行。失敗回数のレート制限あり | 3.2 |
| start\_match | 参加者・スタッフ（トークン / auth.uid） | called → in\_progress | F-501 |
| submit\_match\_result | 参加者・スタッフ（トークン / auth.uid） | 結果確定 | F-502〜505 |
| call\_match / uncall\_match | スタッフ（auth.uid 所属） | ボード割当と呼び出し | F-801〜802 |
| correct\_result / cancel\_result | スタッフ（auth.uid 所属） | 結果修正・取消。後続試合の状態を確認 | F-803 |
| resolve\_tie | スタッフ（auth.uid 所属） | 抽選・手動・順位決定戦の作成 | F-804 |
| finalize\_group\_stage / generate\_bracket / publish\_bracket | スタッフ（auth.uid 所属） | 予選確定、決勝の下書き生成、確定 | F-805, 8章 |
| withdraw\_team | スタッフ（auth.uid 所属） | 棄権処理 | F-806 |

全RPCは入力をRPC内で検証し、戻り値を `{ ok: true, data } | { ok: false, code, message }`（jsonb）に統一する。code は `CONFLICT`（他の人が先に更新）、`FORBIDDEN`、`INVALID_SCORE`、`LOCKED`（後続試合が進行中）、`RATE_LIMITED` など。ブラウザ側は Zod で送信前に軽く検証するが、正当性の判断はすべてRPC内の確認を正とする。結果CSV（F-809）はスタッフ画面がブラウザ内で公開ビューのデータから生成しダウンロードさせる（サーバー不要）。

### 13.2 結果確定RPC（最重要）

サーバーが無いので、呼び出し元の確認もスコア検証もこの関数の中で完結させる（クライアントの申告を信用しない）。`p_actor_type` / `p_actor_ref` は引数で受け取らず、トークンまたは `auth.uid()` から導出する。

```sql
-- supabase/migrations/xxxx_submit_match_result.sql（処理の流れ）
create function submit_match_result(
  p_match_id uuid, p_legs_a int, p_legs_b int, p_expected_version int,
  p_participant_token text default null   -- 参加者はトークン、スタッフは null（auth.uid で判定）
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.matches; v_actor_type text; v_actor_ref text; v_format jsonb;
begin
  select * into m from public.matches where id = p_match_id for update;      -- 行ロック
  if not found then raise exception 'NOT_FOUND'; end if;

  -- 0) 呼び出し元の確認（最重要）。スタッフか、その試合を入力してよい参加者かを判定する
  --    スタッフ: auth.uid() が m.tournament_id の店舗に所属 → actor_type='staff'
  --    参加者:   verify token（ハッシュ照合・期限・大会一致）＋入力権限（3.3）→ actor_type='player', actor_ref=team_id
  --    どちらでもなければ FORBIDDEN
  -- …（ここで v_actor_type / v_actor_ref を決める）…

  if m.version <> p_expected_version then raise exception 'CONFLICT'; end if;
  if m.status in ('completed','walkover') and v_actor_type <> 'staff' then raise exception 'CONFLICT'; end if;

  -- 1) スコアの妥当性をここで必ず再確認（packages/domain の validateScore と同じ規則）
  select match_format into v_format from public.stages where id = m.stage_id;
  -- INVALID_SCORE をここで弾く
  -- 2) 結果保存、winner 決定、status=completed、completed_at=now()、version+1
  -- 3) next_match_id があれば勝者を next_slot に配置（次試合が pending 以外なら LOCKED）
  -- 4) loser_next_match_id があれば敗者を配置（3位決定戦）
  -- 5) 決勝ステージが終わっていれば tournaments.status = 'finished'
  -- 6) result_logs に before/after を記録（actor は上で確定した v_actor_type/v_actor_ref）
  -- 7) board_id を解放（自動呼び出しはブラウザ側で nextMatch を計算して call_match を呼ぶ）
  return jsonb_build_object('ok', true, 'data', to_jsonb(m));
end $$;
```

クライアントは画面を開いた時点の version を送る。両チームがほぼ同時に入力した場合、後着は CONFLICT になり「すでに入力済み：2-1」と表示される（F-504）。

### 13.3 リアルタイム同期

- 各画面は大会単位のチャンネル `tournament:{id}` を購読する（Supabase Realtime の Broadcast を使う。matches / teams / groups / tournaments の変更時に DB トリガーから \`realtime.send\` で「変わったテーブル名と行ID」だけを配信する。anon には元テーブルの SELECT 権限を与えないため、Postgres Changes ではなく Broadcast を選ぶ。非公開列が配信に乗る心配もない）
- 未認証の閲覧者にも届くよう、配信は公開チャンネル（`private = false`）にする。payload はテーブル名・行ID・操作だけなので情報は漏れない。anon キー保持者が偽の無効化イベントを送れるが、ブラウザは payload を信用せず必ずDBから再取得するため表示は壊れない（偽送信も許容できない運用に変える場合は匿名サインイン＋`realtime.messages` の SELECT 専用ポリシーで `private = true` にする）
- 通知を受けたら、該当する TanStack Query のキーを無効化して再取得する（差分を自前でマージしない＝実装が単純で崩れにくい）。短時間に変更が重なったら300msまとめて再取得
- 接続が切れたら自動再接続し、再接続時に全体を再取得。切断中は15秒間隔のポーリングに切り替える
- ブラウザがバックグラウンドから戻ったとき（visibilitychange）にも全体を再取得する。スマホはバックグラウンドで接続が切れやすいため
- 順位表はブラウザで `packages/domain` の computeStandings を使って計算する（RPCのスコア検証と同じ規則を同じTypeScriptコードで実行する）

### 13.4 取得用クエリ

参加者画面は「大会全体スナップショット」をブラウザから supabase-js で取得する（公開ビュー `public_*` を slug で引く）。100チーム・約400試合でも数十KBなので、画面ごとに細かく分けるより単純で速い。サーバーが無いので、現在時刻（経過時間表示の基準）は `public_tournaments` に含める now() 相当の列、または軽量RPC `server_time()` で取得する。

```ts
// ブラウザで supabase から取得: getTournamentSnapshot(slug)
type TournamentSnapshot = {
  tournament: PublicTournament;  stages: Stage[];  groups: Group[];  groupTeams: GroupTeam[];
  teams: PublicTeam[];  players: Player[];  boards: Board[];  matches: Match[];
  rankOverrides: RankOverride[];  serverTime: string;
};
```

## 14. 非機能要件

店内の数十人が同時に見ても2秒以内に反映され、Wi-Fiが不安定でも入力が失われないことを最優先にする。

| 区分 | 要件 | 目標値・方法 |
| --- | --- | --- |
| 規模 | 1大会あたりの上限 | 128チーム、16グループ、ボード16台、同時閲覧200端末 |
| 反映速度 | 結果入力から他端末への反映 | 2秒以内（通常時） |
| 表示速度 | 大会トップの初回表示 | 4G回線で3秒以内。JSは画面単位で分割 |
| 対応端末 | 参加者画面 | iOS Safari・Android Chrome の直近2メジャー版。アプリインストール不要 |
| 対応端末 | 管理画面 | 上記＋PC/タブレットのChrome・Safari |
| 通信断 | 入力中に通信が切れた場合 | 入力内容を端末に保持し、再接続時に「送信し直す」ボタン。二重送信は version で防ぐ |
| 可用性 | 大会中の停止 | 外部サービス（GitHub Pages・Supabase）の稼働に依存。停止時に備え、管理画面から「対戦表PDF/印刷」を出せるようにする（Should） |
| セキュリティ | 通信 | HTTPSのみ（GitHub Pages は常時HTTPS）。service_role key は配布物に置かず、ブラウザに渡すのは anon key のみ。安全性はRLSとRPC内の権限確認で担保する |
| セキュリティ | 参加者トークン | 署名付きCookieの代わりにランダムトークンを使う。DBにはハッシュのみ保存、ブラウザは localStorage に平文を保持。権限は「1大会・結果入力のみ」、有効期限は大会当日中。XSS対策として画面の文言・入力は信頼境界として扱う |
| セキュリティ | PIN総当たり | `verify_pin` RPC 内で失敗回数を記録し、同一大会・同一識別子で5回失敗→10分ロック（レート制限をDB側で行う。クライアントに回避させない） |
| セキュリティ | PIN保存 | PINは平文で保存しない。pgcrypto の `crypt` / `gen_salt('bf')` でハッシュ化して保存し、照合もDB内で行う |
| セキュリティ | 公開URL | 推測困難なスラッグ（8文字以上のランダム英数字）。全ページに noindex（検索エンジンに載せない） |
| セキュリティ | XSS / CSP | 全ページの `<head>` に `<meta http-equiv="Content-Security-Policy">` を置き、`script-src` は自サイト（＋Next.jsが要求する最小限）、`connect-src` は自分の Supabase プロジェクトのURL（https・wss）のみに限定。`dangerouslySetInnerHTML` 禁止。トークンは localStorage のため、XSSを入れないことが前提防御になる |
| セキュリティ | RPC認可テスト | 全RPCに対し、呼べないはずの立場（anon／別店舗スタッフ／トークンなし／期限切れ／他チームのトークン）からの呼び出しが拒否されることを pgTAP で網羅確認。新RPC追加時は負のテストも必須（CLAUDE.md） |
| 個人情報 | 保持データ | 表示名のみ（本名である必要なし）。連絡先は任意で非公開。大会終了180日後に private\_note を自動削除（Supabase の pg\_cron で日次実行） |
| アクセシビリティ | 表示 | 文字コントラスト比4.5:1以上、状態は色＋文字、画面拡大に対応 |
| 言語 | UI | 日本語のみ（文言は1ファイルに集約し将来の多言語化に備える） |
| 時刻 | タイムゾーン | Asia/Tokyo 固定で表示、DBはUTC保存 |
| 運用コスト | 月額 | 小規模なら GitHub Pages（無料）・Supabase の無料枠内を想定。超過時は Supabase を有料プランへ |
| 監視 | エラー検知 | （任意）Sentry 等のブラウザSDK。大会中のエラーはスタッフ画面に赤バナー表示。Pages にはサーバーログが無いためクライアント側で収集する |

## 15. Claude Code向け実装計画とテスト

実装は7フェーズに分け、各フェーズの完了条件を満たしてから次へ進む。最初に画面ではなくドメインロジック（6〜9章）をテスト付きで完成させる。対戦カードと順位計算がこのアプリの心臓部で、画面を作ってから不具合が見つかると手戻りが大きいため。

### 15.1 本設計書の渡し方

1. 本設計書を Markdown で書き出し、リポジトリの `docs/design.md` に置く
2. リポジトリ直下に下記の `CLAUDE.md` を置く
3. Claude Code にはフェーズ単位で依頼する（15.5節の依頼文例）

```markdown
# CLAUDE.md

## プロジェクト
ダーツのハウストーナメント管理Webアプリ。仕様は docs/design.md が唯一の正。

## ルール
- 仕様とコードが食い違う場合は実装を止めて質問する。仕様を勝手に変えない
- 対戦カード生成・順位計算・ブラケット生成・試合順は packages/domain に純粋関数で書く。React / Supabase を import しない
- 乱数は必ず引数の Rng を使う（Math.random 禁止）
- ドメイン関数を追加・変更したら Vitest のテストも書く。pnpm test が通らない状態で完了としない
- サーバー（Server Actions / Route Handlers / サーバー側Cookie）は使わない。アプリは静的書き出し（output: 'export'）
- DBへの書き込みは SECURITY DEFINER の RPC のみ。クライアントから元テーブルに insert/update しない。RPCは呼び出し元（スタッフは auth.uid、参加者はトークン）と入力をRPC内で必ず確認する
- service_role key はリポジトリにも配布物にも置かない。ブラウザに渡すのは Supabase URL と anon key だけ
- スキーマ変更は supabase/migrations に新しいマイグレーションを追加する（既存ファイルを編集しない）
- 動的ルートは使わずクエリ文字列（/t/?s=slug など）。basePath と公開URLは apps/web/lib/config.ts の1か所で管理
- UI 文言は日本語。文言は apps/web/lib/messages.ts に集約
- 参加者画面は幅375pxで必ず確認。タップ領域48px以上
- コミットメッセージに機能ID（F-xxx）を含める

## コマンド
pnpm dev / pnpm build（静的書き出し）/ pnpm test / pnpm test:e2e / pnpm lint / pnpm typecheck / supabase db reset
```

### 15.2 フェーズと完了条件

| フェーズ | 内容 | 主な機能ID | 完了条件 |
| --- | --- | --- | --- |
| 0. 土台 | モノレポ作成、Next.js（静的書き出し）・Tailwind・shadcn/ui・Vitest・Playwright・Supabase CLI の導入、CLAUDE.md | — | pnpm dev で空ページ表示、pnpm build で静的書き出し、pnpm test が通る、CI（lint・typecheck・test）が緑 |
| 1. ドメイン | assignGroups, buildPairs, buildRounds, computeStandings, seedBracket, buildBracket, nextMatch, buildTimetable, validateScore | 6〜9章 | 15.3節のテストが全て通る。カバレッジ90%以上 |
| 2. DB | 12章のマイグレーション、RLS、公開ビュー、RPC（SECURITY DEFINER・呼び出し元確認）、verify_pin／参加者トークン、Broadcastトリガー、seed.sql | — | supabase db reset で構築できる。anon で元テーブルに書き込めず、RPCの権限確認（スタッフ所属・参加者トークン・PINレート制限）が効くことをSQLテストで確認。呼べないはずの立場（anon／別店舗スタッフ／トークンなし／期限切れ／他チームのトークン）からの全RPC呼び出しが拒否されることを pgTAP で網羅確認。Docker CI（supabase start → db reset → pgTAP）が GitHub Actions 上で緑 |
| 2b. 公開基盤 | GitHub Pages への公開（GitHub Actions でビルド）、basePath・公開URL・anon key の設定1か所化、サンプルデータで動くデモ版 | — | Pages の公開URLで P-01〜P-07 がデモ表示できる（DB接続なし・NEXT_PUBLIC_DEMO=1）。全ページ noindex |
| 3. 管理（準備） | スタッフログイン（supabase-js）、大会作成ウィザード、エントリー管理（方法②）、組み合わせ作成・公開、QR/PIN画面。スタッフ用RPCの実装 | F-101〜110, F-204〜206, F-301〜306, F-807 | 28チームを4組・各4試合で作成し、×入りロビン表が公開できる。非所属スタッフは操作できない |
| 4. 参加者閲覧 | P-01〜P-05、リアルタイム同期（ブラウザから supabase 購読） | F-401〜407 | 2つのブラウザで、片方の変更が2秒以内に他方へ反映 |
| 5. 結果入力と進行 | PIN検証→トークン発行→チーム選択、試合開始、結果入力、進行ダッシュボード、呼び出し、修正、棄権、同率処理。参加者用RPCの実装 | F-501〜505, F-801〜806 | E2E「予選を最後まで消化」が通る。同時入力で片方が CONFLICT になる。トークン無しでは入力できない |
| 6. 決勝 | 予選確定、ブラケット生成・編集・確定、勝ち上がり、3位決定戦、優勝表示 | F-406, F-805, 8章 | E2E「予選→決勝→優勝決定」が通る。敗者がグレーアウトされる |
| 7. 仕上げ | 自己エントリー（方法①）、掲示モード、CSV（ブラウザ生成）、操作ログ、大会複製、PWA化 | F-201〜203, F-408, F-110, F-808, F-809 | 店舗での試験運用（リハーサル大会）を完了 |

方法①の自己エントリーをフェーズ7に回しているのは、方法②でも当日に店舗が手入力すれば方法①と同じ運用ができ、先に大会進行の価値を検証できるため。早く使いたければフェーズ3の直後に前倒しできる。フェーズ2b（公開基盤・デモ版）は、GitHub Pages 前提への変更にともない追加した段階で、画面を作る前に公開経路を通しておくためのもの。

### 15.3 必須テストケース（ドメイン）

| 対象 | ケース | 期待結果 |
| --- | --- | --- |
| buildPairs | n=7, k=4 | 14試合。全チーム4試合。各チームの×2 |
| buildPairs | n=6, k=5 | フルロビン15試合。×なし |
| buildPairs | n=6, k=3 | 9試合。全チーム3試合 |
| buildPairs | n=7, k=3 | 10試合。6チームが3試合、1チームが2試合 |
| buildPairs | n=3〜12 × k=1〜n−1 の全組み合わせ | 重複なし・自己対戦なし・試合数条件を満たす（性質テスト） |
| buildPairs | 同じシード | 同じ結果（再現性） |
| assignGroups | 26チーム・4組・均等 | 7, 7, 6, 6 |
| assignGroups | 26チーム・4組・上限6 | エラー「あと2チーム入りません」 |
| assignGroups | スネーク・8チーム・2組 | レーティング順 1,4,5,8 / 2,3,6,7 |
| buildRounds | n=7, k=4 | 各ラウンド内で同一チームが2回出ない。全試合がどこかのラウンドに入る（1ラウンド最大3試合なので5ラウンド以上） |
| computeStandings | 勝数だけで決まる | 順当な順位、decidedBy=wins |
| computeStandings | 勝数同じ・勝ちLEGで決まる | decidedBy=legsWon |
| computeStandings | 2チーム完全同率・直接対決あり | 直接対決の勝者が上 |
| computeStandings | 2チーム完全同率・×で未対戦 | 同順位（未決着） |
| computeStandings | 3すくみ（7.6節） | 3チーム同順位（未決着） |
| computeStandings | 3チーム同率、ミニリーグで1チーム抜け出し残り2チームが直接対決あり | 3チームとも順位確定（再帰） |
| computeStandings | rank\_overrides あり | 上書き順が反映、decidedBy=manual |
| computeStandings | 試合数が不揃い（n=7,k=3） | 勝率への自動置換 |
| seedBracket | 4組×上位2 | 同組の1位と2位が決勝まで当たらない |
| seedBracket | 3組×上位2（6チーム） | 8枠・BYE2。BYEは1位シード上位2チーム |
| seedBracket | 5組×上位2＋WC2（12チーム） | 16枠・BYE4。同組が1回戦で当たらない |
| buildBracket | 勝者の自動配置、3位決定戦への敗者配置 | 正しい next 枠 |
| buildTimetable | 28チーム・4組・各4試合・4台 | 14巡。同じ巡に同じチームがいない。2巡連続の試合がいない（可能なケース）。全試合が漏れなく入る |
| buildTimetable | 1台のみ | 全試合が1台に順に並ぶ（巡＝試合数） |
| nextMatch | 両チームの一方が試合中 | その試合を飛ばして次の候補 |
| nextMatch | グループ専用ボード | 担当グループの試合のみ |
| validateScore | 2LEG先取で 2-1 / 2-2 / 3-0 / 1-0 | 可 / 不可 / 不可 / 不可 |
| validateScore | 固定3LEGで 2-1 / 3-0 / 3-1 / 1-1 | 可 / 可 / 不可（合計≠3）/ 不可（合計≠3） |
| validateScore | 固定LEG数が偶数（引き分けが起こり得る） | 設定不可（固定は奇数のみ） |

### 15.4 E2Eシナリオ（Playwright、スマホ幅375px）

1. スタッフが8チーム・2組・各3試合の大会を作り公開 → 参加者画面でロビン表に×が各行1つ
2. 参加者AがPIN→チーム選択→試合開始 → 別ブラウザのロビン表でそのセルが「試合中」色になる
3. 参加者Aがスコアを選ぶと確認ポップアップが出て、「戻る」では何も送信されない。続けて参加者AとBが同時に結果送信 → 片方だけ確定、もう片方に「入力済み」表示
4. 予選全試合を消化 → 同率通知 → 抽選で決定 → 決勝生成 → 確定
5. 決勝を最後まで入力 → 敗者グレーアウト、優勝バナー表示、大会が「完了」
6. スタッフが準々決勝の結果を修正しようとする（準決勝が試合中）→ LOCKED で拒否

### 15.5 Claude Code への依頼文例

```text
【フェーズ1】docs/design.md の6〜9章と「15.3 必須テストケース」を読み、
packages/domain に assignGroups / buildPairs / buildRounds / computeStandings /
seedBracket / buildBracket / nextMatch / validateScore を実装してください。
先に 15.3 のテストを書いて失敗することを確認し、それから実装してください。
仕様に曖昧な点があれば実装前に質問をまとめて出してください。
```

## 16. 未決事項・将来拡張

実装開始前に次の未決事項を決める。決まらなければ「既定案」で進め、後から設定で切り替えられるように作る。

### 16.1 未決事項

- [ ] 【決定】順位は 勝敗数（勝数→負数）→ LEG数（勝ちLEG→負けLEG）→ 直接対決 の順（7章の既定どおり）
- [ ] 【決定】結果は提出前に「相手チームと確認をしてください。結果を提出しますか？」のポップアップを出し、提出で確定する（3.4節・10.5節）
- [ ] 1回の大会の典型的な規模（チーム数・ボード数・所要時間）。テストデータと性能確認に使う
- [ ] 複数店舗で使う予定があるか（既定案：データ構造は複数店舗対応、MVPの画面は1店舗前提）
- [ ] ドメイン名とアプリ名
- [ ] 店内にTV掲示用の端末（Fire TV、PCなど）があるか
- [ ] n01を実際に使ってみて、取り入れたい操作感や不満点があれば本書に追記する

### 16.2 将来拡張の候補

| 機能 | 概要 | 今の設計での備え |
| --- | --- | --- |
| ダブルイリミネーション | 2敗で敗退 | matches に loser\_next\_match\_id があるので敗者側ブラケットも表現できる |
| 敗者復活・コンソレーション | 予選敗退組の下位トーナメント | stages を複数持てる。「各組下位」を進出元に指定できるようにすればよい |
| レーティング別クラス分け | Aクラス・Bクラスなど | teams.rating を使い、大会内にクラス別の stages を作る |
| ハンデ戦 | レーティング差でLEGハンデ | match\_format にハンデ設定を追加 |
| ペア抽選 | 個人エントリー→当日ランダムペア | ペア生成後は現行の teams と同じ |
| LEG詳細・スタッツ | 80%・PPD・MPRの記録とランキング | match\_legs テーブルを追加。タイブレークの stats 項目で使う |
| 審判（マーカー）自動割当 | 前試合の敗者が次試合のマーカー | matches に marker\_team\_id を追加 |
| 年間リーグ集計 | 毎月の大会成績をポイント化 | 選手を大会をまたいで名寄せする「選手マスタ」が必要 |
| LINE通知 | 呼び出しをLINEで通知 | F-409の延長。LINE公式アカウント連携 |
