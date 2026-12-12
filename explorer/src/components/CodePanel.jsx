import { offline, bundledSource } from '../workspace/offline';
import React, { useEffect, useRef, useState, useMemo } from 'react';
import SyntaxHighlighter from './SourceHighlight';
import { useLocale } from '../i18n/locale';
import { useToast } from '../hooks/useToast';
import { fetchWithTimeout, getFriendlyAiErrorMessage } from '../utils/aiClient';
import { buildNodeCodeContext } from '../utils/nodeMetadata';
import { getShortName } from '../utils/stringUtils';
import { IconClose, IconCode, IconGhost, IconMaximize, IconMinimize, IconPackage, IconSearch } from './icons';

const CODE_FETCH_TIMEOUT_MS = 15000;

async function readSnippetError(response) {
  if (response.status === 429) {
    return 'Too many code requests. Slow down and try again.';
  }

  let detail = `Code request failed (${response.status})`;
  try {
    const payload = await response.json();
    detail = payload.detail || payload.message || payload.error || detail;
  } catch {
    // Keep HTTP fallback when the backend response is not JSON.
  }
  return detail;
}

/**
 * CodePanel — Bottom panel that shows code for the active node.
 *
 * Two modes:
 *   1. Ghost Runner active → auto-follows current node's code
 *   2. Manual → shows clicked node's code
 *
 * Shows the full file with the relevant function highlighted.
 */
const CodePanel = ({ activeNode, isGhostRunning, isOpen, onToggle }) => {
  const addToast = useToast();
  const { t } = useLocale();
  const [result, setResult] = useState(null);
  const context = buildNodeCodeContext(activeNode);
  const filePath = context.file_path;
  const requestBody = JSON.stringify({ ...context, node_id: activeNode?.id });
  const stored = result?.requestBody === requestBody ? result : null;
  const error = stored?.error;
  const loading = !!(activeNode && filePath && isOpen && !stored);
  const codeData = !activeNode
    ? null
    : filePath
      ? stored?.data
      : {
          snippet:
            '// External: ' + (activeNode.data?.label || activeNode.id) + '\n// No source code available',
          file_path: null,
          start_line: null,
          end_line: null,
          full_source: null,
        };
  const [isFullscreen, setIsFullscreen] = useState(false);
  const highlightRef = useRef(null);
  // Request identity includes file and range. A response for a previous
  // selection cannot replace the active source, even when IDs are equal.
  useEffect(() => {
    if (!isOpen || !filePath || stored) return;
    let active = true;
    async function fetchCode() {
      try {
        if (offline) {
          if (active) setResult({ requestBody, data: bundledSource(requestBody) });
          return;
        }
        const response = await fetchWithTimeout(
          '/api/snippet',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: requestBody,
          },
          CODE_FETCH_TIMEOUT_MS,
        );
        if (!response.ok) throw new Error(await readSnippetError(response));
        const data = await response.json();
        if (active) setResult({ requestBody, data });
      } catch (err) {
        if (active)
          setResult({ requestBody, error: getFriendlyAiErrorMessage(err, 'Could not connect to backend') });
      }
    }
    fetchCode();
    return () => {
      active = false;
    };
  }, [requestBody, filePath, isOpen, stored]);

  // Close fullscreen or panel on Escape
  useEffect(() => {
    const handleKey = (e) => {
      if (
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        ['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)
      )
        return;
      if (e.key === 'Escape') {
        if (isFullscreen) {
          setIsFullscreen(false);
        } else if (isOpen && onToggle) {
          onToggle();
        }
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isFullscreen, isOpen, onToggle]);

  // Auto-scroll to highlighted function
  useEffect(() => {
    if (isOpen && highlightRef.current) {
      highlightRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [stored, isOpen]);

  const fileName = getShortName(codeData?.file_path) || '';
  const hasFullSource = codeData?.full_source;
  const startLine = codeData?.start_line;
  const endLine = codeData?.end_line;
  const hasCopyText = Boolean(codeData?.full_source || codeData?.snippet);

  const isExternalOrBuiltin =
    codeData?.snippet &&
    (codeData.snippet.includes('External or Built-in') ||
      codeData.snippet.includes('External:') ||
      codeData.snippet.includes('(External/Built-in)'));

  const isMissingOrInaccessible =
    codeData?.snippet &&
    (codeData.snippet.includes('not found in') ||
      codeData.snippet.includes('Error reading file') ||
      codeData.snippet.includes('Access denied'));

  const codeLines = useMemo(() => (hasFullSource ? hasFullSource.split('\n') : []), [hasFullSource]);

  return (
    <>
      <button
        tabIndex={isOpen ? -1 : 0}
        className={`code-panel-toggle ${isOpen ? 'hidden' : ''}`}
        onClick={onToggle}
        title={t('Open Code Panel', 'Kod panelini aç')}
        aria-label={t('Open Code Panel', 'Kod panelini aç')}
      >
        <IconCode size={14} /> {t('Code', 'Kod')}
      </button>

      <div
        inert={!isOpen}
        className={`code-panel ${isOpen ? 'open' : ''} ${isFullscreen ? 'code-panel-fullscreen' : ''}`}
      >
        {/* Backdrop for fullscreen */}
        {isFullscreen && <div className="code-panel-backdrop" onClick={() => setIsFullscreen(false)} />}

        {/* Header */}
        <div className="code-panel-header">
          <div className="code-panel-title">
            <IconCode className="code-icon" size={14} />
            <span
              className="code-file-name"
              title={activeNode?.data?.path || fileName || t('No file', 'Dosya yok')}
            >
              {fileName || t('No file', 'Dosya yok')}
            </span>
            {activeNode && (
              <span className="code-node-name" title={activeNode.data?.label}>
                → {activeNode.data?.label}
              </span>
            )}
            {startLine && (
              <span className="code-line-range">
                L{startLine}–{endLine}
              </span>
            )}
            {isGhostRunning && (
              <span className="code-follow-badge">
                <IconGhost size={12} /> {t('Following', 'Takipte')}
              </span>
            )}
          </div>
          <div style={{ display: 'flex', gap: '4px' }}>
            {!hasCopyText && (
              <span
                id="copy-btn-hint"
                style={{
                  position: 'absolute',
                  width: '1px',
                  height: '1px',
                  padding: 0,
                  margin: '-1px',
                  overflow: 'hidden',
                  clip: 'rect(0,0,0,0)',
                  whiteSpace: 'nowrap',
                  borderWidth: 0,
                }}
              >
                {t('Nothing to copy yet', 'Henüz kopyalanacak kod yok')}
              </span>
            )}
            <span
              title={
                hasCopyText
                  ? t('Copy code', 'Kodu kopyala')
                  : t('Nothing to copy yet', 'Henüz kopyalanacak kod yok')
              }
              style={{ display: 'inline-flex' }}
            >
              <button
                onClick={() => {
                  const text = codeData?.full_source || codeData?.snippet;
                  if (!text) {
                    addToast(t('Nothing to copy yet', 'Henüz kopyalanacak kod yok'), 'error');
                    return;
                  }

                  const fallbackCopyText = (value) => {
                    try {
                      const textarea = document.createElement('textarea');
                      textarea.value = value;
                      textarea.style.position = 'fixed';
                      textarea.style.top = '0';
                      textarea.style.left = '0';
                      textarea.style.opacity = '0';
                      document.body.appendChild(textarea);
                      textarea.focus();
                      textarea.select();
                      const successful = document.execCommand('copy');
                      document.body.removeChild(textarea);
                      return successful;
                    } catch (err) {
                      console.error('Fallback copy failed', err);
                      return false;
                    }
                  };

                  const notifyResult = (ok) => {
                    if (ok) {
                      addToast(t('Code copied to clipboard!', 'Kod kopyalandı.'), 'success');
                    } else {
                      addToast(t('Failed to copy', 'Kopyalanamadı'), 'error');
                    }
                  };

                  try {
                    if (
                      navigator &&
                      navigator.clipboard &&
                      typeof navigator.clipboard.writeText === 'function'
                    ) {
                      navigator.clipboard.writeText(text).then(
                        () => addToast(t('Code copied to clipboard!', 'Kod kopyalandı.'), 'success'),
                        () => notifyResult(fallbackCopyText(text)),
                      );
                    } else {
                      notifyResult(fallbackCopyText(text));
                    }
                  } catch (err) {
                    console.error('Clipboard copy failed', err);
                    notifyResult(fallbackCopyText(text));
                  }
                }}
                aria-label={
                  hasCopyText
                    ? t('Copy code', 'Kodu kopyala')
                    : t('Nothing to copy yet', 'Henüz kopyalanacak kod yok')
                }
                aria-describedby={!hasCopyText ? 'copy-btn-hint' : undefined}
                disabled={!hasCopyText}
                style={{
                  background: 'none',
                  border: 'none',
                  color: 'var(--text-secondary)',
                  cursor: hasCopyText ? 'pointer' : 'not-allowed',
                  padding: '4px 8px',
                  fontSize: '13px',
                  opacity: hasCopyText ? 1 : 0.5,
                }}
              >
                {t('Copy', 'Kopyala')}
              </button>
            </span>
            <button
              className="code-panel-close"
              onClick={() => setIsFullscreen((prev) => !prev)}
              title={
                isFullscreen
                  ? t('Exit fullscreen (Press Esc)', 'Tam ekrandan çık (Esc)')
                  : t('Expand code', 'Kodu genişlet')
              }
              aria-label={
                isFullscreen
                  ? t('Exit fullscreen (Press Esc)', 'Tam ekrandan çık (Esc)')
                  : t('Expand code', 'Kodu genişlet')
              }
            >
              {isFullscreen ? <IconMinimize size={14} /> : <IconMaximize size={14} />}
            </button>
            <button
              className="code-panel-close"
              onClick={() => {
                setIsFullscreen(false);
                onToggle();
              }}
              title={t('Close Code Panel (Press Esc)', 'Kod panelini kapat (Esc)')}
              aria-label={t('Close Code Panel (Press Esc)', 'Kod panelini kapat (Esc)')}
            >
              <IconClose size={14} />
            </button>
          </div>
        </div>

        {/* Content */}
        <div
          className="code-panel-content"
          tabIndex={isOpen ? 0 : -1}
          role="region"
          aria-label={t('Source code', 'Kaynak kod')}
        >
          {loading && (
            <div className="code-loading">
              <div className="code-spinner" />
              {t('Loading code...', 'Kod yükleniyor...')}
            </div>
          )}

          {error && (
            <div className="code-error">
              {error} <button onClick={() => setResult(null)}>{t('Retry', 'Tekrar dene')}</button>
            </div>
          )}

          {!loading &&
            !error &&
            codeData &&
            (hasFullSource ? (
              // Full file view with highlighted section
              <div className="code-full-file">
                {codeLines.map((line, i) => {
                  const lineNum = i + 1;
                  const isHighlighted = startLine && endLine && lineNum >= startLine && lineNum <= endLine;
                  return (
                    <div
                      key={i}
                      ref={isHighlighted && lineNum === startLine ? highlightRef : null}
                      className={`code-line ${isHighlighted ? 'code-line-highlight' : ''}`}
                    >
                      <span className="code-line-number">{lineNum}</span>
                      <pre className="code-line-content">{line || ' '}</pre>
                    </div>
                  );
                })}
              </div>
            ) : (
              // Snippet-only view
              <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', padding: '16px 20px' }}>
                {isExternalOrBuiltin && (
                  <div
                    className="fade-in"
                    style={{
                      padding: '14px 16px',
                      borderRadius: '10px',
                      background: 'rgba(59, 130, 246, 0.06)',
                      border: '1px solid rgba(59, 130, 246, 0.15)',
                      borderLeft: '4px solid #3b82f6',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '6px',
                      boxShadow: '0 4px 12px rgba(0, 0, 0, 0.08)',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <IconPackage size={18} style={{ color: '#93c5fd', flexShrink: 0 }} />
                      <h4 style={{ margin: 0, color: '#93c5fd', fontSize: '0.9rem', fontWeight: '600' }}>
                        {t('External or Built-in Module', 'Harici veya yerleşik modül')}
                      </h4>
                    </div>
                    <p
                      style={{
                        margin: 0,
                        fontSize: '0.82rem',
                        color: 'var(--text-secondary)',
                        lineHeight: '1.45',
                      }}
                    >
                      {t(
                        'This reference points outside the project. No local source is available.',
                        'Bu referans proje dışına çıkıyor. Yerel kaynak kod bulunmuyor.',
                      )}
                    </p>
                  </div>
                )}

                {isMissingOrInaccessible && (
                  <div
                    className="fade-in"
                    style={{
                      padding: '14px 16px',
                      borderRadius: '10px',
                      background: 'rgba(234, 179, 8, 0.06)',
                      border: '1px solid rgba(234, 179, 8, 0.15)',
                      borderLeft: '4px solid #eab308',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '6px',
                      boxShadow: '0 4px 12px rgba(0, 0, 0, 0.08)',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <IconSearch size={18} style={{ color: '#fef08a', flexShrink: 0 }} />
                      <h4 style={{ margin: 0, color: '#fef08a', fontSize: '0.9rem', fontWeight: '600' }}>
                        {t('Source File Not Found', 'Kaynak dosya bulunamadı')}
                      </h4>
                    </div>
                    <p
                      style={{
                        margin: 0,
                        fontSize: '0.82rem',
                        color: 'var(--text-secondary)',
                        lineHeight: '1.45',
                      }}
                    >
                      {t(
                        'The source may have expired. Upload the same project again to read the code.',
                        'Kaynak dosyanın saklama süresi dolmuş olabilir. Kodu görmek için aynı projeyi yeniden yükle.',
                      )}
                    </p>
                  </div>
                )}

                <SyntaxHighlighter
                  language={codeData.language || 'python'}
                  showLineNumbers
                  customStyle={{
                    margin: 0,
                    borderRadius: '8px',
                    background: 'rgba(0, 0, 0, 0.25)',
                    fontSize: '0.8rem',
                    border: '1px solid rgba(255, 255, 255, 0.04)',
                    padding: '12px',
                  }}
                >
                  {codeData.snippet || t('// No code available', '// Kod yok')}
                </SyntaxHighlighter>
              </div>
            ))}

          {!loading && !error && !codeData && (
            <div className="code-placeholder">
              {isGhostRunning ? (
                <>
                  <IconGhost size={14} />{' '}
                  {t(
                    'Code will appear automatically when Ghost Runner starts...',
                    'Ghost Runner başladığında kod burada görünecek.',
                  )}
                </>
              ) : (
                t('Click a node or start Ghost Runner', 'Bir düğüm seç veya Ghost Runner’ı başlat')
              )}
            </div>
          )}
        </div>
      </div>
    </>
  );
};

// Dropping a selection invalidates its cached response, even when a project
// is re-opened with the very same IDs and relative filenames.
function SourcePanel(props) {
  return <CodePanel key={props.activeNode ? 'selected' : 'empty'} {...props} />;
}

export default React.memo(SourcePanel);
