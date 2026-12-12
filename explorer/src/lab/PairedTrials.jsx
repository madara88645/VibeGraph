import { useState } from 'react';
import { useLocale } from '../i18n/locale';
import { isProject, keyFor, modes, names, pairTrials } from './experiment';

function Outcome({ row, passed, metric, field }) {
  const { t } = useLocale();
  const text =
    metric === 'solved'
      ? passed
        ? t('Passed', 'Geçti')
        : t('Failed', 'Kaldı')
      : passed
        ? t('Relevant', 'İlgili')
        : t('Missed', 'İlgisiz');
  if (!field && !row.edit) return <span className="lab-bad">{t('Invalid reply', 'Geçersiz yanıt')}</span>;
  return (
    <>
      <span className={passed ? 'lab-good' : 'lab-bad'}>{text}</span>
      {!field && (
        <small>{metric === 'tests' ? row.edit.test : row.edit.file + ' · LIMIT = ' + row.edit.value}</small>
      )}
      {field && metric === 'solved' && row.junit && (
        <small>
          JUnit · {row.junit.passed} / {row.junit.passed + row.junit.failed + row.junit.skipped}
        </small>
      )}
    </>
  );
}

export default function PairedTrials({ series, catalog, filter }) {
  const { t, language } = useLocale();
  const [metric, setMetric] = useState('solved');
  const [a, b] = series;
  const field = isProject(a.report);
  const labels = names(t);
  const { counts, differences } = pairTrials(a.report, b.report, metric, filter);
  const columns = {
    first: t('A only', 'Yalnız A'),
    second: t('B only', 'Yalnız B'),
    both: t('Both', 'İkisi de'),
    neither: t('Neither', 'Hiçbiri'),
  };
  return (
    <details className="lab-card lab-table lab-pairs">
      <summary>{t('Compare trial by trial', 'Deneme bazında karşılaştır')}</summary>
      <p className="lab-note">
        {t(
          'Each pair uses the same task, repeat and condition. Counts show which runs succeeded or picked a relevant test.',
          'Her çift aynı görev, tekrar ve koşulu paylaşır. Sayılar hangi deneyin başarılı olduğunu veya ilgili testi seçtiğini gösterir.',
        )}
      </p>
      <p className="lab-pair-legend">
        <span>
          <b className="lab-primary-series">A</b> {a.legend}
        </span>
        <span>
          <b className="lab-second-series">B</b> {b.legend}
        </span>
      </p>
      <div className="lab-card-title">
        <h3>{t('Paired results', 'Eşleşen sonuçlar')}</h3>
        <select
          aria-label={t('Outcome to compare', 'Karşılaştırılacak sonuç')}
          value={metric}
          onChange={(e) => setMetric(e.target.value)}
        >
          <option value="solved">{t('Success', 'Başarı')}</option>
          <option value="tests">{t('Test choice', 'Test seçimi')}</option>
        </select>
      </div>
      <table>
        <thead>
          <tr>
            <th scope="col">{t('Condition', 'Koşul')}</th>
            {Object.values(columns).map((title) => (
              <th key={title} scope="col">
                {title}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {modes.map((mode) => (
            <tr key={mode}>
              <th scope="row">{labels[mode]}</th>
              {Object.entries(columns).map(([key, title]) => (
                <td key={key} data-label={title}>
                  {counts[mode][key]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <h3 aria-live="polite">
        {t('Different outcomes', 'Farklı sonuçlar')} · {differences.length}
      </h3>
      {differences.length === 0 ? (
        <p className="lab-note">
          {t(
            'Every pair had the same outcome for this measure.',
            'Bu ölçüte göre her çiftte aynı sonuç alındı.',
          )}
        </p>
      ) : (
        <table className="lab-pair-differences">
          <thead>
            <tr>
              <th scope="col">{t('Task and repeat', 'Görev ve tekrar')}</th>
              <th scope="col">A</th>
              <th scope="col">B</th>
            </tr>
          </thead>
          <tbody>
            {differences.map(({ first, second, passedA }) => {
              const task = catalog.tasks.find((task) => task.id === first.caseId);
              return (
                <tr key={keyFor(first)}>
                  <th scope="row">
                    {field ? t('My project', 'Projem') : language === 'tr' ? task.titleTr : task.title} ·{' '}
                    {first.round}
                    <small>{labels[first.mode]}</small>
                  </th>
                  <td data-label="A">
                    <Outcome row={first} passed={passedA} {...{ metric, field }} />
                  </td>
                  <td data-label="B">
                    <Outcome row={second} passed={!passedA} {...{ metric, field }} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </details>
  );
}
