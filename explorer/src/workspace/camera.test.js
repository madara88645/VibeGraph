import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { watchViewport } from './camera';

describe('workbench camera', () => {
  let flow, resize, disconnect;
  const host = document.createElement('div');
  const node = { position: { x: 20, y: 100 }, positionAbsolute: { x: 250, y: 50 }, width: 200, height: 40 };
  beforeEach(() => {
    vi.useFakeTimers();
    flow = { current: { setCenter: vi.fn(), fitView: vi.fn(), getNode: vi.fn(() => node) } };
    disconnect = vi.fn();
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback) {
          resize = callback;
        }
        observe = vi.fn();
        disconnect = disconnect;
      },
    );
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  it('centers on the measured layout, inside the unobstructed map (#460, #560)', () => {
    const stop = watchViewport(host, flow, 'main', 10);
    flow.current.getNode.mockReturnValueOnce(undefined);
    vi.runAllTimers();
    expect(flow.current.getNode).toHaveBeenCalledWith('main');
    expect(flow.current.setCenter).toHaveBeenCalledWith(350, 70, expect.objectContaining({ zoom: 1 }));
    expect(flow.current.fitView).not.toHaveBeenCalled();
    stop();
  });
  it('preserves focus through a panel resize without repeated camera overrides (#566)', () => {
    const stop = watchViewport(host, flow, 'main', 18);
    vi.runAllTimers();
    resize();
    resize();
    resize();
    vi.runAllTimers();
    expect(flow.current.setCenter).toHaveBeenCalledTimes(2);
    resize();
    stop();
    vi.runAllTimers();
    expect(flow.current.setCenter).toHaveBeenCalledTimes(2);
    expect(disconnect).toHaveBeenCalledOnce();
  });
  it('falls back to the graph after a bounded wait for a missing node', () => {
    flow.current.getNode.mockReturnValue(undefined);
    const stop = watchViewport(host, flow, 'missing', 10);
    vi.advanceTimersByTime(1000);
    expect(flow.current.getNode.mock.calls.length).toBeLessThanOrEqual(5);
    expect(flow.current.fitView).toHaveBeenCalledOnce();
    stop();
  });
  it('fits small graphs and honors reduced motion', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    const stop = watchViewport(host, flow, 'main', 6);
    vi.runAllTimers();
    expect(flow.current.fitView).toHaveBeenCalledWith(expect.objectContaining({ duration: 0 }));
    expect(flow.current.setCenter).not.toHaveBeenCalled();
    stop();
  });
  it('skips an empty viewport after a graph is removed', () => {
    flow.current.getNodes = () => [];
    const stop = watchViewport(host, flow, 'active', 16);
    vi.runAllTimers();
    expect(flow.current.fitView).not.toHaveBeenCalled();
    expect(flow.current.setCenter).not.toHaveBeenCalled();
    stop();
  });
  it('cancels pending focus when another result replaces it', () => {
    const cancel = watchViewport(host, flow, 'old', 22);
    cancel();
    const stop = watchViewport(host, flow, 'new', 24);
    vi.runAllTimers();
    expect(flow.current.getNode).toHaveBeenCalledTimes(1);
    expect(flow.current.getNode).toHaveBeenCalledWith('new');
    stop();
  });
});
