import type { Metadata, Viewport } from 'next';

import { messages } from '@/lib/messages';
import { SUPABASE_URL } from '@/lib/site.config';

import './globals.css';

export const metadata: Metadata = {
  title: messages.app.name,
  description: messages.app.description,
  // 公開URLは検索エンジンに載せない（設計書 14「公開URL」）
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  // ユーザーの拡大操作を妨げない（設計書 14「アクセシビリティ」）
  maximumScale: 5,
  themeColor: '#14110f',
};

/**
 * Content-Security-Policy（設計書 11.2 / 14）。
 * GitHub Pages はレスポンスヘッダーを設定できないので meta で指定する。
 * script は自サイトのみ、接続先は自分の Supabase プロジェクト（https・wss）のみに限定。
 * 参加者トークンを localStorage に置くため、XSS を入れないことが前提防御になる。
 */
function buildCsp(): string {
  const supabaseHttp = SUPABASE_URL || '';
  const supabaseWss = SUPABASE_URL ? SUPABASE_URL.replace(/^https:/, 'wss:') : '';
  const connect = ["'self'", supabaseHttp, supabaseWss].filter(Boolean).join(' ');
  return [
    "default-src 'self'",
    // Next.js の初期化インラインスクリプト用に 'unsafe-inline' を許容（静的書き出し時に必要）
    "script-src 'self' 'unsafe-inline'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    `connect-src ${connect}`,
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ');
}

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  // ダークテーマを既定とする（設計書 10.1）
  return (
    <html lang="ja" className="dark">
      <head>
        <meta httpEquiv="Content-Security-Policy" content={buildCsp()} />
      </head>
      <body className="bg-background text-foreground min-h-dvh antialiased">{children}</body>
    </html>
  );
}
