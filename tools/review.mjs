// Use the exact same comparison, limits and Markdown exporter as the browser.
// The Python CLI feeds a metadata-only pair on stdin. No npm packages needed.
import { readFileSync } from 'node:fs';
import { parseSnapshot, reviewChanges } from '../explorer/src/workspace/snapshot.js';
import { indexGraph } from '../explorer/src/workspace/graph.js';
import { reviewChecklist } from '../explorer/src/workspace/brief.js';

const [language, levels, mode] = process.argv.slice(2);
const depth = Number(levels);
const project = parseSnapshot(readFileSync(0, 'utf8'));
if (!project.baseline || !Number.isInteger(depth) || depth <= 0 || depth > 10) {
  throw new Error('Use python main.py review with a Git working directory.');
}
const { baseline, nodes, edges, meta } = project;
const index = indexGraph(nodes, edges, mode === 'jsx');
const review = reviewChanges(baseline, index, depth);
const truncated = [meta, baseline.meta].some((value) => value.truncated || value.incomplete);
process.stdout.write(reviewChecklist(review, { name: baseline.name, language, depth, truncated }));
