// Reuse the browser engines from the CLI without installing any npm packages.
// Only the portable graph is fed over stdin, never the project's source text.
import { readFileSync } from 'node:fs';
import { parseSnapshot, reviewChanges } from '../explorer/src/workspace/snapshot.js';
import { indexGraph, labelOf, pathOf } from '../explorer/src/workspace/graph.js';
import { buildBrief, reviewChecklist, reviewDocument } from '../explorer/src/workspace/brief.js';

// A human can choose between fuzzy browser results. Here, require one exact
// symbol or the innermost enclosing definition at a file and line.
function resolveFocus(symbols, query) {
  const location = query
    .replaceAll('\\', '/')
    .replace(/^\.\//, '')
    .match(/^(.+?):(\d+)(?::\d+)?$/);
  if (!location) return symbols.filter((node) => labelOf(node) === query);
  const [, file, number] = location;
  const line = Number(number);
  const containing = symbols.filter(
    ({ data }) => data.lineno <= line && (data.end_lineno || data.lineno) >= line,
  );
  const exact = containing.filter((node) => pathOf(node) === file);
  const matches = exact.length ? exact : containing.filter((node) => pathOf(node).endsWith('/' + file));
  if (new Set(matches.map(pathOf)).size > 1) return matches;
  const span = ({ data }) => (data.end_lineno || data.lineno) - data.lineno;
  const shortest = Math.min(...matches.map(span));
  return matches.filter((node) => span(node) === shortest);
}

const { project: raw, options } = JSON.parse(readFileSync(0, 'utf8'));
const { baseline, nodes, edges, meta } = parseSnapshot(JSON.stringify(raw));
const index = indexGraph(nodes, edges, options.jsx);
const truncated = [meta, baseline?.meta].some((value) => value?.truncated || value?.incomplete);
if (options.command === 'context') {
  const matches = resolveFocus(index.symbols, options.symbol);
  if (matches.length !== 1) {
    const hints = matches
      .slice(0, 5)
      .map((node) => JSON.stringify(`${pathOf(node)}:${node.data.lineno}`))
      .join(', ');
    process.stderr.write(
      matches.length
        ? `Ambiguous symbol. Specify a file and line, for example ${hints}.`
        : 'No matching definition. Use an exact symbol or a relative path and line such as src/app.py:20.',
    );
    process.exitCode = 2;
  } else {
    const brief = buildBrief(index, matches[0].id, { ...options, truncated });
    process.stdout.write(brief.text + '\n');
  }
} else {
  const review = reviewChanges(baseline, index, options.depth);
  const settings = { name: baseline.name, language: options.language, depth: options.depth, truncated };
  process.stdout.write(
    options.format === 'json'
      ? JSON.stringify(reviewDocument(review, settings), null, 2) + '\n'
      : reviewChecklist(review, settings),
  );
}
