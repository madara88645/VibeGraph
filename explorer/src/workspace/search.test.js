import { describe, expect, it } from 'vitest';
import { indexGraph } from './graph';
import { searchNodes, sortNodes } from './search';

function definition(id, label, path, lineno = 1, end_lineno = 60, type = 'function') {
  return {
    id,
    data: { label, path, lineno, end_lineno, type, file: '/tmp/vibegraph_upload_private/' + path },
  };
}

describe('symbol search', () => {
  it('does not bury exact matches after even hundreds of path hits', () => {
    const exact = definition('a', 'api', 'src/start.py');
    const partial = Array.from({ length: 300 }, (_, i) => definition(i, 'other', 'jobs/api.py'));
    expect(searchNodes([...partial, exact], 'API', 8)).toEqual([exact, ...partial.slice(0, 7)]);
  });
  it('finds a method by file and short name, including Windows-style searches', () => {
    const first = definition('a', 'Account.update', 'src/account.py');
    const second = definition('b', 'Address.update', 'src/address.py');
    expect(searchNodes([first, second], 'src\\address UPDATE')).toEqual([second]);
    expect(searchNodes([first, second], 'private')).toHaveLength(0);
  });
  it('prefers the innermost enclosing definition in a stack trace', () => {
    const klass = definition('k', 'User', 'src/jobs.ts', 7, 102, 'class');
    const method = definition('m', 'User.run', 'src/jobs.ts', 12, 23);
    expect(searchNodes([klass, method], 'jobs.ts:23:8')).toEqual([method, klass]);
    expect(searchNodes([klass, method], 'jobs.ts:24')).toEqual([klass]);
    expect(searchNodes([klass, method], 'jobs.ts:401')).toEqual([]);
  });
  it('sorts by project fan-in, fan-out or location without modifying the input', () => {
    const ns = [
      definition('a', 'caller', 'a.py', 44),
      definition('b', 'target', 'a.py', 1),
      definition('c', 'entry', 'z.py'),
    ];
    const graph = indexGraph(ns, [
      { source: 'a', target: 'b' },
      { source: 'c', target: 'b' },
      { source: 'c', target: 'a' },
    ]);
    expect(sortNodes(graph, ns, 'file', true)).toEqual([ns[1], ns[0], ns[2]]);
    expect(sortNodes(graph, ns, 'callers', false)[0]).toBe(ns[1]);
    expect(sortNodes(graph, ns, 'callees', false)[0]).toBe(ns[2]);
    expect(ns[0].id).toBe('a');
  });
});
