import { embeddedMap, offline } from '../workspace/offline';
import { useState, useEffect, useMemo, useCallback, useSyncExternalStore } from 'react';
import { getLayoutedElements } from '../utils/layout';
import { indexGraph, selectView, pathOf } from '../workspace/graph';

import { parseSnapshot, reviewChanges } from '../workspace/snapshot';

const startLocal = () => !offline && new URLSearchParams(window.location.search).get('project') === 'local';
const CACHE = 'vg_v1_graph';
const SCHEMA = 4;
// Preserve only structure and the temporary handle required by /api/snippet.
// In particular, docstrings and any future source fields stay out of storage.
const RESUME_FIELDS = new Set([
  'label',
  'type',
  'language',
  'path',
  'file',
  'lineno',
  'end_lineno',
  'loc',
  'entry_point',
  'api_boundary',
  'side_effect_boundary',
  'fingerprint',
  'module',
]);
function resumeData(project) {
  return {
    ...project,
    nodes: project.nodes.map(({ id, type, data }) => ({
      id,
      type,
      data: Object.fromEntries(Object.entries(data).filter(([key]) => RESUME_FIELDS.has(key))),
    })),
  };
}
const UPLOAD = 'user_upload';
const DEFAULT_VIEW = {};
const mobile = () => window.matchMedia?.('(max-width: 740px)');
function observeWidth(callback) {
  const query = mobile();
  query?.addEventListener?.('change', callback);
  return () => query?.removeEventListener?.('change', callback);
}
const isCompact = () => !!mobile()?.matches;

const empty = {
  nodes: [],
  edges: [],
  fileDependencies: null,
  selectedFile: null,
  graphMeta: null,
  source: '',
  name: '',
};

function normalizeGraphMeta(meta) {
  if (!meta || typeof meta !== 'object') return null;
  const count = (key) => (Number.isFinite(meta[key]) ? meta[key] : 0);
  return {
    truncated: meta.truncated === true,
    ...(meta.incomplete ? { incomplete: true } : {}),
    total_nodes: count('total_nodes'),
    total_edges: count('total_edges'),
    kept_nodes: count('kept_nodes'),
    kept_edges: count('kept_edges'),
    budget: Number.isFinite(meta.budget) ? meta.budget : null,
  };
}

function clearCache() {
  try {
    localStorage.removeItem(CACHE);
  } catch {
    /* Storage disabled */
  }
}

function firstFile(nodes) {
  return (
    (
      nodes.find((n) => n.data?.api_boundary && n.data.file) ||
      nodes.find((n) => n.data?.entry_point && n.data.file) ||
      nodes.find((n) => n.data?.file)
    )?.data.file || null
  );
}

function restore() {
  if (startLocal() || offline) return empty;
  try {
    const stored = JSON.parse(localStorage.getItem(CACHE));
    if (!stored) return empty;
    if (
      stored.schemaVersion !== SCHEMA ||
      stored.source !== UPLOAD ||
      !Array.isArray(stored.nodes) ||
      !stored.nodes.every((n) => n?.id && n?.data) ||
      !Array.isArray(stored.edges)
    ) {
      clearCache();
      return empty;
    }
    return {
      ...stored,
      selectedFile: firstFile(stored.nodes),
      graphMeta: normalizeGraphMeta(stored.graphMeta),
    };
  } catch {
    clearCache();
    return empty;
  }
}

function prepare(result, source) {
  if (!result.nodes?.length) return empty;
  const nodes = result.nodes.map((n) => ({
    ...n,
    type: 'custom',
    data: {
      ...n.data,
      file: n.data.file || n.data.original_data?.file || null,
      lineno: n.data.lineno || n.data.original_data?.lineno,
      entry_point: !!n.data.entry_point,
    },
  }));
  const first = source === 'demo' ? nodes.find((n) => n.id === 'handle_request')?.data.file : null;
  const name =
    source === 'demo'
      ? 'Daily Planner'
      : result.name || pathOf(nodes.find((n) => n.data.file)).split('/')[0] || 'Project';
  return {
    schemaVersion: SCHEMA,
    nodes,
    edges: result.edges || [],
    name,
    source,
    selectedFile: first || firstFile(nodes),
    fileDependencies: result.file_dependencies || null,
    graphMeta: normalizeGraphMeta(
      result.warnings?.length ? { ...result.meta, incomplete: true } : result.meta,
    ),
  };
}

function layout(index, visible, file, anchor, compact) {
  const roots = new Set(index.roots.map((n) => n.id));
  const nodes = visible.nodes.map((n) => ({
    ...n,
    className: [
      n.id === anchor ? 'anchor-node' : '',
      file && n.data.file !== file ? 'external-ref' : '',
    ].join(' '),
    data: {
      ...n.data,
      isAnchor: n.id === anchor,
      entry_point: roots.has(n.id),
      isExternal: !!file && n.data.file !== file,
      routeStep: visible.route?.length ? visible.route.indexOf(n.id) + 1 : null,
      change: visible.review?.tags.get(n.id),
      impactDistance: visible.impact?.distance.get(n.id),
    },
  }));
  const edges = visible.edges.map((e) => {
    const cycle = e.data?.is_cycle_edge;
    const highlight = !!visible.route?.length;
    const dashed = e.data?.kind && e.data.kind !== 'calls';
    const jsx = e.data?.kind === 'renders';
    const color = jsx
      ? 'var(--vg-blue)'
      : highlight
        ? 'var(--primary-color)'
        : cycle
          ? 'var(--edge-cycle)'
          : dashed
            ? 'var(--edge-external)'
            : 'var(--edge-internal)';
    const style = {
      stroke: color,
      strokeWidth: highlight ? 2.35 : 1.7,
      strokeDasharray: dashed ? '5 5' : undefined,
    };
    const className = highlight ? 'route-edge' : cycle ? 'cycle-edge' : dashed ? 'external-edge' : '';
    return {
      ...e,
      className,
      style,
      animated: false,
      ...(jsx
        ? {
            ariaLabel: 'JSX · ' + e.source + ' → ' + e.target,
            label: 'JSX',
            labelStyle: { fill: 'var(--vg-blue)', fontWeight: 600, fontSize: 10 },
            labelBgStyle: { fill: 'var(--vg-paper)' },
          }
        : {}),
      markerEnd: { type: 'arrowclosed', width: 15, height: 15, color },
      data: { ...e.data, ghostBaseClassName: className, ghostBaseAnimated: false, ghostBaseStyle: style },
    };
  });
  return getLayoutedElements(nodes, edges, compact);
}

export function useGraphData(
  setNodes,
  setEdges,
  view = DEFAULT_VIEW,
  baseline,
  onLoadBaseline,
  includeRenders = false,
) {
  const [project, setProject] = useState(restore);
  const [selectedFile, setSelectedFile] = useState(project.selectedFile);
  const { nodes, edges, name, source, graphMeta } = project;
  const index = useMemo(() => indexGraph(nodes, edges, includeRenders), [nodes, edges, includeRenders]);
  const compact = useSyncExternalStore(observeWidth, isCompact);
  const review = useMemo(
    () => (view.mode === 'compare' && baseline ? reviewChanges(baseline, index, view.depth) : null),
    [index, baseline, view.mode, view.depth],
  );
  const visible = useMemo(
    () => selectView(index, selectedFile, { ...view, compact, review }),
    [index, selectedFile, view, compact, review],
  );
  const [localError, setLocalError] = useState(false);
  useEffect(() => {
    if (!startLocal() && !embeddedMap()) return;
    const controller = new AbortController();
    async function loadLocal() {
      try {
        const response = offline
          ? new Response(embeddedMap())
          : await fetch('/api/local-graph', { signal: controller.signal });
        if (!response.ok) throw new Error('No local graph');
        const raw = parseSnapshot(await response.text());
        const next = prepare(raw, 'snapshot');
        if (controller.signal.aborted || (!offline && !startLocal())) return;
        setProject(next);
        setSelectedFile(next.selectedFile);
        if (raw.baseline) onLoadBaseline?.(raw.baseline);
      } catch {
        if (!controller.signal.aborted && (offline || startLocal())) setLocalError(true);
      }
    }
    loadLocal();
    return () => controller.abort();
  }, [onLoadBaseline]);
  const [storageWarning, setStorageWarning] = useState(false);

  const handleUploadSuccess = useCallback((result, reset, source = UPLOAD) => {
    const next = prepare(result, source);
    if (startLocal()) {
      const url = new URL(location.href);
      url.searchParams.delete('project');
      history.replaceState(history.state, '', url);
    }
    setLocalError(false);
    setProject(next);
    setSelectedFile(next.selectedFile);
    setStorageWarning(false);
    if (offline) {
      reset?.();
      return;
    }
    if (!next.nodes.length) clearCache();
    else if (source === UPLOAD) {
      try {
        localStorage.setItem(CACHE, JSON.stringify(resumeData(next)));
      } catch {
        clearCache(); // Never restore a stale project after a failed write.
        setStorageWarning(true);
      }
    }
    reset?.();
  }, []);

  useEffect(() => {
    const next = layout(index, visible, view.mode === 'map' ? selectedFile : null, view.anchor, compact);
    setNodes(next.nodes);
    setEdges(next.edges);
  }, [index, visible, selectedFile, view.mode, view.anchor, setNodes, setEdges, compact]);

  return {
    cacheKey: CACHE,
    allNodes: nodes,
    allEdges: edges,
    allNodesMap: index.byId,
    files: index.files,
    nodeStats: index.stats,
    selectedFile,
    setSelectedFile,
    fileDependencies: project.fileDependencies || (index.dependencies.length ? index.dependencies : null),
    graphMeta,
    handleUploadSuccess,
    currentDegreeMap: visible.degree,
    index,
    visible,
    localError,
    projectName: name,
    source,
    storageWarning,
  };
}
