import test from 'node:test';
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { scanProjects } from './scanner.mjs';

async function writeFixture(root, relPath, content = '') {
  const full = path.join(root, relPath);
  await fs.mkdir(path.dirname(full), { recursive: true });
  await fs.writeFile(full, content);
}

test('scans a fixture tree and classifies stacks', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'pm-scan-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));

  await writeFixture(root, 'Mobile/FlutterApp/pubspec.yaml', 'name: flutter_app\ndependencies:\n  flutter:\n    sdk: flutter\n');
  await writeFixture(root, 'Mobile/FlutterApp/android/build.gradle.kts', 'plugins {}\n');
  await writeFixture(root, 'Mobile/FlutterApp/android/app/src/main/AndroidManifest.xml', '<manifest/>');
  await writeFixture(root, 'Mobile/FlutterApp/ios/Podfile', 'platform :ios\n');
  await writeFixture(root, 'Mobile/DartPkg/pubspec.yaml', 'name: dart_pkg\nenvironment:\n  sdk: ^3.0.0\n');

  await writeFixture(root, 'Web/NextSite/package.json', JSON.stringify({ dependencies: { next: '15.0.0', react: '19.0.0' } }));
  await writeFixture(root, 'Web/NextSite/node_modules/dep/package.json', '{"name":"dep"}');
  await writeFixture(root, 'Web/Api/package.json', JSON.stringify({ dependencies: { express: '4.0.0' } }));
  await writeFixture(root, 'Web/Static/index.html', '<html></html>');
  await writeFixture(root, 'Web/Static/terms/index.html', '<html></html>');

  await writeFixture(root, 'Android/AppProject/settings.gradle.kts', 'rootProject.name = "DemoApp"\n');
  await writeFixture(root, 'Android/AppProject/build.gradle.kts', '// root\n');
  await writeFixture(root, 'Android/AppProject/app/build.gradle.kts', 'plugins { id("com.android.application") }\n');
  await writeFixture(root, 'Android/AppProject/app/src/main/AndroidManifest.xml', '<manifest/>');

  await writeFixture(root, 'Hardware/Multi/One/One.ino', 'void setup() {}');
  await writeFixture(root, 'Hardware/Multi/Two/Two.ino', 'void setup() {}');
  await writeFixture(root, 'Hardware/Single/Single.ino', 'void setup() {}');
  await writeFixture(root, 'Hardware/Board/platformio.ini', '[env:esp32]\n');

  await writeFixture(root, 'Python/Analyzer/requirements.txt', 'numpy\n');
  await writeFixture(root, 'Python/Notebooks/eda.ipynb', '{}');
  await writeFixture(root, 'Java/Lib/pom.xml', '<project/>');
  await writeFixture(root, '.hidden/package.json', '{}');

  const data = await scanProjects(root);
  const byId = new Map(data.projects.map((project) => [project.id, project]));

  assert.deepEqual([...byId.keys()].sort(), [
    'Android/AppProject',
    'Hardware/Board',
    'Hardware/Multi',
    'Hardware/Single',
    'Java/Lib',
    'Mobile/DartPkg',
    'Mobile/FlutterApp',
    'Python/Analyzer',
    'Python/Notebooks',
    'Web/Api',
    'Web/NextSite',
    'Web/Static',
  ]);

  assert.deepEqual(byId.get('Mobile/FlutterApp').tags, ['Flutter']);
  assert.equal(byId.get('Mobile/FlutterApp').category, 'Mobile');
  assert.deepEqual(byId.get('Mobile/DartPkg').tags, ['Dart']);
  assert.deepEqual(byId.get('Web/NextSite').tags, ['Next.js']);
  assert.deepEqual(byId.get('Web/Api').tags, ['Express']);
  assert.deepEqual(byId.get('Web/Static').tags, ['Web']);
  assert.deepEqual(byId.get('Android/AppProject').tags, ['Android']);
  assert.deepEqual(byId.get('Hardware/Multi').tags, ['Arduino']);
  assert.deepEqual(byId.get('Hardware/Single').tags, ['Arduino']);
  assert.deepEqual(byId.get('Hardware/Board').tags, ['PlatformIO']);
  assert.deepEqual(byId.get('Python/Analyzer').tags, ['Python']);
  assert.deepEqual(byId.get('Python/Notebooks').tags, ['Python', 'Jupyter']);
  assert.deepEqual(byId.get('Java/Lib').tags, ['Java']);

  assert.equal(data.total, 12);
  for (const project of data.projects) assert.ok(project.lastModified);
});

test('rejects a missing root', async () => {
  await assert.rejects(() => scanProjects('/definitely/missing/projects-root-xyz'), /Projects root not found/);
});

test('reports git branch and dirty state', async (t) => {
  try {
    execFileSync('git', ['--version'], { stdio: 'ignore' });
  } catch {
    t.skip('git not installed');
    return;
  }
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'pm-git-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const repo = path.join(root, 'Web', 'GitSite');
  await writeFixture(root, 'Web/GitSite/package.json', '{"dependencies":{}}');

  const git = (args) => execFileSync(
    'git',
    ['-C', repo, '-c', 'user.email=test@example.com', '-c', 'user.name=Test', ...args],
    { stdio: 'ignore' },
  );
  execFileSync('git', ['init', '-q', '-b', 'main', repo], { stdio: 'ignore' });
  git(['add', '.']);
  git(['commit', '-q', '-m', 'init']);

  let data = await scanProjects(root);
  let project = data.projects.find((item) => item.id === 'Web/GitSite');
  assert.equal(project.git.branch, 'main');
  assert.equal(project.git.dirty, false);
  assert.equal(project.git.changes, 0);
  assert.equal(project.git.root, 'Web/GitSite');
  assert.ok(project.git.lastCommit);

  await writeFixture(root, 'Web/GitSite/notes.txt', 'hello');
  data = await scanProjects(root);
  project = data.projects.find((item) => item.id === 'Web/GitSite');
  assert.equal(project.git.dirty, true);
  assert.equal(project.git.changes, 1);
});

test('supports a flat projects folder (any path, no category folders)', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'pm-flat-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));

  await writeFixture(root, 'my-python-tool/requirements.txt', 'requests\n');
  await writeFixture(root, 'my-node-tool/package.json', JSON.stringify({ dependencies: { express: '4.0.0' } }));
  await writeFixture(root, 'flutter-app/pubspec.yaml', 'name: app\ndependencies:\n  flutter:\n    sdk: flutter\n');
  await writeFixture(root, 'Archive/requirements.txt', 'pandas\n');
  await writeFixture(root, 'Archive/OldTool/package.json', '{}');

  const data = await scanProjects(root);
  const byId = new Map(data.projects.map((project) => [project.id, project]));

  assert.deepEqual([...byId.keys()].sort(), [
    'Archive/OldTool',
    'flutter-app',
    'my-node-tool',
    'my-python-tool',
  ]);
  assert.equal(byId.get('my-python-tool').category, 'my-python-tool');
  assert.equal(byId.get('flutter-app').category, 'flutter-app');
  assert.equal(byId.get('Archive/OldTool').category, 'Archive');
  assert.deepEqual(byId.get('my-python-tool').tags, ['Python']);
  assert.deepEqual(byId.get('my-node-tool').tags, ['Express']);
  assert.deepEqual(byId.get('flutter-app').tags, ['Flutter']);
});
