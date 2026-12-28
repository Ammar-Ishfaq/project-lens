import { execFile } from 'node:child_process';
import { constants as fsConstants, promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Known agents. Claude and Codex are shown by default; the rest can be switched on.
export const CATALOG = [
  { id: 'claude', label: 'Claude', command: 'claude' },
  { id: 'codex', label: 'Codex', command: 'codex' },
  { id: 'hermes', label: 'Hermes', command: 'hermes' },
  { id: 'commandcode', label: 'Command Code', command: 'commandcode' },
  { id: 'gemini', label: 'Gemini', command: 'gemini' },
  { id: 'copilot', label: 'Copilot', command: 'copilot' },
  { id: 'cursor-agent', label: 'Cursor', command: 'cursor-agent' },
  { id: 'opencode', label: 'OpenCode', command: 'opencode' },
  { id: 'aider', label: 'Aider', command: 'aider' },
  { id: 'amp', label: 'Amp', command: 'amp' },
  { id: 'goose', label: 'Goose', command: 'goose session' },
  { id: 'qwen', label: 'Qwen Code', command: 'qwen' },
  { id: 'crush', label: 'Crush', command: 'crush' },
  { id: 'droid', label: 'Droid', command: 'droid' },
];
export const DEFAULT_IDS = ['claude', 'codex'];
export const MAX_AGENTS = 30;

// A program name or path plus plain arguments: no quotes, pipes, ; & $ or redirects.
const SAFE_COMMAND = /^[\w./-]+( [\w./=:@-]+)*$/;

const CONFIG_PATH = process.env.PROJECT_LENS_AGENTS || path.join(os.homedir(), '.project-lens-launchers.json');
const STATE_PATH = process.env.PROJECT_LENS_STATE || path.join(os.homedir(), '.project-lens-agents.json');

// The folder and command arrive as argv, so they are never spliced into the script text.
const APPLESCRIPT = `on run argv
  tell application "Terminal"
    do script "cd " & quoted form of (item 1 of argv) & " && " & (item 2 of argv)
    activate
  end tell
end run`;

export async function isInstalled(command, pathVar = process.env.PATH || '') {
  const program = command.split(' ')[0];
  const candidates = program.includes('/')
    ? [program]
    : pathVar.split(path.delimiter).filter(Boolean).map((dir) => path.join(dir, program));
  for (const candidate of candidates) {
    try {
      await fs.access(candidate, fsConstants.X_OK);
      return true;
    } catch {
      // try the next one
    }
  }
  return false;
}

// Turns a request into a clean list, or throws with a message for the user.
export function cleanAgents(input) {
  if (!Array.isArray(input) || input.length > MAX_AGENTS) throw new Error(`Choose up to ${MAX_AGENTS} agents.`);
  const seen = new Set();
  return input.map((item) => {
    // Known agents always use our command, whatever was sent.
    let agent = CATALOG.find((known) => known.id === item?.id);
    if (!agent) {
      const label = String(item?.label || '').trim();
      const command = String(item?.command || '').trim();
      if (!label || label.length > 24) throw new Error('Give each agent a name of up to 24 characters.');
      if (command.length > 200 || !SAFE_COMMAND.test(command)) {
        throw new Error(`"${label}": use a program name and plain arguments, without quotes or ; | & $ < >.`);
      }
      agent = { id: `custom:${label.toLowerCase()}`, label, command };
    }
    if (seen.has(agent.id)) throw new Error(`"${agent.label}" is listed twice.`);
    seen.add(agent.id);
    return agent;
  });
}

// The agents shown on the cards: the saved choice, else the installed defaults.
export async function configuredAgents(file = CONFIG_PATH) {
  if (process.platform !== 'darwin') return [];
  try {
    return cleanAgents(JSON.parse(await fs.readFile(file, 'utf8')).agents);
  } catch (error) {
    if (error.code !== 'ENOENT') console.error(`Ignoring ${file}: ${error.message}`);
  }
  const defaults = CATALOG.filter((agent) => DEFAULT_IDS.includes(agent.id));
  const found = await Promise.all(defaults.map((agent) => isInstalled(agent.command)));
  return defaults.filter((_agent, index) => found[index]);
}

export async function saveAgents(input, file = CONFIG_PATH) {
  if (input === null) return fs.rm(file, { force: true });
  const agents = cleanAgents(input);
  await fs.writeFile(file, `${JSON.stringify({ agents }, null, 2)}\n`, 'utf8');
}

export function openInTerminal(dir, command, run = execFile) {
  return new Promise((resolve, reject) => {
    run('osascript', ['-e', APPLESCRIPT, dir, command], (error, _stdout, stderr) => {
      if (error) reject(new Error(String(stderr || error.message).trim()));
      else resolve();
    });
  });
}

export async function readLaunches(file = STATE_PATH) {
  try {
    const parsed = JSON.parse(await fs.readFile(file, 'utf8'));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

export async function recordLaunch(dir, agent, file = STATE_PATH) {
  const launches = await readLaunches(file);
  launches[dir] = { agent, at: new Date().toISOString() };
  await fs.writeFile(file, `${JSON.stringify(launches, null, 2)}\n`, 'utf8');
  return launches[dir];
}
