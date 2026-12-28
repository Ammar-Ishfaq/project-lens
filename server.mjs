import { randomBytes } from 'node:crypto';
import http from 'node:http';
import { constants as fsConstants, promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scanProjects, DEFAULT_ROOT } from './scanner.mjs';
import { CATALOG, configuredAgents, isInstalled, openInTerminal, readLaunches, recordLaunch, saveAgents } from './launcher.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(HERE, 'public');
const CACHE_MS = 30_000;
const CONFIG_PATH = process.env.PROJECT_LENS_CONFIG || path.join(os.homedir(), '.project-lens.json');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

function expandHome(input) {
  const trimmed = String(input || '').trim();
  if (!trimmed) return '';
  if (trimmed === '~') return os.homedir();
  if (trimmed.startsWith('~/') || trimmed.startsWith('~\\')) return path.join(os.homedir(), trimmed.slice(2));
  return trimmed;
}

async function readSavedRoot() {
  try {
    const raw = await fs.readFile(CONFIG_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.root === 'string' && parsed.root.trim()) return parsed.root;
  } catch {
    // No config yet, or unreadable config: fall back to the default root.
  }
  return null;
}

async function writeSavedRoot(absPath) {
  await fs.mkdir(path.dirname(CONFIG_PATH), { recursive: true });
  await fs.writeFile(CONFIG_PATH, `${JSON.stringify({ root: absPath }, null, 2)}\n`, 'utf8');
}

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
const savedRoot = await readSavedRoot();
let root = path.resolve(expandHome(cli.root || process.env.PROJECTS_ROOT || savedRoot || DEFAULT_ROOT));
const port = Number(cli.port || process.env.PORT || 4310);

// Required to launch an agent. Only our own page can read it.
const token = randomBytes(24).toString('hex');
const ALLOWED_HOSTS = new Set([`localhost:${port}`, `127.0.0.1:${port}`]);

// Host check stops DNS rebinding; Origin check stops other sites posting to us.
function isTrusted(req) {
  if (!ALLOWED_HOSTS.has(req.headers.host)) return false;
  const origin = req.headers.origin;
  return !origin || origin === `http://${req.headers.host}`;
}

async function readJson(req) {
  let body = '';
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 16 * 1024) return null;
  }
  try {
    return JSON.parse(body || '{}');
  } catch {
    return null;
  }
}

async function agentSettings() {
  const catalog = await Promise.all(CATALOG.map(async (agent) => ({ ...agent, installed: await isInstalled(agent.command) })));
  return {
    supported: process.platform === 'darwin',
    agents: await configuredAgents(),
    catalog,
    token,
    launches: await readLaunches(),
  };
}

let cache = null;
let cacheAt = 0;
let inflight = null;

async function getProjects(force = false) {
  if (!force && cache && Date.now() - cacheAt < CACHE_MS) return cache;
  if (inflight) return inflight;
  const scanRoot = root;
  const promise = scanProjects(scanRoot)
    .then((data) => {
      if (scanRoot === root) {
        cache = data;
        cacheAt = Date.now();
      }
      return data;
    })
    .finally(() => {
      if (inflight === promise) inflight = null;
    });
  inflight = promise;
  return promise;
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
    if (!isTrusted(req)) {
      sendJson(res, 403, { error: 'Forbidden' });
      return;
    }
    if (req.method === 'GET' && url.pathname === '/api/agents') {
      sendJson(res, 200, await agentSettings());
      return;
    }
    if (req.method === 'POST' && url.pathname === '/api/agents') {
      if (req.headers['x-lens-token'] !== token) {
        sendJson(res, 403, { error: 'Reload the page and try again.' });
        return;
      }
      const payload = await readJson(req);
      try {
        if (!payload) throw new Error('Invalid request.');
        await saveAgents(payload.reset ? null : payload.agents);
      } catch (error) {
        sendJson(res, 400, { error: error.message });
        return;
      }
      sendJson(res, 200, await agentSettings());
      return;
    }
    if (req.method === 'POST' && url.pathname === '/api/open') {
      if (req.headers['x-lens-token'] !== token) {
        sendJson(res, 403, { error: 'Reload the page and try again.' });
        return;
      }
      const payload = await readJson(req);
      const agent = (await configuredAgents()).find((item) => item.id === payload?.agent);
      // Only folders the scanner listed can be opened.
      const project = (await getProjects()).projects.find((item) => item.absPath === payload?.path);
      if (!agent || !project) {
        sendJson(res, 400, { error: 'Unknown agent or project.' });
        return;
      }
      await openInTerminal(project.absPath, agent.command);
      sendJson(res, 200, { launch: await recordLaunch(project.absPath, agent.id) });
      return;
    }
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
    if (req.method === 'POST' && url.pathname === '/api/root') {
      let body = '';
      for await (const chunk of req) {
        body += chunk;
        if (body.length > 16 * 1024) {
          sendJson(res, 413, { error: 'Request body too large' });
          return;
        }
      }
      let payload = null;
      try {
        payload = JSON.parse(body || '{}');
      } catch {
        sendJson(res, 400, { error: 'Invalid JSON body' });
        return;
      }
      const input = typeof payload?.root === 'string' ? payload.root.trim() : '';
      if (!input) {
        sendJson(res, 400, { error: 'Enter a folder path.' });
        return;
      }
      const absPath = path.resolve(expandHome(input));
      let stat = null;
      try {
        stat = await fs.stat(absPath);
      } catch {
        stat = null;
      }
      if (!stat || !stat.isDirectory()) {
        sendJson(res, 400, { error: `Folder not found: ${absPath}` });
        return;
      }
      try {
        await fs.access(absPath, fsConstants.R_OK);
      } catch {
        sendJson(res, 400, { error: `Folder is not readable: ${absPath}` });
        return;
      }
      root = absPath;
      cache = null;
      cacheAt = 0;
      inflight = null;
      try {
        await writeSavedRoot(absPath);
      } catch (error) {
        console.error(`Could not save folder setting to ${CONFIG_PATH}: ${error instanceof Error ? error.message : error}`);
      }
      console.log(`Projects folder set to: ${absPath}`);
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
  console.log(`Project Manager: http://localhost:${port}`);
  console.log(`Scanning: ${root}`);
});
