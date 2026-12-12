import { indexGraph, labelOf, pathOf, isTestSymbol } from './graph.js';

const VERSION = 'vibegraph/1';
const TYPES = new Set(['module', 'function', 'class', 'builtin', 'external', 'imported_local', 'unresolved']);
const RELATIONS = new Set(['calls', 'contains', 'imports', 'renders']);
const LANGUAGES = new Set(['python', 'javascript', 'typescript']);
export const MAX_SNAPSHOT_BYTES = 15 * 1024 * 1024;
const invalid = () => {
  throw new Error('Invalid VibeGraph snapshot. Use a .vibegraph.json file exported by the CLI or Explorer.');
};
function text(value, max = 1024) {
  if (typeof value !== 'string' || !value.trim() || value.length > max || /\p{Cc}/u.test(value)) invalid();
  return value;
}
function cleanNode(node) {
  const id = text(node?.id);
  const source = node?.data;
  if (!TYPES.has(source?.type)) invalid();
  const data = { label: text(labelOf(node)), type: source.type };
  if (source.path) {
    data.path = text(source.path);
    if (/^([\\/]|[a-z]:)|(^|[\\/])\.\.([\\/]|$)/i.test(data.path)) invalid();
  }
  if (LANGUAGES.has(source.language)) data.language = source.language;
  if (/^[a-f0-9]{32}$/.test(source.fingerprint)) data.fingerprint = source.fingerprint;
  for (const key of ['lineno', 'end_lineno', 'loc']) {
    if (Number.isSafeInteger(source[key]) && source[key] > 0) data[key] = source[key];
  }
  for (const key of ['entry_point', 'api_boundary', 'side_effect_boundary']) {
    if (source[key] != null) data[key] = source[key] === true;
  }
  return { id, data };
}

function cleanEdge(edge) {
  const kind = edge.data?.kind || 'calls';
  if (!RELATIONS.has(kind)) invalid();
  const data = { kind, is_cycle_edge: edge.data?.is_cycle_edge === true };
  for (const field of ['call_sites', 'render_sites']) {
    if (Array.isArray(edge.data?.[field]))
      data[field] = edge.data[field].slice(0, 32).filter((n) => Number.isSafeInteger(n) && n > 0);
  }
  if (Number.isSafeInteger(edge.data?.call_count)) data.call_count = edge.data.call_count;
  if (edge.data?.resolution) data.resolution = text(edge.data.resolution, 32);
  return { source: text(edge.source), target: text(edge.target), data };
}

function cleanMeta(meta, nodes, edges) {
  const count = (value, fallback) => (Number.isSafeInteger(value) && value >= fallback ? value : fallback);
  return {
    truncated: meta?.truncated === true,
    incomplete: meta?.incomplete === true,
    kept_nodes: nodes,
    kept_edges: edges,
    total_nodes: count(meta?.total_nodes, nodes),
    total_edges: count(meta?.total_edges, edges),
  };
}

export function makeSnapshot(index, name, meta) {
  return {
    format: VERSION,
    name: (name || 'Project').slice(0, 180),
    nodes: index.nodes.map((node) => cleanNode({ id: node.id, data: { ...node.data, path: pathOf(node) } })),
    edges: index.edges.map(cleanEdge),
    meta: cleanMeta(meta, index.nodes.length, index.edges.length),
  };
}

export function parseSnapshot(raw) {
  if (typeof raw !== 'string' || raw.length > MAX_SNAPSHOT_BYTES) invalid();
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    invalid();
  }
  return validateSnapshot(data);
}

function validateSnapshot(data, allowBaseline = true) {
  if (
    data?.format !== VERSION ||
    !Array.isArray(data.nodes) ||
    !Array.isArray(data.edges) ||
    !data.nodes.length ||
    data.nodes.length > 10000 ||
    data.edges.length > 50000
  )
    invalid();
  const ids = new Set();
  const nodes = data.nodes.map((rawNode) => {
    const node = cleanNode(rawNode);
    if (ids.has(node.id)) invalid();
    ids.add(node.id);
    // The path is a display name only. It must never be used as a server handle.
    node.data.file = node.data.path || null;
    node.data.snapshot = true;
    return node;
  });
  const edges = data.edges.map((rawEdge, i) => {
    const edge = cleanEdge(rawEdge);
    if (!ids.has(edge.source) || !ids.has(edge.target)) invalid();
    return { ...edge, id: 'snapshot-' + i };
  });
  const result = {
    name: text(data.name, 180),
    nodes,
    edges,
    meta: cleanMeta(data.meta, nodes.length, edges.length),
  };
  if (data.baseline) {
    if (!allowBaseline) invalid();
    result.baseline = validateSnapshot(data.baseline, false);
  }
  return result;
}

export async function readSnapshot(file) {
  if (!file || file.size > MAX_SNAPSHOT_BYTES) invalid();
  return parseSnapshot(await file.text());
}

const symbolKey = (node) => {
  // Anonymous JS tests have a stable hashed ID and a human-readable sequence
  // number. Inserting another case changes its number, not its identity.
  const key = node.id.split('::').at(-1);
  const name = /^test:[a-f0-9]{20}(:\d+)?$/.test(key) ? key : labelOf(node);
  return JSON.stringify([pathOf(node), node.data.type, name]);
};

function comparisonTable(index) {
  // A symbol can gain a file qualifier when a second file adds the same name.
  // Compare by path and local name so an ID change alone isn't an edit.
  const table = new Map();
  for (const node of index.symbols) {
    const links = new Map();
    for (const id of index.outgoing.get(node.id) || []) {
      const target = index.byId.get(id);
      const data = index.edgeMap.get(node.id).get(id).data;
      const key = (data?.kind || 'calls') + symbolKey(target);
      links.set(key, { node: target, data });
    }
    table.set(symbolKey(node), { node, links, fingerprint: node.data.fingerprint });
  }
  return table;
}

function onlyIn(left, right) {
  const result = [];
  for (const [key, link] of left) if (!right.has(key)) result.push(link);
  return result;
}

export function reviewChanges(baseline, index, depth = 3) {
  const oldIndex = indexGraph(baseline.nodes, baseline.edges, index.includeRenders);
  const before = comparisonTable(oldIndex);
  const after = comparisonTable(index);
  const changes = [];
  let missingFingerprint = false;
  let shared = 0;
  for (const [key, current] of after) {
    const old = before.get(key);
    if (!old) {
      changes.push({ node: current.node, kind: 'added', code: false, calls: false });
      continue;
    }
    shared++;
    const code = !!(old.fingerprint && current.fingerprint && old.fingerprint !== current.fingerprint);
    if (!old.fingerprint || !current.fingerprint) missingFingerprint = true;
    const addedLinks = onlyIn(current.links, old.links);
    const removedLinks = onlyIn(old.links, current.links);
    const calls = addedLinks.length + removedLinks.length > 0;
    if (code || calls) {
      changes.push({ node: current.node, kind: 'changed', code, calls, addedLinks, removedLinks });
    }
  }
  for (const [key, previous] of before) {
    if (!after.has(key)) changes.push({ node: previous.node, kind: 'removed' });
  }
  // Search each graph once, not once per changed symbol. Previous callers
  // can still matter if a removed function no longer has an edge today.
  const tags = new Map();
  const touched = new Map();
  for (const { node, kind } of changes) {
    if (kind !== 'removed') tags.set(node.id, kind);
  }
  for (const [graph, table] of [
    [index, after],
    [oldIndex, before],
  ]) {
    const queue = [];
    const seen = new Set();
    for (const { node } of changes) {
      const symbol = table.get(symbolKey(node))?.node;
      if (!symbol || seen.has(symbol.id)) continue;
      queue.push([symbol.id, 0]);
      seen.add(symbol.id);
    }
    for (let i = 0; i < queue.length; i++) {
      const [id, level] = queue[i];
      if (level >= depth) continue;
      for (const caller of graph.incoming.get(id) || []) {
        if (seen.has(caller)) continue;
        seen.add(caller);
        queue.push([caller, level + 1]);
        const current = after.get(symbolKey(graph.byId.get(caller)))?.node;
        if (!current || tags.has(current.id)) continue;
        if ((touched.get(current.id)?.level ?? Infinity) > level + 1)
          touched.set(current.id, {
            node: current,
            level: level + 1,
            previous: graph === oldIndex,
            via: graph.byId.get(id),
            data: graph.edgeMap.get(caller)?.get(id)?.data,
          });
      }
    }
  }
  const callers = [...touched.values()].sort(
    (a, b) => a.level - b.level || a.node.id.localeCompare(b.node.id, 'en'),
  );
  for (const { node } of callers) tags.set(node.id, 'caller');
  const tests = [...tags.keys()].map((id) => index.byId.get(id)).filter(isTestSymbol);
  const unrelated = !shared && before.size > 0 && after.size > 0;
  return {
    changes,
    callers,
    tests,
    tags,
    missingFingerprint,
    unrelated,
    includeRenders: index.includeRenders && !!(index.renders.length || oldIndex.renders.length),
  };
}

export function compareGraph(baseline, index) {
  return reviewChanges(baseline, index).changes;
}

export function download(text, filename, type = 'text/markdown') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
