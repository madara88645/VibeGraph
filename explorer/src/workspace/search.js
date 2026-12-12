import { labelOf, pathOf, isSymbol } from './graph';

const cache = new WeakMap();

function fieldsFor(node) {
  let entry = cache.get(node);
  if (!entry) {
    const name = labelOf(node).toLowerCase();
    const path = pathOf(node).toLowerCase();
    entry = { name, path, leaf: name.split('.').at(-1) };
    cache.set(node, entry);
  }
  return entry;
}

// Match every term, and prefer a definition to a file-name hit. A line suffix
// addresses the innermost definition, so src/app.py:23 can come from a traceback.
export function searchNodes(nodes, query, limit = Infinity) {
  const value = query.trim().toLowerCase().replaceAll('\\', '/');
  if (!value) return [];
  const location = value.match(/:(\d+)(?::\d+)?$/);
  const line = Number(location?.[1] || 0);
  const terms = (location ? value.slice(0, location.index) : value).trim().split(/\s+/);
  const hits = [];
  for (const node of nodes) {
    const start = node.data.lineno;
    const end = node.data.end_lineno || start;
    if (line && (!start || line < start || line > end)) continue;
    const { name, path, leaf } = fieldsFor(node);
    let rank = isSymbol(node) ? 0 : 6;
    for (const term of terms) {
      if (name === term) continue;
      if (leaf === term) rank += 1;
      else if (name.startsWith(term) || leaf.startsWith(term)) rank += 2;
      else if (name.includes(term)) rank += 3;
      else if (path.includes(term)) rank += 4;
      else {
        rank = -1;
        break;
      }
    }
    if (rank >= 0) hits.push({ node, rank, span: line ? end - start : 0 });
  }
  hits.sort((a, b) => a.rank - b.rank || a.span - b.span);
  return hits.slice(0, limit).map((hit) => hit.node);
}

export function sortNodes(index, nodes, key, ascending) {
  if (!key) return nodes;
  const compare = (a, b) => {
    if (key === 'callers') return index.fanIn(a.id) - index.fanIn(b.id);
    if (key === 'callees') return index.fanOut(a.id) - index.fanOut(b.id);
    if (key === 'file')
      return pathOf(a).localeCompare(pathOf(b), 'en') || (a.data.lineno || 0) - (b.data.lineno || 0);
    return labelOf(a).localeCompare(labelOf(b), 'en');
  };
  return [...nodes].sort((a, b) => (ascending ? 1 : -1) * compare(a, b));
}
