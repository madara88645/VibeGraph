import { describe, it, expect } from 'vitest';
import { importReport, schedule } from './experiment';
import { readStudy, saveStudy, startStudy, studyLimit, validSettings } from './study';

const settings = {
  model: 'Editor 1',
  revision: 'f18e',
  goal: 'Private goal',
  rules: 'Always check policy',
  context: 'Context text',
  skill: 'Skill instructions',
  repeats: 3,
};
const plan = schedule(startStudy(settings));
const rows = plan.map((id) => ({
  ...id,
  checks: 4,
  fileOk: true,
  testOk: true,
  elapsedMs: 41,
  inputTokens: 17,
  outputTokens: null,
  unrelated: 0,
  junit: { passed: 1, failed: 0, skipped: 0 },
}));

describe('Private field studies', () => {
  it('can reproduce the order for another agent without copying the observations', () => {
    const old = startStudy(settings);
    const next = startStudy({ ...settings, model: 'Editor 2' });
    expect(old.study).toBe(next.study);
    expect(schedule(old)).toEqual(schedule(next));
    expect(startStudy({ ...settings, skill: 'changed' }).study).not.toBe(old.study);
  });
  it('keeps the private file separate from shareable results and strips unknown fields at all levels', () => {
    const raw = saveStudy({ ...settings, key: 'NEVER' }, [
      { ...rows[0], log: 'NEVER', junit: { ...rows[0].junit, trace: 'NEVER' } },
    ]);
    expect(raw).not.toContain('NEVER');
    const recovered = readStudy(raw);
    expect(recovered.settings).toEqual(settings);
    expect(recovered.report.rows).toEqual([rows[0]]);
    expect(() => importReport(raw, {})).toThrow();
    expect(() => readStudy(JSON.stringify({ ...recovered.report, rows }))).toThrow();
    expect(JSON.stringify(recovered.report)).not.toContain(settings.context);
  });
  it('rejects reordered, invalid, modified and complete measurements', () => {
    expect(() => saveStudy(settings, [rows[1]])).toThrow();
    expect(() => saveStudy(settings, rows)).toThrow();
    expect(() => saveStudy(settings, [{ ...rows[0], checks: 2 }])).toThrow();
    const raw = saveStudy(settings, rows.slice(0, 5));
    expect(() => readStudy(raw.replace('Editor 1', 'Editor 2'))).toThrow();
    expect(() => readStudy(raw.replace('41,', '47,'))).toThrow();
    expect(() => readStudy(' '.repeat(studyLimit) + raw)).toThrow();
  });
  it.each([
    { revision: ' ' },
    { model: 'x\ny' },
    { context: 'x'.repeat(24001) },
    { repeats: 2 },
    { skill: [] },
    { goal: null },
  ])('validates settings %#: UI and saved file share limits', (value) => {
    expect(validSettings({ ...settings, ...value })).toBeFalsy();
    expect(() => saveStudy({ ...settings, ...value }, [])).toThrow();
  });
});
