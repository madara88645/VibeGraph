import { render, screen } from '@testing-library/react';
import { it, expect } from 'vitest';
import MarkdownRenderer from './MarkdownRenderer';

it('renders code and safe links without loading media or executing raw HTML', () => {
  const raw =
    '![tracking](https://example.org/collect) <img src=x> [code](https://example.org/repo) [extra](javascript:alert(1)) `my_function`';
  const { container } = render(<MarkdownRenderer>{raw}</MarkdownRenderer>);
  expect(container.querySelector('img')).toBeNull();
  expect(screen.getAllByRole('link')).toHaveLength(1);
  const link = screen.getByRole('link');
  expect(link).toHaveAttribute('rel', expect.stringContaining('noreferrer'));
  expect(link).toHaveAttribute('href', 'https://example.org/repo');
  expect(screen.getByText('my_function').tagName).toBe('CODE');
});
