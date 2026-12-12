import { offline } from './offline';
import {
  ArrowDownToLine,
  ArrowRight,
  ArrowUpRight,
  Braces,
  Check,
  ChevronRight,
  CornerDownRight,
  FolderOpen,
  FlaskConical,
  GitBranch,
  ListTree,
  LockKeyhole,
  Route,
  ScanSearch,
  Waypoints,
} from 'lucide-react';
import { useLocale } from '../i18n/locale';

const sample = [
  ['handle_request', 'api.py', 21, 0, 0, 'entry'],
  ['build_daily_plan', 'api.py', 14, 0, 1],
  ['load_sessions', 'api.py', 5, -1, 2, 'side'],
  ['build_plan', 'planner.py', 8, 1, 2],
  ['detect_risk', 'analytics.py', 13, 0, 3, 'side'],
  ['create_step', 'planner.py', 29, 2, 3, 'focus'],
];
const paths = [
  'M234 86V132',
  'M234 194C234 225 110 212 110 247',
  'M234 194C234 225 358 212 358 247',
  'M358 309C358 342 234 330 234 362',
  'M358 309C358 342 482 330 482 362',
];

function Example({ onOpen, busy }) {
  const { t } = useLocale();
  return (
    <section className="example" aria-label={t('Interactive example', 'Etkileşimli örnek')}>
      <div className="example-title">
        <div>
          <GitBranch size={15} /> daily-planner <ChevronRight size={14} />
          <strong>{t('Call graph', 'Çağrı grafiği')}</strong>
        </div>
        <span>{t('Example', 'Örnek')}</span>
      </div>
      <button className="sample-map" type="button" disabled={busy} onClick={() => onOpen('trace')}>
        <span className="visually-hidden">
          {t('Trace handle_request to create_step', 'handle_request ile create_step arasındaki yolu izle')}
        </span>
        <svg viewBox="0 0 592 448" aria-hidden="true">
          <defs>
            <marker
              id="sample-tip"
              viewBox="0 0 8 8"
              refX="6"
              refY="4"
              markerWidth="6"
              markerHeight="6"
              orient="auto"
            >
              <path d="M0 0L7 4 0 8Z" fill="var(--vg-accent)" />
            </marker>
          </defs>
          {paths.map((path, i) => {
            const active = [0, 2, 4].includes(i);
            return (
              <g key={path}>
                <path
                  d={path}
                  className={active ? 'sample-branch main' : 'sample-branch'}
                  markerEnd={active ? 'url(#sample-tip)' : undefined}
                />
                {active && (
                  <circle r="3.7" className="sample-pulse">
                    <animateMotion
                      path={path}
                      dur="2.1s"
                      begin={-2.1 + i * 0.38 + 's'}
                      repeatCount="indefinite"
                    />
                  </circle>
                )}
              </g>
            );
          })}
          {sample.map(([name, file, line, x, y, kind]) => (
            <g
              key={name}
              transform={`translate(${134 + x * 124} ${24 + y * 115})`}
              className={`sample-node ${kind || ''}`}
            >
              <rect width="200" height="62" rx="10" />
              <rect className="sample-icon-box" x="13" y="13" width="24" height="24" rx="6" />
              {kind === 'entry' ? (
                <path d="M20 19v6h11m-4-4 4 4-4 4" stroke="var(--vg-accent)" fill="none" strokeWidth="1.6" />
              ) : (
                <text className="sample-function" x="25" y="29" textAnchor="middle">
                  ƒ
                </text>
              )}
              <text className="sample-caption" x="48" y="26">
                {name}
              </text>
              <text className="sample-path" x="48" y="46">
                {file} · L{line}
              </text>
            </g>
          ))}
          <g className="sample-flag" transform="translate(452 344)">
            <rect width="106" height="22" rx="6" />
            <text textAnchor="middle" x="53" y="15">
              {t('Changing', 'Değişiyor')}
            </text>
          </g>
        </svg>
      </button>
      <button className="example-question" disabled={busy} onClick={() => onOpen('impact')}>
        <ScanSearch size={18} />
        <span>
          {t('What if I change', 'Şunu değiştirirsem ne etkilenir')} <code>create_step</code>?
        </span>
        <ArrowUpRight size={17} />
      </button>
    </section>
  );
}

export default function Welcome({ onLab, onRequestUpload, onLoadDemo, isDemoLoading, onImport }) {
  const { t } = useLocale();
  const actions = [
    {
      mode: 'trace',
      Icon: Route,
      title: t('Trace a request', 'Bir isteği izle'),
      text: t(
        'Follow a call from the API to the function that sets the study time.',
        'API’den çalışma süresini belirleyen fonksiyona kadar ilerle.',
      ),
    },
    {
      mode: 'impact',
      Icon: Waypoints,
      title: t('Check the impact', 'Etkiyi gör'),
      text: t(
        'See which callers to retest before changing a function.',
        'Bir fonksiyonu değiştirmeden önce hangi çağrıları test edeceğini gör.',
      ),
    },
    {
      mode: 'brief',
      Icon: ListTree,
      title: t('Prepare AI context', 'Yapay zekâya bağlam hazırla'),
      text: t(
        'Turn the relevant paths and line numbers into a brief for your coding agent.',
        'İlgili dosya yolları ve satır numaralarından kodlama ajanına bir not hazırla.',
      ),
    },
    ...(onLab
      ? [
          {
            mode: 'lab',
            Icon: FlaskConical,
            title: t('Compare agents', 'Ajanları karşılaştır'),
            text: t(
              'See when a brief or skill helped a model fix a bug in Agent Lab.',
              'Hata çözerken bağlam ve becerinin etkisini Agent Lab’de ölç.',
            ),
          },
        ]
      : []),
  ];
  return (
    <main className="welcome">
      <div className="welcome-body">
        <div className="welcome-main">
          <section className="welcome-copy">
            <div className="welcome-tag">
              <Braces size={16} /> {t('Code explorer', 'Kod gezgini')}
            </div>
            <h1>
              {t('Follow a change', 'Bir değişikliğin')}
              <br />
              {t('through your', 'koddaki izini')} <em>{t('code.', 'sür.')}</em>
            </h1>
            <p>
              {t(
                'Map your functions, follow calls across files and see what a change could affect before you edit.',
                'Fonksiyonları haritala, dosyalar arasındaki çağrıları izle ve kodu düzenlemeden önce nelerin etkilenebileceğini gör.',
              )}
            </p>
            <div className="welcome-buttons">
              <button
                className="vg-button primary"
                id="empty-state-upload-btn"
                onClick={offline ? onImport : onRequestUpload}
              >
                <FolderOpen size={17} />
                {offline ? t('Open a snapshot', 'Harita aç') : t('Upload your project', 'Projeni yükle')}
              </button>
              <button className="vg-button" onClick={() => onLoadDemo?.()} disabled={isDemoLoading}>
                {isDemoLoading ? t('Loading…', 'Yükleniyor…') : t('Explore demo', 'Örneği aç')}{' '}
                <ArrowRight size={16} />
              </button>
            </div>
            <div className="welcome-languages">
              <Check size={15} /> Python <i /> JavaScript <i /> TypeScript
            </div>
            {offline && (
              <p className="offline-guide">
                {t(
                  'Offline viewer. Create a local map in VibeGraph with',
                  'Çevrimdışı görüntüleyici. VibeGraph ile yerel bir harita oluştur',
                )}{' '}
                <code>python main.py snapshot ./project</code>
              </p>
            )}
            {!offline && onImport && (
              <button className="import-link" onClick={onImport}>
                <ArrowDownToLine size={15} />
                {t('Open a local snapshot', 'Yerel harita aç')}
              </button>
            )}
          </section>
          <Example onOpen={onLoadDemo} busy={isDemoLoading} />
        </div>
        <div className={onLab ? 'welcome-actions with-lab' : 'welcome-actions'}>
          {actions.map(({ mode, Icon: _Icon, title, text }) => (
            <button
              key={mode}
              onClick={mode === 'lab' ? onLab : () => onLoadDemo?.(mode)}
              disabled={isDemoLoading}
            >
              <_Icon size={19} />
              <span>
                <strong>
                  {title}
                  <CornerDownRight size={14} />
                </strong>
                <span>{text}</span>
              </span>
            </button>
          ))}
        </div>
        <footer>
          <LockKeyhole size={14} />
          {t(
            'The demo runs in your browser. No uploads or API key required.',
            'Örnek tarayıcında çalışır. Dosya yüklemen veya API anahtarı girmen gerekmez.',
          )}
        </footer>
      </div>
    </main>
  );
}
