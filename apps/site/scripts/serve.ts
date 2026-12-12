// Serves dist/ on 127.0.0.1 with the exact headers of vercel.json and gzip, for e2e and
// Lighthouse. Usage: npm run serve -w @nightround/site
import { readFileSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const site = fileURLToPath(new URL('..', import.meta.url));
export const PORT = 4322;

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.woff2': 'font/woff2',
};
const COMPRESSIBLE = /^(text\/|application\/json|image\/svg)/;

interface VercelConfig {
  headers: { source: string; headers: { key: string; value: string }[] }[];
}

export function startServer(port = PORT, siteDir = site): Promise<Server> {
  const dist = resolve(siteDir, 'dist');
  const config = JSON.parse(readFileSync(join(siteDir, 'vercel.json'), 'utf8')) as VercelConfig;
  const headersFor = (path: string) =>
    config.headers.filter((h) => new RegExp(`^${h.source}$`).test(path)).flatMap((h) => h.headers);

  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    const path = decodeURIComponent(url.pathname);
    let file = resolve(dist, `.${path.endsWith('/') ? `${path}index.html` : path}`);
    if (file !== dist && !file.startsWith(dist + sep)) {
      res.writeHead(403).end();
      return;
    }
    let status = 200;
    let body: Buffer;
    try {
      if ((await stat(file)).isDirectory()) file = join(file, 'index.html');
      body = await readFile(file);
    } catch {
      try {
        file = `${file}.html`; // cleanUrls
        body = await readFile(file);
      } catch {
        status = 404;
        file = join(dist, '404.html');
        body = await readFile(file).catch(() => Buffer.from('Not found'));
      }
    }
    for (const h of headersFor(path)) res.setHeader(h.key, h.value);
    const type = TYPES[extname(file)] ?? 'application/octet-stream';
    res.setHeader('Content-Type', type);
    if (COMPRESSIBLE.test(type) && /\bgzip\b/.test(String(req.headers['accept-encoding']))) {
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Vary', 'Accept-Encoding');
      body = gzipSync(body);
    }
    res.writeHead(status).end(body);
  });
  return new Promise((ok) => server.listen(port, '127.0.0.1', () => ok(server)));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await startServer();
  console.log(`serve: dist at http://127.0.0.1:${PORT}/`);
}
