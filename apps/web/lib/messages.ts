/**
 * UI 文言はこのファイルに集約する（CLAUDE.md / 設計書 14「言語」）。
 */
export const messages = {
  app: {
    name: 'ハウストーナメント',
    description: 'ダーツのハウストーナメント運営を支援するWebアプリ',
  },
  common: {
    loading: '読み込み中',
    retry: 'もう一度',
    vs: 'vs',
  },
} as const;

export const t = {
  demoBanner: 'デモ版：サンプルデータです',
  updatedAt: '最終更新',
  conn: { live: 'リアルタイム接続中', reconnecting: '再接続中' },
  nav: { live: '進行', groups: 'ロビン', matches: '試合', bracket: 'トーナメント', me: 'マイ' },
  state: {
    pending: '待機',
    next: '次',
    called: '呼出中',
    in_progress: '試合中',
    completed: '終了',
    walkover: '不戦',
  },
  home: { cta: '大会を見る' },
  top: {
    nextMatch: 'あなたの次の試合',
    board: '番台',
    after: (n: number) => `あと${n}試合`,
    waiting: '呼ばれるまでお待ちください',
    start: '試合を始める',
    report: '結果を入力',
    boards: 'ボードの状況',
    progress: (done: number, total: number) => `予選 ${done} / ${total} 試合`,
    noNext: '次の試合は未定です',
  },
  groups: { title: 'ロビン表・順位', standings: '順位', advance: '決勝', provisional: '暫定', excluded: '対戦なし' },
  matches: {
    title: '試合一覧',
    all: 'すべて',
    mine: '自分',
    in_progress: '試合中',
    upcoming: '次に呼ばれる',
    pending: '待機',
    completed: '終了',
    none: '該当する試合はありません',
  },
  bracket: { title: '決勝トーナメント', tbd: '勝者待ち', byRound: 'ラウンド', list: '一覧' },
  report: {
    title: '結果を入力',
    pick: 'スコアを選んでください',
    confirmTitle: '相手チームと確認をしてください',
    confirmQ: '結果を提出しますか？',
    back: '戻る',
    submit: '提出する',
    submitted: '提出しました',
    win: '勝ち',
  },
  screen: { live: '進行状況', boards: 'ボード', nextUp: '次に呼ばれる試合', standings: '順位' },
  admin: {
    timetable: {
      title: '台数と進行表',
      boards: '回す台数',
      minutes: '1試合の目安',
      start: '開始時刻',
      minutesUnit: '分',
      summary: (rounds: number, end: string) => `${rounds}巡で予選が終わります（終了見込み ${end}）`,
      confirm: 'この進行表で確定する',
      round: '巡',
    },
    dashboard: {
      title: '進行ダッシュボード',
      boards: 'ボード',
      queue: '待機中の試合',
      recent: '最近の結果',
      empty: '空き',
      callNext: '次を呼ぶ',
      correct: '修正',
      cancel: '取消',
      blockedBusy: (team: string) => `${team}が試合中`,
      elapsed: (m: number) => `経過${m}分`,
    },
  },
  empty: {
    noDraw: 'まだ組み合わせが公開されていません。発表までお待ちください',
  },
} as const;
