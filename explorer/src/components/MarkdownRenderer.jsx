import ReactMarkdown from 'react-markdown';
import sanitize from 'rehype-sanitize';

const plugins = [sanitize];
const components = {
  // An answer is untrusted, even when it was produced by the configured model.
  // Never let a Markdown image automatically request an external resource.
  img: ({ alt }) => (alt ? <span>{alt}</span> : null),
  a: ({ href, children }) =>
    /^https?:\/\//i.test(href || '') ? (
      <a href={href} target="_blank" rel="noopener noreferrer nofollow">
        {children}
      </a>
    ) : (
      <span>{children}</span>
    ),
};

export default function MarkdownRenderer({ children }) {
  return (
    <ReactMarkdown skipHtml rehypePlugins={plugins} components={components}>
      {children}
    </ReactMarkdown>
  );
}
