import Highlighter from 'react-syntax-highlighter/dist/esm/prism-light';
import python from 'react-syntax-highlighter/dist/esm/languages/prism/python';
import javascript from 'react-syntax-highlighter/dist/esm/languages/prism/javascript';
import typescript from 'react-syntax-highlighter/dist/esm/languages/prism/typescript';
import jsx from 'react-syntax-highlighter/dist/esm/languages/prism/jsx';
import tsx from 'react-syntax-highlighter/dist/esm/languages/prism/tsx';
import oneDark from 'react-syntax-highlighter/dist/esm/styles/prism/one-dark';

const grammars = { python, javascript, typescript, jsx, tsx };
for (const [key, grammar] of Object.entries(grammars)) {
  Highlighter.registerLanguage(key, grammar);
}

export default function CodeSyntax({ language, ...props }) {
  return (
    <Highlighter
      {...props}
      language={Object.hasOwn(grammars, language) ? language : 'text'}
      style={oneDark}
    />
  );
}
