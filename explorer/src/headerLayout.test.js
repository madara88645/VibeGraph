import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const cssPath = resolve(dirname(fileURLToPath(import.meta.url)), 'styles/shell.css');
const cssSource = readFileSync(cssPath, 'utf8');

function extractRule(block, selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = block.match(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`));
  if (!match) {
    throw new Error(`Missing ${selector} rule`);
  }
  return match[1];
}

describe('project header (#438)', () => {
  const mobile = cssSource.slice(cssSource.search(/@media\s*\(max-width:\s*740px\)/));
  it('keeps the desktop header on one row', () => {
    expect(extractRule(cssSource, '.app-shell .vibe-header')).toMatch(/flex-wrap:\s*nowrap/);
  });
  it('lets search shrink on smaller screens', () => {
    expect(extractRule(cssSource, '.app-shell .vibe-header .search-bar')).toMatch(/flex:\s*1 1/);
  });
  it('puts mobile search on its own row', () => {
    expect(extractRule(mobile, '.with-project .vibe-header')).toMatch(/flex-wrap:\s*wrap/);
    expect(extractRule(mobile, '.with-project .vibe-header .search-bar')).toMatch(/flex-basis:\s*100%/);
  });
  it('keeps the mobile upload action usable when its label is hidden', () => {
    expect(extractRule(mobile, '.with-project .top-actions .upload-btn')).toMatch(/width:\s*34px/);
  });
  it('removes optional titles before reducing brand controls', () => {
    expect(cssSource).toMatch(
      /@media\s*\(max-width:\s*960px\)[\s\S]*?\.with-project \.project-title[^{]*\{\s*display:\s*none/,
    );
  });
});
