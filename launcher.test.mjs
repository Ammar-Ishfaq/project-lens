import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { promises as fs } from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { cleanAgents, openInTerminal, readLaunches, recordLaunch } from './launcher.mjs';

test('folder and command are passed as arguments, not spliced into the script', async () => {
  const dir = '/tmp/it\'s "odd"; rm -rf x';
  let args;
  await openInTerminal(dir, 'claude', (_bin, argv, done) => { args = argv; done(null, '', ''); });
  assert.deepEqual(args.slice(2), [dir, 'claude']);
  assert.ok(!args[1].includes('rm -rf'));
});

test('remembers the last agent per folder', async () => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'lens-'));
  const file = path.join(tmp, 'state.json');
  await recordLaunch('/a', 'claude', file);
  await recordLaunch('/a', 'codex', file);
  assert.equal((await readLaunches(file))['/a'].agent, 'codex');
  await fs.rm(tmp, { recursive: true });
});

test('agent settings keep known commands and refuse shell operators', () => {
  const [known, custom] = cleanAgents([{ id: 'claude', command: 'evil' }, { label: 'Resume', command: 'claude --continue' }]);
  assert.equal(known.command, 'claude');
  assert.equal(custom.id, 'custom:resume');
  for (const command of ['a; b', 'a && b', 'a | b', 'a $(b)', 'a\nb', 'a > b', "a 'b'"]) {
    assert.throws(() => cleanAgents([{ label: 'x', command }]), command);
  }
});

test('server rejects untrusted launch requests', async (t) => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'lens-'));
  const port = 4300 + 100 + Math.floor(Math.random() * 500);
  const server = spawn(process.execPath, ['server.mjs', '--root', tmp, '--port', String(port)], {
    cwd: import.meta.dirname,
    env: { ...process.env, PROJECT_LENS_STATE: path.join(tmp, 'state.json'), PROJECT_LENS_AGENTS: path.join(tmp, 'agents.json') },
  });
  t.after(async () => { server.kill(); await fs.rm(tmp, { recursive: true }); });
  await new Promise((resolve) => server.stdout.once('data', resolve));

  const call = (method, url, headers = {}, body = '') => new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method, path: url, headers }, (res) => {
      let text = '';
      res.on('data', (chunk) => { text += chunk; });
      res.on('end', () => resolve({ status: res.statusCode, text }));
    });
    req.on('error', reject);
    req.end(body);
  });

  const { token } = JSON.parse((await call('GET', '/api/agents')).text);
  assert.equal((await call('GET', '/api/agents', { host: 'evil.example' })).status, 403);
  assert.equal((await call('POST', '/api/open', {}, '{}')).status, 403);
  assert.equal((await call('POST', '/api/open', { 'x-lens-token': token, origin: 'http://evil.example' }, '{}')).status, 403);
  assert.equal((await call('POST', '/api/root', { origin: 'http://evil.example' }, '{"root":"/"}')).status, 403);
  assert.equal((await call('POST', '/api/agents', {}, '{"agents":[]}')).status, 403);
  const saved = await call('POST', '/api/agents', { 'x-lens-token': token }, '{"agents":[{"label":"Mine","command":"mytool --fast"}]}');
  assert.equal(saved.status, 200);
  if (process.platform === 'darwin') assert.deepEqual(JSON.parse(saved.text).agents.map((a) => a.label), ['Mine']);
  // Valid token, but a folder that was never scanned.
  assert.equal((await call('POST', '/api/open', { 'x-lens-token': token }, '{"agent":"claude","path":"/etc"}')).status, 400);
});
