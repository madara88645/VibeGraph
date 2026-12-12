# VibeGraph architecture

[Quick start](../README.md) · [Agent exports](agents.md) · [AI configuration](providers.md) · [Test guide](../tests/MANUAL_TEST_CHECKLIST.md)

## Three ways to explore code

| Entry | Work performed | Data available to the viewer |
| --- | --- | --- |
| Local CLI | Python parses a local file, directory or Git tree. `start` serves a snapshot. `report` packages it with the offline viewer. | Project-relative metadata, call sites, fingerprints and an optional baseline. No target source access from the browser. |
| Web upload | FastAPI accepts a folder selection or ZIP, stages it temporarily, analyzes it and returns a bounded graph. | Structure and temporary references for snippet access. Live AI features are opt-in. |
| Daily Planner | A small sample, its earlier state and prepared answers ship with the app. | A fixed example with example source and test cases. No paid generation is needed. |

`serve.py` starts the API and serves `explorer/dist` when present. `python main.py start TARGET` creates a dedicated process with a private map route at `/api/local-graph`. The ordinary server has no such route. The CLI opens `/?project=local` only after startup unless `--no-browser` is passed. It never copies user code to `explorer/public`.

## From source to graph

1. [CodeAnalyzer](../analyst/analyzer.py) walks supported source files in a stable order. It skips common build and dependency directories, directory symlinks and files above 1 MiB. Syntax failures are recorded so the remaining files can still be inspected. The CLI also scopes a local Git working tree to tracked and nonignored new files. An explicit single-file target is read directly.
2. The [registry](../analyst/languages/__init__.py) selects a language plug-in. Python uses the standard AST. JavaScript, JSX, TypeScript and TSX use tree-sitter. Each plug-in produces a [FileAnalysis](../analyst/languages/base.py) with definitions, imports, unresolved calls and, where applicable, export bindings and JSX references.
3. [ProjectLinker](../analyst/linker.py) indexes files and definitions before resolving cross-file references. It uses available lexical bindings, relative imports, aliases, module paths and export information. A shared spelling alone is insufficient evidence to link two functions. Test callbacks can appear as named graph entries such as `test #1` without embedding the test's free-text title in shares.
4. A directed NetworkX graph represents each node and link. A caller points to its callee. `contains` and `imports` describe modules. `renders` marks JSX component use. The same pair can carry call and render site information. Cycle detection and metadata are added during [export](../analyst/exporter.py).
5. The API and portable export apply separate node limits. When reducing a graph, the exporter keeps high-degree nodes with a stable ID tie-break, retains the relevant edges and reports total and kept counts. Missing nodes in a partial graph are unknown.

### Boundaries and limits

| Surface | Default limit |
| --- | --- |
| Browser upload | 25 MiB compressed or submitted, 10,000 files, 1 MiB per source |
| ZIP processing | 100 MiB decompressed, 10,000 files, 100,000 entries |
| Server graph | 1,500 nodes, configurable through `VIBEGRAPH_GRAPH_NODE_BUDGET` |
| Portable snapshot | 10,000 nodes and 50,000 edges per revision, 15 MiB for the whole JSON |
| Historical Git tree | 10,000 selected source files and 64 MiB combined |

[Git comparison](../analyst/revision.py) resolves an explicit local revision to a commit. It reads the selected tree and blobs using Git, parses source copies in a temporary directory and discards them. It performs no checkout, install or build in the target. Large comparisons should use a narrower directory. The baseline represents that same subtree. With `--before DIR`, the CLI analyzes an older directory using the same rules as the current one, including its own local Git exclusions where applicable. The portable map stores at most one baseline.

## Explorer

[App.jsx](../explorer/src/App.jsx) coordinates navigation. [useGraphData](../explorer/src/hooks/useGraphData.js) owns graph loading, selection, layout and browser persistence. [graph.js](../explorer/src/workspace/graph.js) indexes incoming and outgoing calls, modules and JSX usage and supplies breadth-first traversal and view selection.

- **Call map** limits the visible graph to a file and neighbors or a page of project symbols. **References** includes external and non-definition nodes. The file sidebar exposes imports separately.
- **Impact** follows incoming links up to the selected depth. **Trace** follows a shortest directed path. Neither view evaluates source code. JSX use sites are optional and distinguishable.
- **Compare** runs [reviewChanges](../explorer/src/workspace/snapshot.js). It matches definitions by relative path, type and local identity, checks definition fingerprints and compares outgoing targets. A breadth-first pass over each revision finds callers, including former callers of removed code. The graph shows current symbols. Deleted symbols appear in the inspector. Unmatched paths and missing fingerprints are reported.
- Test candidates come from file conventions and graph links. A candidate can also count as a caller. The analysis cannot establish executed coverage.
- Large views open as a sortable table. The canvas is loaded on demand. Layout and rendering operate on pages, with up to 48 nodes on desktop and eight in compact mode. The table pages 60 rows at a time. Search and graph analysis use the full loaded index.
- [camera.js](../explorer/src/workspace/camera.js) waits for measured nodes before fitting, respects reduced motion and stops pending work on navigation. [GraphViewer](../explorer/src/components/GraphViewer.jsx) owns the React Flow instance. Node interaction and Ghost Runner use the same controlled state.
- [LocaleProvider](../explorer/src/i18n/LocaleProvider.jsx) accepts `?lang=en` or `?lang=tr`. English is the fallback. Language and theme settings survive a reload when browser storage is available.

## Data contracts

| Artifact | Producer and use |
| --- | --- |
| `vibegraph/1` | Portable map with optional one-level `baseline` and warnings. Imports validate IDs, allowed types, relative paths, edge endpoints and lengths. It is a display artifact and cannot request source from the API. |
| `vibegraph-review/1` | Machine-readable comparison with locations, links, revision labels, warnings and candidate tests. See the [field guide](agents.md#what-the-json-means). |
| Markdown | [brief.js](../explorer/src/workspace/brief.js) creates review checklists and bounded task briefs. [tools/agent.mjs](../tools/agent.mjs) uses those same functions with a validated snapshot from Python. |
| HTML | [tools/offline.py](../tools/offline.py) embeds a single JS bundle, styles, fonts, demo assets and a safely escaped JSON map. This viewer operates independently of the API. |

Snapshots retain metadata that may be confidential. The browser's resume record for an upload is separate. It retains the temporary source handle but excludes docstrings and source content. Clearing the project removes the local record. It does not force server cleanup.

## Agent Lab

- [Tasks](../app/lab/tasks.py) own the tiny source fixtures and their independent behavioral probes. [Build lab](../tools/build_lab.py) uses the analyzer and the same context command as the CLI. The trace skill and generated briefs are checked in for the API image, which needs no Node runtime.
- The [engine](../app/lab/engine.py) hashes the exercise text, inputs, answer targets and expected outcomes. It builds an ordered prompt schedule and grades only bounded choices. For offline verification it compresses the probes into intervals of integer values with the same score. The rubric stays out of model messages. A scoring rule change requires a protocol revision and fresh recordings.
- The [browser workspace](../explorer/src/lab/AgentLab.jsx) loads on demand. It reads a fixed catalog over HTTP or from the offline report, validates completed reports and recomputes grades before comparison. The scheduler in [experiment.js](../explorer/src/lab/experiment.js) follows the Python schedule. Cross-language tests compare both with the recorded rows. [Trial comparisons](../explorer/src/lab/PairedTrials.jsx) match two complete runs by task, repeat and condition and show disagreements separately for success and test choice.
- One live trial is one request for a built-in exercise. Only the server constructs messages. No task input, endpoint, code path or credential comes from an imported report. The client holds the partial series and handles pause and resume. The [optional CPU runner](../tools/agent_lab.py) is independent of web services.
- External-agent work takes place in a clean copy controlled by the user. [JUnit parsing](../explorer/src/lab/junit.js) and [private checkpoints](../explorer/src/lab/study.js) stay in the browser. A private file contains instructions and completed trials. A result contains labels, a local study identifier and observations. The identifier prevents accidental mismatches. It is not a digital signature.

[Verify the API](../verify_backend.py) with GET requests only. It checks service health, languages, provider discovery and whether the published trials match the exercise catalog. Read the [protocol, measurements and limitations](agent-lab.md) before interpreting the charts.

## API lifecycle

[create_app](../app/__init__.py) assembles routes, rate limits, CORS, response headers and startup cleanup. [Upload handling](../app/routers/upload.py) limits reads, checks names and ZIP entries, and schedules expiry. Default retention is 3,600 seconds with a 300-second periodic sweep. A deployment with multiple hosts must keep subsequent source requests on a host where the temporary upload exists.

| Route under `/api` | Purpose |
| --- | --- |
| `GET /health`, `GET /languages` | Service readiness and supported extensions |
| `POST /upload-project`, `POST /snippet` | Build a map and inspect a permitted snippet |
| `GET /ai-config`, `POST /ai-check` | Discover approved models and check catalog access |
| `POST /explain`, `POST /chat`, `POST /chat/stream` | Focused explanations and chat, with server-sent events for streaming |
| `GET /lab` | Fixed exercises, starter archive, output allowances, scoring intervals and published results |
| `POST /lab/trial` | One opt-in inference with a personal provider or enabled Ollama. Returns a normalized choice and metrics. |
| `POST /learning-path`, `POST /ghost-narrate` | Reading order, optional refinement and step narration |

The [provider catalog](../app/ai_models.py) and [request dependencies](../app/dependencies.py) constrain destinations and model choices. [Transport](../teacher/transport.py) adapts protocol options and normalizes errors. The graph stays useful if the provider is absent or unavailable. See [learning path quality](learning_path_quality.md) and [AI data handling](providers.md).

## Development and release

- Use [the explorer guide](../explorer/README.md) for hot reload, tests and both web builds. Refresh public example data with `python -m tools.build_demo` after changing `app/demo_project`. Inspect the resulting diff.
- [CI](../.github/workflows/ci.yml) checks Python, frontend behavior, web and offline builds and a production browser run. The [Dockerfile](../Dockerfile) produces a combined, non-root web image. [Dockerfile.fly](../Dockerfile.fly) builds the separate API image.
- The repository contains a conditional Fly deployment workflow for qualifying changes on `main`. Local builds and snapshots require no deployment credentials.
