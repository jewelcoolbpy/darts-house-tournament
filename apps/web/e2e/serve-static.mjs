// 静的書き出し（out/）を basePath 配下で配信する。next start は output:'export' では使えないため。
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const outDir = join(here, '..', 'out');
const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? '';
const port = Number(process.env.PORT ?? 3100);

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
};

createServer(async (req, res) => {
  try {
    let urlPath = decodeURIComponent((req.url ?? '/').split('?')[0]);
    if (basePath && urlPath.startsWith(basePath)) urlPath = urlPath.slice(basePath.length);
    if (urlPath.endsWith('/')) urlPath += 'index.html';
    if (urlPath === '') urlPath = '/index.html';
    const filePath = normalize(join(outDir, urlPath));
    if (!filePath.startsWith(outDir)) {
      res.writeHead(403).end('forbidden');
      return;
    }
    const body = await readFile(filePath);
    res.writeHead(200, { 'content-type': TYPES[extname(filePath)] ?? 'application/octet-stream' });
    res.end(body);
  } catch {
    res.writeHead(404).end('not found');
  }
}).listen(port, () => {
  // eslint-disable-next-line no-console
  console.log(`serving out/ at http://127.0.0.1:${port}${basePath}/`);
});
