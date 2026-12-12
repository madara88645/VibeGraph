# Research and product decisions

Reviewed on 12 December 2026. This is a design record for VibeGraph. It combines repository issues, primary documentation, reproducible fixtures and local browser checks. No comparison of commercial model quality was performed.

## Which question should the map answer?

A person returning to a repository needs a starting point, evidence for how two functions connect and a way to check a proposed edit. A large all-files diagram alone leaves the reader to infer the path. VibeGraph now starts with a task and keeps the evidence visible next to the map.

| Input | What it suggests | Decision in VibeGraph |
| --- | --- | --- |
| [GitHub code navigation](https://github.com/github/docs/blob/main/content/repositories/working-with-files/using-files/navigating-code-on-github.md) | A definition and its references form a practical first step into an unfamiliar repository. | Search by name or `file:line`. Show the matching definition and relevant locations. |
| [LSP call hierarchy](https://github.com/microsoft/language-server-protocol/blob/gh-pages/_specifications/lsp/3.17/language/callHierarchy.md) | Incoming and outgoing calls answer different questions. Call-site ranges provide evidence. | Keep both directions, show site lines, trace a directed route and follow incoming links for impact. VibeGraph does not require an LSP server. |
| [React rules for components and hooks](https://react.dev/reference/rules/react-calls-components-and-hooks) | React controls when a JSX component actually executes. | Keep component references distinct from calls. Label them in blue and make inclusion in analysis optional. |
| [GitNexus](https://github.com/abhigyanpatwari/GitNexus) | Impact and execution-flow questions can be entry points to a repository graph. | Show direct and indirect callers, compare two maps, and keep a portable file usable without a long-running index service. |
| [Aider repository map](https://github.com/Aider-AI/aider/blob/main/aider/website/docs/repomap.md) | Context competes for a limited token budget. | Start from a known symbol and route, then spend space on callers, dependencies and link evidence. Show the estimate and omissions. |
| [Repomix](https://github.com/yamadashy/repomix) | A portable project artifact can support different downstream tools. | Provide a structural snapshot, offline viewer and small review artifact. The target source stays out of all three. |
| [Agent Skills specification](https://github.com/agentskills/agentskills/blob/main/docs/specification.mdx) | A skill should declare when it is useful, prerequisites and a verifiable procedure. | Ship an optional [review skill](../skills/vibegraph-review/SKILL.md) beside the CLI. It directs the agent to inspect the actual change and verify suggested tests. |

## Lessons from this repository

- [#460](https://github.com/madara88645/VibeGraph/issues/460), [#560](https://github.com/madara88645/VibeGraph/issues/560) and [#566](https://github.com/madara88645/VibeGraph/issues/566) describe selection drifting or landing behind a panel. The camera now uses the measured canvas area and cancels previous focus work. See the [camera tests](../explorer/src/workspace/camera.test.js).
- [#437](https://github.com/madara88645/VibeGraph/issues/437) describes losing source access after clearing a key. Upload lifetime and provider selection have different responsibilities. The browser test clears a synthetic key, checks the source again and switches providers.
- [#442](https://github.com/madara88645/VibeGraph/issues/442) describes inconsistent reading guidance. A graph-derived order provides a repeatable starting point. Optional AI refinement is constrained and the path gets a [quality check](learning_path_quality.md). Mutually recursive functions are grouped before ordering the remaining call graph, following [NetworkX condensation](https://networkx.org/documentation/stable/reference/algorithms/generated/networkx.algorithms.components.condensation.html). Generated wording can still vary.

## What was checked

| Scenario | Observation | What remains uncertain |
| --- | --- | --- |
| Daily Planner, 25 to 35 minutes for focus sessions | One changed definition, four callers and one suggested test at depth three. A separate assertion retains 25 minutes for normal sessions. | Runtime paths chosen for user-specific input. |
| Checkout, threshold 100 to 150 | Before passes. After returns 100 against the old expected 90. The suggested `test_threshold` fails as expected. The unrelated shipping `total` stays out. | Whether the new discount rule is a product requirement. |
| React and TS | `Price` and its test reference `orderSummary`. Turning on JSX adds `Receipt` through `Price`. | Callback props, dynamically chosen components and context can introduce other consumers. |
| Large local snapshot | A 7,276-node, 22,893-edge snapshot opened locally. Search, table and graph pagination and dependencies remained usable. | This single workload does not establish a latency or memory guarantee. No project data from that workload is distributed. |
| Provider adapters | Mock HTTP exchanges exercise SDK paths, streams, error handling and expiry without paid requests. | Real account permissions, rate limits, provider-specific model retirement and answer quality. |

Repeat the first three with the [manual checklist](../tests/MANUAL_TEST_CHECKLIST.md). Run `python -m pytest tests/test_project_linker.py tests/test_cli_snapshot.py tests/test_agent_cli.py` for the corresponding automated contracts.

## Measuring the value of context

[Agent Lab](agent-lab.md) implements the first controlled comparison of the brief and trace skill. Its [protocol](agent-lab.md#how-scoring-works) keeps source files and tasks constant, rotates the order of conditions and separates behavioral success from test selection. The [recordings](../app/lab/samples) let readers check individual trial outcomes without a provider account. A second set of runs applies an output schema to separate formatting trouble from poor edit choices.

The [SWE-bench evaluation guide](https://www.swebench.com/SWE-bench/guides/evaluation/) motivates testing a proposed change against behavior in a controlled environment. Our built-in numeric exercises measure a much smaller capability. External agent studies instead use the user's acceptance tests and fresh copies. Their self-reported observations stay separate from the built-in measurements.

## Where to invest next

The following are proposals. Their value should be tested before adding more controls.

1. **Validate candidate tests with coverage.** Import an existing coverage.py JSON or Istanbul report locally. Mark a test as observed only when the artifact records per-test execution at the matching revision. Start with checkout, where the failure is known. Track false positives and missed failures against held-out changes.
2. **Improve unresolved edges with language tooling.** Compare the static results with TypeScript compiler references and Python language-server results for re-exports, inheritance, decorators and dynamic imports. Show evidence and disagreement per edge. Keep the fast parser available when dependencies are absent.
3. **Validate multi-file changes on held-out projects.** Extend the current controlled exercises with independently maintained acceptance tests, specific repository revisions and varied failure modes. Use isolated environments for reviewed patches. Publish paired outcomes per task and distinguish session effects from genuinely different tasks.
4. **Refresh a local working tree incrementally.** Invalidate changed files and their import dependents. Compare each incremental result against a full rebuild across file moves and deletes. Ship only after the symbol and call sets agree.
5. **Add a review surface for teams.** A local editor action or a private CI artifact could open the same comparison at a specific symbol. Evaluate whether reviewers reach the correct definition and test faster. Publishing a repository map needs an explicit audience decision.

For API protocols and links to each provider's documentation, see [the provider guide](providers.md).
