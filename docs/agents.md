# Give a coding agent a narrow task

[Back to VibeGraph](../README.md) · [Optional review skill](../skills/vibegraph-review/SKILL.md) · [JSON exporter](../explorer/src/workspace/brief.js)

Start with a concrete question. For example, “Does changing the discount threshold affect shipping fees?” A useful first pass needs a definition, its callers and an assertion to check. The entire repository rarely fits that question.

## Browser

1. Find the definition using a name or a stack location such as `store/pricing.py:2`.
2. Inspect **Impact** for callers, or **Trace** for a particular route.
3. Open **Prepare agent context**. Choose **Plan a change**, **Investigate a bug** or **Explain the flow**.
4. Add your goal and pick a size. A smaller budget helps you notice what matters. Check the omission count and the actual paths before sharing.
5. Copy or download `vibegraph-context.md`. Provide this file to your chosen agent and grant it access only to the project it needs to read.

The generator starts with the focus and any selected route. It then considers callers up to three levels away and dependencies up to two levels away. It spends the remaining budget on links between the selected symbols. It distinguishes repeated names by path. Four characters per token is an estimate, especially for Turkish text, punctuation and identifiers. A provider tokenizer may give a different count.

## Terminal

Run from a trusted VibeGraph installation with the Python environment active and Node.js 24 available. The target will be read as source data. These commands need neither npm dependencies nor an API key.

```sh
python -m tools.example_project ../vg-example
python -m zipfile -e ../vg-example/checkout-before.zip ../vg-example/before
python main.py context ../vg-example/before/checkout \
  --symbol store/pricing.py:2 --task debug --budget 500 \
  --goal "Which assertion checks the discount threshold?"
```

The brief should include `store/pricing.py:1`, `store/checkout.py:4` and `tests/test_checkout.py:4`. It should leave the separate shipping `total` out. Run the command again with `--symbol total` to see the ambiguity message. Use a precise file and line or an exact qualified name such as `Cart.price`. For a line inside a method, the innermost definition takes precedence.

If you have two unpacked copies, follow the same relative directory structure on each side. This also works on a machine with no Git history.

```sh
python -m zipfile -e ../vg-example/checkout-after.zip ../vg-example/after
python main.py review ../vg-example/after/checkout --before ../vg-example/before/checkout
```

For a branch or uncommitted changes, choose a local Git baseline. With no comparison flag, `review` defaults to `HEAD`.

```sh
python main.py review ../my-project --base HEAD --depth 3 --out review.md
python main.py review ../my-project --base HEAD --format json --out review.json
python validate_report.py review.json
```

- `HEAD` covers changes in the working tree relative to the last commit. New files count unless excluded by Git. Tracked files still count when a later ignore rule matches them.
- For a branch review, choose the appropriate base commit. For example, obtain it with `git -C ../my-project merge-base main HEAD` and pass that hash to `--base`. A shallow CI checkout must have both commits locally.
- `--depth` accepts 1, 2, 3, 5 or 10. Use 1 for direct callers and 3 for a first review. Larger depths can include much of a shared utility's caller graph.
- `--include-jsx` includes React component use sites. Examine `renders` evidence separately from direct calls.
- `--lang tr` produces Turkish Markdown. JSON field names and enum values stay stable in English.

## What the JSON means

The browser's **Compare → JSON** button and the CLI use the same serializer. `vibegraph-review/1` is a review artifact. The browser's **Open a local snapshot** action expects `vibegraph/1`.

| Field | Use |
| --- | --- |
| `baseline`, `depth`, `includesJsx` | Identify the comparison and which links were considered. |
| `counts` | Number of changed, added or removed definitions, other affected callers and candidate tests. A test can also be a caller. |
| `changes[]` | Symbol, path, definition line, type, change kind and fingerprint change flag. For matched definitions, `linksAdded` and `linksRemoved` show changed targets and sites. |
| `callers[]` | Location of each surviving caller, shortest distance, and one edge giving evidence. `evidence.version` indicates which revision contains that edge. |
| `testCandidates[]` | Locations to inspect. A file convention or a name can suggest a test without proving a particular assertion. |
| `warnings[]` | `partial_graph`, `missing_fingerprints` or `no_shared_symbols`. Investigate warnings before drawing conclusions. |

`validate_report.py` checks the review format, counts and basic caller evidence. It also accepts the legacy JSON test list format. For a compact summary in CI, parse the data as JSON.

```python
import json
from pathlib import Path

review = json.loads(Path("review.json").read_text(encoding="utf-8"))
if review["format"] != "vibegraph-review/1":
    raise ValueError("Unexpected VibeGraph review format")
print(review["counts"], review["warnings"])
for test in review["testCandidates"]:
    print(test["path"], test["line"], test["symbol"])
```

Keep output paths and symbol names as data. Never interpolate them into a shell command. Use your project's existing test configuration. A clean review is not a substitute for running tests.

## Compare a brief on the same task

From the context dialog choose **Compare this context in Agent Lab**. Check the goal, revision and independent acceptance criteria. Start a fresh copy and session for each supplied prompt. Keep permissions and time limits constant. Review the patch, run the tests and record the result. Use [the experiment guide](agent-lab.md#try-a-coding-agent-on-a-real-project) to repeat with another agent and compare the same task.

The [trace skill](../skills/vibegraph-trace/SKILL.md) is short enough to include in a controlled one-reply experiment. It asks the agent to follow aliases and protect an unrelated path. The separate review skill below covers a local change review.

## A reusable skill

The [`vibegraph-review` skill](../skills/vibegraph-review/SKILL.md) follows the [Agent Skills specification](https://agentskills.io/specification). Copy the directory, including `SKILL.md`, into the skills directory supported by your coding assistant if you want automatic discovery. You can also attach the Markdown directly. Tell the agent where the trusted VibeGraph installation and the target project live. The skill does not install a service or change your agent configuration.

A useful acceptance test for an agent is to give it the checkout change without naming the affected test. Ask for the exact function, supporting file and line, a regression test and remaining uncertainties. Check whether it follows the alias, avoids the unrelated shipping code and actually verifies the behavior. Compare the same task with and without the brief before attributing an improvement to a model.
