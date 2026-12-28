const STACK_COLORS = {
  Flutter: '#54c5f8',
  Dart: '#3b9bff',
  Android: '#3ddc84',
  'Kotlin Multiplatform': '#a78bfa',
  iOS: '#c9ced8',
  PlatformIO: '#ff9447',
  Arduino: '#16b8b8',
  Python: '#ffd43b',
  Jupyter: '#f37726',
  Java: '#f89820',
  'Next.js': '#e8eef5',
  React: '#61dafb',
  'React Native': '#61dafb',
  Vue: '#42b883',
  Svelte: '#ff5c33',
  Angular: '#f0506e',
  Astro: '#ff5d01',
  NestJS: '#ee476f',
  Express: '#8cc84b',
  Node: '#7fc55c',
  Go: '#00add8',
  Rust: '#dea584',
  'C/C++': '#6ea8e6',
  'C#': '#b07cff',
  PHP: '#9aa4d8',
  Ruby: '#e05a52',
  Web: '#e8734a',
  'Git repository': '#8b96a8',
};

const ICON_COPY = 'M5.5 5.5V3.9c0-.8.6-1.4 1.4-1.4h5.2c.8 0 1.4.6 1.4 1.4v5.2c0 .8-.6 1.4-1.4 1.4h-1.6M3.9 5.5h5.2c.8 0 1.4.6 1.4 1.4v5.2c0 .8-.6 1.4-1.4 1.4H3.9c-.8 0-1.4-.6-1.4-1.4V6.9c0-.8.6-1.4 1.4-1.4z';
const ICON_CLOCK = 'M8 2.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11zM8 5v3.2l2.2 1.3';
const ICON_BRANCH = 'M4.5 2.8v10.4M4.5 6.5c0 1.7 1.2 2.6 2.9 2.6h2.1a2 2 0 0 0 2-2V4.8';

const THEME_STORAGE_KEY = 'pm-theme';
const THEME_ORDER = ['system', 'light', 'dark'];
const THEME_LABELS = { system: 'System', light: 'Light', dark: 'Dark' };
const darkSchemeQuery = typeof window.matchMedia === 'function'
  ? window.matchMedia('(prefers-color-scheme: dark)')
  : null;

const els = {
  rootPath: document.getElementById('rootPath'),
  rootBtn: document.getElementById('rootBtn'),
  rootDialog: document.getElementById('rootDialog'),
  rootForm: document.getElementById('rootForm'),
  rootInput: document.getElementById('rootInput'),
  rootError: document.getElementById('rootError'),
  rootCancel: document.getElementById('rootCancel'),
  rootSubmit: document.getElementById('rootSubmit'),
  scanMeta: document.getElementById('scanMeta'),
  refreshBtn: document.getElementById('refreshBtn'),
  themeBtn: document.getElementById('themeBtn'),
  themeLabel: document.getElementById('themeLabel'),
  search: document.getElementById('search'),
  stack: document.getElementById('stack'),
  sort: document.getElementById('sort'),
  categories: document.getElementById('categories'),
  summary: document.getElementById('summary'),
  clearFilters: document.getElementById('clearFilters'),
  error: document.getElementById('error'),
  grid: document.getElementById('grid'),
  empty: document.getElementById('empty'),
  toast: document.getElementById('toast'),
};

const state = {
  projects: [],
  meta: null,
  query: '',
  category: 'all',
  stack: 'all',
  sort: 'recent',
  theme: readThemePref(),
  loaded: false,
  agents: [],
  launches: {},
  token: '',
  catalog: [],
};

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function svgIcon(pathData, size = 12) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.5');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  const pathNode = document.createElementNS(ns, 'path');
  pathNode.setAttribute('d', pathData);
  svg.append(pathNode);
  return svg;
}

function colorFor(tag) {
  if (STACK_COLORS[tag]) return STACK_COLORS[tag];
  let hash = 0;
  for (let i = 0; i < tag.length; i++) hash = (hash * 31 + tag.charCodeAt(i)) % 360;
  return `hsl(${hash} 62% 68%)`;
}

function formatRelative(iso, now = Date.now()) {
  const time = Date.parse(iso);
  if (Number.isNaN(time)) return 'unknown';
  const diff = Math.max(0, now - time);
  const minute = 60_000;
  const hour = 3_600_000;
  const day = 86_400_000;
  if (diff < minute) return 'just now';
  if (diff < hour) return `${Math.floor(diff / minute)}m ago`;
  if (diff < day) return `${Math.floor(diff / hour)}h ago`;
  if (diff < 7 * day) return `${Math.floor(diff / day)}d ago`;
  const date = new Date(time);
  const sameYear = date.getFullYear() === new Date(now).getFullYear();
  return date.toLocaleDateString(undefined, sameYear
    ? { month: 'short', day: 'numeric' }
    : { month: 'short', day: 'numeric', year: 'numeric' });
}

let toastTimer = null;
function showToast(message) {
  els.toast.textContent = message;
  els.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.remove('show'), 1900);
}

function normalizeThemePref(value) {
  return value === 'light' || value === 'dark' || value === 'system' ? value : null;
}

function readThemePref() {
  try {
    const stored = normalizeThemePref(localStorage.getItem(THEME_STORAGE_KEY));
    if (stored) return stored;
  } catch {
    // localStorage unavailable (private mode / blocked storage) — fall through.
  }
  return normalizeThemePref(document.documentElement.dataset.themePref) || 'system';
}

function nextThemePref(pref) {
  const index = THEME_ORDER.indexOf(pref);
  return THEME_ORDER[(index + 1) % THEME_ORDER.length];
}

function resolveTheme(pref) {
  if (pref === 'light' || pref === 'dark') return pref;
  return darkSchemeQuery && darkSchemeQuery.matches ? 'dark' : 'light';
}

function updateThemeButton() {
  if (!els.themeBtn) return;
  const label = THEME_LABELS[state.theme] || THEME_LABELS.system;
  const next = THEME_LABELS[nextThemePref(state.theme)] || THEME_LABELS.system;
  els.themeBtn.dataset.themePref = state.theme;
  els.themeBtn.setAttribute('aria-label', `Theme: ${label}. Activate to use ${next}.`);
  els.themeBtn.title = `Theme: ${label} — switch to ${next}`;
  if (els.themeLabel) els.themeLabel.textContent = label;
}

function applyTheme({ announce = false } = {}) {
  const root = document.documentElement;
  const resolved = resolveTheme(state.theme);
  root.dataset.theme = resolved;
  root.dataset.themePref = state.theme;
  root.style.colorScheme = resolved;
  updateThemeButton();
  if (announce) {
    const suffix = state.theme === 'system' ? ` (${THEME_LABELS[resolved]})` : '';
    showToast(`Theme: ${THEME_LABELS[state.theme]}${suffix}`);
  }
}

function setThemePref(pref, { announce = false } = {}) {
  state.theme = normalizeThemePref(pref) || 'system';
  try {
    localStorage.setItem(THEME_STORAGE_KEY, state.theme);
  } catch {
    // Ignore storage failures; the choice still applies for this session.
  }
  applyTheme({ announce });
}

function initTheme() {
  if (els.themeBtn) {
    els.themeBtn.addEventListener('click', () => {
      setThemePref(nextThemePref(state.theme), { announce: true });
    });
  }
  if (darkSchemeQuery) {
    const onSchemeChange = () => {
      if (state.theme === 'system') applyTheme();
    };
    if (typeof darkSchemeQuery.addEventListener === 'function') {
      darkSchemeQuery.addEventListener('change', onSchemeChange);
    } else if (typeof darkSchemeQuery.addListener === 'function') {
      darkSchemeQuery.addListener(onSchemeChange);
    }
  }
  applyTheme();
}

async function copyText(text) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall through to execCommand
  }
  try {
    const area = el('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.append(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  } catch {
    return false;
  }
}

function makeChip(label, value, count) {
  const chip = el('button', 'chip');
  chip.type = 'button';
  chip.dataset.value = value;
  if (state.category === value) chip.classList.add('active');
  chip.append(el('span', 'chip-label', label), el('span', 'chip-count', String(count)));
  chip.addEventListener('click', () => {
    state.category = value;
    updateChipActive();
    render();
  });
  return chip;
}

function updateChipActive() {
  for (const chip of els.categories.children) {
    chip.classList.toggle('active', chip.dataset.value === state.category);
  }
}

function makeOption(value, label) {
  const option = document.createElement('option');
  option.value = value;
  option.textContent = label;
  return option;
}

function buildFilterOptions() {
  const categoryCounts = new Map();
  const stackCounts = new Map();
  for (const project of state.projects) {
    categoryCounts.set(project.category, (categoryCounts.get(project.category) || 0) + 1);
    for (const tag of project.tags) stackCounts.set(tag, (stackCounts.get(tag) || 0) + 1);
  }
  if (state.category !== 'all' && !categoryCounts.has(state.category)) state.category = 'all';
  if (state.stack !== 'all' && !stackCounts.has(state.stack)) state.stack = 'all';

  const chips = [makeChip('All', 'all', state.projects.length)];
  [...categoryCounts.entries()]
    .sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true, sensitivity: 'base' }))
    .forEach(([name, count]) => chips.push(makeChip(name, name, count)));
  els.categories.replaceChildren(...chips);
  const isFlatFolder = state.projects.length > 0 && state.projects.every((project) => project.id === project.category);
  els.categories.hidden = isFlatFolder || categoryCounts.size <= 1;

  const stackOptions = [makeOption('all', `All stacks (${state.projects.length})`)];
  [...stackCounts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .forEach(([tag, count]) => stackOptions.push(makeOption(tag, `${tag} (${count})`)));
  els.stack.replaceChildren(...stackOptions);
  els.stack.value = state.stack;
}

function visibleProjects() {
  const query = state.query.trim().toLowerCase();
  const list = state.projects.filter((project) => {
    if (state.category !== 'all' && project.category !== state.category) return false;
    if (state.stack !== 'all' && !project.tags.includes(state.stack)) return false;
    if (!query) return true;
    const haystack = `${project.name} ${project.path} ${project.category} ${project.tags.join(' ')}`.toLowerCase();
    return haystack.includes(query);
  });
  const comparators = {
    recent: (a, b) => Date.parse(b.lastModified) - Date.parse(a.lastModified),
    name: (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }),
    category: (a, b) => a.category.localeCompare(b.category, undefined, { numeric: true, sensitivity: 'base' })
      || a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }),
  };
  return list.sort(comparators[state.sort] || comparators.recent);
}

async function loadAgents() {
  try {
    const response = await fetch('/api/agents');
    if (!response.ok) return;
    applyAgents(await response.json());
  } catch {
    // The dashboard still works without launch buttons.
  }
}

function applyAgents(data) {
  state.agents = data.agents;
  state.catalog = data.catalog;
  state.launches = data.launches;
  state.token = data.token;
  document.getElementById('agentsBtn').hidden = !data.supported;
  if (state.loaded) render();
}

function customRow(agent = { label: '', command: '' }) {
  const row = el('div', 'custom-row');
  const name = el('input', 'modal-input custom-name');
  name.placeholder = 'Name';
  name.maxLength = 24;
  name.value = agent.label;
  const command = el('input', 'modal-input custom-command');
  command.placeholder = 'Command, e.g. claude --continue';
  command.spellcheck = false;
  command.value = agent.command;
  const remove = el('button', 'btn small', 'Remove');
  remove.type = 'button';
  remove.addEventListener('click', () => row.remove());
  row.append(name, command, remove);
  return row;
}

function openAgentsDialog() {
  const shown = new Set(state.agents.map((agent) => agent.id));
  const known = new Set(state.catalog.map((agent) => agent.id));
  document.getElementById('agentList').replaceChildren(...state.catalog.map((agent) => {
    const label = el('label', 'agent-choice');
    const box = el('input');
    box.type = 'checkbox';
    box.value = agent.id;
    box.checked = shown.has(agent.id);
    label.append(box, el('span', null, agent.label));
    if (!agent.installed) label.append(el('small', null, 'not found'));
    return label;
  }));
  document.getElementById('customList').replaceChildren(...state.agents.filter((agent) => !known.has(agent.id)).map(customRow));
  document.getElementById('agentsError').hidden = true;
  document.getElementById('agentsDialog').showModal();
}

async function saveAgentSettings(body) {
  const error = document.getElementById('agentsError');
  try {
    const response = await fetch('/api/agents', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-lens-token': state.token },
      body: JSON.stringify(body),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || `Request failed (${response.status})`);
    applyAgents(data);
    document.getElementById('agentsDialog').close();
    showToast('Agents saved');
  } catch (failure) {
    error.textContent = failure.message;
    error.hidden = false;
    // Refreshes the token after a server restart without closing the form.
    fetch('/api/agents').then((r) => r.json()).then((data) => { state.token = data.token; }).catch(() => {});
  }
}

function initAgentsDialog() {
  const dialog = document.getElementById('agentsDialog');
  document.getElementById('agentsBtn').addEventListener('click', openAgentsDialog);
  document.getElementById('agentsCancel').addEventListener('click', () => dialog.close());
  document.getElementById('agentsReset').addEventListener('click', () => saveAgentSettings({ reset: true }));
  document.getElementById('agentAdd').addEventListener('click', () => {
    const row = customRow();
    document.getElementById('customList').append(row);
    row.querySelector('input').focus();
  });
  document.getElementById('agentsForm').addEventListener('submit', (event) => {
    event.preventDefault();
    const ticked = [...document.querySelectorAll('#agentList input:checked')].map((box) => ({ id: box.value }));
    const custom = [...document.querySelectorAll('.custom-row')].map((row) => ({
      label: row.querySelector('.custom-name').value,
      command: row.querySelector('.custom-command').value,
    }));
    saveAgentSettings({ agents: [...ticked, ...custom] });
  });
}

async function openAgent(project, agent) {
  try {
    const response = await fetch('/api/open', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-lens-token': state.token },
      body: JSON.stringify({ path: project.absPath, agent: agent.id }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || `Request failed (${response.status})`);
    state.launches[project.absPath] = data.launch;
    render();
    showToast(`Opening ${agent.label} in ${project.name}`);
  } catch (error) {
    showToast(`Could not open ${agent.label}: ${error.message}`);
    // A restarted server has a new token; fetch it so the next click works.
    loadAgents();
  }
}

function renderAgents(project) {
  const box = el('div', 'agents');
  const row = el('div', 'agent-row');
  for (const agent of state.agents) {
    const button = el('button', 'agent-btn', agent.label);
    button.type = 'button';
    button.title = `Open ${agent.label} in Terminal at ${project.path}`;
    button.addEventListener('click', () => openAgent(project, agent));
    row.append(button);
  }
  box.append(row);
  const last = state.launches[project.absPath];
  if (last) {
    const label = state.agents.find((agent) => agent.id === last.agent)?.label || last.agent;
    box.append(el('div', 'last-agent', `last opened: ${label} · ${formatRelative(last.at)}`));
  }
  return box;
}

function renderCard(project) {
  const card = el('article', 'card');

  const head = el('div', 'card-head');
  const name = el('h3', 'name', project.name);
  name.title = project.name;
  head.append(name);
  if (project.git?.dirty) {
    const dot = el('span', 'dirty-dot');
    dot.title = `${project.git.changes} uncommitted change${project.git.changes === 1 ? '' : 's'}`;
    head.append(dot);
  }
  card.append(head);

  const tags = el('div', 'tags');
  for (const tag of project.tags) {
    const badge = el('span', 'badge', tag);
    badge.style.setProperty('--tag-color', colorFor(tag));
    tags.append(badge);
  }
  card.append(tags);

  const pathBtn = el('button', 'path-btn');
  pathBtn.type = 'button';
  pathBtn.title = `Copy full path: ${project.absPath}`;
  pathBtn.append(svgIcon(ICON_COPY), el('span', null, project.path));
  pathBtn.addEventListener('click', async () => {
    const ok = await copyText(project.absPath);
    showToast(ok ? 'Path copied' : 'Could not copy path');
  });
  card.append(pathBtn);

  if (project.nestedIn) {
    const parent = state.projects.find((item) => item.id === project.nestedIn);
    const nested = el('div', 'nested');
    nested.append('inside ');
    nested.append(el('strong', null, parent?.name || project.nestedIn));
    card.append(nested);
  }

  if (state.agents.length) card.append(renderAgents(project));

  const meta = el('div', 'card-meta');
  const modified = el('span', 'meta-item');
  modified.title = `Last activity: ${new Date(project.lastModified).toLocaleString()}`;
  modified.append(svgIcon(ICON_CLOCK, 11), el('span', null, `updated ${formatRelative(project.lastModified)}`));
  meta.append(modified);

  const metaRight = el('span', 'meta-right');
  if (project.git?.branch) {
    const branch = el('span', 'meta-item');
    branch.title = `Git branch in ${project.git.root}`;
    const branchText = el('span', 'branch');
    const suffix = `${project.git.ahead ? ` ↑${project.git.ahead}` : ''}${project.git.behind ? ` ↓${project.git.behind}` : ''}`;
    branchText.textContent = `${project.git.branch}${suffix}`;
    branch.append(svgIcon(ICON_BRANCH, 11), branchText);
    metaRight.append(branch);
  }
  if (project.git?.dirty) {
    const dirty = el('span', 'meta-item dirty');
    dirty.title = `${project.git.changes} uncommitted change${project.git.changes === 1 ? '' : 's'}`;
    dirty.textContent = `● ${project.git.changes}`;
    metaRight.append(dirty);
  }
  meta.append(metaRight);
  card.append(meta);

  return card;
}

function render() {
  if (!state.loaded) {
    els.summary.textContent = 'Scanning projects…';
    els.clearFilters.hidden = true;
    els.empty.hidden = true;
    els.grid.replaceChildren(...Array.from({ length: 6 }, () => el('div', 'card skeleton')));
    return;
  }

  const list = visibleProjects();
  const total = state.projects.length;
  els.summary.textContent = `Showing ${list.length} of ${total} project${total === 1 ? '' : 's'}`;
  els.clearFilters.hidden = !(state.query || state.category !== 'all' || state.stack !== 'all');
  els.empty.hidden = !(total > 0 && list.length === 0);
  els.grid.replaceChildren(...list.map(renderCard));
}

function applyData(data) {
  state.projects = Array.isArray(data.projects) ? data.projects : [];
  state.meta = data;
  state.loaded = true;
  els.rootPath.textContent = data.root || '';
  if (els.rootBtn) {
    const root = data.root || '';
    els.rootBtn.title = `Projects folder: ${root}. Click to change.`;
    els.rootBtn.setAttribute('aria-label', `Projects folder: ${root}. Change folder.`);
  }
  const scanned = new Date(data.scannedAt);
  if (Number.isNaN(scanned.getTime())) {
    els.scanMeta.textContent = '';
  } else {
    els.scanMeta.textContent = `scanned ${scanned.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
    els.scanMeta.title = `Last scan took ${data.durationMs} ms`;
  }
  buildFilterOptions();
  render();
}

function setScanning(scanning) {
  els.refreshBtn.disabled = scanning;
  els.refreshBtn.classList.toggle('scanning', scanning);
  els.grid.classList.toggle('refreshing', scanning && state.loaded);
  if (scanning && !state.loaded) render();
}

function showError(message) {
  els.error.hidden = false;
  const retry = el('button', 'btn small', 'Try again');
  retry.type = 'button';
  retry.addEventListener('click', () => load({ force: true }));
  els.error.replaceChildren(el('p', null, `Could not load projects: ${message}`), retry);
}

function hideError() {
  els.error.hidden = true;
  els.error.replaceChildren();
}

async function load({ force = false } = {}) {
  setScanning(true);
  hideError();
  try {
    const response = await fetch(force ? '/api/scan' : '/api/projects', { method: force ? 'POST' : 'GET' });
    let data = null;
    try {
      data = await response.json();
    } catch {
      data = null;
    }
    if (!response.ok) throw new Error(data?.error || `Request failed (${response.status})`);
    applyData(data);
    if (force) showToast(`Rescan complete — ${data.total} project${data.total === 1 ? '' : 's'}`);
  } catch (error) {
    showError(error instanceof Error ? error.message : String(error));
    if (!state.loaded) {
      state.loaded = true;
      els.summary.textContent = '';
      els.grid.replaceChildren();
    }
  } finally {
    setScanning(false);
  }
}

function openRootDialog() {
  if (!els.rootDialog) return;
  els.rootInput.value = state.meta?.root || '';
  els.rootError.hidden = true;
  els.rootError.textContent = '';
  els.rootSubmit.disabled = false;
  els.rootSubmit.textContent = 'Scan folder';
  els.rootDialog.showModal();
  els.rootInput.focus();
  els.rootInput.select();
}

function showRootError(message) {
  els.rootError.textContent = message;
  els.rootError.hidden = false;
}

async function submitRootForm(event) {
  event.preventDefault();
  const value = els.rootInput.value.trim();
  if (!value) {
    showRootError('Enter a folder path.');
    els.rootInput.focus();
    return;
  }
  els.rootError.hidden = true;
  els.rootSubmit.disabled = true;
  els.rootSubmit.textContent = 'Scanning…';
  setScanning(true);
  try {
    const response = await fetch('/api/root', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ root: value }),
    });
    let data = null;
    try {
      data = await response.json();
    } catch {
      data = null;
    }
    if (!response.ok) throw new Error(data?.error || `Request failed (${response.status})`);
    state.query = '';
    state.category = 'all';
    state.stack = 'all';
    els.search.value = '';
    hideError();
    els.rootDialog.close();
    applyData(data);
    showToast(`Scanning ${data.root}`);
  } catch (error) {
    showRootError(error instanceof Error ? error.message : String(error));
  } finally {
    els.rootSubmit.disabled = false;
    els.rootSubmit.textContent = 'Scan folder';
    setScanning(false);
  }
}

function isTypingTarget(target) {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

function init() {
  initTheme();
  if (els.rootBtn) els.rootBtn.addEventListener('click', openRootDialog);
  if (els.rootForm) els.rootForm.addEventListener('submit', submitRootForm);
  if (els.rootCancel) els.rootCancel.addEventListener('click', () => els.rootDialog.close());
  if (els.rootDialog) {
    els.rootDialog.addEventListener('click', (event) => {
      if (event.target === els.rootDialog) els.rootDialog.close();
    });
  }
  els.search.addEventListener('input', () => {
    state.query = els.search.value;
    render();
  });
  els.sort.addEventListener('change', () => {
    state.sort = els.sort.value;
    render();
  });
  els.stack.addEventListener('change', () => {
    state.stack = els.stack.value;
    render();
  });
  els.refreshBtn.addEventListener('click', () => load({ force: true }));
  els.clearFilters.addEventListener('click', () => {
    state.query = '';
    state.category = 'all';
    state.stack = 'all';
    els.search.value = '';
    els.stack.value = 'all';
    updateChipActive();
    render();
  });
  document.addEventListener('keydown', (event) => {
    if (els.rootDialog?.open || document.getElementById('agentsDialog').open) return;
    if (event.key === '/' && !isTypingTarget(event.target)) {
      event.preventDefault();
      els.search.focus();
      els.search.select();
    }
    if (event.key === 'Escape' && document.activeElement === els.search) {
      els.search.value = '';
      state.query = '';
      render();
      els.search.blur();
    }
  });
  initAgentsDialog();
  load();
  loadAgents();
}

init();
