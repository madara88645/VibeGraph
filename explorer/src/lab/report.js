import {
  pairTrials,
  decoding,
  cost,
  dollars,
  runCost,
  isProject,
  modes,
  names,
  seconds,
  summarize,
} from './experiment';

export const isRate = (metric) => metric === 'solved' || metric === 'tests';
export const measure = ({ scores, rates }, mode, metric) =>
  metric === 'cost' ? cost(scores[mode], ...rates) : scores[mode][metric];
export function displayValue(value, metric, total) {
  if (isRate(metric)) return value + ' / ' + total;
  if (metric === 'input') return show(value);
  return metric === 'cost' ? dollars(value) : seconds(value);
}

export function outputMode(t, report) {
  return {
    schema: t('JSON schema', 'JSON şeması'),
    object: t('Provider JSON', 'Sağlayıcı JSON'),
    prompt: t('Prompted JSON', 'Metinle JSON'),
    manual: t('Agent session', 'Ajan oturumu'),
  }[decoding(report)];
}

export function labelSource(t, source) {
  return {
    sample: t('Local recording', 'Yerel ölçüm'),
    live: t('Live run', 'Canlı deney'),
    restored: t('Restored run', 'Sürdürülen deney'),
    import: t('Imported', 'Yüklendi'),
    manual: t('Self-reported', 'Elle girildi'),
  }[source];
}
export const ratio = (v) => v.solved + '/' + v.total;
export const show = (n) => (n == null ? '—' : String(n));

export function runnerSummary(t, runner) {
  return [
    'node-llama-cpp ' + runner.nodeLlamaCpp,
    'CPU × ' + runner.threads,
    t('Context', 'Bağlam') + ' ' + runner.contextSize,
    t('Max output', 'Çıktı sınırı') + ' ' + runner.maxTokens,
    'temperature ' + runner.temperature,
    'top-p ' + runner.topP,
  ].join(' · ');
}

const safe = (s) => s.replace(/[`|<>[\]\\*_!#~=]/g, '\\$&');

export function markdown(report, rates, t, source) {
  const { scores, deltas } = summarize(report);
  const title = names(t);
  return [
    '# VibeGraph · Agent Lab',
    '',
    [safe(report.model), safe(report.provider), labelSource(t, source), outputMode(t, report)].join(' · '),
    [
      safe(report.revision),
      report.cases.join(', '),
      '× ' + report.repeats,
      t('Order seed', 'Sıralama tohumu') + ' ' + report.seed,
    ].join(' · '),
    '',
    ...(isProject(report) ? [report.study, ''] : []),
    ...(report.runner ? [runnerSummary(t, report.runner), ''] : []),
    ...(report.ggufSha256 ? ['GGUF SHA-256 · ' + report.ggufSha256, ''] : []),
    isProject(report)
      ? t('Acceptance tests were recorded manually.', 'Kabul testi sonuçları elle girildi.')
      : t(
          'Each repair must pass four behavioral checks. Invalid replies count as failures.',
          'Her düzeltme dört davranış kontrolünü de geçmeli. Geçersiz yanıtlar başarısız sayılır.',
        ),
    '',
    t(
      '| Condition | Pass | Relevant test | Unrelated files | Invalid | Input | Output | Median time | Approx. USD |',
      '| Koşul | Başarı | İlgili test | İlgisiz dosya | Geçersiz | Girdi | Çıktı | Ortanca süre | Tahmini USD |',
    ),
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- |',
    ...modes.map((mode) => {
      const s = scores[mode];
      return (
        '| ' +
        [
          title[mode],
          ratio(s),
          s.tests + '/' + s.total,
          s.unrelated,
          isProject(report) ? '—' : s.invalid,
          show(s.input),
          show(s.output),
          seconds(s.medianMs),
          dollars(cost(s, ...rates)),
        ].join(' | ') +
        ' |'
      );
    }),
    '',
    ...deltas.map(
      (d) =>
        title[d.before] +
        ' → ' +
        title[d.mode] +
        ' · ' +
        d.wins +
        t(' gains, ', ' kazanım, ') +
        d.losses +
        t(' losses, ', ' kayıp, ') +
        d.ties +
        t(' ties', ' eşit'),
    ),
    '',
    ...(modes.every((m) => cost(scores[m], ...rates) === null)
      ? []
      : [
          t('USD per million tokens, input / output', 'Milyon token başına USD, girdi / çıktı') +
            ' · ' +
            rates.map(Number).join(' / '),
          '',
          t('Estimated cost across all three conditions', 'Üç koşulun toplam tahmini tutarı') +
            ' · ' +
            dollars(runCost(scores, rates)),
          '',
        ]),
    t(
      'This describes these tasks and settings only. Repeats of the same task are not independent tasks.',
      'Sonuçlar yalnızca bu görevler ve ayarlar için geçerli. Aynı görevin tekrarları bağımsız görevler sayılmaz.',
    ),
    '',
  ].join('\n');
}

export function seriesMarkdown(series, t) {
  const reports = series.map((item) => markdown(item.report, item.rates, t, item.source)).join('\n---\n\n');
  if (series.length < 2) return reports;
  const [a, b] = series;
  const labels = names(t);
  const lines = [
    reports,
    '## ' + t('Paired results', 'Eşleşen sonuçlar'),
    '',
    'A · ' + safe(a.legend),
    '',
    'B · ' + safe(b.legend),
    '',
    t('Pairs share a task, repeat and condition.', 'Her çift aynı görev, tekrar ve koşulu paylaşır.'),
    '',
    t(
      '| Outcome | Condition | A only | B only | Both | Neither |',
      '| Sonuç | Koşul | Yalnız A | Yalnız B | İkisi de | Hiçbiri |',
    ),
    '| --- | --- | --- | --- | --- | --- |',
  ];
  for (const metric of ['solved', 'tests']) {
    const { counts } = pairTrials(a.report, b.report, metric);
    const outcome = metric === 'solved' ? t('Success', 'Başarı') : t('Test choice', 'Test seçimi');
    for (const mode of modes) {
      const { first, second, both, neither } = counts[mode];
      lines.push('| ' + [outcome, labels[mode], first, second, both, neither].join(' | ') + ' |');
    }
  }
  return lines.join('\n') + '\n';
}
