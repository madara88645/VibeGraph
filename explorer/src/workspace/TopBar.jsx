import { offline, bundled } from './offline';
import {
  ArrowLeft,
  FlaskConical,
  BookOpen,
  ChevronRight,
  FileJson,
  CodeXml,
  Languages,
  Moon,
  Settings2,
  Sun,
} from 'lucide-react';
import ProjectUpload from '../components/ProjectUpload';
import SearchBar from '../components/SearchBar';
import { useLocale } from '../i18n/locale';

export default function TopBar({
  uploadRef,
  hasGraph,
  projectName,
  demo,
  snapshot,
  onHome,
  onLab,
  inLab,
  busy,
  allNodes,
  onSelect,
  ai,
  onImport,
  onLearn,
  learning,
  onLoadDemo,
  onUploadSuccess,
  clearDemoContent,
  isDemoLoading,
  theme,
  toggleTheme,
}) {
  const { t, language, switchLanguage } = useLocale();
  const states = {
    ready: t('AI Ready', 'YZ hazır'),
    set: t('Key Set', 'Anahtar var'),
    invalid: t('Key Invalid', 'Anahtar geçersiz'),
    needsKey: t('Key Needed', 'Anahtar gerekli'),
  };
  const showStatus = !snapshot && (!ai.aiStatusIsWarning || (hasGraph && !demo));
  const model = ai.effectiveModel.split('/').at(-1);
  const themeLabel =
    theme === 'dark'
      ? t('Switch to light mode', 'Açık temaya geç')
      : t('Switch to dark mode', 'Koyu temaya geç');
  const languageLabel = language === 'en' ? 'Türkçe' : 'English';
  return (
    <header className="vibe-header">
      <button
        type="button"
        className="vg-brand"
        disabled={busy}
        onClick={onHome}
        title={t('Home', 'Ana sayfa')}
        aria-label={t('VibeGraph home', 'VibeGraph ana sayfası')}
      >
        <img src={offline ? bundled().logo : '/vibegraph-mark.svg'} alt="" width="32" height="32" />
        <span>VibeGraph</span>
      </button>
      {hasGraph && (
        <div className="project-title">
          <ChevronRight size={14} />
          <strong>{projectName}</strong>
          {(demo || snapshot) && <span>{demo ? t('Demo', 'Örnek') : t('Local', 'Yerel')}</span>}
        </div>
      )}
      {hasGraph && <SearchBar allNodes={allNodes} onSelectNode={onSelect} />}
      <div className="top-actions">
        {offline && hasGraph && (
          <button className="top-link offline-open" onClick={onImport}>
            <FileJson size={15} />
            {t('Open map', 'Harita aç')}
          </button>
        )}
        {!hasGraph && (
          <a
            className="top-link github-link"
            href="https://github.com/madara88645/VibeGraph"
            target="_blank"
            rel="noreferrer"
          >
            <CodeXml size={16} /> GitHub
          </a>
        )}
        {onLab && (
          <button
            type="button"
            className="top-link lab-link"
            onClick={onLab}
            disabled={busy}
            aria-label={inLab ? t('Back to explorer', 'Gezgine dön') : 'Agent Lab'}
            title={inLab ? t('Back to explorer', 'Gezgine dön') : 'Agent Lab'}
          >
            {inLab ? <ArrowLeft size={16} /> : <FlaskConical size={16} />}
            <span>{inLab ? t('Explorer', 'Gezgin') : 'Agent Lab'}</span>
          </button>
        )}
        {hasGraph && !snapshot && (
          <button
            className="top-link"
            onClick={onLearn}
            title={t('Learning Path', 'Öğrenme yolu')}
            aria-label={t('Learn · Learning Path', 'Öğren · Öğrenme yolu')}
            aria-expanded={learning}
          >
            <BookOpen size={16} />
            <span>{t('Learn', 'Öğren')}</span>
          </button>
        )}
        {!offline && (
          <button
            className="top-link ai-link"
            disabled={busy}
            onClick={() => ai.openAiSettings()}
            title={t('AI Settings', 'YZ ayarları') + ' · ' + model}
            aria-label={t('AI Settings', 'YZ ayarları')}
          >
            <Settings2 size={16} />
            <span>{t('AI Settings', 'YZ ayarları')}</span>
            <span className="visually-hidden">{t('Model: ', 'Model: ') + model}</span>
            {showStatus && <span className={'connection-state ' + ai.aiStatus}>{states[ai.aiStatus]}</span>}
          </button>
        )}
        <button
          className="top-link locale-link"
          onClick={switchLanguage}
          aria-label={(language === 'en' ? 'TR' : 'EN') + ' · ' + languageLabel}
          title={languageLabel}
        >
          <Languages size={16} />
          {language === 'en' ? 'TR' : 'EN'}
        </button>
        <button className="icon-btn" onClick={toggleTheme} title={themeLabel} aria-label={themeLabel}>
          {theme === 'light' ? <Moon size={17} /> : <Sun size={17} />}
        </button>
        {hasGraph && !offline && (
          <button
            className="icon-btn snapshot-btn"
            title={t('Open a local snapshot', 'Yerel harita aç')}
            aria-label={t('Open a local snapshot', 'Yerel harita aç')}
            onClick={onImport}
          >
            <FileJson size={17} />
          </button>
        )}
        {!offline && (
          <ProjectUpload
            ref={uploadRef}
            onUploadSuccess={onUploadSuccess}
            uploadLimits={ai.aiConfig.uploadLimits}
            onClearDemo={clearDemoContent}
            onLoadDemo={onLoadDemo}
            isDemoLoading={isDemoLoading}
            onImport={onImport}
          />
        )}
      </div>
    </header>
  );
}
