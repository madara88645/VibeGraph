import { describe, it, expect } from 'vitest';
import reference from '../../../app/lab/samples/qwen-1.5b.json';
import {
  cleanRow,
  comparable,
  cost,
  dollars,
  fieldPrompt,
  forecast,
  importProgress,
  saveProgress,
  importReport,
  keyFor,
  modes,
  packageText,
  pairTrials,
  schedule,
  seconds,
  studyLabel,
  summarize,
} from './experiment';
import { markdown, seriesMarkdown } from './report';

const en = (english) => english;
const task = {
  id: 'checkout',
  request: 'Work on these files.',
  brief: 'Checkout graph',
  files: ['pricing.py', 'business.py'],
  tests: ['invoice.py', 'retail.py'],
};
const catalog = {
  revision: '12345',
  tasks: [task],
  skill: 'Trace skill',
  instructions: 'Only JSON',
  rubric: {
    checkout: {
      test: 'retail.py',
      target: 'pricing.py',
      ranges: {
        'pricing.py': [
          [99, 3],
          [100, 4],
          [101, 3],
          [1000, 2],
        ],
        'business.py': [
          [299, 1],
          [1000, 2],
        ],
      },
    },
  },
};
const makeReport = () => {
  const meta = {
    format: 'vibegraph-lab/1',
    provider: 'external',
    model: 'Example',
    cases: ['checkout'],
    repeats: 2,
    seed: 42,
    revision: catalog.revision,
  };
  return {
    ...meta,
    rows: schedule(meta).map((id) => ({
      ...id,
      checks: 4,
      testOk: true,
      fileOk: true,
      inputTokens: 1234,
      outputTokens: 43,
      elapsedMs: 111,
      edit: { file: 'pricing.py', test: 'retail.py', value: 100 },
    })),
  };
};
const read = (report) => importReport(JSON.stringify(report), catalog);

describe('Matched trials', () => {
  it('uses the same shuffled order as the Python runner that created the shipped measurements', () => {
    expect(schedule(reference).map(keyFor)).toEqual(reference.rows.map(keyFor));
    expect(reference.rows).toHaveLength(27);
  });
  it.each([0, 1, 5, 41, 65535])(
    'balances the three positions and preserves case identity for seed %i',
    (seed) => {
      const cases = ['a', 'b', 'c'];
      const rows = schedule({ cases, repeats: 3, seed });
      expect(new Set(rows.map(keyFor)).size).toBe(27);
      for (const id of cases) {
        const block = rows.filter((r) => r.caseId === id);
        for (let i = 0; i < 3; i++) {
          expect(new Set([block[i].mode, block[i + 3].mode, block[i + 6].mode])).toEqual(new Set(modes));
        }
      }
    },
  );
  it('includes the base task and exact mode-specific instructions only', () => {
    expect(modes.map((m) => packageText(task, m, catalog))).toEqual([
      'Work on these files.\n\nOnly JSON',
      'Work on these files.\n\nCheckout graph\n\nOnly JSON',
      'Work on these files.\n\nCheckout graph\n\nTrace skill\n\nOnly JSON',
    ]);
  });
  it('uses the provider-specific allowance for remaining requests only', () => {
    const preview = { ...catalog, system: 'System', outputLimits: { a: 1024, b: 160 } };
    const left = makeReport().rows.slice(3);
    const input = left.reduce(
      (n, row) => n + Math.ceil(('System' + packageText(task, row.mode, preview)).length / 4),
      0,
    );
    expect(forecast(preview, 'a', left)).toEqual({ input, output: 3072 });
    expect(forecast(preview, 'b', left)).toEqual({ input, output: 480 });
    expect(forecast(preview, 'missing', left)).toBeNull();
    expect(forecast(preview, 'b', [])).toBeNull();
  });
  it('separates success, transitions, targeted tests, missing data and median time', () => {
    const run = makeReport();
    const find = (round, mode) => run.rows.find((r) => r.round === round && r.mode === mode);
    Object.assign(find(1, 'prompt'), {
      checks: 0,
      fileOk: false,
      edit: null,
      testOk: false,
      inputTokens: null,
    });
    Object.assign(find(2, 'brief'), {
      checks: 1,
      fileOk: false,
      edit: { file: 'business.py', test: 'retail.py', value: 5 },
    });
    find(2, 'skill').elapsedMs = 343;
    const { scores, deltas } = summarize(read(run));
    expect(scores.prompt).toMatchObject({
      solved: 1,
      total: 2,
      tests: 1,
      invalid: 1,
      unrelated: 0,
      input: null,
      output: 86,
    });
    expect(scores.brief).toMatchObject({ solved: 1, tests: 2, invalid: 0, unrelated: 1, input: 2468 });
    expect(scores.skill).toMatchObject({ solved: 2, medianMs: 227 });
    expect(deltas[0]).toMatchObject({
      wins: 1,
      losses: 1,
      ties: 0,
      points: 0,
      testDelta: 1,
      inputDelta: null,
    });
    expect(deltas[1]).toMatchObject({ wins: 1, losses: 0, ties: 1, points: 50 });
    expect(summarize({ ...run, rows: run.rows.slice(0, -1) }).blocks).toHaveLength(1);
  });
  it('filters by the chosen task without combining repeat counts', () => {
    expect(summarize(reference, 'export').scores.prompt).toMatchObject({ total: 3, solved: 3 });
    expect(summarize(reference, 'checkout').scores.brief).toMatchObject({ total: 3, solved: 0 });
    expect(summarize(reference).scores.skill.total).toEqual(9);
  });
  it('requires matching versions, cases, seeds and repeats, while allowing another agent', () => {
    const run = makeReport();
    expect(comparable(run, { ...run, model: 'Another', provider: 'another' })).toBe(true);
    for (const change of [
      { revision: '2' },
      { seed: 0 },
      { cases: ['export'] },
      { repeats: 1 },
      { study: 'X' },
      { format: 'vibegraph-field/1' },
    ]) {
      expect(comparable(run, { ...run, ...change })).toBe(false);
    }
  });
  it('keeps unknown token counts distinct from zero, and uses separate USD rates per million', () => {
    expect(cost({ input: 320000, output: 30000 }, '1.25', '10')).toBeCloseTo(0.7);
    expect(cost({ input: 10, output: 10 }, '0', '0')).toBe(0);
    for (const r of ['', ' ', '-1', 'NaN', 'Infinity', '1000001']) {
      expect(cost({ input: 0, output: 0 }, r, '1')).toBeNull();
    }
    expect(cost({ input: null, output: 20 }, '0', '1')).toBeNull();
    expect(dollars(null)).toBe('—');
    expect(seconds(null)).toBe('—');
    expect(dollars(1e-8)).toBe('<$0.0001');
    expect(seconds(3100)).toBe('3.10 s');
  });
});

describe('Report exchange', () => {
  const runner = {
    threads: 3,
    contextSize: 2048,
    maxTokens: 160,
    temperature: 0.2,
    topP: 0.95,
    nodeLlamaCpp: '3.22.4',
  };
  const ggufSha256 = 'a'.repeat(64);
  it('round-trips only reviewed local runtime metadata and includes it in Markdown', () => {
    const run = { ...makeReport(), ggufSha256, runner, decoding: 'schema' };
    const safe = read({ ...run, runner: { ...runner, localPath: '/private' } });
    expect(safe).toEqual(run);
    const md = markdown(safe, ['', ''], en, 'import');
    expect(md).toContain('node-llama-cpp 3.22.4');
    expect(md).toContain(ggufSha256);
    expect(md).toContain('JSON schema');
    expect(md).not.toContain('private');
  });
  it.each([
    { threads: 0 },
    { maxTokens: 2049 },
    { contextSize: -1 },
    { topP: 1.1 },
    { temperature: '0.2' },
    { nodeLlamaCpp: '<img>' },
    { nodeLlamaCpp: 'a'.repeat(41) },
    { nodeLlamaCpp: [1] },
  ])('rejects invalid runner details %o', (extra) => {
    expect(() => read({ ...makeReport(), ggufSha256, runner: { ...runner, ...extra } })).toThrow();
  });
  it('requires a valid GGUF checksum when supplying a runner', () => {
    expect(() => read({ ...makeReport(), runner })).toThrow();
    expect(() => read({ ...makeReport(), ggufSha256: 'x'.repeat(64) })).toThrow();
  });
  it('sanitizes both the top level and individual observations before export', () => {
    const run = makeReport();
    const edited = structuredClone(run);
    edited.system = 'sensitive text';
    edited.rows[0].prompt = 'sensitive text';
    edited.rows[0].edit.auth = 'sensitive text';
    expect(read(edited)).toEqual(run);
    const md = markdown(read(edited), ['1', '2'], en, 'import');
    expect(md).toContain('Imported');
    expect(md).toContain('2/2');
    expect(md).toContain('$0.0026');
    expect(md).not.toContain('sensitive text');
  });
  it.each([
    ['unexpected decoding policy', (r) => (r.decoding = 'other')],
    ['unexpected version', (r) => (r.revision = 'old')],
    ['wrong protocol', (r) => (r.format = 'vibegraph-lab/0')],
    ['partial run', (r) => r.rows.pop()],
    ['missing repeat', (r) => (r.repeats = 0)],
    ['oversized repeat count', (r) => (r.repeats = 999)],
    ['missing seed', (r) => (r.seed = null)],
    ['unknown task', (r) => (r.cases = ['missing'])],
    ['repeated task', (r) => r.cases.push('checkout')],
    ['shuffled trials', (r) => r.rows.reverse()],
    ['wrong identity', (r) => (r.rows[0].caseId = 'export')],
    ['bogus test', (r) => (r.rows[0].edit.test = 'elsewhere.py')],
    ['unknown file', (r) => (r.rows[0].edit.file = 'elsewhere.py')],
    ['bad elapsed time', (r) => (r.rows[0].elapsedMs = -1)],
    ['string tokens', (r) => (r.rows[0].inputTokens = '1')],
    ['bad round', (r) => (r.rows[0].round = true)],
    ['made-up test result', (r) => (r.rows[0].testOk = false)],
    ['made-up score', (r) => (r.rows[0].checks = 3)],
    ['made-up success', (r) => (r.rows[0].edit.value = 99)],
    ['incorrect choice', (r) => (r.rows[0].edit = null)],
    ['out of range', (r) => (r.rows[0].edit.value = 1e5)],
    ['empty label', (r) => (r.model = ' ')],
    ['direction override', (r) => (r.provider = 'ok\u202ebad')],
    ['extra line', (r) => (r.model = 'ok\nbad')],
  ])('rejects %s', (_, fn) => {
    const run = makeReport();
    fn(run);
    expect(() => read(run)).toThrow();
  });
  it('allows only a validated prefix in a model checkpoint, never in a completed result', () => {
    const run = makeReport();
    run.repeats = 1;
    run.rows = run.rows.slice(0, 1);
    const current = { ...catalog, outputLimits: { external: 1024 }, responseModes: { external: 'prompt' } };
    const raw = saveProgress(run);
    expect(importProgress(raw, current)).toEqual(run);
    expect(() => importReport(raw, current)).toThrow();
    expect(() => importProgress(JSON.stringify(run), current)).toThrow();
    for (const wrong of [
      { rows: [] },
      { rows: makeReport().rows.slice(0, 3) },
      { rows: [makeReport().rows[1]] },
      { rows: [{ ...run.rows[0], checks: 2 }] },
      { repeats: 2 },
      { revision: 'stale' },
      { provider: 'other' },
      { decoding: 'schema' },
      { decoding: 'object' },
      { ggufSha256: 'a'.repeat(64) },
    ])
      expect(() => importProgress(saveProgress({ ...run, ...wrong }), current)).toThrow();
  });
  it('rejects non-JSON and oversized files', () => {
    expect(() => importReport('x'.repeat(262145), catalog)).toThrow();
    expect(() => importReport('{}', catalog)).toThrow();
    expect(() => importReport('bad', catalog)).toThrow();
  });
  it('retains invalid replies as failures and exact-file failures as separate metrics', () => {
    const r = makeReport().rows[0];
    const edit = { file: 'pricing.py', value: 101, test: 'invoice.py' };
    expect(cleanRow({ ...r, edit, checks: 3, testOk: false }, r, catalog)).toMatchObject({
      checks: 3,
      fileOk: true,
      testOk: false,
    });
    expect(cleanRow({ ...r, edit: null, checks: 0, fileOk: false, testOk: false }, r, catalog)).toMatchObject(
      { checks: 0, edit: null },
    );
  });
  it('never executes or embeds an imported model label as Markdown markup', () => {
    const run = makeReport();
    run.model = '![img](https://example.invalid) <script>';
    const md = markdown(read(run), ['', ''], en, 'import');
    expect(md).not.toContain('![img]');
    expect(md).not.toContain('<script>');
  });
});

describe('External agent sessions', () => {
  it('uses a stable UTF-8 study identifier and holds the acceptance criteria constant', () => {
    const settings = { goal: 'Bug', rules: 'Tests', context: 'Akış', skill: 'Beceri' };
    expect(modes.map((mode) => fieldPrompt(settings, mode))).toEqual([
      'Bug\n\nTests',
      'Bug\n\nTests\n\nAkış',
      'Bug\n\nTests\n\nAkış\n\nBeceri',
    ]);
    const a = studyLabel(Object.values(settings));
    expect(a).toMatch(/^task-[0-9a-f]{16}$/);
    expect(studyLabel(Object.values({ ...settings }))).toBe(a);
    expect(studyLabel(Object.values({ ...settings, context: 'Other' }))).not.toBe(a);
  });
  it('requires the same field study and consistent flags, independent of the exercise catalog', () => {
    const study = studyLabel(['a']);
    const meta = {
      format: 'vibegraph-field/1',
      provider: 'manual',
      study,
      model: 'Agent',
      revision: 'v1',
      cases: ['project'],
      seed: parseInt(study.slice(-4), 16),
      repeats: 1,
    };
    const raw = {
      ...meta,
      rows: schedule(meta).map((id) => ({
        ...id,
        fileOk: false,
        unrelated: 2,
        checks: 4,
        testOk: true,
        elapsedMs: 1,
        inputTokens: null,
        outputTokens: null,
        private: 'private',
      })),
    };
    const result = read(raw);
    expect(summarize(result).scores.skill).toMatchObject({ total: 1, solved: 1, unrelated: 2 });
    expect(JSON.stringify(result)).not.toContain('private');
    expect(markdown(result, ['', ''], en, 'manual')).toContain(study);
    expect(() => read({ ...raw, provider: 'local' })).toThrow();
    expect(() => read({ ...raw, seed: raw.seed + 1 })).toThrow();
    raw.rows[0].junit = { passed: 2, failed: 1, skipped: 0, path: 'private path' };
    expect(() => read(raw)).toThrow();
    raw.rows[0].checks = 0;
    expect(read(raw).rows[0].junit).toEqual({ passed: 2, failed: 1, skipped: 0 });
    raw.rows[0].fileOk = true;
    expect(() => read(raw)).toThrow();
  });
});

describe('Compare trial by trial', () => {
  it('locates opposite results that cancel out in equal scores', () => {
    const left = makeReport();
    const right = makeReport();
    for (const [report, repeat] of [
      [left, 2],
      [right, 1],
    ]) {
      const row = report.rows.find((r) => r.mode === 'brief' && r.round === repeat);
      row.edit.value = 101;
      row.checks = 3;
    }
    expect(summarize(left).scores).toEqual(summarize(right).scores);
    const paired = pairTrials(read(left), read(right), 'solved');
    expect(paired.counts).toEqual({
      prompt: { first: 0, second: 0, both: 2, neither: 0 },
      brief: { first: 1, second: 1, both: 0, neither: 0 },
      skill: { first: 0, second: 0, both: 2, neither: 0 },
    });
    expect(paired.differences.map(({ passedA }) => passedA)).toEqual([true, false]);
    expect(pairTrials(read(left), read(right), 'tests').differences).toEqual([]);
  });
  it('counts only the filtered exercise, but exports the complete paired set', () => {
    const a = { ...makeReport(), cases: ['checkout', 'export'] };
    a.rows = schedule(a).map((id) => ({ ...makeReport().rows[0], ...id }));
    const b = { ...a, rows: a.rows.map((r) => ({ ...r, testOk: r.caseId === 'export' })) };
    expect(pairTrials(a, b, 'tests', 'export').differences).toHaveLength(0);
    expect(pairTrials(a, b, 'tests', 'checkout').differences).toHaveLength(6);
    const series = [a, b].map((report) => ({
      report,
      legend: '*test* [A](host)',
      source: 'import',
      rates: ['', ''],
    }));
    const md = seriesMarkdown(series, en);
    expect(md).toContain('| Test choice | With context | 2 | 0 | 2 | 0 |');
    expect(md).toContain('| Success | Context + skill | 0 | 0 | 4 | 0 |');
    expect(md).not.toContain('[A](host)');
    expect(md).not.toContain('pricing.py');
    expect(seriesMarkdown([series[0]], en)).toBe(markdown(a, ['', ''], en, 'import'));
  });
  it('does not pair partial, reordered or incompatible runs', () => {
    const a = makeReport();
    for (const override of [
      { rows: a.rows.slice(1) },
      { rows: [...a.rows].reverse() },
      { revision: 'other' },
      { seed: 99 },
    ]) {
      expect(() => pairTrials(a, { ...a, ...override }, 'solved')).toThrow();
    }
    expect(() => pairTrials(a, a, 'price')).toThrow();
  });
});
