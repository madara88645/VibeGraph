import { memo, useMemo, useState } from 'react';
import { Folder, Link2, Search, X } from 'lucide-react';
import { IconClass, IconEntry, IconFile, IconFiles, IconFunction, IconDot } from './icons';
import { getShortName } from '../utils/stringUtils';
import { pathOf } from '../workspace/graph';
import { useLocale } from '../i18n/locale';

function groupDependencies(edges) {
  const files = new Map();
  const record = (file) => {
    if (!files.has(file)) files.set(file, { imports: new Map(), usedBy: new Map() });
    return files.get(file);
  };
  for (const { source_file: from, target_file: to, imports } of edges || []) {
    if (!from || !to || from === to) continue;
    const names = Array.isArray(imports) ? imports.filter((name) => typeof name === 'string').join(', ') : '';
    record(from).imports.set(to, names);
    record(to).usedBy.set(from, names);
  }
  return files;
}

function Dependency({ file, group, display, select, selected }) {
  const { t } = useLocale();
  const path = display(file);
  return (
    <section className={`deps-file ${selected ? 'selected' : ''}`}>
      <button
        type="button"
        className="deps-file-header"
        onClick={() => select(file)}
        title={path}
        aria-label={path}
        aria-current={selected || undefined}
      >
        <IconFile size={13} />
        <span className="deps-file-name">{getShortName(path)}</span>
      </button>
      {[
        [group.imports, t('→ imports', '→ içe aktarır')],
        [group.usedBy, t('← used by', '← kullananlar')],
      ].map(([links, label]) =>
        links.size ? (
          <div className="deps-section" key={label}>
            <span className="deps-section-label">{label}</span>
            {[...links].map(([id, names]) => (
              <button
                type="button"
                className="deps-item deps-item-clickable"
                key={id}
                onClick={() => select(id)}
                aria-label={display(id)}
                title={display(id)}
              >
                <span className="deps-item-name">{getShortName(display(id))}</span>
                {names && (
                  <span className="deps-item-detail" title={names}>
                    {names}
                  </span>
                )}
              </button>
            ))}
          </div>
        ) : null,
      )}
    </section>
  );
}

function FileSidebar({
  files = [],
  selectedFile,
  onSelectFile,
  nodeStats = {},
  totalNodeCount,
  mobileOpen,
  fileDependencies,
  collapsed,
  onClose,
}) {
  const [tab, setTab] = useState('files');
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(80);
  const { t } = useLocale();
  const dependencies = useMemo(() => groupDependencies(fileDependencies), [fileDependencies]);
  const display = (id) =>
    id === '_external'
      ? t('References', 'Referanslar')
      : nodeStats[id]?.path || pathOf({ data: { file: id } });
  const filter = query.trim().toLowerCase();
  const matches = files.filter(
    (id) =>
      (tab === 'files' || dependencies.has(id)) && (!filter || display(id).toLowerCase().includes(filter)),
  );
  const tabs = [
    ['files', Folder, t('Files', 'Dosyalar'), t('Files tab', 'Dosyalar sekmesi')],
    ['deps', Link2, t('Deps', 'Bağlar'), t('Deps · Dependencies tab', 'Bağlar · Bağımlılıklar sekmesi')],
  ];
  const selectTab = (id) => {
    setTab(id);
    setLimit(80);
  };
  const tabKey = (e) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
    e.preventDefault();
    const next = e.key === 'Home' ? 'files' : e.key === 'End' ? 'deps' : tab === 'files' ? 'deps' : 'files';
    selectTab(next);
    document.getElementById('tab-' + next)?.focus();
  };
  const all = t('All Files', 'Tüm dosyalar');
  const search = t('Filter files', 'Dosyaları filtrele');
  return (
    <aside
      id="file-sidebar-panel"
      aria-label={t('Project files', 'Proje dosyaları')}
      className={`file-sidebar${mobileOpen ? ' sidebar-open' : ''}${collapsed ? ' collapsed' : ''}`}
    >
      <div
        className="sidebar-tabs"
        role="tablist"
        aria-label={t('Sidebar views', 'Kenar çubuğu görünümleri')}
      >
        {tabs.map(([id, _Icon, caption, label]) => (
          <button
            key={id}
            id={'tab-' + id}
            role="tab"
            aria-selected={tab === id}
            aria-controls={'panel-' + id}
            aria-label={label}
            tabIndex={tab === id ? 0 : -1}
            onKeyDown={tabKey}
            className={`sidebar-tab ${tab === id ? 'active' : ''}`}
            onClick={() => selectTab(id)}
          >
            <_Icon size={14} />
            {caption}
          </button>
        ))}
        {mobileOpen && (
          <button
            type="button"
            aria-label={t('Close file list', 'Dosya listesini kapat')}
            className="icon-btn"
            onClick={onClose}
          >
            <X size={16} />
          </button>
        )}
      </div>
      {files.length > 8 && (
        <div className="file-filter">
          <Search size={14} />
          <input
            type="search"
            placeholder={search}
            aria-label={search}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setLimit(80);
            }}
          />
        </div>
      )}
      <div
        id={'panel-' + tab}
        role="tabpanel"
        aria-labelledby={'tab-' + tab}
        className="sidebar-content"
        key={tab}
      >
        {tab === 'files' && (
          <button
            className={`sidebar-file all-files-btn ${selectedFile ? '' : 'selected'}`}
            onClick={() => onSelectFile(null)}
            aria-current={!selectedFile || undefined}
            title={t('View all files', 'Tüm dosyaları göster')}
            aria-description={t(
              `All Files, ${totalNodeCount || 0} nodes total`,
              `Tüm dosyalar, ${totalNodeCount || 0} düğüm`,
            )}
          >
            <span className="file-main">
              <IconFiles className="file-icon" size={15} />
              <span className="file-name">{all}</span>
              <span className="file-count">{totalNodeCount || 0}</span>
            </span>
          </button>
        )}
        {matches.slice(0, limit).map((file) => {
          const selected = file === selectedFile;
          const stats = nodeStats[file];
          const path = display(file);
          if (tab === 'deps')
            return (
              <Dependency
                key={file}
                group={dependencies.get(file)}
                file={file}
                selected={selected}
                display={display}
                select={onSelectFile}
              />
            );
          const directory = path.substring(0, path.lastIndexOf('/'));
          return (
            <button
              key={file}
              title={path}
              onClick={() => onSelectFile(file)}
              className={`sidebar-file ${selected ? 'selected' : ''}`}
              aria-current={selected || undefined}
            >
              <span className="file-main">
                {stats?.hasEntry ? (
                  <IconEntry className="file-icon entry" size={15} />
                ) : (
                  <IconFile className="file-icon" size={15} />
                )}
                <span className="file-name">{getShortName(path)}</span>
                <span className="file-count">{stats?.count}</span>
              </span>
              {directory && <span className="file-dir">{directory}</span>}
              {selected && stats && (
                <span className="file-breakdown">
                  {stats.types?.function > 0 && (
                    <span>
                      <IconFunction size={12} />
                      {stats.types.function} {t('fn', 'işlev')}
                    </span>
                  )}
                  {stats.types?.class > 0 && (
                    <span>
                      <IconClass size={12} />
                      {stats.types.class} {t('cls', 'sınıf')}
                    </span>
                  )}
                </span>
              )}
            </button>
          );
        })}
        {!matches.length && (
          <p className="deps-empty">
            {filter
              ? t('No matching files', 'Eşleşen dosya yok')
              : !totalNodeCount
                ? t(
                    'Dependency view appears after you upload and analyze a project.',
                    'Bağımlılıklar proje analizi sonrasında görünür.',
                  )
                : t('No file dependencies found.', 'Dosya bağımlılığı bulunamadı.')}
          </p>
        )}
        {matches.length > limit && (
          <button className="text-btn" onClick={() => setLimit((page) => page + 80)}>
            {t('Show more', 'Daha fazla göster')} ({matches.length - limit})
          </button>
        )}
      </div>
      <div className="sidebar-legend">
        <span>
          <IconFunction size={12} />
          {t('fn', 'işlev')}
        </span>
        <span>
          <IconClass size={12} />
          {t('cls', 'sınıf')}
        </span>
        <span>
          <IconEntry size={12} />
          {t('entry', 'giriş')}
        </span>
        <span>
          <IconDot size={12} />
          ref
        </span>
      </div>
    </aside>
  );
}

export default memo(FileSidebar);
