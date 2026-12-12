import { memo, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowDownRight,
  ArrowUpRight,
  ArrowRight,
  ArrowRightLeft,
  BookOpen,
  Braces,
  Check,
  Download,
  FlaskConical,
  ChevronRight,
  CodeXml,
  FileText,
  FolderOpen,
  GitCompareArrows,
  ListTree,
  Route,
  ScanSearch,
  X,
} from 'lucide-react';
import { useLocale, symbolTypes, languageNames } from '../i18n/locale';
import { labelOf, pathOf, isSymbol, isTestSymbol } from './graph';
import { download } from './snapshot';
import { reviewChecklist, reviewDocument } from './brief';

function siteLabel(data) {
  if (!data) return '';
  const jsx = data.kind === 'renders';
  const sites = jsx ? data.render_sites : data.call_sites;
  return (jsx ? ' · JSX' : '') + (sites?.length ? ' · L' + sites.join(', ') : '');
}

const SymbolPicker = memo(function SymbolPicker({ label, index, value, onChange }) {
  const { t } = useLocale();
  const options = useMemo(
    () => [...index.symbols].sort((a, b) => labelOf(a).localeCompare(labelOf(b), 'en')),
    [index],
  );
  return (
    <label className="symbol-picker">
      {label}
      <select value={value || ''} onChange={(e) => onChange(e.target.value)}>
        <option value="" disabled>
          {t('Select a symbol', 'Sembol seç')}
        </option>
        {options.map((node) => (
          <option key={node.id} value={node.id}>
            {labelOf(node)} · {pathOf(node)}
          </option>
        ))}
      </select>
    </label>
  );
});

function SymbolList({ title, rows, onSelect, empty, active }) {
  const [limit, setLimit] = useState(8);
  const { t } = useLocale();
  return (
    <section className="symbol-list">
      <h3>
        {title}
        <span>{rows.length}</span>
      </h3>
      {!rows.length && empty && <p>{empty}</p>}
      {rows.slice(0, limit).map(({ node, note, badge, disabled, icon: Icon }, i) => (
        <button
          key={node.id + i}
          className="symbol-link"
          onClick={() => onSelect(node)}
          disabled={disabled}
          data-active={active === node.id}
          title={labelOf(node) + ' · ' + (note || pathOf(node))}
        >
          {Icon ? (
            <Icon size={15} />
          ) : (
            <span className="symbol-type">{node.data.type === 'class' ? 'C' : 'ƒ'}</span>
          )}
          <span>
            <b>{labelOf(node)}</b>
            <small>{note || [pathOf(node), node.data.lineno].filter(Boolean).join(':')}</small>
          </span>
          {badge != null ? <i>{badge}</i> : !disabled && <ChevronRight size={13} />}
        </button>
      ))}
      {rows.length > limit && (
        <button className="text-btn" onClick={() => setLimit(limit + 30)}>
          {t('Show more', 'Daha fazla göster')} ({rows.length - limit})
        </button>
      )}
    </section>
  );
}

function Overview({ index, onSelect, onLearn, snapshot }) {
  const { t } = useLocale();
  return (
    <>
      <h2>{t('Project overview', 'Proje özeti')}</h2>
      <div className="project-stats">
        {[
          [index.files.filter((f) => f !== '_external').length, t('Files', 'Dosya')],
          [index.symbols.length, t('Symbols', 'Sembol')],
          [index.calls.length, t('Call links', 'Çağrı bağı')],
        ].map(([n, label]) => (
          <div key={label}>
            <b>{n}</b>
            <span>{label}</span>
          </div>
        ))}
      </div>
      <p>
        {t(
          'Pick a function to see its callers, inspect the source or plan a change.',
          'Bir fonksiyon seç. Onu çağıranları gör, kaynağını incele veya değişiklik planla.',
        )}
      </p>
      {!snapshot && (
        <button className="vg-button wide" onClick={onLearn}>
          <BookOpen size={16} />
          {t('Start learning path', 'Öğrenme yolunu başlat')}
          <ArrowRight size={14} />
        </button>
      )}
      <SymbolList
        title={t('Possible starting points', 'Olası başlangıçlar')}
        rows={index.roots.map((node) => ({ node }))}
        empty={t(
          'No clear starting function. Try the search box.',
          'Belirgin bir başlangıç bulunamadı. Aramayı dene.',
        )}
        onSelect={onSelect}
      />
      <SymbolList
        title={
          index.includeRenders
            ? t('Most used', 'En sık kullanılanlar')
            : t('Most called', 'En sık çağrılanlar')
        }
        rows={index.hubs.map((node) => ({ node, badge: index.fanIn(node.id) }))}
        onSelect={onSelect}
      />
      {index.cycles.size > 0 && (
        <SymbolList
          title={t('In a call cycle', 'Çağrı döngüsünde')}
          rows={[...index.cycles].map((id) => ({ node: index.byId.get(id) }))}
          onSelect={onSelect}
        />
      )}
      <div className="scope-note">
        {t(
          'Static analysis. Dynamic calls can be missing.',
          'Statik analiz. Dinamik çağrılar eksik kalabilir.',
        )}{' '}
        {index.unresolved.size} {t('unresolved references.', 'çözümlenmemiş referans.')}
      </div>
    </>
  );
}

function NodeDetails({ index, node, onSelect, setMode, onBrief, onCode, onExplain, snapshot, isDemo }) {
  const { t } = useLocale();
  const rows = (direction, icon) =>
    (index[direction].get(node.id) || [])
      .filter((id) => {
        const edge =
          direction === 'incoming'
            ? index.edgeMap.get(id)?.get(node.id)
            : index.edgeMap.get(node.id)?.get(id);
        return edge?.data?.kind !== 'renders';
      })
      .map((id) => {
        const incoming = direction === 'incoming';
        const neighbor = index.byId.get(id);
        const site = index.edgeMap.get(incoming ? id : node.id)?.get(incoming ? node.id : id)?.data;
        const place = pathOf(incoming ? neighbor : node);
        const lines = site?.call_sites;
        return {
          node: neighbor,
          icon,
          note: lines?.length ? place + ' · L' + lines.join(', ') : pathOf(neighbor) || neighbor.data.type,
        };
      });
  const jsxRows = (incoming) =>
    index.renders
      .filter((e) => (incoming ? e.target : e.source) === node.id)
      .map((edge) => {
        const neighbor = index.byId.get(incoming ? edge.source : edge.target);
        const sites = edge.data?.render_sites || [];
        return {
          node: neighbor,
          note: pathOf(incoming ? neighbor : node) + (sites.length ? ' · L' + sites.join(', ') : ''),
        };
      });
  const file = pathOf(node);
  const start = node.data.lineno;
  const end = node.data.end_lineno;
  const symbol = isSymbol(node);
  return (
    <>
      <div className="node-intro">
        <div className="kind">
          <Braces size={15} />
          {symbolTypes(t)[node.data.type] || t('Reference', 'Referans')}{' '}
          {languageNames[node.data.language] && ' · ' + languageNames[node.data.language]}
        </div>
        <h2>{labelOf(node)}</h2>
        {file && (
          <div className="mono-line">
            {file}
            {start ? ' · L' + start + (end && end !== start ? '–' + end : '') : ''}
          </div>
        )}
      </div>
      {node.data.docstring && <p className="docstring">{node.data.docstring.slice(0, 240)}</p>}
      {symbol && (
        <div className="panel-actions">
          <button className="vg-button" onClick={() => setMode('impact', node.id)}>
            <ScanSearch size={15} />
            {t('Impact', 'Etki')}
          </button>
          <button className="vg-button" onClick={() => setMode('trace', node.id)}>
            <Route size={15} />
            {t('Trace', 'Yol izle')}
          </button>
          {!snapshot && (
            <button className="vg-button" onClick={() => onCode(node)}>
              <CodeXml size={15} />
              {t('Source', 'Kaynak')}
            </button>
          )}
          {!snapshot && (
            <button className="vg-button" onClick={() => onExplain(node)}>
              <BookOpen size={15} />
              {isDemo ? t('Explain', 'Açıklama') : t('Ask AI', 'YZ’ye sor')}
            </button>
          )}
          <button className="vg-button primary" onClick={() => onBrief(node.id)}>
            <FileText size={16} />
            {t('Prepare agent context', 'Ajan bağlamı hazırla')}
          </button>
        </div>
      )}
      {snapshot && (
        <p>
          {t('This local snapshot contains structure only.', 'Yerel haritada yalnızca proje yapısı var.')}
        </p>
      )}
      {index.renderedBy.has(node.id) && (
        <SymbolList
          title={t('Rendered by', 'Bu bileşeni kullananlar')}
          rows={jsxRows(true)}
          onSelect={onSelect}
        />
      )}
      {index.rendered.has(node.id) && (
        <SymbolList title={t('Renders', 'Kullanılan bileşenler')} rows={jsxRows(false)} onSelect={onSelect} />
      )}
      {node.data.type === 'module' ? (
        <SymbolList
          title={t('Defined here', 'Buradaki tanımlar')}
          rows={(index.fileMap.get(node.data.file) || []).filter(isSymbol).map((node) => ({ node }))}
          onSelect={onSelect}
        />
      ) : (
        <>
          <SymbolList
            title={t('Called by', 'Çağıranlar')}
            rows={rows('incoming', ArrowDownRight)}
            onSelect={onSelect}
            empty={t('No callers found in this map.', 'Haritada çağıran bulunamadı.')}
          />
          <SymbolList
            title={t('Calls', 'Çağırdıkları')}
            rows={rows('outgoing', ArrowUpRight)}
            onSelect={onSelect}
            empty={t('No outgoing calls found.', 'Giden çağrı bulunamadı.')}
          />
        </>
      )}
    </>
  );
}

function DepthControl({ depth, update }) {
  const { t } = useLocale();
  return (
    <label className="symbol-picker">
      {t('Follow callers up to', 'Çağıranları izle')}
      <select value={depth} onChange={(e) => update({ depth: Number(e.target.value) })}>
        {[1, 2, 3, 5, 10].map((n) => (
          <option key={n} value={n}>
            {n === 1 ? t('Direct calls only', 'Yalnızca doğrudan') : n + t(' levels', ' seviye')}
          </option>
        ))}
      </select>
    </label>
  );
}

function Tests({ nodes, onSelect }) {
  const { t } = useLocale();
  if (!nodes.length) return null;
  return (
    <>
      <SymbolList
        title={t('Test candidates', 'Test adayları')}
        rows={nodes.map((node) => ({ node, icon: FlaskConical }))}
        onSelect={onSelect}
      />
      <p className="annotation">
        {t(
          'Suggested from names and call links. Coverage is unverified.',
          'Adlara ve çağrılara göre önerildi. Kapsam doğrulanmadı.',
        )}
      </p>
    </>
  );
}

function Compare({
  baseline,
  review,
  depth,
  update,
  onBaseline,
  onRead,
  onSelect,
  truncated,
  isDemo,
  onTryComparison,
}) {
  const { t, language } = useLocale();
  const partial = truncated || baseline?.meta?.truncated || baseline?.meta?.incomplete;
  const changes = review?.changes || [];
  function save(format) {
    const options = { name: baseline.name, depth, truncated: partial, language };
    if (format === 'json') {
      download(
        JSON.stringify(reviewDocument(review, options), null, 2) + '\n',
        'vibegraph-review.json',
        'application/json',
      );
    } else {
      download(reviewChecklist(review, options), 'vibegraph-review.md');
    }
  }
  return (
    <>
      <h2>{t('Compare versions', 'Sürümleri karşılaştır')}</h2>
      {!baseline && (
        <>
          <p>
            {t(
              'Find changed definitions and call links across two versions of the same project.',
              'Aynı projenin iki sürümünde değişen tanımları ve çağrıları bul.',
            )}
          </p>
          {isDemo && (
            <button className="vg-button primary wide" onClick={onTryComparison}>
              <GitCompareArrows size={16} />
              {t('Try a sample change', 'Örnek değişikliği incele')}
            </button>
          )}
          <button className="vg-button wide" onClick={onRead}>
            <FolderOpen size={16} />
            {t('Choose an earlier snapshot', 'Önceki haritayı seç')}
          </button>
          <button className="vg-button wide" onClick={() => onBaseline()}>
            <GitCompareArrows size={16} />
            {t('Use current as baseline', 'Şimdiki sürümü sakla')}
          </button>
          <p>
            {t(
              'Then upload the next version or open a second snapshot. Use the same project root. The baseline stays in this tab until you reload or clear it.',
              'Sonra yeni sürümü yükle veya ikinci haritayı aç. Aynı proje kökünü kullan. İlk sürüm sekmeyi yenileyene veya temizleyene kadar bellekte kalır.',
            )}
          </p>
          <div className="scope-note">
            {t('Compare local work with the last commit', 'Yerel değişiklikleri son commit ile karşılaştır')}
            <code>python main.py start . --base HEAD</code>
          </div>
        </>
      )}
      {baseline && review && (
        <>
          <div className="baseline-name">
            <Check size={15} />
            <span>
              {t('Baseline', 'İlk sürüm')} · {baseline.name}
            </span>
            <button
              className="icon-btn"
              title={t('Clear baseline', 'İlk sürümü temizle')}
              aria-label={t('Clear baseline', 'İlk sürümü temizle')}
              onClick={() => onBaseline(null)}
            >
              <X size={14} />
            </button>
          </div>
          {partial && (
            <p role="alert">
              {t(
                'Partial graph. Some differences may reflect omitted symbols.',
                'Eksik harita. Bazı farklar gösterilmeyen sembollerden kaynaklanabilir.',
              )}
            </p>
          )}
          {review.unrelated && (
            <p role="alert">
              {t(
                'No symbol paths in common. Check that both maps use the same project root.',
                'Ortak sembol yolu bulunamadı. İki haritanın da aynı proje kökünü kullandığını kontrol et.',
              )}
            </p>
          )}
          {review.missingFingerprint && (
            <p>
              {t(
                'Some definitions lack fingerprints. Body-only edits can be missed.',
                'Bazı kod özetleri eksik. Gövde değişiklikleri görünmeyebilir.',
              )}
            </p>
          )}
          <div className="project-stats" aria-live="polite">
            <div>
              <b>{changes.length}</b>
              <span>{t('Changes', 'Fark')}</span>
            </div>
            <div>
              <b>{review.callers.length}</b>
              <span>{t('Callers', 'Çağıran')}</span>
            </div>
            <div>
              <b>{review.tests.length}</b>
              <span>{t('Tests', 'Test')}</span>
            </div>
          </div>
          {!changes.length ? (
            <p role="status">
              {t('No symbol or call changes detected.', 'Sembol veya çağrı değişikliği bulunamadı.')}
            </p>
          ) : (
            <>
              <DepthControl depth={depth} update={update} />
              <div className="review-downloads">
                <button className="vg-button primary" onClick={() => save('md')}>
                  <Download size={16} />
                  {t('Save review checklist', 'Kontrol listesini indir')}
                </button>
                <button
                  className="vg-button"
                  onClick={() => save('json')}
                  aria-label={t('Save review as JSON', 'İncelemeyi JSON olarak indir')}
                  title={t('Save review as JSON', 'İncelemeyi JSON olarak indir')}
                >
                  JSON
                </button>
              </div>
              {['changed', 'added', 'removed'].map((kind, i) => {
                const group = changes.filter((change) => change.kind === kind);
                return group.length ? (
                  <SymbolList
                    key={kind}
                    title={
                      [
                        t('Δ Changed', 'Δ Değişen'),
                        t('+ Added', '+ Eklenen'),
                        t('− Removed', '− Kaldırılan'),
                      ][i]
                    }
                    rows={group.map(({ node, code, calls, addedLinks = [], removedLinks = [] }) => ({
                      node,
                      note: calls
                        ? [
                            pathOf(node),
                            ...removedLinks.slice(0, 3).map((link) => '− ' + labelOf(link.node)),
                            ...addedLinks.slice(0, 3).map((link) => '+ ' + labelOf(link.node)),
                          ].join(' · ')
                        : undefined,
                      disabled: kind === 'removed',
                      badge:
                        kind === 'changed'
                          ? calls && code
                            ? t('Both', 'İkisi')
                            : calls
                              ? t('Calls', 'Çağrı')
                              : t('Code', 'Kod')
                          : undefined,
                    }))}
                    onSelect={onSelect}
                  />
                ) : null;
              })}
              <SymbolList
                title={t('↑ Callers to check', '↑ Kontrol edilecekler')}
                rows={review.callers.map(({ node, level, previous, via, data }) => ({
                  node,
                  badge: '↑ ' + level,
                  note:
                    pathOf(node) +
                    siteLabel(data) +
                    ' → ' +
                    labelOf(via) +
                    (previous ? t(' · previous', ' · önceki') : ''),
                }))}
                empty={t('No other known callers within this depth.', 'Bu derinlikte başka bir çağıran yok.')}
                onSelect={onSelect}
              />
              <Tests nodes={review.tests} onSelect={onSelect} />
              <p className="annotation">
                {t(
                  'The map shows the current version. Removed symbols appear only in the list.',
                  'Harita güncel sürümü gösterir. Kaldırılan semboller yalnızca listede görünür.',
                )}
              </p>
            </>
          )}
          <button className="vg-button wide" onClick={onRead}>
            <FolderOpen size={16} />
            {t('Choose another baseline', 'Başka bir sürüm seç')}
          </button>
          <button className="text-btn" onClick={() => onBaseline()}>
            {t('Replace with current version', 'Şimdiki sürümle değiştir')}
          </button>
        </>
      )}
    </>
  );
}

export default function Inspector({
  index,
  view,
  visible,
  selected,
  update,
  setMode,
  onSelect,
  onClose,
  onBrief,
  toggleRenders,
  ...actions
}) {
  const { t } = useLocale();
  const { mode, anchor, destination, depth } = view;
  const { impact, route } = visible;
  const active = index.byId.get(anchor);
  const browse = mode === 'map';
  return (
    <aside className="inspector" aria-label={t('Inspector', 'İnceleme')}>
      <div className="panel-title">
        <ListTree size={16} />
        <h2>{t('Inspector', 'İnceleme')}</h2>
        {(index.renders.length > 0 ||
          (mode === 'compare' && actions.baseline?.edges.some((edge) => edge.data?.kind === 'renders'))) && (
          <label
            className="jsx-switch"
            title={t(
              'Include JSX render links in maps, impact and traces',
              'JSX ilişkilerini haritaya, etki analizine ve yollara ekle',
            )}
          >
            <input type="checkbox" checked={index.includeRenders} onChange={toggleRenders} />
            {t('Include JSX', 'JSX dahil')}
          </label>
        )}
        <button className="icon-btn" onClick={onClose} aria-label={t('Close inspector', 'İncelemeyi kapat')}>
          <X size={16} />
        </button>
      </div>
      <div className="inspector-content" key={mode + (browse ? selected?.id || '' : '')}>
        {index.includeRenders && !!index.renders.length && (
          <div className="jsx-note">
            {t(
              'Blue JSX links show component usage. Impact and traces include those links.',
              'Mavi JSX bağlantıları bileşen kullanımını gösterir. Etki ve yollar bu kullanımları da içerir.',
            )}
          </div>
        )}
        {browse &&
          (selected ? (
            <NodeDetails
              {...actions}
              index={index}
              node={selected}
              onSelect={onSelect}
              setMode={setMode}
              onBrief={onBrief}
            />
          ) : (
            <Overview index={index} onSelect={onSelect} {...actions} />
          ))}
        {mode === 'compare' && (
          <Compare {...actions} review={visible.review} depth={depth} update={update} onSelect={onSelect} />
        )}
        {mode === 'impact' && (
          <>
            <h2>{t('Change impact', 'Değişiklik etkisi')}</h2>
            <SymbolPicker
              label={t('If I change', 'Değiştireceğim sembol')}
              index={index}
              value={anchor}
              onChange={(anchor) => update({ anchor })}
            />
            <DepthControl depth={depth} update={update} />
            {impact && (
              <>
                <div className="project-stats" aria-live="polite">
                  <div>
                    <b>{impact.direct}</b>
                    <span>{t('Direct', 'Doğrudan')}</span>
                  </div>
                  <div>
                    <b>{impact.callers.length - impact.direct}</b>
                    <span>{t('Indirect', 'Dolaylı')}</span>
                  </div>
                  <div>
                    <b>{impact.files.size}</b>
                    <span>{t('Files', 'Dosya')}</span>
                  </div>
                </div>
                <p>
                  {t(
                    'Review these callers and their tests. Static reachability does not guarantee a failure.',
                    'Bu çağıranları ve testlerini kontrol et. Bu liste olası etkileri gösterir.',
                  )}
                </p>
                <Tests
                  nodes={impact.callers.map((row) => row.node).filter(isTestSymbol)}
                  onSelect={onSelect}
                />
                <SymbolList
                  title={
                    index.includeRenders
                      ? t('Uses to check', 'Kontrol edilecekler')
                      : t('Callers to check', 'Kontrol edilecekler')
                  }
                  rows={impact.callers.map(({ node, level, via }) => ({
                    node,
                    badge: '↑ ' + level,
                    note: level > 1 ? t('via ', 'üzerinden ') + labelOf(index.byId.get(via)) : pathOf(node),
                  }))}
                  empty={t(
                    'No known callers. External consumers may still use it.',
                    'Çağıran bulunamadı. Dışarıdan kullanılıyor olabilir.',
                  )}
                  onSelect={onSelect}
                />
              </>
            )}
          </>
        )}
        {mode === 'trace' && (
          <>
            <h2>{t('Trace a call', 'Çağrı yolu')}</h2>
            <SymbolPicker
              label={t('From', 'Başlangıç')}
              index={index}
              value={anchor}
              onChange={(anchor) => update({ anchor })}
            />
            <button
              className="swap-button"
              type="button"
              onClick={() => update({ anchor: destination, destination: anchor })}
              disabled={!destination || !anchor}
              aria-label={t('Swap endpoints', 'Yönü ters çevir')}
            >
              <ArrowRightLeft size={14} />
            </button>
            <SymbolPicker
              label={t('To', 'Hedef')}
              index={index}
              value={destination}
              onChange={(destination) => update({ destination })}
            />
            {!destination && (
              <p>
                {t(
                  'Choose a destination to find the shortest directed path.',
                  'En kısa yönlü yolu bulmak için bir hedef seç.',
                )}
              </p>
            )}
            {route?.length === 0 && (
              <p role="status">
                {t(
                  'No directed call path found. Try swapping the endpoints or checking dynamic calls.',
                  'Çağrı yolu bulunamadı. Yönü ters çevirmeyi veya dinamik çağrıları kontrol etmeyi dene.',
                )}
              </p>
            )}
            {!!route?.length && (
              <SymbolList
                title={t('Shortest path', 'En kısa yol')}
                rows={route.map((id, i) => ({
                  node: index.byId.get(id),
                  badge: i + 1,
                  icon: ArrowDown,
                  note:
                    pathOf(index.byId.get(id)) + siteLabel(index.edgeMap.get(id)?.get(route[i + 1])?.data),
                }))}
                onSelect={onSelect}
              />
            )}
          </>
        )}
        {!browse && mode !== 'compare' && active && (
          <button className="vg-button primary wide" onClick={() => onBrief(anchor)}>
            <FileText size={16} />
            {t('Prepare agent context', 'Ajan bağlamı hazırla')}
          </button>
        )}
        {actions.truncated && (
          <div className="scope-note" role="status">
            {t(
              'Partial map. Counts and paths cover only the included nodes.',
              'Kısmi harita. Sayılar ve yollar yalnızca dahil edilen düğümleri kapsıyor.',
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
