import type { Metadata, Viewport } from 'next';
import { Manrope, Noto_Sans_JP } from 'next/font/google';

import { messages } from '@/lib/messages';
import { SUPABASE_URL } from '@/lib/site.config';

import './globals.css';

// 欧文・数字は Manrope（柔らかく現代的）、日本語は Noto Sans JP。
// next/font が自己ホストするので外部接続は不要（CSP font-src 'self' で足りる）
const manrope = Manrope({ weight: ['400', '500', '600', '700'], subsets: ['latin'], variable: '--font-latin', display: 'swap' });
const notoJp = Noto_Sans_JP({
  weight: ['400', '500', '700'],
  subsets: ['latin'],
  variable: '--font-jp',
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
  // ライト単一テーマ（淡いミントの背景色）
  themeColor: '#ecf6f7',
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
  // ライト単一テーマ（ダークは廃止）
  return (
    <html lang="ja" className={`${manrope.variable} ${notoJp.variable}`}>
      <head>
        <meta httpEquiv="Content-Security-Policy" content={buildCsp()} />
      </head>
      <body>{children}</body>
    </html>
  );
}
