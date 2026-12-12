import {
  ChevronLeft,
  ChevronRight,
  GitCompareArrows,
  ListTree,
  Table2,
  Network,
  PanelLeft,
  Route,
  ScanSearch,
  Waypoints,
} from 'lucide-react';
import { useLocale } from '../i18n/locale';

export function ModeBar({
  view,
  setMode,
  update,
  toggleFiles,
  filesOpen,
  panelOpen,
  togglePanel,
  symbolCount,
  list,
  toggleList,
}) {
  const { t } = useLocale();
  const modes = [
    ['map', Network, t('Call map', 'Harita')],
    ['impact', ScanSearch, t('Impact', 'Etki')],
    ['trace', Route, t('Trace', 'Yol')],
    ['compare', GitCompareArrows, t('Compare', 'Karşılaştır')],
  ];
  return (
    <nav className="mode-bar" aria-label={t('Graph views', 'Grafik görünümleri')}>
      <button
        className="icon-btn files-toggle"
        onClick={toggleFiles}
        aria-expanded={filesOpen}
        aria-label={t('Toggle files', 'Dosyaları aç/kapat')}
        title={t('Toggle files', 'Dosyaları aç/kapat')}
      >
        <PanelLeft size={17} />
      </button>
      <div className="view-buttons">
        {modes.map(([mode, _Icon, label]) => (
          <button
            key={mode}
            className="mode-btn"
            aria-pressed={view.mode === mode}
            disabled={!symbolCount && (mode === 'trace' || mode === 'impact')}
            onClick={() => setMode(mode)}
          >
            <_Icon size={15} />
            {label}
          </button>
        ))}
      </div>
      <div className="mode-actions">
        {view.mode === 'map' && (
          <button
            className="ref-toggle"
            aria-pressed={view.references}
            onClick={() => update({ references: !view.references })}
            title={t(
              'Show modules, built-ins and external calls',
              'Modülleri, yerleşik ve harici çağrıları göster',
            )}
            aria-label={t('Show references', 'Referansları göster')}
          >
            <Waypoints size={16} />
            <span>{t('References', 'Referanslar')}</span>
          </button>
        )}
        <button
          className="icon-btn list-toggle"
          aria-pressed={list}
          onClick={toggleList}
          aria-label={list ? t('Show graph', 'Grafiği göster') : t('Show list', 'Listeyi göster')}
          title={list ? t('Show graph', 'Grafiği göster') : t('Show list', 'Listeyi göster')}
        >
          {list ? <Network size={17} /> : <Table2 size={17} />}
        </button>
        <button
          className="icon-btn"
          onClick={togglePanel}
          aria-expanded={panelOpen}
          aria-label={t('Toggle inspector', 'İncelemeyi aç/kapat')}
          title={t('Toggle inspector', 'İncelemeyi aç/kapat')}
        >
          <ListTree size={17} />
        </button>
      </div>
    </nav>
  );
}

export function Pager({ visible, update }) {
  const { t } = useLocale();
  if (!visible || visible.pages < 2) return null;
  const { activePage, pages, total } = visible;
  return (
    <div className="graph-pager">
      <button
        className="icon-btn"
        onClick={() => update({ page: activePage - 1 })}
        disabled={!activePage}
        aria-label={t('Previous page', 'Önceki sayfa')}
      >
        <ChevronLeft size={15} />
      </button>
      <span>
        {activePage + 1} / {pages} · {total} {t('nodes', 'düğüm')}
      </span>
      <button
        className="icon-btn"
        onClick={() => update({ page: activePage + 1 })}
        disabled={activePage + 1 === pages}
        aria-label={t('Next page', 'Sonraki sayfa')}
      >
        <ChevronRight size={15} />
      </button>
    </div>
  );
}
