import * as dagre from '@dagrejs/dagre';

const WIDTH = 222;
const HEIGHT = 76;
const GAP = 32;

// Map arbitrary source identifiers to local numeric keys. Only the current
// canvas page reaches dagre. Dense and disconnected maps use a bounded grid.
export function getLayoutedElements(nodes, edges, compact = false) {
  if (!nodes.length) return { nodes, edges };
  const positions = new Map();
  const ids = new Map(nodes.map((node, i) => [node.id, 'n' + i]));
  const linked = new Set();
  const graph = new dagre.graphlib.Graph();
  graph.setDefaultEdgeLabel(() => ({}));
  graph.setGraph({ rankdir: 'TB', ranksep: 68, nodesep: GAP, edgesep: 14, ranker: 'longest-path' });
  for (const edge of edges) {
    if (edge.source === edge.target || !ids.has(edge.source) || !ids.has(edge.target)) continue;
    for (const key of [edge.source, edge.target]) {
      if (linked.has(key)) continue;
      graph.setNode(ids.get(key), { width: WIDTH, height: HEIGHT });
      linked.add(key);
    }
    graph.setEdge(ids.get(edge.source), ids.get(edge.target));
  }

  let bottom = 0;
  let horizontal = false;
  if (linked.size && edges.length <= 110) {
    dagre.layout(graph);
    // A wide fan-out is easier to read as a vertical list of callees.
    if (compact) return arrangeNarrow(nodes, edges, graph, ids);
    if (linked.size >= 5 && graph.graph().width > 1.9 * graph.graph().height) {
      horizontal = true;
      graph.setGraph({ ...graph.graph(), rankdir: 'LR', ranksep: 56, nodesep: 32 });
      dagre.layout(graph);
    }
    for (const key of linked) {
      const pos = graph.node(ids.get(key));
      positions.set(key, { x: pos.x - WIDTH / 2, y: pos.y - HEIGHT / 2 });
      bottom = Math.max(bottom, pos.y + HEIGHT / 2 + 60);
    }
  }
  const columns = Math.max(1, Math.min(5, Math.ceil(Math.sqrt(nodes.length - positions.size))));
  let slot = 0;
  const arranged = nodes.map((node) => {
    let position = positions.get(node.id);
    if (!position) {
      position = {
        x: (slot % columns) * (WIDTH + GAP),
        y: bottom + Math.floor(slot / columns) * (HEIGHT + GAP),
      };
      slot++;
    }
    return {
      ...node,
      position,
      targetPosition: horizontal ? 'left' : 'top',
      sourcePosition: horizontal ? 'right' : 'bottom',
    };
  });
  return { nodes: arranged, edges };
}

// Keep the call direction top to bottom on a phone. Fan-out uses two
// columns with a central corridor so sibling labels can stay readable.
function arrangeNarrow(nodes, edges, graph, ids) {
  const levels = new Map();
  const sources = new Set(edges.map((edge) => edge.source));
  for (const node of nodes) {
    const y = graph.node(ids.get(node.id))?.y ?? Infinity;
    if (!levels.has(y)) levels.set(y, []);
    levels.get(y).push(node);
  }
  const arranged = [];
  let y = 0;
  const branches = new Set();
  for (const [, level] of [...levels].sort(([a], [b]) => a - b)) {
    const single = level.length === 1;
    level.forEach((node, i) => {
      const side = i % 2 === 0 ? 'right' : 'left';
      const branch = level.length > 2 && !sources.has(node.id);
      if (branch) branches.add(node.id);
      arranged.push({
        ...node,
        position: { x: single ? 100 : (i % 2) * 200, y: y + Math.floor(i / 2) * 100 },
        data: { ...node.data, compact: true },
        targetPosition: branch ? side : 'top',
        sourcePosition: 'bottom',
      });
    });
    y += Math.ceil(level.length / 2) * 100 + 26;
  }
  return {
    nodes: arranged,
    edges: edges.map((edge) =>
      branches.has(edge.target)
        ? { ...edge, type: 'smoothstep', pathOptions: { offset: 14, borderRadius: 10 } }
        : edge,
    ),
  };
}
