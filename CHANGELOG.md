# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- Compare prompt-only, graph context and context plus a skill in [Agent Lab](docs/agent-lab.md). Inspect 216 local replies, slice by task and compare matched gains, test choices, time, tokens and estimated cost. Inspect disagreements between two runs on the same trials and export paired counts in Markdown.
- Run the fixed exercises through a personal model connection or the optional local CPU runner. Export the exact schedule for another runner and grade its replies locally. The API accepts only known exercises.
- Try an external coding agent with a checkout starter or a brief from your own map. Read JUnit counts locally, save a private study and compare complete reports offline. English and Turkish guides cover the workflow.
- Trace a request across files, inspect incoming calls and compare two project maps. Review changes, removed links and candidate tests with the relevant source locations.
- Open a local snapshot or a self-contained offline HTML report. Use `snapshot`, `report`, `review` and `context` from the CLI. Compare a working tree against a local Git revision with `--base`, or two directories with `--before`.
- Prepare a focused Markdown brief for a coding agent. Export review evidence as JSON, or follow the optional review skill.
- Explore Daily Planner and a reproducible checkout regression without an account. Follow the recorded tours and bilingual guides.
- Select a model from nine cloud providers or a locally configured Ollama server.

### Changed

- Reworked the desktop and mobile explorer around the map, table, symbol inspector and keyboard search. English is the default with Turkish available throughout the workspace.
- Resolved more imports, aliases and test callbacks. JSX usage can be included separately from ordinary calls.
- Updated the web build to Node.js 24 and React Flow 13. Added web, API-only and offline checks. Docker Compose now binds to the local interface by default.
- Browser credentials are scoped to a tab. A shared OpenRouter fallback key requires an explicit opt-in. See [the provider guide](docs/providers.md) before upgrading a deployment.

### Fixed

- Keep selected symbols visible as panels resize or a new selection interrupts an animation.
- Keep uploaded source available after a provider key is removed during a valid upload session.
- Order mutually recursive functions together without repeatedly scanning the full learning path.

## [0.5.0] - 2026-05-07

### Added
- Multi-language analyzer architecture: JavaScript (.js, .jsx, .mjs, .cjs) and TypeScript (.ts, .tsx) support via tree-sitter
- analyst/languages/ plugin system with LanguageAnalyzer Protocol (analyst/languages/base.py)
- GET /api/languages endpoint returning supported language list with extensions
- Per-language node stamping (data.language field on every graph node)
- TypeScript-aware import filtering: import type statements excluded from runtime edges
- NestJS/Angular route decorator detection (@Get, @Post, @Controller) marking api_boundary=True
- First-steps onboarding banner updated to mention JS/TS project uploads

### Changed
- Upload validation now accepts Python, JS, and TS files (previously Python-only)
- Error messages updated to reference all supported languages

## [2026-03-22] — UX Polish & Visual Enhancements

### Added
- **Toast Notification System** — Replaced browser `alert()` calls with non-blocking, themed toast notifications (success/error/info) with auto-dismiss and slide-in animations
- **Explanation Cache** — AI explanations are now cached per node/tab/level combination; switching between beginner→intermediate→beginner no longer re-fetches from the API
- **All Files View** — Added "All Files" button to the file sidebar to show the entire call graph at once, with easy toggle back from filtered views
- **Fullscreen Code View** — Both the bottom CodePanel and the right-side CodeViewer now have expand buttons (⛶) to open code in a fullscreen overlay via React Portal
- **Help Guide** — Added a `?` button to the simulation controls bar that opens a popover explaining Ghost Runner and Code Analyzer features
- **Visual Animations & Micro-interactions**
  - Node hover: lift + scale + accent-colored glow
  - Node selection: pulse animation + persistent glow
  - Button press feedback: scale(0.93) on all interactive buttons
  - Pause button: breathing red glow while simulation runs
  - Chat FAB: breathing blue glow idle animation
  - Chat messages: slide-in entrance animations (user from right, assistant from below)
  - Tab switching: animated underline indicator
  - Content transitions: fade-up animation on explanation changes
  - Learning path: shimmer effect on progress bar
  - Sidebar files: hover glow + selection flash
  - Search results: horizontal slide on hover/highlight
  - Header buttons: lift + shadow on hover
  - Upload zone: lift + shadow on hover

### Changed
- Chat FAB repositioned (`left: 20px` → `left: 64px`) to prevent overlap with React Flow zoom controls
- CustomNode refactored from inline styles to CSS classes (`.vg-node`) enabling proper `:hover` pseudo-class support
- `sse.test.js` migrated from `node:test` to vitest for consistency

### Testing
- Added vitest + @testing-library/react + jsdom as frontend test infrastructure
- **18 new frontend tests** covering:
  - Toast notification rendering, dismissal, auto-timeout, and error boundaries
  - SimulationControls help guide: open, close, toggle, content verification
  - Explanation cache: hit/miss behavior, cross-parameter fetch, reset invalidation
  - SSE chunk parsing (migrated to vitest)
- All **93 backend tests** continue to pass
- Frontend build (`vite build`) passes cleanly
