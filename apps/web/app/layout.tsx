import type { Metadata, Viewport } from 'next';
import { Geist, IBM_Plex_Sans_JP } from 'next/font/google';

import { messages } from '@/lib/messages';
import { SUPABASE_URL } from '@/lib/site.config';

import './globals.css';

// 欧文・数字は Geist（可変）、日本語は IBM Plex Sans JP。next/font が自己ホストするので外部接続は不要
const geist = Geist({ subsets: ['latin'], variable: '--font-geist', display: 'swap' });
const plex = IBM_Plex_Sans_JP({
  weight: ['400', '500', '600'],
  subsets: ['latin'],
  variable: '--font-plex',
  display: 'swap',
  preload: false,
});

export const metadata: Metadata = {
  title: messages.app.name,
  description: messages.app.description,
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  // テーマごとの theme-color（指示書4-2 の5）
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#fcfcfc' },
    { media: '(prefers-color-scheme: dark)', color: '#111111' },
  ],
};

function buildCsp(): string {
  const supabaseHttp = SUPABASE_URL || '';
  const supabaseWss = SUPABASE_URL ? SUPABASE_URL.replace(/^https:/, 'wss:') : '';
  const connect = ["'self'", supabaseHttp, supabaseWss].filter(Boolean).join(' ');
  // next/font はフォントを自己ホストするため font-src は 'self' で足りる
  return [
    "default-src 'self'",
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

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  // テーマは prefers-color-scheme で自動切替（手動スイッチなし）。dark クラスは付けない
  return (
    <html lang="ja" className={`${geist.variable} ${plex.variable}`}>
      <head>
        <meta httpEquiv="Content-Security-Policy" content={buildCsp()} />
      </head>
      <body>{children}</body>
    </html>
  );
}
