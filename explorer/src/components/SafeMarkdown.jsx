import { lazy, Suspense } from 'react';

const Markdown = lazy(() => import('./MarkdownRenderer'));

export default function SafeMarkdown({ children }) {
  return (
    <Suspense fallback={<span style={{ whiteSpace: 'pre-wrap' }}>{children}</span>}>
      <Markdown>{children}</Markdown>
    </Suspense>
  );
}
