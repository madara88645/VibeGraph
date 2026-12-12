import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const cssPath = resolve(dirname(fileURLToPath(import.meta.url)), 'index.css');

const theme = readFileSync(resolve(dirname(cssPath), 'styles/shell.css'), 'utf8');

function colors(light) {
  const block = theme.split(light ? /:root\[data-theme=['"]light['"]\]/ : ':root')[1].split('}')[0];
  return Object.fromEntries(
    [...block.matchAll(/--vg-([\w-]+):\s*(#[a-f\d]{3,6});/gi)].map(([, name, hex]) => [name, hex]),
  );
}

function hexToRgb(hex) {
  const normalized = hex.replace('#', '');
  const size = normalized.length === 3 ? 1 : 2;
  const values = normalized.match(new RegExp(`.{${size}}`, 'g'));

  if (!values) {
    throw new Error(`Invalid hex color: ${hex}`);
  }

  return values.map((part) => {
    const expanded = size === 1 ? `${part}${part}` : part;
    return Number.parseInt(expanded, 16) / 255;
  });
}

function linearizeChannel(channel) {
  return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
}

function relativeLuminance(hex) {
  const [r, g, b] = hexToRgb(hex).map(linearizeChannel);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

describe.each(['light', 'dark'])('%s theme', (mode) => {
  const vars = colors(mode === 'light');
  it.each([
    ['ink', 'page'],
    ['copy', 'paper'],
    ['muted', 'subtle'],
    ['accent', 'paper'],
    ['action-text', 'action'],
  ])('%s is AA legible on %s', (ink, background) => {
    const first = relativeLuminance(vars[ink]);
    const second = relativeLuminance(vars[background]);
    expect((Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05)).toBeGreaterThanOrEqual(4.5);
  });
});
