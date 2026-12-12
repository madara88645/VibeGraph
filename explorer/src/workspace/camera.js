export const fitOptions = { padding: { x: '5%', top: '10%', bottom: '13%' }, maxZoom: 1.12 };

// One camera owner for search, table selection, file changes and panel resize.
// The host already excludes the inspector. Reading the laid-out node from Flow
// here avoids centering an old file's coordinates (#460, #560, #566).
export function watchViewport(host, flow, focusId, count) {
  let timer;
  function apply(attempt = 0) {
    const camera = flow.current;
    const target = focusId && count > 9 ? camera?.getNode?.(focusId) : null;
    const point = target?.positionAbsolute || target?.position;
    const position = Number.isFinite(point?.x) && Number.isFinite(point?.y) ? point : null;
    const measured = camera?.getNodes?.();
    const pending =
      measured &&
      (measured.length !== count ||
        measured.some((n) => !(n.measured?.width || n.width) || !(n.measured?.height || n.height)));
    if ((!camera || pending || (focusId && count > 9 && !position)) && attempt < 4) {
      timer = setTimeout(() => apply(attempt + 1), 50);
      return;
    }
    // D3 cannot interpolate an empty or hidden viewport while switching
    // between projects, list mode and a mounted canvas.
    if (pending || (host.isConnected && (!host.clientWidth || !host.clientHeight))) return;
    const duration = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 0 : 260;
    if (!position) {
      camera?.fitView({ ...fitOptions, duration });
      return;
    }
    camera.setCenter(
      position.x + (target.measured?.width ?? target.width ?? 222) / 2,
      position.y + (target.measured?.height ?? target.height ?? 76) / 2,
      {
        zoom: 1,
        duration,
      },
    );
  }
  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(apply, 90);
  }
  schedule();
  const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(schedule) : null;
  observer?.observe(host);
  return () => {
    clearTimeout(timer);
    observer?.disconnect();
  };
}
