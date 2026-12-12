// Traces follow calls and optional, explicitly labelled JSX use sites.
// Modules and imports are useful for navigation,
// but treating those as callers invents paths through unrelated definitions.
export const CANVAS_LIMIT = 48;
export const labelOf = (node) => node?.data?.label || node?.id || '';
export function pathOf(node) {
  const path = node?.data?.path || node?.data?.file || '';
  const relative = path.replaceAll('\\', '/').replace(/^.*\/vibegraph_(?:upload|test)_[^/]+\//, '');
  return relative.startsWith('/') || /^[a-z]:\//i.test(relative) ? relative.split('/').pop() : relative;
}
export const isSymbol = (node) => ['function', 'class'].includes(node?.data?.type);
// File naming is evidence for a review suggestion, never test coverage.
export function isTestSymbol(node) {
  return (
    /(^|\/)(?:tests?|__tests__|specs?)\/|(^|\/)test_[^/]+\.py$|(?:_test\.py|\.(?:test|spec)\.[cm]?[jt]sx?)$/i.test(
      pathOf(node),
    ) || /(?:^|\.)test_/.test(labelOf(node))
  );
}
const byName = (a, b) => a.localeCompare(b, 'en');

function add(map, id, value) {
  if (!map.has(id)) map.set(id, []);
  map.get(id).push(value);
}

export function indexGraph(nodes, edges, includeRenders = false) {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const symbols = nodes.filter(isSymbol);
  const fileMap = new Map();
  const stats = Object.create(null);
  const outgoing = new Map();
  const incoming = new Map();
  const calls = [];
  const renders = [];
  const links = [];
  const renderedBy = new Map();
  const rendered = new Map();
  const edgeMap = new Map();
  const cycles = new Set();
  const unresolved = new Set();
  const dependencies = [];
  for (const node of nodes) {
    const file = node.data?.file || '_external';
    add(fileMap, file, node);
    const stat = (stats[file] ??= {
      count: 0,
      types: Object.create(null),
      hasEntry: false,
      path: pathOf(node),
    });
    stat.count++;
    const kind = node.data?.type || 'default';
    stat.types[kind] = (stat.types[kind] || 0) + 1;
    if (kind === 'unresolved') unresolved.add(node.id);
  }
  for (const edge of edges) {
    const from = byId.get(edge.source);
    const to = byId.get(edge.target);
    if (!from || !to) continue;
    const kind = edge.data?.kind;
    if (kind === 'imports') {
      dependencies.push({ source_file: from.data.file, target_file: to.data.file, imports: [] });
    }
    if (!isSymbol(from) || to.data?.type === 'module') continue;
    if ((kind === 'renders' || edge.data?.render_sites?.length) && isSymbol(to)) {
      renders.push(edge);
      add(renderedBy, to.id, from.id);
      add(rendered, from.id, to.id);
    }
    if (kind && kind !== 'calls' && !(includeRenders && kind === 'renders' && isSymbol(to))) continue;
    if (!edgeMap.has(from.id)) edgeMap.set(from.id, new Map());
    if (edgeMap.get(from.id).has(to.id)) continue;
    edgeMap.get(from.id).set(to.id, edge);
    if (kind !== 'renders') calls.push(edge);
    links.push(edge);
    add(outgoing, from.id, to.id);
    add(incoming, to.id, from.id);
    if (edge.data?.is_cycle_edge || from.id === to.id) {
      cycles.add(from.id);
      cycles.add(to.id);
    }
  }
  for (const list of [...incoming.values(), ...outgoing.values()]) list.sort(byName);
  const fanIn = (id) => incoming.get(id)?.length || 0;
  const fanOut = (id) => outgoing.get(id)?.length || 0;
  const roots = symbols
    .filter(
      (n) =>
        n.data.type === 'function' && (n.data.api_boundary || (!fanIn(n.id) && !labelOf(n).includes('.'))),
    )
    .sort(
      (a, b) =>
        Number(!!b.data.api_boundary) - Number(!!a.data.api_boundary) ||
        Number(/^main$|^handle_|^run$/.test(b.id)) - Number(/^main$|^handle_|^run$/.test(a.id)) ||
        fanOut(b.id) - fanOut(a.id) ||
        byName(a.id, b.id),
    );
  for (const root of roots) stats[root.data.file || '_external'].hasEntry = true;
  const files = [...fileMap.keys()].sort(
    (a, b) =>
      Number(a === '_external') - Number(b === '_external') ||
      Number(stats[b].hasEntry) - Number(stats[a].hasEntry) ||
      byName(a, b),
  );
  const hubs = symbols
    .filter((n) => fanIn(n.id))
    .sort((a, b) => fanIn(b.id) - fanIn(a.id) || byName(a.id, b.id));
  return {
    nodes,
    edges,
    byId,
    symbols,
    fileMap,
    files,
    stats,
    incoming,
    outgoing,
    calls,
    edgeMap,
    roots,
    hubs,
    cycles,
    unresolved,
    dependencies,
    fanIn,
    fanOut,
    links,
    renders,
    renderedBy,
    rendered,
    includeRenders,
  };
}

// Iterative breadth-first search with one predecessor per symbol. Depth is the
// minimum number of call edges, including in cyclic and diamond-shaped graphs.
export function traverse(index, start, direction = 'incoming', depth = Infinity, end) {
  const distance = new Map();
  const previous = new Map();
  if (!index.byId.has(start)) return { distance, previous };
  const queue = [start];
  distance.set(start, 0);
  for (let head = 0; head < queue.length; head++) {
    const id = queue[head];
    if (id === end) break;
    const level = distance.get(id);
    if (level >= depth) break;
    for (const next of index[direction].get(id) || []) {
      if (distance.has(next)) continue;
      distance.set(next, level + 1);
      previous.set(next, id);
      queue.push(next);
    }
  }
  return { distance, previous };
}

export function findRoute(index, start, end) {
  const { distance, previous } = traverse(index, start, 'outgoing', Infinity, end);
  if (!distance.has(end)) return [];
  const route = [end];
  while (previous.has(route.at(-1))) route.push(previous.get(route.at(-1)));
  return route.reverse();
}

export function impactOf(index, start, depth) {
  const { distance, previous } = traverse(index, start, 'incoming', depth);
  distance.delete(start);
  const callers = [...distance].map(([id, level]) => ({
    node: index.byId.get(id),
    level,
    via: previous.get(id),
  }));
  const files = new Set(callers.map(({ node }) => pathOf(node)).filter(Boolean));
  return { callers, files, distance, direct: callers.filter((c) => c.level === 1).length };
}

function filteredIds(index, file, references) {
  const isExternal = file === '_external';
  const source = file ? index.fileMap.get(file) || [] : index.nodes;
  const ids = new Set(source.filter((n) => isSymbol(n) || references || isExternal).map((n) => n.id));
  if (!ids.size) for (const node of source) ids.add(node.id);
  if (!file) return ids;
  for (const edge of references || isExternal ? index.edges : index.links) {
    const from = index.byId.get(edge.source);
    const to = index.byId.get(edge.target);
    if (!from || !to) continue;
    if (!references && !isExternal && (!isSymbol(from) || !isSymbol(to))) continue;
    if ((from.data.file || '_external') === file) ids.add(to.id);
    if ((to.data.file || '_external') === file) ids.add(from.id);
  }
  return ids;
}

export function selectView(index, file, view = {}) {
  const { mode = 'map', anchor, destination, depth = 3, references, page = 0 } = view;
  const review = mode === 'compare' ? view.review : null;
  const isTrace = mode === 'trace' && anchor && destination;
  const isImpact = mode === 'impact' && anchor;
  let ids;
  let route;
  let impact;
  if (review?.tags.size) {
    ids = new Set(review.tags.keys());
  } else if (isTrace) {
    route = findRoute(index, anchor, destination);
    ids = new Set(route.length ? route : [anchor, destination]);
  } else if (isImpact) {
    impact = impactOf(index, anchor, depth);
    ids = new Set([anchor, ...impact.distance.keys()]);
  } else {
    ids = filteredIds(index, file, references);
  }
  const total = ids.size;
  const pageSize = view.compact ? 8 : CANVAS_LIMIT;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const activePage = Math.min(Math.max(0, page), pages - 1);
  const first = activePage * pageSize;
  const visible = new Set([...ids].slice(first, first + pageSize));
  const nodes = [...visible].map((id) => index.byId.get(id)).filter(Boolean);
  const degree = new Map();
  const candidates = isTrace
    ? route.slice(1).map((to, i) => index.edgeMap.get(route[i]).get(to))
    : isImpact || (!references && file !== '_external')
      ? index.links
      : index.edges;
  const edges = candidates.filter((e) => {
    if (!index.includeRenders && e.data?.kind === 'renders') return false;
    if (!visible.has(e.source) || !visible.has(e.target)) return false;
    degree.set(e.source, (degree.get(e.source) || 0) + 1);
    degree.set(e.target, (degree.get(e.target) || 0) + 1);
    return true;
  });
  return { nodes, edges, degree, total, pages, pageSize, activePage, route, impact, review, ids };
}
