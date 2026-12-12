// Only the single-file build reads embedded assets. A normal deployment must
// never expose local report data or select a project from arbitrary page markup.
export const offline = import.meta.env.MODE === 'offline';

let assets;
export function bundled() {
  if (!offline) return null;
  assets ??= JSON.parse(document.getElementById('vg-assets').textContent);
  return assets;
}

export function embeddedMap() {
  return offline ? document.getElementById('vg-project')?.textContent || '' : '';
}

export function bundledSource(request) {
  const data = JSON.parse(request);
  const file = bundled().sources[data.file_path];
  if (typeof file !== 'string') throw new Error('Example source unavailable');
  const snippet = file
    .split('\n')
    .slice(Math.max(0, (data.start_line || 1) - 1), data.end_line ?? undefined)
    .join('\n');
  return { ...data, snippet, full_source: file };
}
