import { validatedCounts } from './junit';

// A matched block is one task, one agent and one repeat. Only a complete
// block contributes to differences, even if a run was stopped midway.
export const modes = ['prompt', 'brief', 'skill'];
export const format = 'vibegraph-lab/1';
export const isProject = (report) => report.format === 'vibegraph-field/1';
export const names = (t) => ({
  prompt: t('Prompt only', 'Yalın istek'),
  brief: t('With context', 'Bağlamla'),
  skill: t('Context + skill', 'Bağlam + beceri'),
});
export const solved = (row) => row.checks === 4;
export const keyFor = ({ caseId, round, mode }) => [caseId, round, mode].join('/');
const count = (x, min, max) => Number.isInteger(x) && x >= min && x <= max;
export const validLabel = (x) =>
  typeof x === 'string' && !!x.trim() && x.length <= 120 && !/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(x);
const metric = (x) => x === null || count(x, 0, 1e9);

export function schedule({ cases, repeats, seed }) {
  const plan = [];
  for (let turn = 0; turn < repeats; turn++) {
    for (let offset = 0; offset < cases.length; offset++) {
      const index = (offset + turn + seed) % cases.length;
      const direction = (Math.floor(seed / 3) + Math.floor(turn / 3)) % 2 ? -1 : 1;
      for (let step = 0; step < 3; step++) {
        const position = (seed + index + turn + direction * step + 3) % 3;
        plan.push({ caseId: cases[index], round: turn + 1, mode: modes[position] });
      }
    }
  }
  return plan;
}

export function packageText(task, mode, catalog) {
  return [
    task.request,
    mode !== 'prompt' && task.brief,
    mode === 'skill' && catalog.skill,
    catalog.instructions,
  ]
    .filter(Boolean)
    .join('\n\n');
}

// Use the same four-character approximation as the brief writer. This
// excludes provider message wrappers. The response allowance is per request.
export function forecast(catalog, provider, remaining) {
  const allowance = catalog.outputLimits?.[provider];
  if (!remaining.length || !count(allowance, 1, 1e6)) return null;
  const input = remaining.reduce((sum, { caseId, mode }) => {
    const task = catalog.tasks.find((item) => item.id === caseId);
    return sum + Math.ceil((catalog.system.length + packageText(task, mode, catalog).length) / 4);
  }, 0);
  return { input, output: allowance * remaining.length };
}

function fail() {
  throw new Error('Invalid experiment');
}

// Copy only fields that are part of the public exchange format. Do not retain
// arbitrary fields in an import and later re-export them with a report.
export function cleanRow(row, identity, catalog, field = false) {
  const { caseId, mode, round } = identity;
  if (
    !row ||
    row.caseId !== caseId ||
    row.mode !== mode ||
    row.round !== round ||
    !count(row.elapsedMs, 0, 1e9) ||
    !metric(row.inputTokens) ||
    !metric(row.outputTokens) ||
    !count(row.checks, 0, 4) ||
    typeof row.testOk !== 'boolean' ||
    typeof row.fileOk !== 'boolean'
  )
    fail();
  const base = {
    caseId,
    mode,
    round,
    elapsedMs: row.elapsedMs,
    inputTokens: row.inputTokens,
    outputTokens: row.outputTokens,
    checks: row.checks,
    fileOk: row.fileOk,
    testOk: row.testOk,
  };
  if (field) {
    if (
      ![0, 4].includes(row.checks) ||
      !count(row.unrelated, 0, 100000) ||
      row.fileOk !== (row.unrelated === 0)
    )
      fail();
    if (row.junit !== undefined) {
      const junit = validatedCounts(row.junit);
      if ((junit.failed || junit.skipped) && row.checks === 4) fail();
      return { ...base, unrelated: row.unrelated, junit };
    }
    return { ...base, unrelated: row.unrelated };
  }
  const task = catalog.tasks.find((c) => c.id === caseId);
  if (!task) fail();
  if (row.edit === null) {
    if (row.checks || row.testOk || row.fileOk) fail();
    return { ...base, edit: null };
  }
  const { file, value, test } = row.edit || {};
  if (
    !task.files.includes(file) ||
    !task.tests.includes(test) ||
    !count(value, 1, 1000) ||
    (row.checks === 4 && !row.fileOk)
  )
    fail();
  // Recompute the score locally from the server's fixed, compressed rubric.
  // An imported label or elapsed time remains an unverified observation.
  const rule = catalog.rubric[caseId];
  const checks = rule.ranges[file].find(([upper]) => value <= upper)?.[1];
  if (checks !== row.checks || row.testOk !== (test === rule.test) || row.fileOk !== (file === rule.target))
    fail();
  return { ...base, edit: { file, value, test } };
}

function cleanRunner(runner) {
  if (!runner || typeof runner !== 'object') fail();
  const { threads, contextSize, maxTokens, temperature, topP, nodeLlamaCpp } = runner;
  if (
    !count(threads, 1, 4096) ||
    !count(contextSize, 1, 1e8) ||
    !count(maxTokens, 1, contextSize) ||
    !Number.isFinite(temperature) ||
    temperature < 0 ||
    temperature > 100 ||
    !Number.isFinite(topP) ||
    topP < 0 ||
    topP > 1 ||
    typeof nodeLlamaCpp !== 'string' ||
    !/^[0-9A-Za-z.+-]{1,40}$/.test(nodeLlamaCpp)
  )
    fail();
  return { threads, contextSize, maxTokens, temperature, topP, nodeLlamaCpp };
}

const progressFormat = 'vibegraph-progress/1';

export function saveProgress(current) {
  return JSON.stringify({ ...current, format: progressFormat }, null, 2) + '\n';
}

export function importProgress(raw, catalog) {
  return readReport(raw, catalog, true);
}

export function importReport(raw, catalog) {
  return readReport(raw, catalog, false);
}

function readReport(raw, catalog, partial) {
  if (typeof raw !== 'string' || raw.length > 256 * 1024) fail();
  const report = JSON.parse(raw);
  const { revision, cases, repeats, seed, model, provider, rows } = report;
  if (partial) {
    if (
      report.format !== progressFormat ||
      ![1, 3, 5].includes(repeats) ||
      !Object.hasOwn(catalog.outputLimits || {}, provider) ||
      report.ggufSha256 !== undefined ||
      !['object', 'prompt'].includes(report.decoding ?? 'prompt') ||
      (catalog.responseModes && catalog.responseModes[provider] !== decoding(report))
    )
      fail();
    report.format = format;
  }
  const field = isProject(report);
  if (
    !validLabel(model) ||
    !validLabel(provider) ||
    !count(repeats, 1, 5) ||
    !count(seed, 0, 65535) ||
    !Array.isArray(rows) ||
    !Array.isArray(cases) ||
    !cases.length ||
    new Set(cases).size !== cases.length
  )
    fail();
  if (field) {
    if (
      cases.length !== 1 ||
      cases[0] !== 'project' ||
      !validLabel(revision) ||
      !validLabel(report.study) ||
      provider !== 'manual' ||
      !/^task-[0-9a-f]{16}$/.test(report.study) ||
      parseInt(report.study.slice(-4), 16) !== seed
    )
      fail();
  } else if (
    report.format !== format ||
    revision !== catalog.revision ||
    !cases.every((id) => catalog.tasks.some((task) => task.id === id))
  )
    fail();
  const plan = schedule(report);
  if (partial ? !rows.length || rows.length >= plan.length : rows.length !== plan.length) fail();
  const result = {
    format: report.format,
    revision,
    cases,
    repeats,
    seed,
    model,
    provider,
    rows: rows.map((row, i) => cleanRow(row, plan[i], catalog, field)),
  };
  if (field) result.study = report.study;
  if (report.decoding !== undefined) {
    if (field || !['schema', 'object', 'prompt'].includes(report.decoding)) fail();
    result.decoding = report.decoding;
  }
  if (report.ggufSha256 !== undefined) {
    if (field || typeof report.ggufSha256 !== 'string' || !/^[0-9a-f]{64}$/.test(report.ggufSha256)) fail();
    result.ggufSha256 = report.ggufSha256;
  }
  if (report.runner !== undefined) {
    if (!result.ggufSha256) fail();
    result.runner = cleanRunner(report.runner);
  }
  return result;
}

export const decoding = (report) => (isProject(report) ? 'manual' : report.decoding || 'prompt');

export function comparable(left, right) {
  return (
    left.format === right.format &&
    left.revision === right.revision &&
    left.study === right.study &&
    left.seed === right.seed &&
    left.repeats === right.repeats &&
    left.cases.join('/') === right.cases.join('/')
  );
}

// Equal totals can hide completely different successes. Reports arrive in
// validated execution order, so each pair must have exactly the same identity.
export function pairTrials(left, right, metric, filter = '') {
  if (!comparable(left, right) || left.rows.length !== right.rows.length) fail();
  if (metric !== 'solved' && metric !== 'tests') fail();
  const hit = metric === 'solved' ? solved : (row) => row.testOk;
  const counts = Object.fromEntries(
    modes.map((mode) => [mode, { first: 0, second: 0, both: 0, neither: 0 }]),
  );
  const differences = [];
  left.rows.forEach((a, i) => {
    const b = right.rows[i];
    if (keyFor(a) !== keyFor(b)) fail();
    if (filter && a.caseId !== filter) return;
    const passedA = hit(a);
    const passedB = hit(b);
    const label = passedA === passedB ? (passedA ? 'both' : 'neither') : passedA ? 'first' : 'second';
    counts[a.mode][label]++;
    if (passedA !== passedB) differences.push({ first: a, second: b, passedA });
  });
  return { counts, differences };
}

function median(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return (sorted[Math.floor((values.length - 1) / 2)] + sorted[Math.floor(values.length / 2)]) / 2;
}

function sum(rows, key) {
  if (!rows.length || rows.some((r) => r[key] == null)) return null;
  return rows.reduce((n, r) => n + r[key], 0);
}

export function summarize(report, filter = '') {
  const blocks = [];
  const all = report.rows;
  for (let i = 0; i + 2 < all.length; i += 3) {
    if (!filter || all[i].caseId === filter) {
      blocks.push(Object.fromEntries(all.slice(i, i + 3).map((r) => [r.mode, r])));
    }
  }
  const scores = {};
  for (const mode of modes) {
    const rows = blocks.map((b) => b[mode]);
    scores[mode] = {
      total: rows.length,
      solved: rows.filter(solved).length,
      tests: rows.filter((r) => r.testOk).length,
      invalid: rows.filter((r) => r.edit === null).length,
      unrelated: rows.reduce((n, r) => n + (r.unrelated ?? Number(r.edit !== null && !r.fileOk)), 0),
      input: sum(rows, 'inputTokens'),
      output: sum(rows, 'outputTokens'),
      medianMs: median(rows.map((r) => r.elapsedMs)),
    };
  }
  const deltas = modes.slice(1).map((mode, i) => {
    const before = modes[i];
    const wins = blocks.filter((b) => solved(b[mode]) && !solved(b[before])).length;
    const losses = blocks.filter((b) => !solved(b[mode]) && solved(b[before])).length;
    const points = blocks.length ? (100 * (wins - losses)) / blocks.length : null;
    const testDelta = scores[mode].tests - scores[before].tests;
    const inputDelta =
      scores[mode].input === null || scores[before].input === null
        ? null
        : scores[mode].input - scores[before].input;
    return { before, mode, wins, losses, ties: blocks.length - wins - losses, points, testDelta, inputDelta };
  });
  return { blocks, scores, deltas };
}

export function cost(score, inputRate, outputRate) {
  if (score.input === null || score.output === null) return null;
  const rates = [inputRate, outputRate];
  if (
    !rates.every(
      (r) => typeof r === 'string' && r.trim() !== '' && Number.isFinite(+r) && +r >= 0 && +r <= 1e6,
    )
  )
    return null;
  return (score.input * Number(inputRate) + score.output * Number(outputRate)) / 1e6;
}

export function runCost(scores, rates) {
  const amounts = modes.map((m) => cost(scores[m], ...rates));
  return amounts.includes(null) ? null : amounts.reduce((sum, n) => sum + n, 0);
}

export function seconds(ms) {
  return ms === null ? '—' : (ms / 1000).toFixed(2) + ' s';
}

export function dollars(amount) {
  return amount === null ? '—' : amount > 0 && amount < 0.0001 ? '<$0.0001' : '$' + amount.toFixed(4);
}

// A local checksum prevents accidental comparisons between different prompts.
// It is neither an authentication mechanism nor a substitute for a Git revision.
export function studyLabel(values) {
  let hash = 14695981039346656037n;
  for (const byte of new TextEncoder().encode(JSON.stringify(values))) {
    hash = BigInt.asUintN(64, (hash ^ BigInt(byte)) * 1099511628211n);
  }
  return 'task-' + hash.toString(16).padStart(16, '0');
}

export function fieldPrompt(settings, mode) {
  return [
    settings.goal,
    settings.rules,
    mode !== 'prompt' && settings.context,
    mode === 'skill' && settings.skill,
  ]
    .filter(Boolean)
    .join('\n\n');
}
