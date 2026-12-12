# VibeGraph Explorer

React 19, Vite 8 and React Flow 13 (`@xyflow/react`). The explorer ships both a web application and a single-file offline viewer. See [the project guide](../README.md) for installation and [the architecture notes](../docs/architecture.md) for data contracts.

## Develop

Use Node.js 24.15 or newer on the 24.x line. The [package manifest](package.json) specifies supported versions. Keep `package-lock.json` in sync with dependency changes.

Start the API in a Python environment at the repository root.

```sh
python -m pip install -r requirements.txt
python serve.py
```

In another terminal, run these commands in `explorer/`.

```sh
npm ci
npm run dev
```

Open the URL Vite prints, normally [localhost:5173](http://localhost:5173/). The development server proxies `/api` to `http://localhost:8000`. Set `VIBEGRAPH_API_TARGET=http://127.0.0.1:8001` to use another local API port. Keep keys out of frontend environment variables. The demo and local snapshot viewer work without paid model access.

## Build and test

```sh
npm run lint
npm test
npm run build
npm run build:offline
npm audit
```

The regular build writes `dist/`. The FastAPI application serves that directory when it exists. Restart the backend after the first build. The hosted Vercel configuration uses a separate API rewrite. A Vite preview alone does not provide a Python API.

The offline build writes `dist-offline/`. It bundles the viewer into one script, inlines fonts and excludes the public directory. From the repository root run `python main.py report ../project --out map.vibegraph.html` to embed a map with the bundled example. Use `--rebuild` if the viewer has changed.

For real-browser verification use [the end-to-end checklist](../tests/MANUAL_TEST_CHECKLIST.md#verify-with-the-browser-suite). Add a small unit test for each new graph rule and a browser assertion for changes that depend on measured layout, navigation or downloads.

## Code map

| Location | Responsibility |
| --- | --- |
| `src/App.jsx` | Project lifecycle, navigation and panel coordination |
| `src/workspace/` | Graph indexing, camera, search, review, task briefs and desktop/mobile surfaces |
| `src/hooks/useGraphData.js` | Project loading, browser resume data and layout |
| `src/components/GraphViewer.jsx` | On-demand React Flow canvas, controls and image export |
| `src/hooks/useAiSettings.js` and `src/utils/aiClient.js` | Model choices, per-provider tab credentials and requests |
| `src/i18n/` | English default, Turkish alternative and persistence |
| `src/styles/` | Theme tokens, layout and component styles. `src/index.css` also contains shared graph, learning and simulation rules. |

Keep `graph.js`, `brief.js` and `snapshot.js` free of browser side effects on import. The CLI imports them directly from [tools/agent.mjs](../tools/agent.mjs) without a bundler. Use explicit `.js` extensions for their imports.

Only public demo artifacts and brand assets belong in `public/`. Regenerate the sample with `python -m tools.build_demo` at the repository root. Keep user snapshots, extracted files and credentials out of both web builds.
