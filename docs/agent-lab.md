# Does a graph brief help a coding agent?

[Open Agent Lab](https://vibegraph.vercel.app/?lab=1) · [Türkçe](agent-lab.tr.md) · [Prepare a brief](agents.md) · [Model connections](providers.md)

Start with **Results**. The recordings answer a narrow question. How often does a model choose an edit that passes four checks when the task and files stay the same? **My project** lets you ask the practical follow-up in your own editor, with a clean project, tools and an acceptance test.

[![Agent Lab results, including paired changes in success](screenshots/10-agent-lab.png)](https://vibegraph.vercel.app/?lab=1)

## Read the experiment

1. Pick a **Run** and **Compare with**. Use **Filters & export** on a small screen. The default comparison uses the same response format. Changing that format changes what the model is allowed to emit.
2. Filter to **Checkout discount**. A retail order for 100 should cost 90. A business order for 299 should still cost 299. The two calculation functions have the same name. Which one did the model select?
3. Switch between **Success** and **Test choice**. Identifying the right test earns a separate hit even when the edit is wrong. Look at **Input tokens** and **Time** to see what the extra instructions cost.
4. **All matching runs** follows the chart metric and exercise filter. The first run drives the breakdown, changes and individual trials. In **Inspect individual trials**, select **Only groups where success changed** to find gains and regressions. **Inspect prompts** opens the filtered exercise without sending it.
5. Open **Compare trial by trial**. A and B refer to the two runs in the chart. Select **Success** or **Test choice** in this panel. For each condition, the four columns count matches where only A, only B, both or neither succeeded. Under **Different outcomes**, inspect the actual file and value or test path for each disagreement. Equal totals may hide different mistakes.
6. **JSON** saves the complete first run. **.md** saves a summary of each displayed run and paired counts for both outcomes. Both cover all exercises, including those hidden by filters. To pick up a comparison later, save each run as JSON and import the files again.

A gain means one previously failing trial passed. A loss is the opposite. A tie can be two failures. The change in percentage points is `100 × (gains − losses) / matched groups`. The skill comparison starts from the context condition. It measures the incremental effect of adding one specific text to that context.

## Recorded results

The [recordings](../app/lab/samples) contain 216 replies from four GGUF models. Each model ran under two output policies. Each policy used three tasks, three repeats and three conditions. Repeats share the same project and instructions. Treat them as related observations.

<!-- begin measurements -->
| Model | Output | Passed | Test hits | Invalid | Total input | Median time (s) |
| --- | --- | --- | --- | --- | --- | --- |
| [Qwen2.5-Coder-7B](../app/lab/samples/qwen-7b.json) | Prompt | 6 → 9 → 6 | 9 → 9 → 9 | 0 → 0 → 0 | 3066 → 4260 → 6249 | 25.01 → 30.90 → 40.03 |
| [Qwen2.5-Coder-1.5B](../app/lab/samples/qwen-1.5b.json) | Prompt | 3 → 3 → 3 | 4 → 6 → 6 | 0 → 0 → 0 | 3066 → 4260 → 6249 | 5.29 → 6.51 → 8.56 |
| [Qwen2.5-Coder-0.5B](../app/lab/samples/qwen-0.5b.json) | Prompt | 2 → 0 → 1 | 3 → 6 → 6 | 1 → 3 → 3 | 3066 → 4260 → 6249 | 2.71 → 3.54 → 5.04 |
| [Granite-4.0-1B](../app/lab/samples/granite-1b.json) | Prompt | 0 → 0 → 0 | 0 → 0 → 0 | 9 → 9 → 9 | 2967 → 4161 → 6150 | 3.62 → 6.12 → 8.56 |
| [Qwen2.5-Coder-7B](../app/lab/samples/schema-qwen-7b.json) | Schema | 7 → 7 → 7 | 8 → 9 → 8 | 0 → 0 → 0 | 3066 → 4260 → 6249 | 26.99 → 32.09 → 44.12 |
| [Qwen2.5-Coder-1.5B](../app/lab/samples/schema-qwen-1.5b.json) | Schema | 3 → 3 → 3 | 4 → 5 → 5 | 0 → 0 → 0 | 3066 → 4260 → 6249 | 5.78 → 6.90 → 9.06 |
| [Qwen2.5-Coder-0.5B](../app/lab/samples/schema-qwen-0.5b.json) | Schema | 2 → 0 → 2 | 3 → 6 → 6 | 0 → 0 → 0 | 3066 → 4260 → 6249 | 2.93 → 3.96 → 5.48 |
| [Granite-4.0-1B](../app/lab/samples/schema-granite-1b.json) | Schema | 2 → 3 → 3 | 5 → 6 → 6 | 0 → 0 → 0 | 2967 → 4161 → 6150 | 5.02 → 6.31 → 9.59 |
<!-- end measurements -->

Each triple is **prompt only → with context → context + skill**. Success and test choice are out of nine per condition. Invalid counts include malformed replies and values outside the permitted range. They remain in the denominator. Times come from this one CPU environment. A faster run on another machine need not indicate a better model.

<!-- begin findings -->
In the prompted Qwen2.5-Coder 7B run, **all three gains came from the same checkout bug**. The baseline picked `store/trade.py` three times. The brief switched all three edits to `store/pricing.py`. Adding the skill switched them back. The model picked the relevant test in every trial. Across nine replies the brief added 1,194 input tokens. The skill added another 1,989. Under schema decoding the same model passed 7/9 in all three conditions.

Granite 4.0 1B had **27 invalid replies** when the prompt alone specified JSON. With the schema all 27 were valid, and eight edits passed the four checks. If a run has no usable responses, check the output format before drawing conclusions about the context.
<!-- end findings -->

These small exercises can reveal a format failure or a useful lead for a larger experiment. They do not measure an editor's ability to search a repository, run a build, debug a failed patch or follow a multi-turn conversation. No commercial model was ranked. No model weights or generated code are distributed.

## Try a coding agent on a real project

1. Open **My project**. On a symbol, you can also choose **Prepare agent context → Compare this context in Agent Lab**. VibeGraph separates the goal from the brief so the baseline receives the task once.
2. Enter the agent, model version and an exact project revision. Freeze the acceptance criteria, tools, time allowance and allowed files before the first trial. Avoid secrets and use non-sensitive labels. Review the brief and skill. Disable any copy of the skill that the editor would load automatically.
3. Choose one, three or five repeats. One repeat is a quick rehearsal. For each prompt start from the same clean project in a fresh session. Give the agent only that prompt. Preserve the same model settings, tool permissions and stop conditions.
4. Inspect the proposed changes before running anything. Use an isolated environment that you trust. Test the behavior independently. Record a timeout as a failure. Count unrelated files consistently and leave unknown token counts blank.
5. **Read JUnit XML** accepts a complete local `testsuite` or `testsuites` report with test cases, up to 2 MiB and 100,000 cases. For example, use `python -m pytest --junitxml=results.xml` in a trusted Python test environment. A failure, error or skip prevents recording a pass. Even with green tests, confirm the suite covers every acceptance criterion. The report reader keeps only passed, failed and skipped counts.
6. Save results. Choose **Try another agent** and change the agent label. Reuse the exact revision, task, rules, brief, skill and repeat count. The local study identifier covers those inputs apart from the agent and repeats. A separate repeat-count check also has to match. Changing the instructions creates a different study.

### No project available

**Fill example and download ZIP** gives you a small dependency-free Python project. Extract a fresh copy for each trial. From `checkout-lab`, run the following with Python 3.10 or newer.

```sh
python -B check.py
```

Before a fix, two of four checks fail and the command returns a nonzero status. After a correct fix, all four pass. The script writes `results.xml` in that directory. The starter accepts only a report containing its four named checks. Use a new study for a project with different tests. Keep the tests and checker unchanged. Ignore generated files when counting unrelated edits.

This exercise uses a **flat discount of 10** and an independent business order path. The [separate comparison tutorial](../tests/MANUAL_TEST_CHECKLIST.md#checkout-regression) examines a percentage discount and shipping in a different project.

### Resume privately

Results stay in memory until you download them. Before closing the tab, choose **Save progress → Save private file**. This plain-text JSON contains the agent and revision labels, task, rules, brief, skill and completed observations. The current unfinished form is excluded. Keep it private. In **My project → Save or reopen a study**, open the file, inspect its instructions, then resume or use it as a new draft. The latter starts with no previous scores.

A shareable result omits instructions, source, raw replies and test logs. Check labels, timings and filenames before sharing. The viewer accepts complete JSON reports up to 256 KiB. It validates every row, re-scores built-in edits against the current rubric and strips unknown fields. Neither a checksum nor a passing import can authenticate the original run or a manual observation.

## Run a connected model

Use a trusted web installation with [AI Settings](providers.md). Choose one to three exercises and one, three or five repeats. Read all three input previews. They are in English in both interface languages. The model receives fixed example files only. User projects stay out of these requests.

Each click on **Run** starts a sequence of 3 to 45 generation requests. Starting all three exercises with three repeats makes 27 requests. To compare a recording directly, also keep the order seed at 41. A personal API key is required for paid connections. An operator can enable local Ollama. The server's shared OpenRouter key cannot fund a lab trial.

**Estimate remaining usage** assumes four characters per input token and the full requested output allowance. The API reports the allowance per adapter, including extra space for reasoning where applicable. Enter USD rates per million input and output tokens. Finished results use available provider counts. Unknown rates or counts display a dash. Calculations exclude caching discounts, pricing tiers, local compute and additional fees. Neither preview nor final estimate is a billing limit. Verify charges with your provider.

**Stop after this request** waits for the in-flight request. **Resume** continues with the remaining trials. To change tabs or pause overnight, use **Save model progress** after the first completed request. In a fresh tab choose **Open paused run**, verify the original provider and model, and explicitly resume. This file contains the completed observations and settings. It omits credentials, rates and raw replies. Imported rows are re-scored and the final run is labeled as restored. A transport error pauses the sequence. The app does not retry automatically. A provider may bill a timed-out request even when the result never arrived. A malformed reply is a measured failure. Only a complete series becomes a report.

## How scoring works

| Condition | Input |
| --- | --- |
| Prompt only | Fixed system message, task, all example files, candidate paths and response instructions |
| With context | Same input plus the brief generated by the [analyzer and context command](../tools/build_lab.py) |
| Context + skill | Same as with context plus the exact [trace skill](../skills/vibegraph-trace/SKILL.md) |

The skill is included verbatim. The experiment does not test skill discovery. The brief uses the named entry point and a 500-token estimated budget. The three fixtures cover a discount threshold, CSV capacity and reminder timing. In each case, a nearby implementation with the same function name must remain unchanged.

A reply selects one permitted file, one integer from 1 to 1000 and one permitted test path. The [grader](../app/lab/engine.py) applies four fixed behavioral probes to the proposal. It never executes a model response or reads a path supplied by the model. Test selection is independent of the four checks. [Contract tests](../tests/test_agent_lab.py) compare the probes to the maintained example code. Inspecting results never runs an inference request.

| Output policy | Constraint |
| --- | --- |
| Prompted JSON | The prompt asks for JSON. A single fenced JSON object is also accepted. |
| JSON schema | A local decoding grammar restricts file/test paths to the options in the prompt and requires an integer. The scorer still checks its range. The correct choices are absent from the grammar. |
| Provider JSON | The provider is asked for a JSON object where supported. The local parser still enforces the same field and value rules. |

A matched group contains one task and repeat under all three conditions. The schedule rotates positions within each group and task order across repeats. The order seed is independent of provider sampling controls. Compare only reports with the same format, revision, ordered task list, repeats, order seed and, for field trials, study identifier.

## Reproduce a recording

Use the [Python environment](../README.md#stay-local) and Node.js 24.15+ on the 24.x line. No model is needed for the first two commands.

```sh
python -m tools.build_lab --check
python -m tools.agent_lab --plan --repeats 3 --seed 41 --out ../plan.json
```

The plan contains the exact ordered system and user messages. Add `--cases checkout --repeats 1` in place of the repeat setting for a three-request rehearsal. Use `--constrain-json` to include the public schemas.

The recordings used Linux x86-64, an Intel Xeon Platinum 8573C host, three CPU threads, `node-llama-cpp` 3.22.4, context size 2048, temperature 0.2, top-p 0.95 and at most 160 generated tokens. A single warm-up is excluded. Each scored reply starts with a fresh context. The sampling seed is `41 + round` across all conditions in a round. Timing covers prompt processing and generation, excluding model loading and context creation. Hardware, numerical kernels and runtime versions can change answers and time.

| Model | Pinned source for the single Q4_K_M file |
| --- | --- |
| Qwen2.5-Coder 0.5B Instruct | [qwen2.5-coder-0.5b-instruct-q4_k_m.gguf](https://huggingface.co/Qwen/Qwen2.5-Coder-0.5B-Instruct-GGUF/blob/ebb2015119c907b064c512bf053e945850b5875f/qwen2.5-coder-0.5b-instruct-q4_k_m.gguf) |
| Qwen2.5-Coder 1.5B Instruct | [qwen2.5-coder-1.5b-instruct-q4_k_m.gguf](https://huggingface.co/Qwen/Qwen2.5-Coder-1.5B-Instruct-GGUF/blob/f86cb2c1fa58255f8052cc32aeede1b7482d4361/qwen2.5-coder-1.5b-instruct-q4_k_m.gguf) |
| Qwen2.5-Coder 7B Instruct | [qwen2.5-coder-7b-instruct-q4_k_m.gguf](https://huggingface.co/Qwen/Qwen2.5-Coder-7B-Instruct-GGUF/blob/13fb94bfda8c8cf22497dc57b78f391a9acb426a/qwen2.5-coder-7b-instruct-q4_k_m.gguf) |
| Granite 4.0 1B | [granite-4.0-1b-Q4_K_M.gguf](https://huggingface.co/ibm-granite/granite-4.0-1b-GGUF/blob/638f3dd95f5183fadecdc7b57064b5f7eb6f8b87/granite-4.0-1b-Q4_K_M.gguf) |

Download a trusted model separately. Check its SHA-256 against `ggufSha256` in the matching report. Install the optional runtime outside the repository. The following example uses prebuilt packages for Linux x86-64. Other platforms need the appropriate [native package](https://node-llama-cpp.withcat.ai/guide/).

```sh
npm install --prefix ../vg-runtime --no-audit --no-fund --ignore-scripts --save-exact \
  node-llama-cpp@3.22.4 @node-llama-cpp/linux-x64@3.22.4

python -m tools.agent_lab --gguf ../model.gguf --runtime ../vg-runtime \
  --model "Local CPU" --repeats 3 --seed 41 --out ../prompted.json

python -m tools.agent_lab --gguf ../model.gguf --runtime ../vg-runtime \
  --model "Local CPU" --repeats 3 --seed 41 --constrain-json --out ../schema.json
```

Import either report in **Results**. The runner never installs a package or downloads weights automatically.

### Use an existing evaluation runner

Give your runner the ordered `trials` from the plan and preserve its `revision`, `cases`, `repeats` and `seed`. Write a JSON object with those four fields and a `rows` array in exactly the same order. Each row needs the original `caseId`, `mode` and `round`, the reply as a `text` string, and integer `elapsedMs`. Optional `inputTokens` and `outputTokens` are nonnegative integers. Keep this raw file private. If schema decoding was used, include `"decoding": "schema"` and repeat `--constrain-json` when grading.

```sh
python -m tools.agent_lab --answers ../answers.json --model "My runner" \
  --repeats 3 --seed 41 --out ../measured.json
```

Use the same `--cases` selection as the plan. Partial or shuffled reply files are rejected. The scored report contains normalized choices, timings and counts. Raw answers stay out of the report.
