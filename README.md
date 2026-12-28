# Project Manager

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/feature-graphic-1280x640.png">
  <source media="(prefers-color-scheme: light)" srcset="assets/feature-graphic-light-1280x640.png">
  <img src="assets/feature-graphic-1280x640.png" alt="project-lens dashboard showing every project in one local dashboard, with stack badges, git status, search, filters, and light and dark themes" width="100%">
</picture>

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

### Change the folder from the dashboard

Click the folder path under **Projects** in the header to open the folder dialog. Enter any path (absolute, relative, or starting with `~`) and choose **Scan folder**. The server checks that the folder exists and is readable, rescans it immediately, and saves the path in `~/.project-lens.json` (override the file with `PROJECT_LENS_CONFIG`) so the next launch uses it.

Startup precedence: `--root` / positional path, then `PROJECTS_ROOT`, then the saved setting, then the default `~/Projects`. A path changed in the dashboard takes effect immediately and is saved; an explicit `--root` or `PROJECTS_ROOT` still overrides the saved path for that launch.

Layout doesn't matter: projects can sit directly under the root (category chips hide automatically when every project is at the top level), or inside category folders like `Flutter/AppName` or `Android/AppName` where the first folder level becomes the category. Scanning goes 4 levels deep; nested sub-projects inside a detected project (for example `my-app/server/`) fold into the parent project instead of being listed twice.

## Open an agent in a project (macOS)

By default each card has buttons for Claude and Codex, if found on your `PATH`. Use **Agents** in the header to choose which to show (Claude, Codex, Hermes, Command Code, Gemini, Copilot, Cursor, OpenCode, Aider, Amp, Goose, Qwen Code, Crush, Droid) or to add your own name and command. The choice is saved in `~/.project-lens-launchers.json` (override with `PROJECT_LENS_AGENTS`). A button opens Terminal in that folder and starts the agent. The card then shows the last agent opened from the dashboard, saved in `~/.project-lens-agents.json` (override with `PROJECT_LENS_STATE`).

The server accepts only `localhost` requests from its own page, a launch needs a per-run token, and only scanned project folders and your configured agents can be opened. Custom commands cannot contain quotes or shell operators.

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
- `POST /api/root` — set the projects folder with body `{ "root": "/path/to/projects" }`, validate it, rescan, and save the setting (the folder dialog uses this)

## Theme

The button next to **Refresh** cycles the theme **System → Light → Dark → System** and shows the active choice with an icon and label.

- **System** follows the OS `prefers-color-scheme` setting and updates live when it changes.
- **Light** and **Dark** pin the dashboard to that palette.
- The choice is saved in `localStorage` under the key `pm-theme` (`system` | `light` | `dark`, default `system`), and a small inline script applies it before first paint so the page never flashes the wrong theme.

## Tests

```bash
npm test
```

## License

MIT. See [LICENSE](LICENSE).
