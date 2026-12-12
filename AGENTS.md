# AGENTS.md

## Jules (Google Labs)

Before autonomous tasks, read [.jules/instructions.md](.jules/instructions.md). Files in `.jules/` named `bolt`, `palette`, and `sentinel` are learning journals only—not a refactor backlog.

## Cursor Cloud specific instructions

### Overview

VibeGraph is a Python + React monorepo. The backend (FastAPI) lives at the repo root; the frontend (React 19 / Vite) lives in `explorer/`.

### Running services (dev mode)

Two processes are needed:

| Service | Command | Port | Working dir |
|---------|---------|------|-------------|
| Backend | `python3 serve.py` | 8000 | repository root |
| Frontend | `npm run dev` | 5173 | `explorer/` |

The demo, CLI, review exports and graph features work without credentials. Configure live AI through **AI Settings**. Server-funded OpenRouter is opt-in. See [provider setup](docs/providers.md). CI uses `GROQ_API_KEY=dummy-key-for-ci` for legacy tests.

### Lint / Test / Build commands

See `README.md` and `.github/workflows/ci.yml` for canonical commands. Quick reference:

**Backend:**
- Lint: `python3 -m ruff check . --select E,F --ignore E501,E402 --exclude tests/upload_cases`
- Format check: `python3 -m ruff format --check . --exclude tests/upload_cases`
- Type check: `python3 -m mypy . --ignore-missing-imports --python-version 3.12 --exclude tests --explicit-package-bases --disable-error-code=import-untyped`
- Tests: `GROQ_API_KEY=dummy-key-for-ci python3 -m pytest tests/ app/demo_project -v`
- Tests + coverage (CI parity): `GROQ_API_KEY=dummy-key-for-ci python3 -m pytest tests/ app/demo_project -v --cov=. --cov-report=xml`
- Security check (CI): `bandit -r . -x tests/,explorer/,node_modules/ -ll -ii`

**Frontend** (Node.js 24.15+ on the 24.x line, run from `explorer/`):
- Install (CI parity): `npm ci`
- Lint: `npm run lint`
- Tests (CI parity): `npx vitest run`
- Web and offline builds: `npm run build` and `npm run build:offline`
- Browser checks from the repository root: [manual and automated checklist](tests/MANUAL_TEST_CHECKLIST.md)

### Non-obvious caveats

- `ruff`, `mypy`, and `pytest` are installed via pip but may not be on `$PATH`. Use `python3 -m ruff`, `python3 -m mypy`, `python3 -m pytest` to be safe.
- If `bandit` is not on `$PATH`, run it as `python3 -m bandit`.
- The Vite dev server proxies `/api` requests to `localhost:8000` (configured in `explorer/vite.config.js`), so the backend must be running first.
- No database is required. Uploaded sources expire in temporary storage. A browser can retain a structural resume record and session-scoped AI credentials.
- The frontend uses `npm` (lockfile: `explorer/package-lock.json`). Use `npm ci` for deterministic installs.
- The optional server fallback needs both `OPENROUTER_API_KEY` and `ALLOW_SERVER_FALLBACK_KEY=true`. Restart the API after editing `.env`. Never log keys or commit `.env`.
- `explorer/public/demo_graph_data.json`, `demo_baseline.vibegraph.json` and `demo_ai_content.json` are tracked fixtures. Run `python -m tools.build_demo` to regenerate them after editing the sample. Keep user graphs out of `public/`.
- Run `python -m tools.build_lab --check` to verify the three fixed Agent Lab briefs and trace skill. Changing exercises, prompts or grading requires fresh [measurements](docs/agent-lab.md#reproduce-a-recording). Keep model files, prompts from personal studies and raw replies out of the repository.
- `python main.py start TARGET` serves the target map from the process. `report` creates an offline viewer. `review` and `context` use the same dependency-free graph modules as the UI.
