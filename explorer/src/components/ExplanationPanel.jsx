import { memo, useEffect, useEffectEvent, useState } from 'react';
import { AlertCircle, BookOpen, CodeXml, FileText, Lightbulb, RefreshCw, Settings2, X } from 'lucide-react';
import { useLocale } from '../i18n/locale';
import { labelOf, pathOf } from '../workspace/graph';
import { NodeTypeIcon } from './icons';
import SafeMarkdown from './SafeMarkdown';
import CodeViewer from './CodeViewer';

function Thinking() {
  const { t } = useLocale();
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), 10000);
    return () => clearTimeout(timer);
  }, []);
  return (
    <div className="ep-state" role="status">
      <span className="vibe-spinner" />
      <span>
        {t('AI is thinking...', 'Yanıt hazırlanıyor…')}
        {slow ? t(' (slower models may take up to 75s)', ' (yavaş modellerde 75 saniye sürebilir)') : ''}
      </span>
    </div>
  );
}

function Answer({ node, tab, explanation, onOpenAiSettings, retry }) {
  const { t } = useLocale();
  if (!explanation)
    return <p className="ep-state">{t('Waiting for the explanation…', 'Açıklama bekleniyor…')}</p>;
  const answer = explanation.explanation || explanation;
  const snippet = explanation.snippet || node.data.snippet;
  const needsKey =
    (typeof answer === 'string' && answer.includes('Open AI Settings')) ||
    answer.technical === 'OpenRouter API key is required.' ||
    ['Invalid API Key', 'API Key Missing'].includes(answer.analogy);
  if (needsKey || answer.is_error || answer.technical === 'An unexpected error occurred.') {
    const format = answer.analogy === 'AI Formatting Error';
    const title = needsKey
      ? t('Check your API key', 'API anahtarını kontrol et')
      : format
        ? t('AI Formatting Error', 'Yanıt biçimi hatası')
        : t('Explanation unavailable', 'Açıklama alınamadı');
    const detail = needsKey
      ? t(
          'Check the selected provider and key in AI Settings.',
          'YZ ayarlarında sağlayıcıyı ve anahtarı kontrol et.',
        )
      : format
        ? t(
            'The answer did not match the expected format. Retry or choose another model.',
            'Yanıt beklenen biçime uymadı. Yeniden dene veya başka bir model seç.',
          )
        : answer.technical ||
          t('Check your connection and try again.', 'Bağlantını kontrol edip yeniden dene.');
    return (
      <div role="alert" className="ep-state">
        <AlertCircle size={22} />
        <strong>{title}</strong>
        <p>{detail}</p>
        {!needsKey && (
          <button className="vg-button" onClick={retry}>
            <RefreshCw size={15} />
            {t('Try again', 'Yeniden dene')}
          </button>
        )}
        {onOpenAiSettings && (
          <button className="text-btn" onClick={() => onOpenAiSettings()}>
            <Settings2 size={15} />
            {t('AI Settings', 'YZ ayarları')}
          </button>
        )}
      </div>
    );
  }
  const copy = typeof answer === 'string' ? answer : answer[tab] || answer.technical || answer.analogy;
  return (
    <div className="fade-in ep-copy">
      <div className="markdown-content">
        <SafeMarkdown>{copy || t('No explanation available.', 'Açıklama bulunamadı.')}</SafeMarkdown>
      </div>
      {answer.key_takeaway && (
        <div className="ep-takeaway">
          <strong style={{ color: 'var(--text-primary)' }}>
            <Lightbulb size={13} />
            {t('Takeaway', 'Önemli nokta')}
          </strong>{' '}
          {answer.key_takeaway}
        </div>
      )}
      {snippet && tab === 'technical' && <CodeViewer code={snippet} language={node.data.language} />}
    </div>
  );
}

function ExplanationPanel({
  node,
  explanation,
  loading,
  onClose,
  fetchExplanation,
  onOpenAiSettings,
  demoLanguage,
}) {
  const { t } = useLocale();
  const [tab, setTab] = useState('technical');
  const [level, setLevel] = useState('intermediate');
  // Rendering new settings, an auth error or a language toggle cannot spend
  // credits. Only the embedded demo can refresh on language change.
  const request = useEffectEvent(() => fetchExplanation?.(node, tab, level));
  useEffect(() => {
    if (node) request();
  }, [level, node, tab, demoLanguage]);
  useEffect(() => {
    if (!node) return;
    const key = (e) => {
      if (
        e.key === 'Escape' &&
        !e.defaultPrevented &&
        !document.querySelector('dialog[open],.code-viewer-overlay')
      )
        onClose?.();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [node, onClose]);

  if (!node) return null;
  const type = node.data.entry_point ? 'entry_point' : node.data.type;
  const kind =
    {
      function: t('Function', 'Fonksiyon'),
      class: t('Class', 'Sınıf'),
      entry_point: t('Entry point', 'Giriş noktası'),
      builtin: t('Built-in', 'Yerleşik'),
      external: t('External', 'Harici'),
      module: t('Module', 'Modül'),
    }[type] || t('Reference', 'Referans');
  const levels = {
    beginner: t('beginner', 'başlangıç'),
    intermediate: t('intermediate', 'orta'),
    advanced: t('advanced', 'ileri'),
  };
  const tabs = [
    ['technical', CodeXml, t('Technical', 'Teknik')],
    ['analogy', BookOpen, t('Analogy', 'Benzetme')],
  ];
  const close = t('Close Explanation Panel (Press Esc)', 'Açıklamayı kapat (Esc)');
  const file = pathOf(node);
  return (
    <aside
      className="explanation-panel open"
      aria-label={t('Explanation', 'Açıklama')}
      style={{ '--ep-accent': 'var(--vg-accent)' }}
    >
      <div className="ep-header">
        <span className="ep-type">
          <NodeTypeIcon type={type} size={13} />
          {kind}
        </span>
        <h2 className="ep-title" title={labelOf(node)}>
          {labelOf(node)}
        </h2>
        <button className="ep-close" onClick={onClose} title={close} aria-label={close}>
          <X size={16} />
        </button>
      </div>
      <div className="ep-body">
        <div className="ep-tabs" role="tablist" aria-label={t('Explanation modes', 'Açıklama türleri')}>
          {tabs.map(([key, _Icon, label]) => (
            <button
              key={key}
              role="tab"
              id={'tab-' + key}
              aria-selected={tab === key}
              aria-controls="explanation-copy"
              onClick={() => setTab(key)}
              className={'ep-tab ' + (tab === key ? 'active' : '')}
              aria-label={t('Switch to ' + label + ' tab', label + ' sekmesine geç')}
            >
              <_Icon size={14} />
              {label}
            </button>
          ))}
        </div>
        <div className="ep-levels" role="group" aria-label={t('Difficulty level', 'Zorluk')}>
          {Object.entries(levels).map(([key, label]) => (
            <button
              key={key}
              aria-pressed={level === key}
              aria-label={t('Set difficulty level to ' + key, 'Düzey ' + label)}
              onClick={() => setLevel(key)}
              className={'ep-level ' + (level === key ? 'active' : '')}
            >
              {label}
            </button>
          ))}
        </div>
        <div
          role="tabpanel"
          style={{ color: 'var(--text-secondary)' }}
          id="explanation-copy"
          aria-labelledby={'tab-' + tab}
        >
          {loading ? (
            <Thinking />
          ) : (
            <Answer
              {...{ node, tab, explanation, onOpenAiSettings }}
              retry={() => fetchExplanation?.(node, tab, level)}
            />
          )}
        </div>
      </div>
      {file && (
        <div className="ep-footer">
          <span title={file}>
            <FileText size={12} />
            {file}
          </span>
          {node.data.lineno && <span>L{node.data.lineno}</span>}
        </div>
      )}
    </aside>
  );
}
export default memo(ExplanationPanel);
