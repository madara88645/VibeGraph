# Add a language

Start with [the plug-in contract](../analyst/languages/base.py) and [a small example](../analyst/languages/python.py). [The TypeScript adapter](../analyst/languages/typescript.py) shows how to reuse an existing walker while selecting different grammars.

## Define what should count

Write tiny fixtures before adding parser code. Include a definition, a call to it, a local import alias, an unrelated file with a matching name, an external reference and a syntax error. Add one language-specific use case where a syntactic reference is different from a runtime call. State which edges the tool should emit and which must remain unresolved.

## Implement the parser

1. Add a module under `analyst/languages/` implementing the runtime-checkable `LanguageAnalyzer` protocol. Set `language_id`, `display_label`, `extensions`, `builtins` and `stdlib_modules`. Keep identifiers stable across exports.
2. Implement `analyze_file(file_path, project_root, local_modules_override=None, profile_bucket=None)`. Parse the source as data. Never execute the target's build, macros or package scripts. A supported file should return `FileAnalysis`. Use `ParseError` for a safe, specific diagnostic, or return `None` on an unrecoverable parse.
3. Return `get_local_modules(project_root)` as a frozen set so the analyzer can reuse it across files. `module_id_from_path(file_path, project_root)` returns the local module name without the `module:` prefix.
4. If the parser requires a new dependency, pin it in [requirements-runtime.txt](../requirements-runtime.txt) and prove that the CLI and both container images can import it. Tree-sitter grammars are loaded through [tree_sitter_loader.py](../analyst/tree_sitter_loader.py).

### The FileAnalysis record

| Field | Expected meaning |
| --- | --- |
| `file_path`, `graph` | Path used by this analysis and a per-file directed graph. Definitions carry a local identity, label, type, language, file and 1-based source range. |
| `definitions`, `top_level_definitions` | Definition metadata, with the top-level subset available for module containment. |
| `pending_calls` | Pairs of caller ID and reference metadata, including call-site lines. Retain enough scope information to resolve a binding in a later pass. |
| `imports` | Imported module, names, aliases, locality and relative level as required by the resolver. |
| `exports` | Optional mapping of a public binding to a module and local name for re-exports. |
| `pending_renders` | Optional component use sites. Keep these separate from ordinary calls. |

Inspect [ProjectLinker](../analyst/linker.py) before relying on default resolution. The current module rules distinguish Python from the JavaScript family. A different import system needs its own resolution behavior. Preserve symbol identity across files and tests. Include the original source range so fingerprints and snippet navigation refer to the same definition.

## Connect the rest of the app

- Add a single plug-in instance to `_REGISTRY` in [the registry](../analyst/languages/__init__.py). Check case-insensitive extension lookup, `all_extensions()` and `GET /api/languages`.
- Check the upload allowlists and Git revision reader. Verify both positive and negative examples. Folder filtering happens in [uploadFilter.js](../explorer/src/utils/uploadFilter.js) before the server sees a file.
- Update [snapshot.js](../explorer/src/workspace/snapshot.js) to preserve the new language ID. Review [CustomNode](../explorer/src/components/CustomNode.jsx), [CodeSyntax](../explorer/src/components/CodeSyntax.jsx), translated labels, language normalization and prompt code. Prefer plain text if the highlighter has no matching grammar.
- Add registry, parser, project linking, upload and round-trip tests. Compare two versions of a sample where only one body changes.

## Verify

```sh
python -m pytest tests/test_language_registry.py tests/languages tests/test_project_linker.py tests/test_mixed_language_upload.py
python main.py snapshot ./path/to/fixture --out sample.vibegraph.json
(cd explorer && npm run lint && npm test && npm run build && npm run build:offline)
```

Open the snapshot, search for an interior line, inspect direct callers, toggle references and compare with an earlier snapshot. Confirm that an unsupported or ambiguous reference remains clearly marked. See the [full checklist](../tests/MANUAL_TEST_CHECKLIST.md).
