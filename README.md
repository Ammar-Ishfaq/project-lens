# Project Manager

A tiny local dashboard that lists the projects in any folder — flat (one folder per project) or organised into category folders — with each project's stack, path, last activity, and git status.

It defaults to `~/Projects`, and needs no configuration beyond the path to your projects folder.

## Run

```bash
npm start
```

Then open [http://localhost:4310](http://localhost:4310).

No dependencies to install — it uses only Node 20 built-ins.

## Point it somewhere else

Works on any directory that contains your projects:

```bash
node server.mjs --root /path/to/projects
# or a positional path
node server.mjs /path/to/projects
# or
PROJECTS_ROOT=/path/to/projects npm start
# or change the port
PORT=4400 npm start
```

Layout doesn't matter: projects can sit directly under the root (category chips hide automatically when every project is at the top level), or inside category folders like `Flutter/AppName` or `Android/AppName` where the first folder level becomes the category. Scanning goes 4 levels deep; nested sub-projects inside a detected project (for example `my-app/server/`) fold into the parent project instead of being listed twice.

## What gets detected

| Marker | Stack |
| --- | --- |
| `pubspec.yaml` | Flutter / Dart |
| `package.json` | Next.js, React, Vue, Svelte, Angular, NestJS, Express, Node |
| `build.gradle(.kts)`, `AndroidManifest.xml`, `settings.gradle(.kts)` | Android / Kotlin Multiplatform |
| `*.xcodeproj`, `Podfile` | iOS |
| `platformio.ini`, `*.ino` | PlatformIO / Arduino |
| `requirements.txt`, `pyproject.toml`, `*.ipynb` | Python / Jupyter |
| `pom.xml`, Maven/Gradle Java, NetBeans `build.xml` | Java |
| `go.mod`, `Cargo.toml`, `CMakeLists.txt`, `composer.json`, `Gemfile` | Go, Rust, C/C++, PHP, Ruby |
| `hugo.toml`, `hugo.yaml`, `theme.toml` | Hugo |
| `*.html` only | static Web |
| `.git` only | Git repository |

Ignored while scanning: `node_modules`, `build`, `dist`, `out`, `.dart_tool`, `.gradle`, `.next`, `Pods`, and other generated folders. Flutter platform folders (`android/`, `ios/`, ...) are not listed as separate projects, nor are Gradle module folders like `app/` and `shared/`.

## Refresh and scan API

- `GET /api/projects` — cached scan, refreshes automatically after 30s
- `POST /api/scan` — force a fresh scan (the Refresh button uses this)

## Theme

The button next to **Refresh** cycles the theme **System → Light → Dark → System** and shows the active choice with an icon and label.

- **System** follows the OS `prefers-color-scheme` setting and updates live when it changes.
- **Light** and **Dark** pin the dashboard to that palette.
- The choice is saved in `localStorage` under the key `pm-theme` (`system` | `light` | `dark`, default `system`), and a small inline script applies it before first paint so the page never flashes the wrong theme.

## Tests

```bash
npm test
```
