// Minimal static file server for local play-testing (no dependencies).
// Usage: node tools/serve.mjs [port]   (serves the game folder)
import { createServer } from 'node:http';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const port = Number(process.argv[2]) || 4173;
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png',
  '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.ogg': 'audio/ogg', '.mp3': 'audio/mpeg',
};

createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  // Dev-only: tools/art.js posts generated store art (PNG data URLs) here; saved to ./itch/
  if (req.method === 'POST' && url.pathname === '/__save') {
    const name = url.searchParams.get('name') || '';
    if (!/^[a-z0-9-]+\.png$/.test(name)) { res.writeHead(400).end('bad name'); return; }
    let body = '';
    for await (const chunk of req) { body += chunk; if (body.length > 20e6) { res.writeHead(413).end(); return; } }
    const m = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(body);
    if (!m) { res.writeHead(400).end('bad data'); return; }
    await mkdir(join(root, 'itch'), { recursive: true });
    await writeFile(join(root, 'itch', name), Buffer.from(m[1], 'base64'));
    res.writeHead(200).end('saved');
    return;
  }
  let path = decodeURIComponent(url.pathname);
  if (path.endsWith('/')) path += 'index.html';
  const file = normalize(join(root, path));
  if (file !== root && !file.startsWith(root + sep)) { res.writeHead(403).end(); return; }
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'Content-Type': types[extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(body);
  } catch {
    res.writeHead(404).end('Not found');
  }
}).listen(port, '127.0.0.1', () => console.log(`Theme Shift on http://localhost:${port}`));
