<p align="center">
  <img src="explorer/public/vibegraph-mark.svg" width="54" height="54" alt="">
</p>

<h1 align="center">VibeGraph</h1>

<p align="center"><strong>Find the code a change could affect.</strong><br>
Trace calls across files, check the tests that matter and prepare a focused brief for a coding agent.</p>

<p align="center">
  <a href="README.tr.md">Türkçe</a> ·
  <a href="#try-it-in-a-minute">Quick start</a> ·
  <a href="docs/screenshots/vibegraph-demo.mp4">53-second tour</a> ·
  <a href="https://vibegraph.vercel.app/?lab=1">Agent Lab</a> ·
  <a href="docs/agents.md">Agent guide</a> ·
  <a href="tests/MANUAL_TEST_CHECKLIST.md">Test drive</a>
</p>

[![Daily Planner in VibeGraph. Trace a request, check a changed function and export a review.](docs/screenshots/vibegraph-demo.gif)](docs/screenshots/vibegraph-demo.mp4)

VibeGraph reads **Python, JavaScript, TypeScript and JSX/TSX**. It builds a static map without running the project. Use it to get your bearings in an unfamiliar repository or decide what to retest before shipping a change. The demo, analysis, comparisons and exports work without an AI account.

## Try it in a minute

With Docker and Compose 2.24 or later, run this from the repository root.

```sh
docker compose up --build
```

For the Python option, follow [Stay local](#stay-local) through the package installation, then run `python main.py start app/demo_project --no-browser`.

Open [VibeGraph on localhost](http://127.0.0.1:8000/) or [start in Turkish](http://127.0.0.1:8000/?lang=tr). English is the default. The language switch remembers your choice.

1. Choose **Trace a request**. Follow `handle_request` through `build_daily_plan` and `LearningPlanner.build_plan` to `create_step`.
2. Select `create_step` and open **Source**. Focus sessions last **35 minutes**. Other sessions still last **25**.
3. Choose **Compare → Try a sample change**. At three levels the result is **one changed definition, four callers and one test candidate**. Select `test_focus_duration` to inspect both assertions.
4. Choose **Prepare agent context** from a symbol. Review the paths and line numbers before copying or saving the Markdown.

[Home screen](docs/screenshots/Bannervibe.png) · [See the call path](docs/screenshots/05-trace.png) · [Read the example source](app/demo_project/planner.py) · [Check the test](app/demo_project/test_planner.py)

## Does extra context help your agent?

[Open Agent Lab](https://vibegraph.vercel.app/?lab=1) to explore **216 recorded replies from four local models**. No key, repository or installation is needed to read them.

1. Choose **Checkout discount** under **Exercise**. Two files define `total`. The retail discount should change, and business pricing should stay the same.
2. Compare **Prompt only**, **With context** and **Context + skill**. Switch the chart to **Test choice**. A model can point to the right test and still propose a broken change.
3. Open **All matching runs** to choose two models. **Compare trial by trial** shows exactly where their answers led to different outcomes. Each condition has three repeats of each of three small tasks. These are one-reply exercises. They cannot establish how well a coding agent edits a real repository.

In the Qwen2.5-Coder 7B run with prompted JSON, fixes passed **6/9 → 9/9 → 6/9** times. All three gains came from one checkout bug. With a JSON schema the same model passed 7/9 in each condition. [See the trials and limitations](docs/agent-lab.md#recorded-results).

[![Agent Lab showing paired improvements, regressions, test choices and token usage](docs/screenshots/10-agent-lab.png)](https://vibegraph.vercel.app/?lab=1)

**Try your own agent.** Open **My project → Fill example and download ZIP** or start from **Prepare agent context** on a symbol. Use a fresh session and a clean copy for each trial. Run the acceptance tests yourself. Record the outcomes or read JUnit XML locally. Change only the agent label to compare another tool on the same task.

**Try a provider.** **Run a model** previews the exact example prompts and estimates usage. Starting a run makes 3–45 generation requests using your personal connection. Providers may charge for these calls. The [experiment guide](docs/agent-lab.md) includes the complete results, local CPU commands and limitations.

## Use it on your project

### Stay local

Use Python 3.12, Node.js 24.15 or newer on the 24.x line, npm and Git. Run the commands from the VibeGraph checkout. Replace `../my-project` with the directory you want to inspect.

```sh
python3.12 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements-runtime.txt
python main.py start ../my-project --base HEAD
```

On Windows, activate the environment with `.venv\Scripts\Activate.ps1` in PowerShell. First launch builds the viewer in `explorer/`. The local server listens on `127.0.0.1:8000` by default. Add `--no-browser` for a remote shell. Re-run after editing your code to refresh the map.

**Choose the right baseline.** Use `HEAD` for staged and unstaged work, including new nonignored files. Use the local branch or commit you started from for committed changes. The CLI reads the selected Git tree without changing your checkout. `review` defaults to `HEAD`. For `start`, `snapshot` and `report`, leaving out both comparison flags opens a single version.

**Have two folders instead?** Use `python main.py review ../new --before ../old` to compare unpacked copies. Point both paths at the same level of the project. `--before` also works with `start`, `snapshot` and `report`.

| I want to… | Command |
| --- | --- |
| Open a reusable map in the browser | `python main.py snapshot ../my-project --out map.vibegraph.json` |
| Share an interactive, single-file HTML comparison | `python main.py report ../my-project --base main --out review.vibegraph.html` |
| Get a Markdown checklist in the terminal | `python main.py review ../my-project --base HEAD --depth 3` |
| Use the results in another tool | `python main.py review ../my-project --format json --out review.json` |
| Prepare a focused debugging brief | `python main.py context ../my-project --symbol "src/cart.py:42" --task debug --budget 1000` |

The `snapshot` command needs only the Python environment. `review` and `context` reuse the browser's analysis code through Node.js without installing npm packages. Add `--lang tr` for Turkish text and `--include-jsx` to follow React component use sites. The first HTML report builds the offline viewer. Use `--rebuild` after changing its UI.

### Explore in the browser

- **Open a local snapshot** reads a `.vibegraph.json` in your tab. A standalone HTML report embeds its map and viewer and works without a server.
- **Upload your project** accepts a folder, supported sources or a ZIP. The API needs temporary access to these files for **Source**, follow-up questions and live explanations. Run your own server when working on private code.
- **Ctrl/⌘ K** finds a symbol or a location such as `store/pricing.py:2`. Select a definition to see who calls it and what it calls. On a focused map node, Enter or Space opens the inspector.
- **Call map** follows a file. **Impact** searches upstream. **Trace** finds a shortest directed path. **Compare** looks at both versions, including removed links. Save the checklist as Markdown or JSON.
- **All Files** opens a searchable, sortable overview for large projects. Switch between the table and a paged graph. [**Deps**](docs/screenshots/04-deps-view.png) shows file imports. The graph export menu saves PNG, SVG and portable snapshots.

![A comparison showing one changed function and four callers, with the review checklist on the right](docs/screenshots/01-main-graph.png)

## A second example

A pricing function and a shipping function are both called `total`. Which tests should run when a discount threshold moves from 100 to 150?

```sh
python -m tools.example_project ../vg-example
```

Open `../vg-example/checkout.vibegraph.json` in the browser. The comparison follows the imported pricing function to `checkout` and `test_threshold`. It leaves `shipping_quote` out. The old test expects a total of 90 on a 100-unit order. The changed version returns 100. [Reproduce the failure in a separate folder](tests/MANUAL_TEST_CHECKLIST.md#checkout-regression).

Now search for `orderSummary` and choose **Impact**. Turn on **Include JSX** to see `Receipt` use `Price`. Dashed blue links identify JSX usage separately from ordinary calls.

![Impact on a TypeScript pricing component and its test. The optional JSX relationship is blue.](docs/images/multi-language-hero.png)

## AI when you need it

Select a symbol to prepare a brief for a change, a bug investigation or an explanation. Choose a size, add a goal and inspect the text. The estimate uses roughly four characters per token. **Nothing is sent by this step.** The [optional agent skill](skills/vibegraph-review/SKILL.md) teaches a coding agent how to use these results and verify them against the source.

For live explanations or chat, open [**AI Settings**](docs/screenshots/07-ai.png), select a provider and model, enter a key and check the connection. OpenAI, Anthropic, Google Gemini, DeepSeek, Groq, Mistral, Together AI, xAI and OpenRouter are available. Operators can enable a local Ollama model. A ChatGPT subscription does not supply an API key.

The bundled example has prepared answers. **Learn** suggests a reading order. **Ghost Runner** steps through a possible route in the graph. It does not execute the code. See the [provider guide](docs/providers.md) for data flow, setup and limits.

[Example explanation](docs/screenshots/02-node-explanation.png) · [Demo conversation](docs/screenshots/03-chat-drawer.png) · [Agent brief](docs/screenshots/06-agent.png)

## What leaves your machine

| Workflow | Data handling |
| --- | --- |
| CLI, local snapshot, HTML report | The target source stays on your machine. Exports include project names, paths, symbols and relationships. Snapshots also include definition fingerprints. Review them before sharing. |
| Browser upload | Selected sources go to the API. A ZIP is sent as a whole. Temporary files expire after one hour by default. Browser folder filters differ from Git ignore rules. |
| Agent Lab | The examples use fixed prompts. Personal studies and JUnit reports stay in the browser. A private study file includes your instructions in plain text. Result files contain labels, scores and measurements. |
| Live AI request | The configured API relays the relevant prompt, selected project data and key to the chosen provider. Keys are stored per provider in tab session storage. Use only a server you trust. |

The browser can save a structural map and temporary source references for resuming. **Clear project** removes the browser copy. Expiry on the server runs separately. Clear provider keys in **AI Settings**. Old-style `export` output is intended for integrations and may contain extra metadata. Choose `snapshot` or `report` for sharing.

## Read results critically

Call paths come from static analysis. Dynamic dispatch, decorators, runtime imports, reflection and framework wiring can hide edges. Renames may appear as removal plus addition. Fingerprints flag edits to a definition, including changes that preserve behavior. Candidate tests come from names, paths and call links. **Run them to verify the behavior.**

Uploads default to 25 MiB total and 1 MiB per source file. Large API graphs are summarized at 1,500 nodes. Portable maps allow up to 10,000 nodes and 50,000 edges, with a 15 MiB limit on the complete snapshot. When the viewer warns about partial results, narrow the directory before relying on missing links.

## Develop and verify

```sh
python -m pip install -r requirements.txt
python -m tools.build_lab --check
python -m pytest tests/ app/demo_project -q
cd explorer
npm ci
npm run lint
npm test
npm run build
npm run build:offline
```

For live development run `python serve.py` at the repository root and `npm run dev` in `explorer/`. For the production UI, run `python serve.py` after the web build. The [browser checklist](tests/MANUAL_TEST_CHECKLIST.md) covers uploads, exports, keyboard navigation and offline operation without paid requests.

[Architecture](docs/architecture.md) · [Design research and future work](docs/research.md) · [Adding a language](docs/ADDING_A_LANGUAGE.md) · [Explorer development](explorer/README.md) · [Changelog](CHANGELOG.md)

VibeGraph is distributed under the [GNU Affero General Public License v3](LICENSE).
