import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useGhostRunner } from './useGhostRunner';

function createNode(id, overrides = {}) {
  return {
    id,
    data: {
      label: id,
      file: `${id}.py`,
      ...overrides,
    },
  };
}

describe('useGhostRunner', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: () =>
        Promise.resolve({
          narration: 'step',
          relationship: '',
          importance: 'low',
        }),
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('explores calls only and stops when it reaches a leaf', () => {
    const nodes = [createNode('start',{entry_point:true}),createNode('leaf'),createNode('file',{type:'module'})];
    const edges = [
      {source:'start',target:'leaf',data:{kind:'calls'}},
      {source:'start',target:'file',data:{kind:'imports'}},
    ];
    const setters = [vi.fn(),vi.fn(),vi.fn()];
    const {result}=renderHook(()=>useGhostRunner(nodes,edges,...setters));
    act(()=>{ result.current.setMode('explore');result.current.setIsPlaying(true); });
    expect(result.current.availableNextNodes.map(n=>n.id)).toEqual(['leaf']);
    act(()=>result.current.onUserChooseNext('leaf'));
    expect(result.current.isPlaying).toBe(false);
    expect(result.current.totalNodes).toBe(2);
    expect(result.current.runSummary.visitedCount).toBe(2);
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it('does not keep narrating after opting out', async () => {
    const nodes=[createNode('a',{entry_point:true}),createNode('b'),createNode('c')];
    const edges=[{source:'a',target:'b'},{source:'b',target:'c'}];
    const setters=[vi.fn(),vi.fn(),vi.fn()];
    const {result,rerender}=renderHook(({enabled})=>useGhostRunner(nodes,edges,...setters,{aiReady:enabled,aiApiKey:'sample'}),{initialProps:{enabled:true}});
    await act(async()=>{result.current.setIsPlaying(true);});
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
    act(()=>{result.current.clearNarration();rerender({enabled:false});});
    await act(async()=>{vi.advanceTimersByTime(12000);});
    expect(result.current.narration).toBeNull();
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
  });

  it('stops auto mode after visiting the last file-backed node', () => {
    const nodes = [createNode('main', { entry_point: true })];
    const edges = [];
    const setNodes = vi.fn();
    const setEdges = vi.fn();

    const { result } = renderHook(() =>
      useGhostRunner(nodes, edges, setNodes, setEdges, vi.fn(), {
        aiApiKey: 'user-key',
        selectedModel: 'anthropic/claude-haiku-4.5',
        aiReady: true,
        onRequireAiKey: vi.fn(),
      })
    );

    act(() => {
      result.current.setStrategy('entryFirst');
      result.current.setIsPlaying(true);
    });

    act(() => {
      vi.advanceTimersByTime(2600);
    });

    expect(result.current.isPlaying).toBe(false);
    expect(result.current.visitedCount).toBe(1);
    expect(result.current.totalNodes).toBe(1);
  });

  it('does not count external placeholder nodes as visited progress', () => {
    const nodes = [
      createNode('main', { entry_point: true }),
      { id: 'ext', data: { label: 'external', isExternal: true, file: null } },
    ];
    const edges = [
      {
        id: 'e1',
        source: 'main',
        target: 'ext',
        className: 'external-edge',
        style: { stroke: '#999' },
      },
    ];
    const setNodes = vi.fn();
    const setEdges = vi.fn();

    const { result } = renderHook(() =>
      useGhostRunner(nodes, edges, setNodes, setEdges, vi.fn(), {
        aiApiKey: 'user-key',
        selectedModel: 'anthropic/claude-haiku-4.5',
        aiReady: true,
        onRequireAiKey: vi.fn(),
      })
    );

    act(() => {
      result.current.setStrategy('entryFirst');
      result.current.setIsPlaying(true);
    });

    act(() => {
      vi.advanceTimersByTime(2600);
    });

    expect(result.current.visitedCount).toBe(1);
    expect(result.current.totalNodes).toBe(1);
  });

  it('preserves cycle edge styling while highlighting the active traversal edge', () => {
    const nodes = [createNode('main', { entry_point: true }), createNode('helper')];
    let latestEdges = [
      {
        id: 'forward',
        source: 'main',
        target: 'helper',
        className: '',
        animated: false,
        style: { stroke: 'rgba(148, 163, 184, 0.55)', strokeWidth: 3.5 },
        data: {
          ghostBaseClassName: '',
          ghostBaseAnimated: false,
          ghostBaseStyle: {
            stroke: 'rgba(148, 163, 184, 0.55)',
            strokeWidth: 3.5,
          },
        },
      },
      {
        id: 'cycle',
        source: 'helper',
        target: 'main',
        className: 'cycle-edge',
        animated: true,
        style: { stroke: '#f97316', strokeWidth: 3, strokeDasharray: '8 4' },
        data: {
          ghostBaseClassName: 'cycle-edge',
          ghostBaseAnimated: true,
          ghostBaseStyle: { stroke: '#f97316', strokeWidth: 3, strokeDasharray: '8 4' },
        },
      },
    ];
    const setNodes = vi.fn();
    const setEdges = vi.fn((updater) => {
      latestEdges = typeof updater === 'function' ? updater(latestEdges) : updater;
    });

    const { result } = renderHook(() =>
      useGhostRunner(nodes, latestEdges, setNodes, setEdges, vi.fn(), {
        aiApiKey: 'user-key',
        selectedModel: 'anthropic/claude-haiku-4.5',
        aiReady: true,
        onRequireAiKey: vi.fn(),
      })
    );

    act(() => {
      result.current.setStrategy('entryFirst');
      result.current.setIsPlaying(true);
    });

    act(() => {
      vi.advanceTimersByTime(2600);
    });

    const cycleEdge = latestEdges.find((edge) => edge.id === 'cycle');
    expect(cycleEdge.className).toBe('cycle-edge');
    expect(cycleEdge.style.stroke).toBe('#f97316');
    expect(cycleEdge.style.strokeDasharray).toBe('8 4');
  });

  it('entryFirst dead-end fallback picks unvisited entry point before regular file node', () => {
    // nodes order: [a (entry_point), c (file only), b (entry_point)]
    // 'c' comes before 'b' in the nodes array; naive nodes.find() would pick 'c' first.
    // The fallback must consult entryPointsRef and return 'b' (entry point) instead.
    vi.spyOn(Math, 'random').mockReturnValue(0); // forces pickRandomFromPool to select index 0 → 'a'
    const nodes = [
      createNode('a', { entry_point: true }),
      createNode('c'), // file-backed, NOT an entry point
      createNode('b', { entry_point: true }),
    ];
    const edges = [];
    const setNodes = vi.fn();
    const setEdges = vi.fn();
    const setCodePanelNode = vi.fn(); // stable reference avoids spurious game-loop re-runs

    const { result } = renderHook(() =>
      useGhostRunner(nodes, edges, setNodes, setEdges, setCodePanelNode, {
        aiApiKey: 'user-key',
        selectedModel: 'anthropic/claude-haiku-4.5',
        aiReady: true,
        onRequireAiKey: vi.fn(),
      })
    );

    act(() => {
      result.current.setStrategy('entryFirst');
      result.current.setIsPlaying(true);
    });
    // Step 1 fires within the above act: 'a' is picked (Math.random=0 → index 0 of entry points)

    act(() => { vi.advanceTimersByTime(2600); });
    // Step 2: 'a' has no outgoing edges; DFS stack empty; fallback via entryPointsRef picks 'b'
    // (not 'c', which appears earlier in the nodes array)
    expect(result.current.activeNodeId).toBe('b');
  });

  it('entryFirst dead-end fallback picks any file-backed node when no entry points remain unvisited', () => {
    const nodes = [
      createNode('a', { entry_point: true }),
      createNode('b'), // file-backed, NOT an entry point
    ];
    const edges = [];
    const setNodes = vi.fn();
    const setEdges = vi.fn();
    const setCodePanelNode = vi.fn(); // stable reference avoids spurious game-loop re-runs

    const { result } = renderHook(() =>
      useGhostRunner(nodes, edges, setNodes, setEdges, setCodePanelNode, {
        aiApiKey: 'user-key',
        selectedModel: 'anthropic/claude-haiku-4.5',
        aiReady: true,
        onRequireAiKey: vi.fn(),
      })
    );

    act(() => {
      result.current.setStrategy('entryFirst');
      result.current.setIsPlaying(true);
    });
    // Step 1 fires within the above act: 'a' is picked (only entry point)

    act(() => { vi.advanceTimersByTime(2600); });
    // Step 2: 'a' has no outgoing edges; DFS stack empty; no unvisited entry points remain;
    // falls back to 'b' (first unvisited file-backed node)
    expect(result.current.activeNodeId).toBe('b');
  });

  it('tracks guided tutorial phases and step summaries along a linear graph', () => {
    const nodes = [
      createNode('n1', { entry_point: true, file: 'f1.py' }),
      createNode('n2', { file: 'f2.py' }),
      createNode('n3', { file: 'f3.py' }),
      createNode('n4', { file: 'f4.py' }),
    ];
    const edges = [
      { id: 'e1', source: 'n1', target: 'n2' },
      { id: 'e2', source: 'n2', target: 'n3' },
      { id: 'e3', source: 'n3', target: 'n4' },
    ];
    const setNodes = vi.fn();
    const setEdges = vi.fn();
    const setCodePanelNode = vi.fn();

    const { result } = renderHook(() =>
      useGhostRunner(nodes, edges, setNodes, setEdges, setCodePanelNode, {
        aiApiKey: 'user-key',
        selectedModel: 'anthropic/claude-haiku-4.5',
        aiReady: true,
        onRequireAiKey: vi.fn(),
      })
    );

    expect(result.current.ghostTutorial.phaseIndex).toBe(0);
    expect(result.current.ghostTutorial.runState).toBe('idle');

    act(() => {
      result.current.setStrategy('entryFirst');
      result.current.setIsPlaying(true);
    });

    expect(result.current.ghostTutorial.phaseIndex).toBeGreaterThanOrEqual(1);

    let guard = 0;
    while (result.current.stepCount < 4 && guard < 12) {
      act(() => {
        vi.advanceTimersByTime(2600);
      });
      guard += 1;
    }

    expect(result.current.stepCount).toBeGreaterThanOrEqual(4);
    expect(result.current.ghostTutorial.phaseIndex).toBe(3);
    expect(result.current.stepSummaries.length).toBeGreaterThan(0);

    act(() => {
      result.current.setIsPlaying(false);
    });

    expect(result.current.ghostTutorial.isComplete).toBe(true);
    expect(result.current.runSummary?.guidedTourComplete).toBe(true);
    expect(result.current.runSummary?.recentSteps?.length).toBeGreaterThan(0);
  });

  it('skips narration calls when AI is not ready', () => {
    const nodes = [createNode('main', { entry_point: true })];
    const edges = [];
    const setNodes = vi.fn();
    const setEdges = vi.fn();
    const onRequireAiKey = vi.fn();

    renderHook(() =>
      useGhostRunner(nodes, edges, setNodes, setEdges, vi.fn(), {
        aiApiKey: '',
        selectedModel: 'anthropic/claude-haiku-4.5',
        aiReady: false,
        onRequireAiKey,
      })
    );

    expect(globalThis.fetch).not.toHaveBeenCalled();
    expect(onRequireAiKey).not.toHaveBeenCalled();
  });

  it.each(['smart', 'random'])(
    'stops the %s strategy once every navigable node has been visited (#556)',
    (strategy) => {
      const nodes = [
        createNode('main', { entry_point: true }),
        createNode('helper'),
      ];
      const edges = [{ id: 'e1', source: 'main', target: 'helper' }];
      const setNodes = vi.fn();
      const setEdges = vi.fn();
      const setCodePanelNode = vi.fn();
      // Hoisted so its identity is stable across renders: an inline object would
      // give the hook's callbacks a new identity every render, re-running the
      // main loop effect and ticking outside timer control.
      const aiContext = {
        aiApiKey: 'user-key',
        selectedModel: 'anthropic/claude-haiku-4.5',
        aiReady: false,
        onRequireAiKey: vi.fn(),
      };

      const { result } = renderHook(() =>
        useGhostRunner(nodes, edges, setNodes, setEdges, setCodePanelNode, aiContext)
      );

      act(() => {
        result.current.setStrategy(strategy);
        result.current.setIsPlaying(true);
      });

      // Long enough to visit both nodes several times over.
      act(() => {
        vi.advanceTimersByTime(2600 * 6);
      });

      expect(result.current.visitedCount).toBe(2);
      expect(result.current.totalNodes).toBe(2);
      expect(result.current.isPlaying).toBe(false);

      // Neither strategy returns null when everything is visited, so before the
      // exhaustion check the runner kept stepping at 100% coverage forever.
      const settledStepCount = result.current.stepCount;
      act(() => {
        vi.advanceTimersByTime(2600 * 4);
      });
      expect(result.current.stepCount).toBe(settledStepCount);
    }
  );
});
