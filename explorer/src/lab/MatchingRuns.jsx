import { useLocale } from '../i18n/locale';
import { decoding, modes, names, summarize } from './experiment';
import { displayValue, measure, outputMode } from './report';

export default function MatchingRuns({
  reports,
  selected,
  compare,
  filter,
  metric,
  setMetric,
  metricOptions,
  compareWith,
  label,
  indices,
}) {
  const { t } = useLocale();
  const labels = names(t);
  const formats = [...new Set(indices.map((i) => decoding(reports[i].report)))];
  return (
    <details className="lab-card lab-table lab-matching">
      <summary>
        {t('All matching runs', 'Tüm eşleşen deneyler')} · {indices.length}
      </summary>
      <p className="lab-note">
        {t(
          'The chart and these tables follow the same metric and exercise filter. Compare within one response format. Timing varies with hardware and network conditions.',
          'Grafik ve tablolar aynı ölçütü ve görev filtresini kullanır. Aynı yanıt biçimi içinde karşılaştır. Süreler donanım ve ağ koşullarına göre değişir.',
        )}
      </p>
      <div className="lab-card-title">
        <h3>{metricOptions[metric][1]}</h3>
        <select
          aria-label={t('Table metric', 'Tablo ölçütü')}
          value={metric}
          onChange={(e) => setMetric(e.target.value)}
        >
          {Object.entries(metricOptions).map(([key, [text]]) => (
            <option key={key} value={key}>
              {text}
            </option>
          ))}
        </select>
      </div>
      {formats.map((format) => {
        const group = indices.filter((i) => decoding(reports[i].report) === format);
        const title = outputMode(t, reports[group[0]].report);
        return (
          <table key={format}>
            <caption>{title}</caption>
            <thead>
              <tr>
                <th scope="col">{t('Run', 'Deney')}</th>
                {modes.map((m) => (
                  <th scope="col" key={m}>
                    {labels[m]}
                  </th>
                ))}
                <th scope="col">{t('Chart', 'Grafik')}</th>
              </tr>
            </thead>
            <tbody>
              {group.map((i) => {
                const { report, rates = ['', ''] } = reports[i];
                const { scores } = summarize(report, filter);
                const name = label(i).replace(' · ' + title, '');
                return (
                  <tr key={i}>
                    <th scope="row">{name}</th>
                    {modes.map((m) => (
                      <td key={m} data-label={labels[m]}>
                        {displayValue(measure({ scores, rates }, m, metric), metric, scores[m].total)}
                      </td>
                    ))}
                    <td data-label={t('Chart', 'Grafik')}>
                      {i === selected || i === compare ? (
                        <span className={i === selected ? 'lab-primary-series' : 'lab-second-series'}>
                          {i === selected ? t('First run', 'İlk deney') : t('Second run', 'İkinci deney')}
                        </span>
                      ) : (
                        <button
                          className="text-btn"
                          aria-label={t('Compare with ', 'Şununla karşılaştır ') + label(i)}
                          onClick={() => compareWith(i)}
                        >
                          {t('Compare', 'Karşılaştır')}
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        );
      })}
    </details>
  );
}
