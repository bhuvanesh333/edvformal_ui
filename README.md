# edvFormal UI

Angular frontend for the edvFormal verification platform, with a Monaco source editor, project browser, verification results, and waveform tools.

## Quick start

Requirements: Git, npm, and Node.js **22.12 or newer in the Node 22 series** (or another version allowed by `package.json`). If you use nvm, `nvm install` and `nvm use` select Node 22 from `.nvmrc`.

```bash
git clone https://github.com/bhuvanesh333/edvformal_ui.git
cd edvformal_ui
npm ci
cp .env.example .env
npm start
```

On Windows PowerShell, use `Copy-Item .env.example .env` instead of `cp`.

Open **http://localhost:1690**. This is a private repository: the owner must grant your GitHub account access before you can clone it. Authenticate using GitHub CLI (`gh auth login`) or your normal Git credential manager; do not put tokens in the clone URL.

The default configuration connects to an **edvformal_server running at http://127.0.0.1:8010**. This repository contains the frontend only; it does not install or launch the backend or verification tools.

### Preview without the backend

Set this in `.env`, then run `npm start`:

```dotenv
EDVFORMAL_DATA_SOURCE=mock
```

Mock mode uses example data for UI exploration and tests. It does not execute real proofs or manage files on a backend server.

### Connect to your backend

Set these values in `.env`, then restart `npm start`:

```dotenv
EDVFORMAL_DATA_SOURCE=http
EDVFORMAL_API_URL=http://127.0.0.1:8010
```

If the backend runs on another machine, replace `127.0.0.1` with its hostname or IP. This address is resolved by the **frontend development server**, not the browser. The development proxy forwards `/api` and WebSocket requests to that backend, avoiding browser cross-origin setup for local development.

| Variable                 | Default                     | Purpose                                                    |
| ------------------------ | --------------------------- | ---------------------------------------------------------- |
| `EDVFORMAL_DATA_SOURCE`  | `http`                      | `http` for a real backend; `mock` for sample data          |
| `EDVFORMAL_API_URL`      | `http://127.0.0.1:8010`     | Development proxy target, without `/api/v1`                |
| `EDVFORMAL_WS_PROXY_URL` | Same as `EDVFORMAL_API_URL` | Optional separate development WebSocket proxy target       |
| `EDVFORMAL_API_BASE_URL` | `/api/v1`                   | Public API address used by the browser                     |
| `EDVFORMAL_WS_URL`       | `/ws`                       | Public WebSocket address used by relevant browser services |

Project file watches, run watches, and language-server connections derive their WebSocket addresses from `EDVFORMAL_API_BASE_URL`. A deployment must support WebSocket upgrades on `/api/v1/projects/...` as well as `/ws`.

Shell environment variables override `.env`. `npm start` and `npm run build` automatically generate `public/config.js` from the public settings. You can regenerate it with `npm run configure`. `.env` and generated config are excluded from Git. **Browser settings are public: never put credentials or secrets in them.**

### Access from another computer

```bash
npm start -- --host 0.0.0.0
```

Open `http://<frontend-machine-ip>:1690` from another device on your network. The backend proxy setting still points to the backend as seen by the frontend machine. Use the development server on a trusted development network.

## Checks

```bash
npm run verify             # Configuration tests, TypeScript, unit tests
npm run typecheck:inactive # Compile the additional setup screen
npm run format:check       # Source formatting
npm run build              # Production build
```

For browser tests, install Chromium once:

```bash
npx playwright install chromium
npm run test:e2e
```

Playwright starts an isolated development server on **127.0.0.1:1691**. Set `EDVFORMAL_E2E_PORT` to use a different port if 1691 is occupied. Playwright refuses to reuse an unrelated server. The tests configure mock responses themselves; no real backend is needed. To use an installed Chromium/Chrome binary instead of downloading one, set `PLAYWRIGHT_CHROMIUM_EXECUTABLE` to its absolute path. On Linux CI, use `npx playwright install --with-deps chromium` to install browser system dependencies too.

## Production deployment

```bash
npm ci
cp .env.example .env
# Edit .env for this deployment.
npm run build
```

Serve **`dist/edvformal-ui/browser/`** with a static web server. Configure:

- SPA fallback to `index.html` for application routes.
- `/api/` reverse proxy to edvformal_server, preserving the path and supporting WebSocket upgrades.
- `/ws` reverse proxy to the backend with WebSocket upgrades.
- `config.js` served with cache revalidation so changed deployment settings reach browsers.

`proxy.conf.cjs` is used only by the development server; it is not included as a production proxy. You can change the deployed `config.js` without rebuilding the JavaScript bundles. For a backend on a separate public origin, use absolute HTTPS/WSS browser URLs and configure the backend's allowed origins accordingly.

The backend separately needs its database/workspace settings and verification executables (`edvformal`, solvers, and related tools) on **its process PATH**. Code navigation also requires the backend's SystemVerilog language server. A saved `run/run.tcl` does not install the `edvformal` executable.

## Troubleshooting

- **Cannot open the LAN URL:** start with `--host 0.0.0.0`; confirm the machine's IP and that port 1690 is reachable.
- **Port already in use:** stop the previous development server or use `npm start -- --port 1692`.
- **API requests fail:** check `.env`, restart the frontend, and confirm the backend is listening at `EDVFORMAL_API_URL`.
- **`Could not start 'edvformal ...': No such file or directory`:** check the backend's executable installation and PATH; this is independent of saving source files.
- **Language server unavailable:** check the backend's language-server installation. Editing remains available without code-navigation results.

See `migration.md` and `migration-progress.json` for migration status and feature limitations.

## Dependency audit

The pre-publication audit on 9 December 2026 reports 14 advisories: 13 moderate and 1 high, with no critical advisories. The production-only audit reports 3 moderate advisories in the legacy `netlistsvg` → `yargs`/`yargs-parser` dependency chain. The high advisory is in development tooling (`tar`). Angular and DOMPurify security patches and the JSON5 patch have been applied. Remaining fixes require dependency changes beyond the compatible updates checked here; avoid `npm audit fix --force`, which currently proposes incompatible Angular changes. Re-run `npm audit` and `npm audit --omit=dev` when updating dependencies; advisory counts can change.

## Browser validation status

The full browser suite is not yet green. The initial isolated run passed 21 of 35 tests. Follow-up fixes verified clipboard errors, workspace validation/saving, GPU fallback and long-waveform scrolling, but settings preferences, theme import assertions, project-upload summary assertions, trace navigation and advanced waveform workflows still need review. Some tests reference controls from the earlier UI. CI runs the full suite and will expose these outstanding failures; passing unit tests and a production build do not imply complete browser coverage.
