# Try VibeGraph without your own project

[Home](../README.md) · [Türkçe başlangıç](../README.tr.md) · [English tour](../docs/screenshots/vibegraph-demo.mp4) · [Türkçe video](../docs/screenshots/vibegraph-demo.tr.mp4)

## Two minutes in the browser

Start the app with `docker compose up --build` or follow the [Python setup](../README.md#stay-local). Open [localhost](http://127.0.0.1:8000/). In a standalone viewer, start with the attached HTML instead.

- [ ] Choose **Trace a request**. You should see `handle_request → build_daily_plan → LearningPlanner.build_plan → create_step`. Check the three site labels in the inspector.
- [ ] Select `create_step` and choose **Source**. The highlighted function starts at `planner.py:29`. The risk condition returns 35 minutes for extra focus, otherwise 25.
- [ ] Choose **Impact**. At three levels, look for two direct callers and two indirect callers. Change to **Direct calls only** and verify the list shrinks.
- [ ] Choose **Compare → Try a sample change**. Expect **1 change, 4 callers, 1 test** at three levels. The previous version used 25 minutes for every session.
- [ ] Download the checklist and JSON. Both should include `test_focus_duration` and the changed `create_step` definition. The JSON should say `vibegraph-review/1`.
- [ ] Open `create_step` from the list. Choose **Prepare agent context**, select **Investigate a bug** and enter “Check both focus and normal durations”. Inspect the preview, then save Markdown. There should be paths, call sites and a goal, without the function body or an API call.
- [ ] Open **Explain** and use a suggested chat question. The bundled replies refer to the example. No credential is required.

![A shortest path through the example planner](../docs/screenshots/05-trace.png)

## Checkout regression

This is a deliberately failing **sample**, isolated from the VibeGraph tests. Activate the development environment with `python -m pip install -r requirements.txt`. Run the following from the VibeGraph root. Use an empty output directory outside the repository.

```sh
python -m tools.example_project ../vg-example
python -m zipfile -e ../vg-example/checkout-before.zip ../vg-example/before
python -m zipfile -e ../vg-example/checkout-after.zip ../vg-example/after
python main.py review ../vg-example/after/checkout --before ../vg-example/before/checkout
```

1. Open `../vg-example/checkout.vibegraph.json` with **Open a local snapshot**. It includes both versions.
2. Verify the browser and the command above both show **1 change, 2 callers, 1 test candidate**. The chain is `test_threshold → checkout → total` in `store/pricing.py`. A second `total` lives in `store/shipping.py`. `shipping_quote` should not appear.
3. Run the original test in its own folder. It should pass.

```sh
(cd ../vg-example/before/checkout && python -m pytest -q)
```

4. Run the **changed** test fixture. This command should fail with `assert 100 == 90`. The threshold moved to 150 while the old test expects a discount at 100.

```sh
(cd ../vg-example/after/checkout && python -m pytest -q)
```

5. As an exercise, decide whether the old behavior was required. If so, restore the previous threshold in the example and rerun the failing test. If the new rule was intended, add assertions for orders just below and at 150 before updating the expectation.

![Checkout comparison showing the one pricing change, checkout and the test](../docs/screenshots/09-checkout.png)

## Compare agent instructions

1. Open **Agent Lab → Results**. The recordings require no key. Expect eight runs in two response groups. Open **All matching runs** and switch to **Test choice**. Confirm the chart and table agree. On a phone use **Filters & export**.
2. Select **Checkout discount**, inspect the individual trials and compare a prompted run with the schema version of the same model. Look for the response format warning. In **Compare trial by trial**, A only, B only, both and neither should sum to three for each condition. Check both outcomes. The list of differences should match the A only and B only counts. **Inspect prompts** should show the checkout exercise. Viewing a prompt should send no generation request.
3. Download JSON, then import it again. An imported report is identified as such. Try an incomplete copy with one row removed. Expect an error and no replacement of the existing run.
4. In **My project** download the example, extract a fresh copy and run `python -B check.py` from `checkout-lab`. Two checks should fail. Attach `results.xml` to the first trial. The form should prevent marking that outcome as a pass.
5. Save the first observation. Use **Save progress → Save private file**. Discard the partial run and open that private file from the study panel. Review the text before resuming. Expect trial two with the same instructions as before.
6. For a manual control, change `LIMIT` in `store/pricing.py` to `100` in a clean copy of this **Agent Lab** exercise. Keep `store/trade.py` unchanged. All four checks should pass. Label these observations as a manual rehearsal if you record them. Do not attribute them to an agent.
7. In **Run a model**, check the three example previews, repeat count and estimated usage. Leave **Run** untouched unless you intend to use the provider. For a real comparison follow [the experiment guide](../docs/agent-lab.md).

## More checks

| Action | Expected observation |
| --- | --- |
| Search for `orderSummary` in checkout, then open **Impact** | A TS test and `Price` are direct callers. **Include JSX** adds `Receipt` via a dashed component link. |
| Use `Ctrl/⌘ K` with `pricing.py:2` | The selected definition is `store/pricing.py:1`. A nested method wins over the enclosing class on a matching line. |
| Open a demo node with the keyboard | Tab to it and press Enter or Space. The inspector opens. Use the map controls to reset the view. |
| Open **Learn** in Daily Planner | The step controls change the selected node and the reading order stays inside the example. |
| Start and pause **Ghost Runner** | A step counter and visited path update. The project is never executed. |
| Switch **TR** and reload | The app keeps Turkish. English remains available via **EN**. Check the theme and mobile drawers. |
| Switch to the table and sort by callers | Rows reorder. Selecting a row opens its symbol on the graph. |
| Save a graph as PNG, SVG and a snapshot | The images open, and the JSON snapshot can be imported in a new tab. |
| Upload `checkout-before.zip` in a trusted web installation | Use **Compare → Use current as baseline**, upload `checkout-after.zip` and verify the same regression. **Source** should now be available. |
| Return home via the logo and clear the project | Reloading should not restore its map. Server-side expiry and AI credentials have separate controls. |
| Enter an invalid JSON file | The viewer explains the problem without replacing a valid open project. |
| Disable the network and open an offline report | The embedded map, demo and exports work without an API. Target snippets and live AI are unavailable. |

## Verify with the browser suite

Use a local server. The suite creates synthetic projects, checks real ZIP and folder uploads, intercepts paid AI requests and exercises a single-file viewer with the browser offline. Use the repository's Python environment.

```sh
python -m pip install -r requirements.txt playwright==1.66.0
python -m playwright install chromium
(cd explorer && npm ci && npm run build && npm run build:offline)
VIBEGRAPH_RATE_LIMIT_ENABLED=false python serve.py
```

In a second shell with the same Python environment active, run the suite. The rate-limit override above is only for repeated local test runs.

```sh
python verify_backend.py --url http://127.0.0.1:8000
python -m tools.smoke --url http://127.0.0.1:8000
```

Use `--only desktop`, `--only mobile`, `--only project`, `--only lab` or `--only offline` to reproduce one scenario. The default engine is Chromium. After installing the corresponding Playwright browsers and system libraries, the same suite accepts `--browser firefox` or `--browser webkit`.

```sh
python -m playwright install firefox webkit
python -m tools.smoke --browser firefox
python -m tools.smoke --browser webkit
```

The offline case loads the HTML into a disconnected browser page. It checks for outgoing requests, saves and restores a private study and records JUnit results. The live model case uses intercepted requests with synthetic credentials and verifies that restoring a paused run cannot start generation on its own. Separately double-click the HTML on your own desktop to check local-file handling. Browser policies can restrict local files.

For account-specific testing, use the [provider guide](../docs/providers.md). A live generation may cost money. The automated suite does not validate account balances, remote service uptime or the quality of a live model's answer.
