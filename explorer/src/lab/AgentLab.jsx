import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  ChartColumn,
  FlaskConical,
  FolderGit2,
  Upload,
  CircleHelp,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import Dialog from '../workspace/Dialog';
import { useLocale } from '../i18n/locale';
import { bundled, offline } from '../workspace/offline';
import { fetchWithTimeout } from '../utils/aiClient';
import { importReport } from './experiment';
import Results from './Results';
import ModelRun from './ModelRun';
import ProjectRun from './ProjectRun';
import './lab.css';

async function readCatalog() {
  const response = offline ? null : await fetchWithTimeout('/api/lab');
  if (response && !response.ok) throw new Error('Lab unavailable');
  const catalog = offline ? bundled().lab : await response.json();
  if (!catalog?.tasks?.length || !catalog.skill || !catalog.revision) throw new Error('Missing lab');
  return {
    ...catalog,
    recordings: catalog.recordings.map((r) => importReport(JSON.stringify(r), catalog)),
  };
}

function Method() {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="text-btn lab-help" onClick={() => setOpen(true)}>
        <CircleHelp size={15} />
        {t('How it works', 'Nasıl çalışır?')}
      </button>
      {open && (
        <Dialog className="lab-method" titleId="lab-method-title" onDismiss={() => setOpen(false)}>
          <div className="panel-title">
            <h2 id="lab-method-title">{t('One task, three conditions', 'Tek görev, üç koşul')}</h2>
            <button className="icon-btn" onClick={() => setOpen(false)} aria-label={t('Close', 'Kapat')}>
              <X size={18} />
            </button>
          </div>
          <ol>
            <li>
              {t(
                'Start with the same task, files and response rules each time.',
                'Her defasında aynı görev, dosyalar ve yanıt kurallarıyla başla.',
              )}
            </li>
            <li>
              {t(
                'Add a VibeGraph brief with the call path and relevant tests.',
                'Çağrı yolunu ve ilgili testleri içeren VibeGraph bağlamını ekle.',
              )}
            </li>
            <li>
              {t(
                'Keep the brief and add a skill that explains how to follow imports and check the change.',
                'Bağlamı koru. İçe aktarımları izlemeyi ve değişikliği kontrol etmeyi anlatan beceriyi ekle.',
              )}
            </li>
          </ol>
          <p>
            {t(
              'Prompted JSON relies on the instructions alone. Provider JSON asks an API for an object. JSON schema restricts decoding to listed paths and an integer. It does not reveal the correct choices.',
              'Metinle JSON seçeneğinde biçimi yalnızca istek anlatır. Sağlayıcı JSON, API’den bir nesne ister. JSON şeması çıktıyı listedeki yollar ve bir tam sayıyla sınırlar. Doğru seçenekleri göstermez.',
            )}
          </p>
          <p>
            {t(
              'A run rotates the order across repeats. Each trial starts in a fresh session. The order seed controls the schedule. Model randomness can still vary.',
              'Sıra tekrarlar arasında değişir. Her deneme ayrı bir oturumda başlar. Sıralama tohumu deneylerin sırasını belirler. Model yine farklı yanıtlar verebilir.',
            )}
          </p>
          <p>
            {t(
              'Run a model uses small examples. Each reply proposes one numeric edit and a test file. Four checks score the edit. Test selection is independent. No generated code runs here.',
              'Modeli dene bölümünde küçük örnekler kullanılır. Her yanıtta bir sayısal değişiklik ve test dosyası önerilir. Dört kontrol değişikliği değerlendirir. Test seçimi ayrı puanlanır. Üretilen kod burada çalıştırılmaz.',
            )}
          </p>
          <p>
            {t(
              'My project prepares prompts for your own agent. Record the outcomes yourself or read test counts from JUnit XML. Downloads let you compare another agent on the same task later.',
              'Projem bölümünde kendi ajanın için istekler hazırlarsın. Sonuçları kendin kaydet veya JUnit XML dosyasından test sayılarını oku. İndirdiğin sonuçları daha sonra başka bir ajanla karşılaştırabilirsin.',
            )}
          </p>
          {!offline && (
            <p>
              <a
                href={t(
                  'https://github.com/madara88645/VibeGraph/blob/main/docs/agent-lab.md',
                  'https://github.com/madara88645/VibeGraph/blob/main/docs/agent-lab.tr.md',
                )}
                rel="noreferrer"
                target="_blank"
              >
                {t('Read the experiment guide on GitHub', 'GitHub’da deney rehberini oku')}
              </a>
            </p>
          )}
        </Dialog>
      )}
    </>
  );
}

export default function AgentLab(props) {
  const { t } = useLocale();
  const [catalog, setCatalog] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const headline = useRef(null);
  useEffect(() => {
    let current = true;
    readCatalog()
      .then((data) => {
        if (current) setCatalog(data);
      })
      .catch(() => {
        if (current) setCatalog(false);
      });
    return () => {
      current = false;
    };
  }, [attempt]);
  useEffect(() => {
    if (props.active) headline.current?.focus({ preventScroll: true });
  }, [props.active]);
  return (
    <main className="lab-page" hidden={!props.active} aria-labelledby="lab-title">
      <div className="lab-layout">
        <div className="lab-heading">
          <div className="lab-card-title">
            <h1 id="lab-title" tabIndex="-1" ref={headline}>
              Agent Lab
            </h1>
            <Method />
          </div>
          <p>
            {t(
              'Compare the same task with a prompt alone, with context, and with context plus a skill.',
              'Aynı görevi yalın istekle, bağlam ekleyerek ve bağlamla birlikte bir beceri kullanarak karşılaştır.',
            )}
          </p>
        </div>
        {catalog ? (
          <Workspace {...props} catalog={catalog} />
        ) : catalog === false ? (
          <div className="lab-notice" role="alert">
            {t('The experiment catalog could not load.', 'Deney listesi yüklenemedi.')}
            <button
              className="vg-button"
              onClick={() => {
                setCatalog(null);
                setAttempt((x) => x + 1);
              }}
            >
              {t('Retry', 'Tekrar dene')}
            </button>
          </div>
        ) : (
          <p role="status">{t('Loading exercises…', 'Görevler yükleniyor…')}</p>
        )}
      </div>
    </main>
  );
}

function Workspace({ catalog, ai, onBusy, onReturn, entry, serial }) {
  const { t } = useLocale();
  const [reports, setReports] = useState(() =>
    catalog.recordings.map((report) => ({ report, source: 'sample' })),
  );
  const [selected, setSelected] = useState(0);
  const [preview, setPreview] = useState(catalog.tasks[0].id);
  const [busy, setBusy] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  function updateRates(index, rates) {
    setReports((current) => current.map((entry, i) => (index === i ? { ...entry, rates } : entry)));
  }
  const [route, setRoute] = useState({ view: entry ? 'project' : 'results', serial });
  const tab = route.serial === serial ? route.view : 'project';
  const [error, setError] = useState(false);
  const upload = useRef(null);
  const nav = useRef(null);
  useLayoutEffect(() => {
    nav.current.closest('.lab-page')?.scrollTo?.(0, 0);
  }, [tab, serial]);
  const views = [
    ['results', ChartColumn, t('Results', 'Sonuçlar')],
    ['model', FlaskConical, t('Run a model', 'Modeli dene')],
    ['project', FolderGit2, t('My project', 'Projem')],
  ];
  function navigate(view) {
    setRoute({ view, serial });
    setError(false);
  }
  function finish(report, source, rates) {
    setReports((prev) => [{ report, source, rates }, ...prev]);
    setSelected(0);
    navigate('results');
  }
  async function readFile(event) {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    try {
      if (file.size > 256 * 1024) throw new Error('Size');
      finish(importReport(await file.text(), catalog), 'import');
    } catch {
      setError(true);
    }
  }
  return (
    <>
      <div className="lab-nav" ref={nav}>
        <nav aria-label={t('Experiment views', 'Deney görünümleri')}>
          {views.map(([value, Icon, label]) => (
            <button
              key={value}
              aria-current={tab === value ? 'page' : undefined}
              disabled={busy}
              onClick={() => navigate(value)}
            >
              <Icon size={16} />
              {label}
            </button>
          ))}
        </nav>
        {tab === 'results' && (
          <div className="lab-file-controls">
            {!!reports.length && (
              <button
                className="text-btn lab-filter-toggle"
                aria-controls="lab-filters"
                aria-expanded={filtersOpen}
                onClick={() => setFiltersOpen(!filtersOpen)}
              >
                <SlidersHorizontal size={15} />
                {t('Filters & export', 'Filtrele ve indir')}
              </button>
            )}
            <button className="text-btn" onClick={() => upload.current?.click()}>
              <Upload size={15} />
              {t('Import results', 'Sonuç yükle')}
            </button>
          </div>
        )}
        <input
          ref={upload}
          type="file"
          accept=".json,application/json"
          aria-label={t('Results JSON', 'Sonuç JSON dosyası')}
          hidden
          onChange={readFile}
        />
      </div>
      {error && (
        <p role="alert" className="lab-notice">
          {t(
            'Choose a complete Agent Lab report from the same exercise version (up to 256 KiB).',
            'Aynı görev sürümüne ait eksiksiz bir Agent Lab raporu seç (en fazla 256 KiB).',
          )}
        </p>
      )}
      {tab === 'results' &&
        (reports.length ? (
          <Results
            key={selected + '-' + reports.length + '-' + reports[selected].report.model}
            {...{ catalog, reports, selected, setSelected, filtersOpen, updateRates }}
            onRun={(field, task) => {
              if (!field) setPreview(task);
              navigate(field ? 'project' : 'model');
            }}
          />
        ) : (
          <p>{t('Start with a model or import a report.', 'Bir modelle başla veya rapor yükle.')}</p>
        ))}
      <div hidden={tab !== 'model'}>
        <ModelRun
          {...{ catalog, ai, busy, preview, setPreview }}
          onBusy={(v) => {
            setBusy(v);
            onBusy(v);
          }}
          onFinish={(report, rates, restored) => finish(report, restored ? 'restored' : 'live', rates)}
        />
      </div>
      <div hidden={tab !== 'project'}>
        <ProjectRun {...{ catalog, entry, onReturn }} onFinish={(report) => finish(report, 'manual')} />
      </div>
    </>
  );
}
