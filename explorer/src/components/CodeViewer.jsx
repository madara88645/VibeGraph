import React, { useState, useEffect, memo } from 'react';
import ReactDOM from 'react-dom';
import SyntaxHighlighter from './SourceHighlight';
import { useLocale } from '../i18n/locale';

import { IconClose, IconMaximize } from './icons';

const CodeViewer = ({ code, language = 'python' }) => {
  const { t } = useLocale();
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    const handleKey = (e) => {
      if (e.key === 'Escape' && isFullscreen) setIsFullscreen(false);
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isFullscreen]);

  if (!code) return null;

  const codeBlock = (
    <SyntaxHighlighter
      language={language}
      customStyle={{ margin: 0, padding: '15px', fontSize: isFullscreen ? '0.9rem' : '0.85rem' }}
      showLineNumbers={true}
    >
      {code}
    </SyntaxHighlighter>
  );

  return (
    <>
      {/* Inline compact preview */}
      <div className="code-viewer">
        <div className="code-viewer-header">
          <span>{t('Source Code Preview', 'Kaynak kod önizlemesi')}</span>
          <button
            className="code-viewer-expand"
            onClick={() => setIsFullscreen(true)}
            title={t('Expand code', 'Kodu genişlet')}
            aria-label={t('Expand code', 'Kodu genişlet')}
          >
            <IconMaximize size={14} />
          </button>
        </div>
        {codeBlock}
      </div>

      {/* Fullscreen overlay via portal */}
      {isFullscreen &&
        ReactDOM.createPortal(
          <div className="code-viewer-overlay" onClick={() => setIsFullscreen(false)}>
            <div
              className="code-viewer-fullscreen"
              onClick={(e) => e.stopPropagation()}
              role="dialog"
              aria-modal="true"
              aria-label={t('Source Code Preview', 'Kaynak kod önizlemesi')}
            >
              <div className="code-viewer-header">
                <span>{t('Source Code Preview', 'Kaynak kod önizlemesi')}</span>
                <button
                  className="code-viewer-expand"
                  onClick={() => setIsFullscreen(false)}
                  title={t('Exit fullscreen (Press Esc)', 'Tam ekrandan çık (Esc)')}
                  aria-label={t('Exit fullscreen (Press Esc)', 'Tam ekrandan çık (Esc)')}
                >
                  <IconClose size={14} />
                </button>
              </div>
              {codeBlock}
            </div>
          </div>,
          document.body,
        )}
    </>
  );
};

// PERFORMANCE OPTIMIZATION (Bolt):
// Wrap CodeViewer in React.memo() to prevent parsing/rendering
// syntax highlighting on every tick during rapid simulation state changes.
export default memo(CodeViewer);
