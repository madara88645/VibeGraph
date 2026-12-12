import { describe, it, expect } from 'vitest';
import { CANVAS_LIMIT, indexGraph, findRoute, impactOf, selectView, pathOf } from './graph';
import { compareGraph, makeSnapshot, parseSnapshot } from './snapshot';
import { buildBrief } from './brief';
import { getLayoutedElements } from '../utils/layout';

const node = (id, type = 'function', file = 'repo/main.py') => ({
  id,
  data: { label: id, type, file, lineno: 1 },
});
const edge = (source, target, kind = 'calls') => ({ source, target, data: { kind } });
function example() {
  return indexGraph(
    [node('a'), node('b'), node('c'), node('d'), node('z'), node('file', 'module')],
    [
      edge('a', 'c'),
      edge('a', 'b'),
      edge('b', 'd'),
      edge('c', 'd'),
      edge('d', 'a'),
      edge('file', 'd', 'contains'),
      edge('file', 'z', 'imports'),
    ],
  );
}

describe('call analysis', () => {
  it('returns a deterministic shortest directed route', () => {
    const index = example();
    expect(findRoute(index, 'a', 'd')).toEqual(['a', 'b', 'd']);
    expect(findRoute(index, 'd', 'a')).toEqual(['d', 'a']);
    expect(findRoute(index, 'a', 'a')).toEqual(['a']);
    expect(findRoute(index, 'z', 'a')).toEqual([]);
    expect(findRoute(index, 'file', 'd')).toEqual([]);
    expect(findRoute(index, 'missing', 'missing')).toEqual([]);
  });
  it('tracks caller distance, deduplicates diamonds and terminates on cycles', () => {
    const result = impactOf(example(), 'd', 5);
    expect(result.callers.map((c) => [c.node.id, c.level])).toEqual([
      ['b', 1],
      ['c', 1],
      ['a', 2],
    ]);
    expect(result.direct).toBe(2);
    expect(result.files.size).toBe(1);
    expect(impactOf(example(), 'd', 1).callers).toHaveLength(2);
  });
  it('a trace only renders consecutive route edges', () => {
    const result = selectView(example(), null, { mode: 'trace', anchor: 'a', destination: 'd' });
    expect(result.nodes.map((n) => n.id)).toEqual(['a', 'b', 'd']);
    expect(result.edges.map((e) => e.target)).toEqual(['b', 'd']);
  });
  it('hides structural edges until explicitly included', () => {
    expect(selectView(example(), null).nodes).toHaveLength(5);
    expect(selectView(example(), null, { references: true }).nodes).toHaveLength(6);
  });
  it('bounds layout work while querying the full index', () => {
    const nodes = Array.from({ length: 1500 }, (_, i) => node('f' + i));
    const index = indexGraph(
      nodes,
      nodes.slice(1).map((n, i) => edge('f' + i, n.id)),
    );
    const view = selectView(index, null, { page: 900 });
    expect(view.nodes.length).toBeLessThanOrEqual(CANVAS_LIMIT);
    expect(view.nodes.at(-1).id).toBe('f1499');
    expect(findRoute(index, 'f0', 'f1499')).toHaveLength(1500);
  });
  it('layouts symbols that collide with inherited object keys', () => {
    const nodes = ['__proto__', 'constructor', 'toString'].map((id) => node(id));
    const result = getLayoutedElements(nodes, [edge('constructor', '__proto__')]);
    expect(result.nodes.every((n) => Number.isFinite(n.position.x))).toBe(true);
    expect(nodes[0].position).toBeUndefined();
  });
});
describe('portable snapshots', () => {
  it('excludes upload handles, source, API keys and UI state in both directions', () => {
    const idx = example();
    Object.assign(idx.nodes[0].data, {
      file: '/tmp/vibegraph_upload_ABC/src/main.py',
      docstring: 'private',
      key: 'secret',
    });
    const data = makeSnapshot(idx, 'Example');
    expect(JSON.stringify(data)).not.toMatch(/upload_ABC|private|secret/);
    expect(pathOf(idx.nodes[0])).toBe('src/main.py');
    data.nodes[0].data.file = '/tmp/ignored';
    data.nodes[0].data.snippet = 'private';
    const safe = parseSnapshot(JSON.stringify(data));
    expect(safe.nodes[0].data.file).toBe('src/main.py');
    expect(safe.nodes[0].data.snapshot).toBe(true);
    expect(JSON.stringify(safe)).not.toMatch(/private|ignored/);
  });
  it.each(['duplicate', 'missing target', 'bad path', 'wrong format', 'unknown type'])(
    'rejects %s',
    (problem) => {
      const data = makeSnapshot(example(), 'Example');
      if (problem === 'duplicate') data.nodes.push(data.nodes[0]);
      if (problem === 'missing target') data.edges[0].target = 'ghost';
      if (problem === 'bad path') data.nodes[0].data.path = '../secret.py';
      if (problem === 'wrong format') data.format = 'unknown';
      if (problem === 'unknown type') data.nodes[0].data.type = 'html';
      expect(() => parseSnapshot(JSON.stringify(data))).toThrow(/Invalid/);
    },
  );
  it('distinguishes body changes, call changes, additions and removals', () => {
    const before = example();
    before.nodes[0].data.fingerprint = 'a'.repeat(32);
    const snapshot = makeSnapshot(before, 'Demo');
    before.nodes[0].data.fingerprint = 'b'.repeat(32);
    const after = indexGraph(
      [...before.nodes.filter((n) => n.id !== 'z'), node('other')],
      [...before.calls, edge('b', 'other')],
    );
    const changes = compareGraph(snapshot, after);
    expect(changes.map((c) => [c.node.id, c.kind])).toEqual([
      ['a', 'changed'],
      ['b', 'changed'],
      ['other', 'added'],
      ['z', 'removed'],
    ]);
    expect(changes[0]).toMatchObject({ code: true, calls: false });
    expect(changes[1]).toMatchObject({ code: false, calls: true });
  });
});
describe('agent handoff', () => {
  it('limits the scope to nearby symbols and omits non-code edges', () => {
    const brief = buildBrief(example(), 'd', { truncated: true, task: 'debug' });
    expect(brief.text).toContain('partial export');
    expect(brief.text).toContain('b → d');
    expect(brief.text).not.toContain('file → d');
    expect(brief.text).not.toContain('z ·');
    expect(brief.count).toBe(4);
  });
  it('honors the estimate cap and reports omissions', () => {
    const nodes = Array.from({ length: 180 }, (_, i) => node('handler' + i));
    const index = indexGraph(
      nodes,
      nodes.slice(1).map((n) => edge(n.id, nodes[0].id)),
    );
    const brief = buildBrief(index, nodes[0].id, { budget: 500 });
    expect(brief.estimate).toBeLessThanOrEqual(500);
    expect(brief.omitted).toBeGreaterThan(0);
    expect(brief.text).toContain('The size limit excluded');
  });
});

it('keeps a Turkish handoff readable, and chat context free of a fixed task', () => {
  const index = example();
  const handoff = buildBrief(index, 'd', { language: 'tr', task: 'debug' });
  expect(handoff.text).toContain('İnceleme sırası');
  expect(handoff.text).toContain('hatayı tekrar üretmek');
  const chat = buildBrief(index, 'd', { task: 'chat' });
  expect(chat.text).toContain('b → d');
  expect(chat.text).not.toMatch(/Explain the flow|Plan the smallest|Trace the reported/);
});

describe('JSX references', () => {
  it('keeps render evidence separate and follows it only when enabled', () => {
    const nodes = [node('Page'), node('Button'), node('paint')];
    const edges = [
      { source: 'Page', target: 'Button', data: { kind: 'renders', render_sites: [18] } },
      edge('Button', 'paint'),
    ];
    const base = indexGraph(nodes, edges);
    expect(findRoute(base, 'Page', 'paint')).toEqual([]);
    expect(base.renderedBy.get('Button')).toEqual(['Page']);
    expect(base.calls).toEqual([edges[1]]);
    const saved = parseSnapshot(JSON.stringify(makeSnapshot(base, 'UI')));
    const expanded = indexGraph(saved.nodes, saved.edges, true);
    expect(findRoute(expanded, 'Page', 'paint')).toEqual(['Page', 'Button', 'paint']);
    expect(impactOf(expanded, 'paint', 2).callers.map((row) => row.node.id)).toEqual(['Button', 'Page']);
    expect(buildBrief(expanded, 'paint').text).toContain('Page L18 → JSX → Button');
    expect(compareGraph(saved, expanded)).toEqual([]);
  });
});
