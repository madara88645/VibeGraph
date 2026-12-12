import { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Braces,
  ChevronLeft,
  ChevronRight,
  FileJson,
  Search,
} from 'lucide-react';
import { useLocale, symbolTypes } from '../i18n/locale';
import { labelOf, pathOf } from './graph';
import { searchNodes, sortNodes } from './search';

const ROWS = 60;

export default function SymbolTable({ index, visible, onSelect, onSnapshot }) {
  const { t } = useLocale();
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState({ key: null, ascending: true });
  const [page, setPage] = useState(0);
  const matched = useMemo(() => {
    const nodes = Array.from(visible.ids, (id) => index.byId.get(id)).filter(Boolean);
    return query.trim() ? searchNodes(nodes, query) : nodes;
  }, [visible.ids, index, query]);
  const results = useMemo(() => sortNodes(index, matched, sort.key, sort.ascending), [index, matched, sort]);
  const pages = Math.max(1, Math.ceil(results.length / ROWS));
  const active = Math.min(page, pages - 1);
  const first = active * ROWS;
  const headers = [
    ['name', t('Symbol', 'Sembol')],
    ['file', t('Location', 'Konum')],
    ['callers', t('Callers', 'Çağıran')],
    ['callees', t('Calls', 'Çağrı')],
  ];
  const types = symbolTypes(t);
  const changes = {
    changed: t('changed', 'değişti'),
    added: t('added', 'yeni'),
    caller: t('caller', 'çağıran'),
  };
  function reorder(key) {
    setPage(0);
    setSort({ key, ascending: sort.key === key ? !sort.ascending : key !== 'callers' && key !== 'callees' });
  }
  return (
    <section className="symbol-table" aria-label={t('Symbol list', 'Sembol listesi')}>
      <div className="table-tools">
        <label>
          <Search size={15} />
          <input
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(0);
            }}
            placeholder={t('Filter by symbol or file', 'Sembol veya dosya ara')}
            aria-label={t('Filter symbols', 'Sembolleri filtrele')}
          />
        </label>
        <span role="status">
          {results.length ? first + 1 + '–' + Math.min(first + ROWS, results.length) : 0} / {results.length}
        </span>
        {pages > 1 && (
          <>
            <button
              className="icon-btn"
              onClick={() => setPage(active - 1)}
              disabled={!active}
              aria-label={t('Previous page', 'Önceki sayfa')}
            >
              <ChevronLeft size={16} />
            </button>
            <button
              className="icon-btn"
              onClick={() => setPage(active + 1)}
              disabled={active + 1 >= pages}
              aria-label={t('Next page', 'Sonraki sayfa')}
            >
              <ChevronRight size={16} />
            </button>
          </>
        )}
        <button
          className="icon-btn"
          onClick={onSnapshot}
          aria-label={t('Save snapshot', 'Haritayı kaydet')}
          title={t('Save snapshot', 'Haritayı kaydet')}
        >
          <FileJson size={16} />
        </button>
      </div>
      <div className="table-scroll" key={JSON.stringify([first, sort, query])}>
        <table>
          <caption className="visually-hidden">
            {t(
              'Select a symbol to locate it on the map. Counts cover the entire project.',
              'Haritada görmek için bir sembol seç. Sayılar tüm projeyi kapsar.',
            )}
          </caption>
          <thead>
            <tr>
              {headers.map(([key, title]) => {
                const Icon = key !== sort.key ? ArrowUpDown : sort.ascending ? ArrowUp : ArrowDown;
                return (
                  <th
                    key={key}
                    scope="col"
                    aria-sort={key !== sort.key ? 'none' : sort.ascending ? 'ascending' : 'descending'}
                  >
                    <button onClick={() => reorder(key)}>
                      {title}
                      <Icon size={12} />
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {results.slice(first, first + ROWS).map((node) => {
              const location = [pathOf(node), node.data.lineno].filter(Boolean).join(':');
              const status = visible.review?.tags.get(node.id);
              const distance = visible.impact?.distance.get(node.id);
              const sequence = visible.route?.indexOf(node.id);
              const note =
                changes[status] ||
                (distance
                  ? t('depth ', 'derinlik ') + distance
                  : sequence >= 0
                    ? '#' + (sequence + 1)
                    : types[node.data.type] || node.data.type);
              return (
                <tr key={node.id} onClick={() => onSelect(node)}>
                  <td>
                    <button aria-label={labelOf(node) + ' · ' + location} title={labelOf(node)}>
                      <Braces size={15} />
                      <span>
                        <strong>{labelOf(node)}</strong>
                        <small>
                          {note}
                          <span>{location && ' · ' + location}</span>
                        </small>
                      </span>
                    </button>
                  </td>
                  <td title={location}>{location || '—'}</td>
                  <td>{index.fanIn(node.id)}</td>
                  <td>{index.fanOut(node.id)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!matched.length && <p>{t('No symbols match this filter.', 'Bu filtreyle eşleşen sembol yok.')}</p>}
      </div>
    </section>
  );
}
