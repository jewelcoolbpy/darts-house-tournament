/**
 * UI 文言はこのファイルに集約する（CLAUDE.md / 設計書 14「言語」）。
 * 将来の多言語化に備え、コンポーネント内に日本語を直接書かない。
 */
export const messages = {
  app: {
    // アプリ名は未決事項（設計書 16.1）。決まり次第ここだけを変える
    name: 'ハウストーナメント',
    description: 'ダーツのハウストーナメント運営を支援するWebアプリ',
  },
  scaffold: {
    heading: 'ハウストーナメント',
    phase: 'フェーズ0：土台のセットアップ完了',
    note: '画面はフェーズ3以降で実装します。',
  },
  common: {
    loading: '読み込み中…',
    retry: '再試行',
  },
} as const;

// デモ版・参加者画面の文言（設計書 10章。文言はこのファイルに集約）
export const t = {
  demoBanner: 'デモ版：サンプルデータです',
  nav: { live: '進行', groups: 'ロビン', matches: '試合', bracket: 'トーナメント', me: 'マイ' },
  status: {
    pending: '待機',
    next: '次',
    called: '呼出中',
    in_progress: '試合中',
    completed: '終了',
    walkover: '不戦',
  },
  live: { heading: '進行状況', board: 'ボード', empty: '空き', nextUp: '次の試合', now: '試合中' },
  groups: { heading: 'ロビン表・順位', standings: '順位', cross: '対戦なし' },
  matches: { heading: '試合一覧', all: 'すべて', mine: '自分の試合', none: '該当する試合はありません' },
  bracket: { heading: '決勝トーナメント', tbd: '勝者待ち' },
  me: { heading: 'マイチーム', next: '次の試合', report: '結果を入力', noNext: '次の試合は未定です' },
  report: {
    heading: '結果を入力',
    pick: 'スコアを選んでください',
    confirmTitle: '相手チームと確認をしてください',
    confirmQ: '結果を提出しますか？',
    back: '戻る',
    submit: '提出する',
    submitted: '提出しました（デモ版のため保存されません）',
    winner: 'の勝ち',
  },
  conn: { live: 'リアルタイム接続中', reconnecting: '再接続中' },
  updatedAt: '最終更新',
} as const;
