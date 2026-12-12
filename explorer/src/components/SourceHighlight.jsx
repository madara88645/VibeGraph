import { lazy, Suspense } from 'react';

const CodeSyntax = lazy(() => import('./CodeSyntax'));

export default function SourceHighlight({ children, ...props }) {
  return (
    <Suspense
      fallback={
        <pre tabIndex={0} className="plain-source">
          {children}
        </pre>
      }
    >
      <CodeSyntax tabIndex={0} {...props}>
        {children}
      </CodeSyntax>
    </Suspense>
  );
}
