import { describe, it, expect } from 'vitest';
import graph from '../../public/demo_graph_data.json';
import baseline from '../../public/demo_baseline.vibegraph.json';
import { indexGraph, isTestSymbol, selectView } from './graph';
import { makeSnapshot, parseSnapshot, reviewChanges } from './snapshot';
import { reviewChecklist, reviewDocument } from './brief';

describe('change review', () => {
  const index = indexGraph(graph.nodes, graph.edges);
  const review = reviewChanges(baseline, index);
  it('identifies a single real change, downstream test candidates and three levels of callers', () => {
    expect(review.changes.map((c) => [c.node.id, c.code, c.calls])).toEqual([['create_step', true, false]]);
    expect(review.callers.map((c) => c.node.id)).toEqual([
      'LearningPlanner.build_plan',
      'test_focus_duration',
      'build_daily_plan',
      'handle_request',
    ]);
    expect(review.tests.map((n) => n.id)).toEqual(['test_focus_duration']);
    expect(reviewChanges(baseline, index, 1).callers).toHaveLength(2);
    const map = selectView(index, 'invisible.py', { mode: 'compare', review });
    expect(map.nodes).toHaveLength(5);
    expect(map.edges).toHaveLength(4);
  });
  it('exports a useful checklist in both languages without project handles', () => {
    const en = reviewChecklist(review, { name: 'earlier', depth: 3 });
    const tr = reviewChecklist(review, { name: 'önceki', depth: 3, language: 'tr' });
    expect(en).toContain('Test candidates');
    expect(en).toContain('1 change · 4 callers · 1 test candidate\n');
    expect(tr).toContain('Test adayları');
    expect(tr).toMatch(/test_focus_duration.*L5, 7 → `create_step`/);
    expect(tr).toMatch(/build_daily_plan.*→ `LearningPlanner.build_plan`/);
    expect(tr).toContain('test_focus_duration');
    expect(tr).not.toContain('app/demo_project');
    expect(en).not.toContain('return');
  });
  it('exports stable comparison evidence without any private node data', () => {
    const data = reviewDocument(review, { name: 'v1', depth: 3, truncated: true });
    expect(data.format).toBe('vibegraph-review/1');
    expect(data.warnings).toEqual(['partial_graph']);
    expect(data.counts).toEqual({ changes: 1, callers: 4, testCandidates: 1 });
    expect(data.testCandidates[0].symbol).toBe('test_focus_duration');
    const caller = data.callers.find((item) => item.symbol === 'test_focus_duration');
    expect(caller.evidence).toMatchObject({
      target: { symbol: 'create_step' },
      kind: 'calls',
      lines: [5, 7],
      version: 'current',
    });
    expect(JSON.stringify(data)).not.toMatch(/fingerprint|docstring|app\/demo_project/);
  });
  it('validates both parts of a git pair and does not allow nested comparisons', () => {
    const current = makeSnapshot(index, 'demo');
    const pair = { ...current, baseline };
    const parsed = parseSnapshot(JSON.stringify(pair));
    expect(parsed.baseline.name).toContain('v1');
    expect(parsed.baseline.nodes[0].data.snapshot).toBe(true);
    expect(() => parseSnapshot(JSON.stringify({ ...current, baseline: pair }))).toThrow('Invalid');
    expect(() => parseSnapshot(JSON.stringify({ ...current, baseline: { nodes: [] } }))).toThrow('Invalid');
  });
  it('recognizes JS, TS and Python test conventions', () => {
    for (const path of [
      'plan.test.ts',
      'web.spec.jsx',
      '__tests__/cart.js',
      'test_run.py',
      'src/plan_test.py',
    ]) {
      expect(isTestSymbol({ data: { path } })).toBe(true);
    }
    expect(isTestSymbol({ data: { path: 'src/latest.js', label: 'latest' } })).toBe(false);
  });
  it('separates namesakes and keeps callers after a deletion', () => {
    const n = (id, path, label = id) => ({
      id,
      data: { label, type: 'function', path, fingerprint: 'a'.repeat(32) },
    });
    const old = {
      nodes: [n('old', 'old.py'), n('api', 'app.py'), n('test_it', 'test_app.py')],
      edges: [
        { source: 'api', target: 'old' },
        { source: 'test_it', target: 'api' },
      ],
    };
    const next = indexGraph(
      [n('api', 'app.py'), n('test_it', 'test_app.py'), n('new', 'other.py', 'old')],
      [{ source: 'test_it', target: 'api' }],
    );
    const { changes, callers } = reviewChanges(old, next);
    expect(changes.map((c) => c.kind)).toEqual(['changed', 'added', 'removed']);
    expect(callers.map((c) => c.node.id)).toEqual(['test_it']);
    expect(changes[0].removedLinks[0].node.id).toBe('old');
    const pair = reviewChanges(old, next);
    const document = reviewDocument(pair, { name: 'before', depth: 3 });
    expect(document.changes[0].linksRemoved[0].target.path).toBe('old.py');
    expect(document.changes[0].linksAdded).toEqual([]);
    const markdown = reviewChecklist(pair, { name: 'before', depth: 3 });
    expect(markdown).toContain('− `old` · `old.py`');
  });
  it('reports a relink to a namesake, even if the caller itself did not change', () => {
    const n = (id, path, label = id) => ({
      id,
      data: { label, type: 'function', path, fingerprint: 'a'.repeat(32) },
    });
    const nodes = [
      n('main', 'app.py'),
      n('money', 'pricing.py', 'total'),
      n('weight', 'shipping.py', 'total'),
    ];
    const old = { nodes, edges: [{ source: 'main', target: 'money', data: { call_sites: [4] } }] };
    const next = indexGraph(nodes, [{ source: 'main', target: 'weight', data: { call_sites: [6] } }]);
    const review = reviewChanges(old, next);
    expect(review.changes[0]).toMatchObject({ code: false, calls: true });
    const report = reviewChecklist(review, { name: 'before', depth: 3 });
    expect(report).toContain('− `total` · `pricing.py` · L4');
    expect(report).toContain('+ `total` · `shipping.py` · L6');
    expect(reviewChanges(old, indexGraph([n('unknown', 'other.py')], [])).unrelated).toBe(true);
    const same = reviewChanges(old, indexGraph(nodes, old.edges));
    expect(reviewChecklist(same, { name: 'before', depth: 3 })).toContain('No changes');
  });
  it('matches anonymous JS cases by identity after reordering', () => {
    const subject = (key, number) => ({
      id: 'test:' + key.repeat(20),
      data: { type: 'function', label: 'test #' + number, path: 'sum.test.ts', fingerprint: 'a'.repeat(32) },
    });
    const old = { nodes: [subject('a', 1), subject('b', 2)], edges: [] };
    const next = indexGraph([subject('b', 1), subject('a', 2)], []);
    expect(reviewChanges(old, next).changes).toEqual([]);
  });
});
