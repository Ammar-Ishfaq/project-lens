import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const execFileAsync = promisify(execFile);

export const DEFAULT_ROOT = path.join(os.homedir(), 'Projects');
export const MAX_DEPTH = 4;

const IGNORED_DIRS = new Set([
  'node_modules', 'build', 'dist', 'out', 'target', 'coverage',
  'Pods', 'DerivedData', '.dart_tool', '.gradle', '.idea', '.kotlin',
  '.next', '.nuxt', '.venv', 'venv', '__pycache__', '.pub-cache',
  '.turbo', '.parcel-cache', '.mypy_cache', '.pytest_cache', '.ruff_cache',
  '.build', '.cache', '.fvm', 'ephemeral', '.symlinks', '.plugin_symlinks',
  'xcuserdata', '.expo', '.terraform', '.serverless', 'repositories', 'public',
]);

const FLUTTER_PLATFORM_DIRS = new Set(['android', 'ios', 'macos', 'linux', 'windows', 'web']);
const MODULE_DIR_NAMES = new Set([
  'app', 'library', 'shared', 'core', 'common', 'data', 'domain',
  'feature', 'features', 'lib', 'androidapp', 'android-app',
]);
const GENERIC_CHILD_NAMES = new Set([
  'server', 'functions', 'backend', 'frontend', 'api', 'web', 'client', 'dashboard', 'admin',
]);
const NAMED_FROM_SETTINGS_DIRS = new Set(['android', 'androidapp', 'app']);
const PAGE_DIR_NAMES = new Set([
  'terms', 'privacy', 'privacy-policy', 'legal', 'layouts', 'templates',
  'partials', 'components', 'views', 'docs',
]);
const WEAK_TAGS = new Set(['Python', 'Jupyter', 'Node', 'Web', 'Git repository']);

function isIgnoredDirName(name) {
  if (!name || name.startsWith('.')) return true;
  if (IGNORED_DIRS.has(name)) return true;
  return /(_zip|-zip| copy)$/i.test(name);
}

async function readText(file, maxBytes = 256 * 1024) {
  try {
    const buf = await fs.readFile(file);
    return (buf.length > maxBytes ? buf.subarray(0, maxBytes) : buf).toString('utf8');
  } catch {
    return null;
  }
}

async function pathExists(target) {
  try {
    await fs.access(target);
    return true;
  } catch {
    return false;
  }
}

async function statMtime(target) {
  try {
    const stat = await fs.stat(target);
    return stat.mtimeMs;
  } catch {
    return 0;
  }
}

async function mapLimit(items, limit, worker) {
  const results = new Array(items.length);
  let next = 0;
  async function run() {
    while (next < items.length) {
      const index = next++;
      results[index] = await worker(items[index]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run));
  return results;
}

async function detectProject(absDir, relDir, files, dirs, entries, hasGit) {
  const dirBase = path.posix.basename(relDir).toLowerCase();
  const tags = [];
  const manifests = [];
  const addTag = (tag) => {
    if (!tags.includes(tag)) tags.push(tag);
  };
  let isFlutter = false;
  let isKotlinMp = false;
  let settingsName = null;

  if (files.has('pubspec.yaml')) {
    const content = (await readText(path.join(absDir, 'pubspec.yaml'))) || '';
    isFlutter = /sdk\s*:\s*flutter\b/.test(content);
    addTag(isFlutter ? 'Flutter' : 'Dart');
    manifests.push('pubspec.yaml');
  }

  const gradleFiles = ['settings.gradle.kts', 'settings.gradle', 'build.gradle.kts', 'build.gradle']
    .filter((file) => files.has(file));
  if (gradleFiles.length > 0) {
    const hasOwnManifest = files.has('AndroidManifest.xml')
      || (await pathExists(path.join(absDir, 'src', 'main', 'AndroidManifest.xml')))
      || (await pathExists(path.join(absDir, 'app', 'src', 'main', 'AndroidManifest.xml')));
    let gradleApp = false;
    let gradleMp = false;
    let hasSettings = false;
    for (const file of gradleFiles) {
      if (file.startsWith('settings.gradle')) hasSettings = true;
      const content = (await readText(path.join(absDir, file))) || '';
      if (/com\.android\.application|libs\.plugins\.android\.application/.test(content)) gradleApp = true;
      if (/multiplatform/i.test(content)) gradleMp = true;
      if (!settingsName && file.startsWith('settings.gradle')) {
        const match = content.match(/rootProject\.name\s*=\s*["']([^"']+)["']/);
        if (match) settingsName = match[1];
      }
    }
    const looksKmp = gradleMp || (hasSettings && dirs.has('shared') && dirs.has('iosApp'));
    if (hasOwnManifest) {
      addTag('Android');
      manifests.push('AndroidManifest.xml');
    } else if (looksKmp) {
      addTag('Kotlin Multiplatform');
      isKotlinMp = true;
      manifests.push(gradleFiles[0]);
    } else if (gradleApp) {
      addTag('Android');
      manifests.push(gradleFiles[0]);
    }
  }

  const hasXcodeproj = entries.some((entry) => entry.isDirectory() && entry.name.endsWith('.xcodeproj'));
  if (hasXcodeproj || files.has('Podfile')) {
    addTag('iOS');
    manifests.push(hasXcodeproj ? '*.xcodeproj' : 'Podfile');
  }

  const hugoConfig = ['hugo.toml', 'hugo.yaml', 'hugo.yml', 'theme.toml'].find((file) => files.has(file));
  if (hugoConfig) {
    addTag('Hugo');
    manifests.push(hugoConfig);
  }

  const hasInoFile = entries.some((entry) => entry.isFile() && entry.name.toLowerCase().endsWith('.ino'));
  if (files.has('platformio.ini')) {
    addTag('PlatformIO');
    manifests.push('platformio.ini');
  }
  if (hasInoFile) {
    addTag('Arduino');
    manifests.push('*.ino');
  }

  const pyManifest = ['pyproject.toml', 'requirements.txt', 'setup.py', 'Pipfile'].find((file) => files.has(file));
  const hasNotebook = entries.some((entry) => entry.isFile() && entry.name.toLowerCase().endsWith('.ipynb'));
  if (pyManifest || hasNotebook) {
    addTag('Python');
    if (hasNotebook) addTag('Jupyter');
    manifests.push(pyManifest || '*.ipynb');
  }

  if (files.has('pom.xml')) {
    addTag('Java');
    manifests.push('pom.xml');
  } else if (dirs.has('src') && (files.has('build.xml') || dirs.has('nbproject'))) {
    addTag('Java');
    manifests.push(files.has('build.xml') ? 'build.xml' : 'nbproject');
  }

  if (files.has('package.json')) {
    const raw = await readText(path.join(absDir, 'package.json'));
    let deps = {};
    try {
      const pkg = JSON.parse(raw || '{}');
      deps = Object.assign({}, pkg.dependencies, pkg.devDependencies, pkg.peerDependencies, pkg.optionalDependencies);
    } catch {
      deps = {};
    }
    if (deps.next) addTag('Next.js');
    else if (deps['react-native'] || deps.expo) addTag('React Native');
    else if (deps.react || deps['react-dom']) addTag('React');
    else if (deps.vue) addTag('Vue');
    else if (deps.svelte || deps['@sveltejs/kit']) addTag('Svelte');
    else if (deps['@angular/core']) addTag('Angular');
    else if (deps.astro) addTag('Astro');
    else if (deps['@nestjs/core']) addTag('NestJS');
    else if (deps.express || deps.fastify || deps.koa || deps.hono) addTag('Express');
    else addTag('Node');
    manifests.push('package.json');
  }

  if (files.has('go.mod')) {
    addTag('Go');
    manifests.push('go.mod');
  }
  if (files.has('Cargo.toml')) {
    addTag('Rust');
    manifests.push('Cargo.toml');
  }
  if (files.has('CMakeLists.txt')) {
    addTag('C/C++');
    manifests.push('CMakeLists.txt');
  }
  if ([...files].some((file) => file.endsWith('.sln') || file.endsWith('.csproj'))) {
    addTag('C#');
    manifests.push('*.csproj');
  }
  if (files.has('composer.json')) {
    addTag('PHP');
    manifests.push('composer.json');
  }
  if (files.has('Gemfile')) {
    addTag('Ruby');
    manifests.push('Gemfile');
  }

  if (tags.length === 0 && files.has('index.html') && !PAGE_DIR_NAMES.has(dirBase)) {
    addTag('Web');
    manifests.push('index.html');
  }

  if (tags.length === 0 && hasGit) addTag('Git repository');

  return {
    tags,
    manifests,
    isFlutter,
    isKotlinMp,
    settingsName,
    isStaticWeb: tags.length === 1 && tags[0] === 'Web',
    hasInoFile,
  };
}

function categoryOf(id) {
  return id.split('/')[0];
}

function computeName(base, relDir, depth, settingsName) {
  const lower = base.toLowerCase();
  if (settingsName && (depth === 1 || NAMED_FROM_SETTINGS_DIRS.has(lower))) return settingsName;
  if (depth >= 3 && GENERIC_CHILD_NAMES.has(lower)) {
    const parent = path.posix.basename(path.posix.dirname(relDir));
    return `${parent} / ${base}`;
  }
  return base;
}

async function runGitInfo(absRoot) {
  const env = { ...process.env, GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0' };
  try {
    const { stdout } = await execFileAsync('git', ['-C', absRoot, 'status', '--porcelain=v1', '-b'], {
      timeout: 8000,
      maxBuffer: 8 * 1024 * 1024,
      env,
    });
    let branch = null;
    let ahead = 0;
    let behind = 0;
    let changes = 0;
    for (const line of stdout.split('\n')) {
      if (!line) continue;
      if (line.startsWith('## ')) {
        const rest = line.slice(3);
        const noCommits = rest.match(/^No commits yet on (.+)$/);
        const detached = rest.startsWith('HEAD (no branch)');
        if (noCommits) {
          branch = noCommits[1];
        } else if (detached) {
          branch = '(detached)';
        } else {
          branch = rest.split('...')[0].replace(/\s*\[.*$/, '').trim();
          const statusMatch = rest.match(/\[([^\]]+)\]/);
          if (statusMatch) {
            const aheadMatch = statusMatch[1].match(/ahead (\d+)/);
            const behindMatch = statusMatch[1].match(/behind (\d+)/);
            if (aheadMatch) ahead = Number(aheadMatch[1]);
            if (behindMatch) behind = Number(behindMatch[1]);
          }
        }
      } else {
        changes++;
      }
    }
    let lastCommit = null;
    try {
      const log = await execFileAsync('git', ['-C', absRoot, 'log', '-1', '--format=%cI'], { timeout: 4000, env });
      lastCommit = log.stdout.trim() || null;
    } catch {
      lastCommit = null;
    }
    return { branch, dirty: changes > 0, changes, ahead, behind, lastCommit };
  } catch {
    return null;
  }
}

export async function scanProjects(root = DEFAULT_ROOT, options = {}) {
  const started = Date.now();
  const absRoot = path.resolve(root);
  let rootStat = null;
  try {
    rootStat = await fs.stat(absRoot);
  } catch {
    rootStat = null;
  }
  if (!rootStat || !rootStat.isDirectory()) {
    throw new Error(`Projects root not found: ${absRoot}`);
  }

  const maxDepth = options.maxDepth ?? MAX_DEPTH;
  const projects = new Map();
  const dirInfo = new Map();
  const dirGitRoots = new Map();
  const inoChildParents = new Set();

  async function walk(absDir, relDir, depth, gitRoot, parentIsFlutter, parentIsKmp) {
    let entries;
    try {
      entries = await fs.readdir(absDir, { withFileTypes: true });
    } catch {
      return;
    }
    const hasGit = entries.some((entry) => entry.name === '.git');
    const currentGitRoot = hasGit ? absDir : gitRoot;
    dirGitRoots.set(relDir, currentGitRoot);

    const files = new Set();
    const dirs = new Set();
    for (const entry of entries) {
      if (entry.isDirectory()) dirs.add(entry.name);
      else if (entry.isFile()) files.add(entry.name);
    }
    const hasGradleRoot = files.has('build.gradle') || files.has('build.gradle.kts')
      || files.has('settings.gradle') || files.has('settings.gradle.kts');
    dirInfo.set(relDir, { hasGradleRoot });

    if (parentIsFlutter && FLUTTER_PLATFORM_DIRS.has(path.basename(relDir))) return;

    const info = await detectProject(absDir, relDir, files, dirs, entries, hasGit);
    if (info.hasInoFile && relDir) {
      inoChildParents.add(path.posix.dirname(relDir));
    }

    if (info.tags.length > 0) {
      const base = path.basename(absDir);
      projects.set(relDir, {
        id: relDir,
        name: computeName(base, relDir, depth, info.settingsName),
        path: relDir,
        absPath: absDir,
        category: categoryOf(relDir),
        tags: info.tags,
        manifests: info.manifests,
        gitRoot: currentGitRoot || null,
        nestedIn: null,
        lastModified: null,
        git: null,
        _depth: depth,
        _gitOnly: info.tags.length === 1 && info.tags[0] === 'Git repository',
        _isStaticWeb: info.isStaticWeb,
      });
    }

    if (info.isStaticWeb || depth >= maxDepth) return;

    const skip = new Set();
    if (info.isFlutter) for (const name of FLUTTER_PLATFORM_DIRS) skip.add(name);
    if (info.isKotlinMp || parentIsKmp) {
      skip.add('androidApp');
      skip.add('iosApp');
      skip.add('shared');
    }
    if (info.tags.includes('Hugo')) skip.add('themes');

    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const name = entry.name;
      if (isIgnoredDirName(name)) continue;
      if (skip.has(name)) continue;
      await walk(
        path.join(absDir, name),
        relDir ? `${relDir}/${name}` : name,
        depth + 1,
        currentGitRoot,
        info.isFlutter,
        info.isKotlinMp,
      );
    }
  }

  const rootEntries = await fs.readdir(absRoot, { withFileTypes: true });
  for (const entry of rootEntries) {
    if (!entry.isDirectory()) continue;
    const name = entry.name;
    if (isIgnoredDirName(name)) continue;
    await walk(path.join(absRoot, name), name, 1, null, false, false);
  }

  for (const parentRel of inoChildParents) {
    const depth = parentRel.split('/').length;
    if (depth < 2) continue;
    const existing = projects.get(parentRel);
    if (existing) {
      if (existing._gitOnly) {
        existing.tags = ['Arduino'];
        existing.manifests = ['*.ino'];
        existing._gitOnly = false;
      }
      continue;
    }
    const absPath = path.join(absRoot, ...parentRel.split('/'));
    projects.set(parentRel, {
      id: parentRel,
      name: computeName(path.posix.basename(parentRel), parentRel, depth, null),
      path: parentRel,
      absPath,
      category: categoryOf(parentRel),
      tags: ['Arduino'],
      manifests: ['*.ino'],
      gitRoot: dirGitRoots.get(parentRel) || null,
      nestedIn: null,
      lastModified: null,
      git: null,
      _depth: depth,
      _gitOnly: false,
      _isStaticWeb: false,
    });
  }

  const findAncestorProject = (id, minDepth = 2) => {
    const segments = id.split('/');
    for (let i = segments.length - 1; i >= minDepth; i--) {
      const ancestor = projects.get(segments.slice(0, i).join('/'));
      if (ancestor) return ancestor;
    }
    return null;
  };

  const ancestorHasGradleRoot = (id) => {
    const segments = id.split('/');
    for (let i = 1; i <= 2 && segments.length - i >= 1; i++) {
      const ancestorId = segments.slice(0, segments.length - i).join('/');
      if (dirInfo.get(ancestorId)?.hasGradleRoot) return true;
    }
    return false;
  };

  const isWeakOnly = (project) => project.tags.every((tag) => WEAK_TAGS.has(tag));

  for (const [id, project] of [...projects]) {
    const base = path.posix.basename(id).toLowerCase();
    if (project.tags.includes('Android') && MODULE_DIR_NAMES.has(base) && ancestorHasGradleRoot(id)) {
      projects.delete(id);
      continue;
    }
    if (project.tags.includes('Arduino')) {
      const segments = id.split('/');
      let nestedArduino = false;
      for (let i = segments.length - 1; i >= 1; i--) {
        const ancestor = projects.get(segments.slice(0, i).join('/'));
        if (ancestor && ancestor.tags.some((tag) => tag === 'Arduino' || tag === 'PlatformIO')) {
          nestedArduino = true;
          break;
        }
      }
      if (nestedArduino) projects.delete(id);
    }
  }

  for (const [id, project] of [...projects]) {
    if (!project._gitOnly) continue;
    const prefix = `${id}/`;
    const hasChildProject = [...projects.keys()].some((other) => other.startsWith(prefix));
    if (hasChildProject) projects.delete(id);
  }

  for (const [id, project] of [...projects]) {
    if (!isWeakOnly(project)) continue;
    const prefix = `${id}/`;
    const hasStrongChild = [...projects.values()].some((other) => other.id.startsWith(prefix) && !isWeakOnly(other));
    if (hasStrongChild) projects.delete(id);
  }

  for (const [id, project] of [...projects]) {
    if (project._depth !== 1 || !isWeakOnly(project)) continue;
    const prefix = `${id}/`;
    if ([...projects.keys()].some((other) => other.startsWith(prefix))) projects.delete(id);
  }

  for (const [id, project] of [...projects]) {
    if (findAncestorProject(id)) projects.delete(id);
  }

  const uniqueGitRoots = [...new Set([...projects.values()].map((project) => project.gitRoot).filter(Boolean))];
  const gitResults = await mapLimit(uniqueGitRoots, 4, runGitInfo);
  const gitMap = new Map(uniqueGitRoots.map((gitRoot, index) => [gitRoot, gitResults[index]]));

  async function computeModified(project) {
    const times = [await statMtime(project.absPath)];
    for (const manifest of project.manifests) {
      if (manifest.includes('*')) continue;
      times.push(await statMtime(path.join(project.absPath, manifest)));
    }
    let entries = [];
    try {
      entries = await fs.readdir(project.absPath, { withFileTypes: true });
    } catch {
      entries = [];
    }
    const children = entries
      .filter((entry) => !isIgnoredDirName(entry.name))
      .slice(0, 40);
    const childTimes = await mapLimit(children, 8, (entry) => statMtime(path.join(project.absPath, entry.name)));
    times.push(...childTimes);
    return Math.max(0, ...times);
  }

  await mapLimit([...projects.values()], 8, async (project) => {
    const rawGit = project.gitRoot ? gitMap.get(project.gitRoot) : null;
    const modified = await computeModified(project);
    if (rawGit) {
      const relGitRoot = path.relative(absRoot, project.gitRoot);
      project.git = {
        ...rawGit,
        root: relGitRoot && !relGitRoot.startsWith('..') ? relGitRoot.split(path.sep).join('/') : project.gitRoot,
      };
    }
    const gitTime = rawGit?.lastCommit ? Date.parse(rawGit.lastCommit) : 0;
    const latest = Math.max(modified, Number.isNaN(gitTime) ? 0 : gitTime);
    project.lastModified = new Date(latest || Date.now()).toISOString();
  });

  const list = [...projects.values()]
    .map((project) => ({
      id: project.id,
      name: project.name,
      path: project.path,
      absPath: project.absPath,
      category: project.category,
      tags: project.tags,
      nestedIn: project.nestedIn,
      lastModified: project.lastModified,
      git: project.git,
    }))
    .sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));

  return {
    root: absRoot,
    scannedAt: new Date().toISOString(),
    durationMs: Date.now() - started,
    total: list.length,
    projects: list,
  };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const args = process.argv.slice(2);
  const json = args.includes('--json');
  const rootArg = args.find((arg) => !arg.startsWith('--')) || DEFAULT_ROOT;
  const data = await scanProjects(rootArg);
  if (json) {
    console.log(JSON.stringify(data, null, 2));
  } else {
    console.log(`${data.total} projects under ${data.root} (${data.durationMs}ms)`);
    for (const project of data.projects) {
      const git = project.git?.branch ? ` [${project.git.branch}${project.git.dirty ? '*' : ''}]` : '';
      console.log(`  ${project.path}  (${project.tags.join(', ')})${git}`);
    }
  }
}
