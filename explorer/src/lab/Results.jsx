import { useRef, useState } from 'react';
import { ArrowRight, Download, FileJson, Info } from 'lucide-react';
import { useLocale } from '../i18n/locale';
import { download } from '../workspace/snapshot';
import {
  comparable,
  decoding,
  cost,
  dollars,
  isProject,
  keyFor,
  modes,
  names,
  runCost,
  seconds,
  solved,
  summarize,
} from './experiment';

import TokenPrices from './TokenPrices';
import MatchingRuns from './MatchingRuns';
import PairedTrials from './PairedTrials';
import {
  isRate,
  measure,
  displayValue,
  labelSource,
  outputMode,
  seriesMarkdown,
  ratio,
  show,
  runnerSummary,
} from './report';

function metrics(t, field) {
  return {
    solved: [
      t('Success', 'Başarı'),
      field ? t('Acceptance passed', 'Kabul testinden geçenler') : t('Correct repairs', 'Doğru düzeltmeler'),
    ],
    tests: [t('Test choice', 'Test seçimi'), t('Relevant tests chosen', 'İlgili test seçimi')],
    input: [t('Input tokens', 'Girdi tokenı'), t('Total input tokens', 'Toplam girdi tokenı')],
    medianMs: [
      t('Time', 'Süre'),
      field
        ? t('Median time per trial', 'Deneme başına ortanca süre')
        : t('Median time per reply', 'Yanıt başına ortanca süre'),
    ],
    cost: [t('Est. cost', 'Tahmini tutar'), t('Estimated total cost', 'Tahmini toplam tutar')],
  };
}

function ScoreChart({ series, options, onPrices, metric, setMetric }) {
  const { t } = useLocale();
  const labels = names(t);
  const values = series.flatMap((s) => modes.map((mode) => measure(s, mode, metric)));
  const max = isRate(metric) ? series[0].scores.prompt.total : Math.max(...values.map((n) => n || 0)) || 1;
  return (
    <section className="lab-card lab-scores">
      <div className="lab-card-title">
        <h2>{options[metric][1]}</h2>
        <select
          aria-label={t('Chart metric', 'Grafik ölçütü')}
          value={metric}
          onChange={(e) => setMetric(e.target.value)}
        >
          {Object.entries(options).map(([key, [text]]) => (
            <option key={key} value={key}>
              {text}
            </option>
          ))}
        </select>
      </div>
      <ul className="lab-legend">
        {series.map((s, i) => (
          <li key={i}>
            <i />
            {s.legend}
          </li>
        ))}
      </ul>
      <div className="lab-bars">
        {modes.map((mode) => (
          <div className="lab-group" key={mode}>
            <strong>{labels[mode]}</strong>
            <div>
              {series.map((item, i) => {
                const value = measure(item, mode, metric);
                return (
                  <div key={i} className="lab-bar">
                    <div aria-hidden="true">
                      <i style={{ width: (100 * (value || 0)) / max + '%' }} />
                    </div>
                    <span>
                      <span className="visually-hidden">{item.legend} </span>
                      {displayValue(value, metric, max)}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
      {metric === 'cost' && values.includes(null) && (
        <button className="text-btn" onClick={onPrices}>
          {t('Enter rates for each model', 'Her modelin fiyatlarını gir')}
          <ArrowRight size={14} />
        </button>
      )}
    </section>
  );
}

const signed = (value) => (value > 0 ? '+' + value : String(value));

function Deltas({ data, report }) {
  const { t } = useLocale();
  return (
    <section className="lab-card lab-deltas">
      <h2>{t('Change in success', 'Başarıdaki değişim')}</h2>
      <p className="lab-note">
        {report.model} · {t('Matched trials', 'Eşleştirilmiş denemeler')}
      </p>
      {data.deltas.map(({ mode, wins, losses, ties, points, testDelta, inputDelta }) => (
        <div key={mode} className="lab-delta">
          <div>
            <strong>
              {mode === 'brief'
                ? t('Adding context', 'Bağlam eklenince')
                : t('Adding the skill', 'Beceri eklenince')}
            </strong>
            <b className={points > 0 ? 'lab-good' : points < 0 ? 'lab-bad' : ''}>
              {points > 0 ? '+' : ''}
              {Number(points.toFixed(1))} {t('pp', 'puan')}
            </b>
          </div>
          <p>
            {wins} {t('gained', 'kazanım')} · {losses} {t('lost', 'kayıp')} · {ties} {t('tied', 'eşit')}
          </p>
          <small>
            {t('Test hits', 'İlgili test')} {signed(testDelta)}
            {inputDelta !== null && (
              <>
                {' '}
                · {t('Input tokens', 'Girdi tokenı')} {signed(inputDelta)}
              </>
            )}
          </small>
        </div>
      ))}
      <small>
        {t(
          'Percentage-point change in success against the preceding condition. Small samples are descriptive only.',
          'Başarının bir önceki koşula göre yüzde puan farkı. Küçük örneklemlerle genelleme yapma.',
        )}
      </small>
    </section>
  );
}

function Evidence({ report, catalog, filter }) {
  const { t, language } = useLocale();
  const field = isProject(report);
  const labels = names(t);
  const [changedOnly, setChangedOnly] = useState(false);
  const rows = report.rows.filter((r) => !filter || r.caseId === filter);
  const blocks = summarize(report, filter).blocks;
  const changed = blocks.filter(
    (b) => solved(b.prompt) !== solved(b.brief) || solved(b.brief) !== solved(b.skill),
  );
  const displayed = changedOnly ? changed.flatMap((b) => modes.map((mode) => b[mode])) : rows;
  return (
    <details className="lab-card lab-details">
      <summary>{t('Inspect individual trials', 'Denemeleri tek tek incele')}</summary>
      <p className="lab-note">
        {field
          ? t('These results were recorded manually.', 'Bu sonuçlar elle girildi.')
          : t(
              'One numeric change per trial. Four checks cover the changed behavior and an independent control. Test choice is scored separately. Invalid replies are retained as failures.',
              'Her denemede tek sayısal değişiklik var. Dört kontrol, istenen davranışı ve bağımsız bir senaryoyu sınar. Test seçimi ayrı puanlanır. Geçersiz yanıtlar başarısız sayılır.',
            )}
      </p>
      <div className="lab-trial-filter">
        <label>
          <input type="checkbox" checked={changedOnly} onChange={(e) => setChangedOnly(e.target.checked)} />
          {t('Only groups where success changed', 'Yalnızca başarının değiştiği gruplar')} ({changed.length} /{' '}
          {blocks.length})
        </label>
        <small>
          {changedOnly
            ? t('Grouped by task and repeat', 'Görev ve tekrara göre')
            : t('In execution order', 'Çalıştırma sırasıyla')}
        </small>
      </div>
      {!displayed.length && (
        <p className="lab-note">
          {t(
            'Every group had the same pass or fail outcome across conditions.',
            'Her grubun başarı durumu üç koşulda da aynı kaldı.',
          )}
        </p>
      )}
      {displayed.map((r) => {
        const task = catalog.tasks.find((task) => task.id === r.caseId);
        return (
          <div key={keyFor(r)} className="lab-evidence">
            <div>
              <b>
                {field ? t('My project', 'Projem') : language === 'tr' ? task.titleTr : task.title} ·{' '}
                {r.round}
              </b>
              <small>
                {labels[r.mode]} · {seconds(r.elapsedMs)}
              </small>
            </div>
            <div>
              {field ? (
                <span>
                  {r.unrelated} {t('unrelated files', 'ilgisiz dosya')}
                  {r.junit && (
                    <small>
                      JUnit · {r.junit.passed} {t('passed', 'geçti')} · {r.junit.failed}{' '}
                      {t('failed', 'başarısız')} · {r.junit.skipped} {t('skipped', 'atlandı')}
                    </small>
                  )}
                </span>
              ) : r.edit ? (
                <>
                  <code>
                    {r.edit.file} · LIMIT = {r.edit.value}
                  </code>
                  <small>{r.edit.test}</small>
                  {!solved(r) && (
                    <small className="lab-bad">
                      {r.fileOk ? t('Incorrect value', 'Yanlış değer') : t('Unrelated file', 'İlgisiz dosya')}
                    </small>
                  )}
                </>
              ) : (
                <span>{t('Invalid reply', 'Geçersiz yanıt')}</span>
              )}
            </div>
            <div>
              <b className={solved(r) ? 'lab-good' : ''}>
                {field ? (solved(r) ? t('Pass', 'Başarılı') : t('Fail', 'Başarısız')) : r.checks + ' / 4'}
              </b>
              <small>
                {r.testOk ? t('Test matched', 'Test eşleşti') : t('Test missed', 'Test eşleşmedi')}
              </small>
            </div>
            <small>
              {t('In', 'Girdi')} {show(r.inputTokens)} · {t('Out', 'Çıktı')} {show(r.outputTokens)}
            </small>
          </div>
        );
      })}
      <p className="lab-hash">
        {t('Revision', 'Sürüm')} · {report.revision}
        {report.study ? ' · ' + report.study : ''}
      </p>
      {report.runner && <p className="lab-hash">{runnerSummary(t, report.runner)}</p>}
      {report.ggufSha256 && <p className="lab-hash">GGUF SHA-256 · {report.ggufSha256}</p>}
    </details>
  );
}

export default function Results({
  catalog,
  reports,
  selected,
  setSelected,
  onRun,
  filtersOpen,
  updateRates,
}) {
  const { t, language } = useLocale();
  const { report, source } = reports[selected];
  const field = isProject(report);
  const options = reports
    .map(({ report }, i) => ({ i, report }))
    .filter(({ report: other, i }) => selected !== i && comparable(report, other));
  const [compare, setCompare] = useState(
    () => options.find((opt) => decoding(opt.report) === decoding(report))?.i ?? -1,
  );
  const [filter, setFilter] = useState('');
  const ratePanel = useRef(null);
  const chart = useRef(null);
  const [metric, setMetric] = useState('solved');
  const metricOptions = metrics(t, field);
  function compareWith(i) {
    setCompare(i);
    chart.current.focus({ preventScroll: true });
    chart.current.scrollIntoView?.({ block: 'center' });
  }
  const series = [selected, compare]
    .filter((i) => i >= 0)
    .map((i) => {
      const { report, source } = reports[i];
      const duplicate = compare >= 0 && reports[selected].report.model === reports[compare].report.model;
      return {
        report,
        source,
        id: i,
        rates: reports[i].rates || ['', ''],
        legend:
          report.model +
          (duplicate ? ' #' + (reports.length - i) : '') +
          (compare >= 0 && decoding(reports[compare].report) !== decoding(reports[selected].report)
            ? ' · ' + outputMode(t, report)
            : ''),
        ...summarize(report, filter),
      };
    });
  const [data] = series;
  const { rates } = data;
  const labels = names(t);
  function showPricing() {
    const panel = ratePanel.current;
    panel.open = true;
    panel.querySelector('input').focus({ preventScroll: true });
    panel.scrollIntoView?.({ block: 'center' });
  }
  const label = (i) =>
    reports[i].source === 'sample'
      ? reports[i].report.model.replace('-Instruct Q4_K_M', '').replace(' Q4_K_M', '') +
        ' · ' +
        outputMode(t, reports[i].report)
      : labelSource(t, reports[i].source) + ' #' + (reports.length - i) + ' · ' + reports[i].report.model;
  return (
    <div className="lab-results">
      <div id="lab-filters" className={filtersOpen ? 'lab-filters is-open' : 'lab-filters'}>
        <label>
          {t('Run', 'Deney')}
          <select value={selected} onChange={(e) => setSelected(+e.target.value)}>
            {reports.map((_, i) => (
              <option key={i} value={i}>
                {label(i)}
              </option>
            ))}
          </select>
        </label>
        {options.length > 0 && (
          <label>
            {t('Compare with', 'Karşılaştır')}
            <select value={compare} onChange={(e) => setCompare(+e.target.value)}>
              <option value="-1">{t('No second run', 'Tek deney')}</option>
              {options.map(({ i }) => (
                <option key={i} value={i}>
                  {label(i)}
                </option>
              ))}
            </select>
          </label>
        )}
        {!field && (
          <label>
            {t('Exercise', 'Görev')}
            <select value={filter} onChange={(e) => setFilter(e.target.value)}>
              <option value="">{t('All exercises', 'Tüm görevler')}</option>
              {catalog.tasks
                .filter((c) => report.cases.includes(c.id))
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {language === 'tr' ? c.titleTr : c.title}
                  </option>
                ))}
            </select>
          </label>
        )}
        <div className="lab-actions">
          <button
            className="vg-button"
            title={t('Save the full selected report', 'Seçili raporun tamamını kaydet')}
            onClick={() =>
              download(JSON.stringify(report, null, 2) + '\n', 'vibegraph-lab.json', 'application/json')
            }
          >
            <FileJson size={14} />
            JSON
          </button>
          <button
            className="vg-button"
            title={t('Save summaries for the displayed runs', 'Görüntülenen deneylerin özetlerini kaydet')}
            onClick={() => download(seriesMarkdown(series, t), 'vibegraph-lab.md')}
          >
            <Download size={14} />
            .md
          </button>
        </div>
      </div>
      <div className="lab-noteline">
        <Info size={15} />
        <p>
          {source === 'sample'
            ? t(
                'Recorded locally on a CPU with example files. Viewing results sends no model requests.',
                'Örnek dosyalarla yerel işlemcide ölçüldü. Sonuçları görüntülemek modele istek göndermez.',
              )
            : source === 'restored'
              ? t(
                  'Resumed from a file. Earlier observations were imported.',
                  'Dosyadan sürdürüldü. Önceki gözlemler içe aktarıldı.',
                )
              : source === 'import'
                ? t(
                    'Imported observations. The original test execution cannot be verified here.',
                    'İçe aktarılan gözlemler. İlk çalıştırma burada doğrulanamaz.',
                  )
                : field
                  ? t('Results you recorded manually.', 'Elle kaydettiğin sonuçlar.')
                  : t(
                      'Measured with your provider. Save before reloading.',
                      'Sağlayıcınla ölçüldü. Sayfayı yenilemeden önce kaydet.',
                    )}{' '}
          {filter && (
            <b>
              {language === 'tr'
                ? catalog.tasks.find((task) => task.id === filter).titleTr
                : catalog.tasks.find((task) => task.id === filter).title}{' '}
              ·{' '}
            </b>
          )}
          {filter ? 1 : report.cases.length}{' '}
          {t(filter || report.cases.length === 1 ? 'task' : 'tasks', 'görev')} × {report.repeats}{' '}
          {t(report.repeats === 1 ? 'repeat' : 'repeats', 'tekrar')} · {t('seed', 'tohum')} {report.seed}.
        </p>
      </div>
      {compare >= 0 && decoding(report) !== decoding(reports[compare].report) && (
        <p className="lab-caution">
          {t(
            'Different response formats. A schema restricts file and test choices, so it can change the score. Compare each run against its own baseline.',
            'Yanıt biçimleri farklı. Şema, dosya ve test seçimlerini sınırlar ve puanı etkileyebilir. Her deneyi kendi yalın istek sonucuyla karşılaştır.',
          )}
        </p>
      )}
      {series.some((item) =>
        modes.every((mode) => item.scores[mode].invalid === item.scores[mode].total),
      ) && (
        <p className="lab-caution">
          {t(
            'One run has no valid replies in this selection. Its zero score reflects a response format failure. There is no valid edit to assess.',
            'Bu seçimde bir deneyin tüm yanıtları geçersiz. Sıfır puanın nedeni yanıt biçimi. Değerlendirilebilen bir değişiklik yok.',
          )}
        </p>
      )}
      <div
        className="lab-visual"
        ref={chart}
        tabIndex="-1"
        role="group"
        aria-label={t('Selected runs', 'Seçili deneyler')}
      >
        <ScoreChart {...{ series, metric, setMetric }} options={metricOptions} onPrices={showPricing} />
        <Deltas report={report} data={data} />
      </div>
      <section className="lab-card lab-table">
        <div className="lab-card-title">
          <h2>{t('Run breakdown', 'Deney ayrıntıları')}</h2>
          <small>
            {report.model} · {outputMode(t, report)}
          </small>
        </div>
        <table>
          <thead>
            <tr>
              {[
                t('Condition', 'Koşul'),
                t('Passed', 'Başarı'),
                t('Test hits', 'İlgili test'),
                t('Extra files', 'İlgisiz dosya'),
                !field && t('Invalid', 'Geçersiz'),
                t('Input', 'Girdi'),
                t('Output', 'Çıktı'),
                t('Median', 'Ortanca'),
                t('Est. cost', 'Tahmini tutar'),
              ]
                .filter(Boolean)
                .map((s) => (
                  <th key={s} scope="col">
                    {s}
                  </th>
                ))}
            </tr>
          </thead>
          <tbody>
            {modes.map((mode) => {
              const s = data.scores[mode];
              return (
                <tr key={mode}>
                  <th scope="row">{labels[mode]}</th>
                  <td data-label={t('Passed', 'Başarı')}>{ratio(s)}</td>
                  <td data-label={t('Tests', 'Testler')}>
                    {s.tests}/{s.total}
                  </td>
                  <td data-label={t('Extra files', 'İlgisiz dosya')}>{s.unrelated}</td>
                  {!field && <td data-label={t('Invalid', 'Geçersiz')}>{s.invalid}</td>}
                  <td data-label={t('Input', 'Girdi')}>{show(s.input)}</td>
                  <td data-label={t('Output', 'Çıktı')}>{show(s.output)}</td>
                  <td data-label={t('Median', 'Ortanca')}>{seconds(s.medianMs)}</td>
                  <td data-label={t('Est. cost', 'Tahmini tutar')}>{dollars(cost(s, ...rates))}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <details ref={ratePanel} className="lab-rates">
          <summary>{t('Estimate cost from token rates', 'Token fiyatlarıyla maliyet hesapla')}</summary>
          <p className="lab-note">
            {t(
              'Use your own USD rates per million tokens. Input and output are totals. Caching, tiered pricing and local compute are excluded. A dash means the rate or token count is missing.',
              'Milyon token başına kendi USD fiyatlarını gir. Girdi ve çıktı toplam değerlerdir. Önbellek, kademeli ücretler ve yerel işlem maliyeti hariçtir. Çizgi eksik veri anlamına gelir.',
            )}
          </p>
          <div className="lab-price-list">
            {series.map((item) => (
              <fieldset key={item.id}>
                <legend>{item.legend}</legend>
                <TokenPrices rates={item.rates} onChange={(next) => updateRates(item.id, next)} />
                {item.rates.every(Boolean) && (
                  <p className="lab-note" role="status">
                    <strong>
                      {t('Total', 'Toplam')} {dollars(runCost(item.scores, item.rates))}
                    </strong>
                    <br />
                    {modes
                      .map((m) => labels[m] + ' ' + dollars(cost(item.scores[m], ...item.rates)))
                      .join(' · ')}
                  </p>
                )}
              </fieldset>
            ))}
          </div>
        </details>
      </section>
      {options.length > 0 && (
        <MatchingRuns
          {...{ reports, selected, compare, filter, metric, setMetric, metricOptions, compareWith, label }}
          indices={[selected, ...options.map(({ i }) => i)]}
        />
      )}
      {series.length === 2 && <PairedTrials {...{ series, catalog, filter }} />}
      <Evidence {...{ report, catalog, filter }} />
      <div className="lab-foot">
        <small>
          {t(
            'Comparisons require the same tasks, revision, repeats and order seed. JSON saves the first run. Markdown includes both runs. Downloads cover every task.',
            'Karşılaştırma için görevler, sürüm, tekrar sayısı ve sıralama tohumu aynı olmalı. JSON ilk deneyi, Markdown her iki deneyi de tüm görevleriyle kaydeder.',
          )}
        </small>
        <button className="text-btn" onClick={() => onRun(field, filter || report.cases[0])}>
          {field ? t('Try another agent', 'Başka bir ajan dene') : t('Inspect prompts', 'İstekleri incele')}
          <ArrowRight size={14} />
        </button>
      </div>
    </div>
  );
}
