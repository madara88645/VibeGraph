import { cleanRow, schedule, studyLabel, validLabel } from './experiment';

// A private study contains the prompt text needed to continue a field
// experiment. Never put these fields in a shareable measurement report.
const version = 'vibegraph-private-study/1';
export const studyLimit = 512 * 1024;
const limits = { goal: 2000, rules: 1500, context: 24000, skill: 24000 };

export function validSettings(settings) {
  return Boolean(
    settings &&
    validLabel(settings.model) &&
    validLabel(settings.revision) &&
    [1, 3, 5].includes(settings.repeats) &&
    Object.entries(limits).every(([key, max]) => {
      const text = settings[key];
      return typeof text === 'string' && text.trim() && text.length <= max;
    }),
  );
}

export function startStudy({ model, revision, goal, rules, context, skill, repeats }) {
  const study = studyLabel([revision.trim(), goal, rules, context, skill]);
  return {
    provider: 'manual',
    format: 'vibegraph-field/1',
    cases: ['project'],
    seed: parseInt(study.slice(-4), 16),
    revision: revision.trim(),
    model: model.trim(),
    study,
    repeats,
    rows: [],
  };
}

function validate(settings, rows) {
  if (!validSettings(settings) || !Array.isArray(rows)) throw new Error('Invalid study');
  const { model, revision, goal, rules, context, skill, repeats } = settings;
  const fields = { model, revision, goal, rules, context, skill, repeats };
  const report = startStudy(fields);
  const plan = schedule(report);
  if (rows.length >= plan.length) throw new Error('Completed or invalid study');
  report.rows = rows.map((row, i) => cleanRow(row, plan[i], null, true));
  // Catch accidental file changes. This local checksum cannot establish trust.
  const checksum = studyLabel([fields, report.rows]);
  return { settings: fields, report, checksum };
}

export function saveStudy(settings, rows) {
  const checked = validate(settings, rows);
  return (
    JSON.stringify(
      {
        format: version,
        settings: checked.settings,
        rows: checked.report.rows,
        checksum: checked.checksum,
      },
      null,
      2,
    ) + '\n'
  );
}

export function readStudy(raw) {
  if (typeof raw !== 'string' || raw.length > studyLimit) throw new Error('Invalid study');
  const data = JSON.parse(raw);
  if (data?.format !== version) throw new Error('Unexpected file type');
  const checked = validate(data.settings, data.rows);
  if (checked.checksum !== data.checksum) throw new Error('Study changed');
  return checked;
}
