import http from 'node:http';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scanProjects, DEFAULT_ROOT } from './scanner.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(HERE, 'public');
const CACHE_MS = 30_000;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

function parseArgs(argv) {
  const options = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--root' && argv[i + 1]) options.root = argv[++i];
    else if (arg === '--port' && argv[i + 1]) options.port = argv[++i];
    else if (!arg.startsWith('-') && !options.root) options.root = arg;
  }
  return options;
}

const cli = parseArgs(process.argv.slice(2));
const root = path.resolve(cli.root || process.env.PROJECTS_ROOT || DEFAULT_ROOT);
const port = Number(cli.port || process.env.PORT || 4310);

let cache = null;
let cacheAt = 0;
let inflight = null;

async function getProjects(force = false) {
  if (!force && cache && Date.now() - cacheAt < CACHE_MS) return cache;
  if (inflight) return inflight;
  inflight = scanProjects(root)
    .then((data) => {
      cache = data;
      cacheAt = Date.now();
      return data;
    })
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  });
  res.end(body);
}

async function serveStatic(res, pathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    res.writeHead(400, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('Bad request');
    return;
  }
  const requested = decoded === '/' ? '/index.html' : decoded;
  const target = path.resolve(PUBLIC_DIR, `.${requested}`);
  if (target !== PUBLIC_DIR && !target.startsWith(PUBLIC_DIR + path.sep)) {
    res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }
  try {
    const data = await fs.readFile(target);
    const type = MIME_TYPES[path.extname(target).toLowerCase()] || 'application/octet-stream';
    res.writeHead(200, { 'content-type': type, 'cache-control': 'no-cache' });
    res.end(data);
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('Not found');
  }
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    if (req.method === 'GET' && url.pathname === '/api/projects') {
      const data = await getProjects(url.searchParams.get('refresh') === '1');
      sendJson(res, 200, data);
      return;
    }
    if (req.method === 'POST' && url.pathname === '/api/scan') {
      const data = await getProjects(true);
      sendJson(res, 200, data);
      return;
    }
    if (req.method === 'GET' || req.method === 'HEAD') {
      await serveStatic(res, url.pathname);
      return;
    }
    res.writeHead(405, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('Method not allowed');
  } catch (error) {
    sendJson(res, 500, { error: error instanceof Error ? error.message : String(error) });
  }
});

server.on('error', (error) => {
  if (error.code === 'EADDRINUSE') {
    console.error(`Port ${port} is already in use. Try: PORT=${port + 1} npm start`);
  } else {
    console.error(error);
  }
  process.exit(1);
});

server.listen(port, '127.0.0.1', () => {
  console.log(`Project Manager — http://localhost:${port}`);
  console.log(`Scanning: ${root}`);
});
