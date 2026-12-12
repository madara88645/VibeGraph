import { useState } from 'react';
import { beforeEach, afterEach, describe, it, expect, vi } from 'vitest';
import { cleanup, render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { fetchAiJson, fetchWithTimeout } from '../utils/aiClient';
import { download } from '../workspace/snapshot';
import { importReport, modes, schedule } from './experiment';
import AgentLab from './AgentLab';
import ModelRun from './ModelRun';
import ProjectRun from './ProjectRun';

vi.mock('../utils/aiClient', () => ({ fetchAiJson: vi.fn(), fetchWithTimeout: vi.fn() }));
vi.mock('../workspace/snapshot', () => ({ download: vi.fn() }));

const task = {
  id: 'case',
  title: 'Checkout discount',
  task: 'Repair checkout.',
  request: 'Fixture',
  brief: 'Generated context',
  tests: ['test.py'],
  files: ['price.py'],
};
const catalog = {
  revision: 'version',
  tasks: [task],
  instructions: 'JSON instructions',
  skill: 'Trace skill',
  system: 'System',
  outputLimits: { example: 160, ollama: 160 },
  recordings: [],
  rubric: {
    case: {
      target: 'price.py',
      test: 'test.py',
      ranges: {
        'price.py': [
          [99, 1],
          [100, 4],
          [1000, 1],
        ],
      },
    },
  },
};
const ai = {
  provider: 'example',
  apiKey: 'test-only',
  effectiveModel: 'model',
  aiStatus: 'ready',
  aiContext: { providerName: 'Example' },
  openAiSettings: vi.fn(),
};
const config = {
  format: 'vibegraph-lab/1',
  revision: catalog.revision,
  cases: ['case'],
  provider: ai.provider,
  model: ai.effectiveModel,
  repeats: 1,
  seed: 41,
};
const result = {
  elapsedMs: 120,
  inputTokens: 750,
  outputTokens: 20,
  checks: 4,
  fileOk: true,
  testOk: true,
  edit: { file: 'price.py', value: 100, test: 'test.py' },
};
const successful = async (_url, opts) => ({
  ...opts.body,
  ...result,
  provider: opts.provider,
  private: 'unwanted field',
});
const report = { ...config, rows: schedule(config).map((id) => ({ ...result, ...id })) };
const button = (name) => screen.getByRole('button', { name });
const byLabel = (name) => screen.getByLabelText(name);
const change = (name, value) => fireEvent.change(byLabel(name), { target: { value } });
const start = /Run · 3 requests/;

function Runner({ onFinish, settings }) {
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(catalog.tasks[0].id);
  return (
    <ModelRun
      preview={preview}
      setPreview={setPreview}
      catalog={catalog}
      ai={settings || ai}
      onBusy={setBusy}
      busy={busy}
      onFinish={onFinish}
    />
  );
}

beforeEach(() => {
  fetchAiJson.mockImplementation(successful);
  fetchWithTimeout.mockResolvedValue({
    ok: true,
    json: async () => ({ ...catalog, recordings: [report, { ...report, model: 'other' }] }),
  });
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe('Explicit model requests', () => {
  it.each([{ apiKey: '' }, { aiStatus: 'invalid' }])(
    'never starts a paid run without a valid personal key (%o)',
    (settings) => {
      render(<Runner settings={{ ...ai, ...settings }} />);
      expect(button(start)).toBeDisabled();
      fireEvent.click(button(start));
      fireEvent.click(button('AI Settings'));
      expect(ai.openAiSettings).toHaveBeenCalledOnce();
      expect(fetchAiJson).not.toHaveBeenCalled();
    },
  );
  it('points missing Ollama models to the local tag without reporting a provider charge', async () => {
    fetchAiJson.mockRejectedValueOnce(Object.assign(new Error('provider detail'), { status: 404 }));
    render(<Runner settings={{ ...ai, apiKey: '', provider: 'ollama' }} />);
    fireEvent.click(button(start));
    const message = await screen.findByRole('alert');
    expect(message).toHaveTextContent('installed model tag');
    expect(message).not.toHaveTextContent('billed');
  });
  it('permits a configured local Ollama model without a user key', () => {
    render(<Runner settings={{ ...ai, apiKey: '', provider: 'ollama' }} />);
    expect(button(start)).toBeEnabled();
    expect(screen.getByText(/local Ollama/)).toBeVisible();
  });
  it('uses the displayed number of requests, validates the order seed and previews the exact conditions', () => {
    render(<Runner />);
    fireEvent.click(screen.getByRole('checkbox'));
    expect(button(/Run · 0 requests/)).toBeDisabled();
    fireEvent.click(screen.getByRole('checkbox'));
    change('Repeats per task', '3');
    for (const bad of ['-1', '', '0.125', '65536']) {
      change('Order seed', bad);
      expect(button(/Run · 9 requests/)).toBeDisabled();
    }
    change('Order seed', '0');
    expect(button(/Run · 9 requests/)).toBeEnabled();
    expect(byLabel('Prompt preview')).toHaveTextContent('Generated context');
    fireEvent.click(button('Prompt only'));
    expect(byLabel('Prompt preview')).not.toHaveTextContent('Generated context');
    fireEvent.click(button('Context + skill'));
    expect(byLabel('Prompt preview')).toHaveTextContent('Trace skill');
    expect(fetchAiJson).not.toHaveBeenCalled();
  });
  it('prices the selected requests before running and keeps rates separate from the report', async () => {
    const finish = vi.fn();
    render(<Runner onFinish={finish} />);
    fireEvent.click(screen.getByText(/Estimate remaining usage/));
    expect(screen.getByText(/Output allowance/)).toHaveTextContent('480 tokens');
    change('Repeats per task', '3');
    expect(screen.getByText(/Output allowance/)).toHaveTextContent('1440 tokens');
    change('Planned input rate', '0');
    change('Planned output rate', '10');
    expect(screen.getByText(/Estimated remaining cost/)).toHaveTextContent('$0.0144');
    expect(fetchAiJson).not.toHaveBeenCalled();
    change('Repeats per task', '1');
    fireEvent.click(button(start));
    await waitFor(() => expect(finish).toHaveBeenCalledExactlyOnceWith(report, ['0', '10'], false));
  });
  it('sends only fixed identifiers and accepts one result per cell with no extra fields', async () => {
    const finish = vi.fn();
    render(<Runner onFinish={finish} />);
    fireEvent.click(button(start));
    await waitFor(() => expect(finish).toHaveBeenCalledExactlyOnceWith(report, ['', ''], false));
    expect(fetchAiJson).toHaveBeenCalledTimes(3);
    fetchAiJson.mock.calls.forEach(([url, options], index) => {
      expect(url).toBe('/api/lab/trial');
      expect(options.language).toBe('en');
      expect(options.body).toEqual({
        revision: 'version',
        model: 'model',
        caseId: 'case',
        mode: report.rows[index].mode,
      });
    });
    expect(JSON.stringify(finish.mock.calls)).not.toContain(ai.apiKey);
  });
  it('stops after the in-flight request and resumes without repeating it', async () => {
    const finish = vi.fn();
    let release;
    fetchAiJson.mockImplementationOnce(
      (url, opts) =>
        new Promise((resolve) => {
          release = () => resolve(successful(url, opts));
        }),
    );
    const ui = render(<Runner onFinish={finish} />);
    fireEvent.click(button(start));
    fireEvent.click(button('Stop after this request'));
    expect(button(/Finishing request/)).toBeDisabled();
    await act(async () => release());
    expect(button(/Resume · 2 requests/)).toBeEnabled();
    expect(fetchAiJson).toHaveBeenCalledOnce();
    expect(finish).not.toHaveBeenCalled();
    ui.rerender(<Runner onFinish={finish} settings={{ ...ai, effectiveModel: 'different' }} />);
    expect(button(/Resume · 2 requests/)).toBeDisabled();
    ui.rerender(<Runner onFinish={finish} />);
    fireEvent.click(button(/Resume · 2 requests/));
    await waitFor(() => expect(finish).toHaveBeenCalledExactlyOnceWith(report, ['', ''], false));
    expect(fetchAiJson).toHaveBeenCalledTimes(3);
  });
  it('opens a paused model file without billing and only resumes the unobserved requests', async () => {
    let firstDone;
    const finish = vi.fn();
    fetchAiJson.mockImplementationOnce(
      (_url, opts) =>
        new Promise((resolve) => {
          firstDone = () => resolve(successful(_url, opts));
        }),
    );
    const ui = render(<Runner onFinish={finish} />);
    fireEvent.click(button(start));
    fireEvent.click(button('Stop after this request'));
    await act(async () => firstDone());
    fireEvent.click(button('Save model progress'));
    const [raw, filename] = download.mock.calls[0];
    expect(filename).toBe('vibegraph-progress.json');
    expect(raw).not.toContain('test-only');
    expect(raw).not.toContain('unwanted field');
    ui.unmount();
    const next = render(<Runner settings={{ ...ai, effectiveModel: 'Other' }} onFinish={finish} />);
    const load = (data) =>
      fireEvent.change(byLabel('Paused model run'), {
        target: { files: [{ size: data.length, text: async () => data }] },
      });
    load(JSON.stringify(report));
    expect(await screen.findByRole('alert')).toHaveTextContent('paused model run');
    load(raw);
    await screen.findByText(/Progress loaded/);
    expect(button(/Resume · 2 requests/)).toBeDisabled();
    next.rerender(<Runner onFinish={finish} />);
    expect(fetchAiJson).toHaveBeenCalledOnce();
    fireEvent.click(button('Resume · 2 requests'));
    await waitFor(() => expect(finish).toHaveBeenCalledExactlyOnceWith(report, ['', ''], true));
    expect(fetchAiJson.mock.calls.map(([, opts]) => opts.body.mode)).toEqual(
      report.rows.map((row) => row.mode),
    );
  });
  it.each([400, 401, 404, 409, 429, 502, 504])(
    'does not automatically retry status %i or save a partial result',
    async (status) => {
      const finish = vi.fn();
      fetchAiJson.mockRejectedValueOnce(Object.assign(new Error('PRIVATE ERROR'), { status }));
      render(<Runner onFinish={finish} />);
      fireEvent.click(button(start));
      const message = await screen.findByRole('alert');
      expect(message).toHaveTextContent('No automatic retries');
      expect(message).not.toHaveTextContent('PRIVATE ERROR');
      expect(fetchAiJson).toHaveBeenCalledOnce();
      expect(finish).not.toHaveBeenCalled();
      fireEvent.click(button('Discard run'));
      expect(button(start)).toBeEnabled();
      expect(screen.queryByRole('alert')).toBeNull();
    },
  );
  it.each([{ model: 'other' }, { provider: 'other' }, { revision: 'old' }, { checks: 3 }, { mode: 'bad' }])(
    'stops if response identity or grade changed (%o)',
    async (change) => {
      const finish = vi.fn();
      fetchAiJson.mockImplementationOnce(async (url, opts) => ({
        ...(await successful(url, opts)),
        ...change,
      }));
      render(<Runner onFinish={finish} />);
      fireEvent.click(button(start));
      expect(await screen.findByRole('alert')).toHaveTextContent('could not be verified');
      expect(fetchAiJson).toHaveBeenCalledOnce();
      expect(finish).not.toHaveBeenCalled();
    },
  );
});

describe('Project workflow', () => {
  it('provides a local example kit and will not turn a failing JUnit report into a pass', async () => {
    const finish = vi.fn();
    render(
      <ProjectRun
        catalog={{
          ...catalog,
          starter: { zip: btoa('archive'), revision: 'checkout-example' },
          tasks: [{ ...task, id: 'checkout' }],
        }}
        onFinish={finish}
      />,
    );
    fireEvent.click(button(/Fill example/));
    expect(byLabel('Project revision')).toHaveValue('checkout-example');
    expect(download).toHaveBeenCalledWith(expect.any(Uint8Array), 'checkout-lab.zip', 'application/zip');
    change('Agent and model', 'Tool');
    fireEvent.click(button(/Prepare trials/));
    const upload = (text) =>
      fireEvent.change(byLabel('JUnit report'), {
        target: { files: [{ size: text.length, text: async () => text }] },
      });
    upload('not xml');
    await screen.findByRole('alert');
    upload('<testsuite><testcase><error>private logs</error></testcase></testsuite>');
    await screen.findByText(/1 failed/);
    const result = byLabel('Did the result meet every acceptance check?');
    expect(result).toHaveValue('no');
    expect(result.options[1]).toBeDisabled();
    expect(screen.queryByText('private logs')).toBeNull();
    fireEvent.click(button('Remove report'));
    expect(result).toHaveValue('');
    upload('<testsuite><testcase/></testsuite>');
    await screen.findByText(/1 passed/);
    expect(result).toHaveValue('');
    expect(result.options[1]).toBeEnabled();
    expect(finish).not.toHaveBeenCalled();
    expect(fetchWithTimeout).not.toHaveBeenCalled();
  });

  it('saves a private checkpoint, reviews it on another visit and resumes at the next trial', async () => {
    const user = userEvent.setup();
    const visit = () =>
      render(
        <ProjectRun
          catalog={catalog}
          entry={{ goal: 'Private task', context: 'Private brief' }}
          onFinish={vi.fn()}
        />,
      );
    const first = visit();
    change('Agent and model', 'Local tool');
    change('Project revision', 'v1');
    change('Acceptance tests, tools and time limit', 'Rules');
    fireEvent.click(button(/Prepare trials/));
    change('Did the result meet every acceptance check?', 'yes');
    change('Did the agent identify the relevant test?', 'yes');
    change('Unrelated files changed', '0');
    change('Elapsed seconds', '1.22');
    await user.click(screen.getByRole('checkbox'));
    await user.click(button('Save and continue'));
    const second = byLabel('Trial prompt').value;
    change('Elapsed seconds', '9.81');
    fireEvent.click(screen.getByText('Save progress'));
    fireEvent.click(button('Save private file · 1/3'));
    const [raw, name] = download.mock.calls[0];
    expect(name).toBe('vibegraph-private-study.json');
    expect(raw).toContain('Private brief');
    expect(raw).not.toContain('9810');
    first.unmount();
    visit();
    change('Agent and model', 'New draft');
    fireEvent.click(screen.getByText('Save or reopen a study'));
    const load = (text) =>
      fireEvent.change(byLabel('Private study file'), {
        target: { files: [{ size: text.length, text: async () => text }] },
      });
    load('{}');
    expect(await screen.findByRole('alert')).toHaveTextContent('intact private study');
    load(raw);
    expect(await screen.findByLabelText('Saved instructions')).toHaveValue(
      'Private task\n\nRules\n\nPrivate brief\n\nTrace skill',
    );
    expect(byLabel('Agent and model')).toHaveValue('New draft');
    fireEvent.click(button('Resume at trial 2'));
    expect(byLabel('Trial prompt')).toHaveValue(second);
    expect(screen.getByText('Trial 2 / 3')).toBeInTheDocument();
    expect(byLabel('Elapsed seconds')).toHaveValue(null);
    expect(fetchAiJson).not.toHaveBeenCalled();
    expect(fetchWithTimeout).not.toHaveBeenCalled();
  });
  it('clears a draft only after confirmation', () => {
    render(
      <ProjectRun
        catalog={catalog}
        entry={{ goal: 'My goal', context: 'Secret brief' }}
        onFinish={vi.fn()}
      />,
    );
    change('Skill instructions', 'My skill');
    fireEvent.click(screen.getByText('Save or reopen a study'));
    fireEvent.click(button('Clear draft'));
    expect(byLabel('Context brief')).toHaveValue('Secret brief');
    fireEvent.click(button('Clear fields'));
    expect(byLabel('Same task in all trials')).toHaveValue('');
    expect(byLabel('Context brief')).toHaveValue('');
    expect(byLabel('Skill instructions')).toHaveValue('Trace skill');
  });
  it('prepares a brief for external trials and records observed results without submitting project data', async () => {
    const user = userEvent.setup();
    const finish = vi.fn();
    render(
      <ProjectRun
        catalog={catalog}
        entry={{ goal: 'Private goal', context: 'Private context' }}
        onFinish={finish}
      />,
    );
    expect(button(/Prepare trials/)).toBeDisabled();
    change('Agent and model', 'Tool 2');
    change('Project revision', 'abcd');
    change('Acceptance tests, tools and time limit', 'Private tests');
    fireEvent.click(button(/Prepare trials/));
    const prompts = [];
    for (let i = 0; i < 3; i++) {
      prompts.push(byLabel('Trial prompt').value);
      expect(screen.getByText('Trial ' + (i + 1) + ' / 3')).toBeInTheDocument();
      fireEvent.click(button('Start timer'));
      expect(button(/Save and/)).toBeDisabled();
      fireEvent.click(button('Stop timer'));
      change('Did the result meet every acceptance check?', i === 1 ? 'no' : 'yes');
      change('Did the agent identify the relevant test?', 'yes');
      change('Unrelated files changed', String(i));
      change('Elapsed seconds', '1.25');
      await user.click(screen.getByRole('checkbox'));
      await user.click(button(/Save and/));
    }
    expect(prompts.every((p) => p.startsWith('Private goal\n\nPrivate tests'))).toBe(true);
    expect(prompts.filter((p) => p.includes('Private context'))).toHaveLength(2);
    expect(prompts.filter((p) => p.includes('Trace skill'))).toHaveLength(1);
    expect(finish).toHaveBeenCalledOnce();
    const raw = JSON.stringify(finish.mock.calls[0][0]);
    expect(raw).not.toContain('Private');
    expect(raw).not.toContain('Trace skill');
    const saved = importReport(raw, catalog);
    expect(new Set(saved.rows.map((r) => r.mode))).toEqual(new Set(modes));
    expect(saved.rows[1]).toMatchObject({
      checks: 0,
      elapsedMs: 1250,
      testOk: true,
      unrelated: 1,
      inputTokens: null,
      outputTokens: null,
    });
    expect(fetchAiJson).not.toHaveBeenCalled();
    expect(fetchWithTimeout).not.toHaveBeenCalled();
    expect(byLabel('Context brief')).toHaveValue('Private context');
  });
});

describe('Agent Lab workspace', () => {
  it('separates output modes by default and flags an explicit mixed comparison', async () => {
    const constrained = { ...report, decoding: 'schema' };
    const peer = { ...report, model: 'Other runner' };
    fetchWithTimeout.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ ...catalog, recordings: [report, constrained, peer] }),
    });
    render(<AgentLab ai={ai} active onBusy={vi.fn()} />);
    await screen.findByRole('heading', { level: 2, name: 'Correct repairs' });
    expect(byLabel('Compare with')).toHaveValue('2');
    fireEvent.click(screen.getByText('All matching runs · 3'));
    const section = screen.getByText('All matching runs · 3').closest('details');
    expect(section.querySelectorAll('table')).toHaveLength(2);
    expect(section.querySelectorAll('tbody tr')).toHaveLength(3);
    change('Table metric', 'input');
    expect(byLabel('Chart metric')).toHaveValue('input');
    expect(section.querySelector('td')).toHaveTextContent('750');
    fireEvent.click(button('Compare with model · JSON schema'));
    expect(byLabel('Compare with')).toHaveValue('1');
    expect(screen.getByText(/Different response formats/)).toBeInTheDocument();
    change('Run', '1');
    expect(byLabel('Compare with')).toHaveValue('-1');
    fireEvent.click(button('JSON'));
    expect(JSON.parse(download.mock.calls[0][0])).toEqual(constrained);
  });
  it('keeps the active exercise in the comparison table and prompt preview', async () => {
    const other = { ...task, id: 'export', request: 'Inspect exports', title: 'Export' };
    const multi = { ...report, cases: ['case', 'export'] };
    multi.rows = schedule(multi).map((id) => ({
      ...result,
      ...id,
      inputTokens: id.caseId === 'export' ? 132 : 900,
    }));
    fetchWithTimeout.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        ...catalog,
        tasks: [task, other],
        rubric: { ...catalog.rubric, export: catalog.rubric.case },
        recordings: [multi, { ...multi, model: 'Other' }],
      }),
    });
    render(<AgentLab ai={ai} active onBusy={vi.fn()} />);
    await screen.findByText('All matching runs · 2');
    change('Chart metric', 'input');
    change('Exercise', 'export');
    fireEvent.click(screen.getByText('All matching runs · 2'));
    const section = screen.getByText('All matching runs · 2').closest('details');
    expect(section.querySelector('td')).toHaveTextContent('132');
    fireEvent.click(button('Inspect prompts'));
    expect(byLabel('Prompt preview')).toHaveTextContent('Inspect exports');
    expect(fetchAiJson).not.toHaveBeenCalled();
  });
  it('shows both edits for a mismatch, distinguishes test choice, and clears a removed comparison', async () => {
    const peer = {
      ...report,
      model: 'Peer',
      rows: report.rows.map((r) =>
        r.mode === 'skill' ? { ...r, checks: 1, edit: { ...r.edit, value: 102 } } : r,
      ),
    };
    fetchWithTimeout.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ ...catalog, recordings: [report, peer] }),
    });
    render(<AgentLab ai={ai} active onBusy={vi.fn()} />);
    const entry = await screen.findByText('Compare trial by trial');
    fireEvent.click(entry);
    const section = entry.closest('details');
    expect(section).toHaveTextContent('Different outcomes · 1');
    expect(section).toHaveTextContent('Checkout discount · 1');
    expect(section).toHaveTextContent('price.py · LIMIT = 100');
    expect(section).toHaveTextContent('price.py · LIMIT = 102');
    change('Outcome to compare', 'tests');
    expect(section).toHaveTextContent('Every pair had the same outcome');
    change('Compare with', '-1');
    expect(entry).not.toBeInTheDocument();
    fireEvent.click(button('.md'));
    expect(download.mock.calls[0][0]).not.toContain('Paired results');
  });
  it('identifies a format-only failure and an empty set of changed trials', async () => {
    const invalid = {
      ...report,
      rows: report.rows.map((row) => ({ ...row, edit: null, checks: 0, fileOk: false, testOk: false })),
    };
    fetchWithTimeout.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ ...catalog, recordings: [invalid] }),
    });
    render(<AgentLab ai={ai} active onBusy={vi.fn()} />);
    await screen.findByText(/no valid replies/);
    fireEvent.click(screen.getByText('Inspect individual trials'));
    fireEvent.click(screen.getByRole('checkbox', { name: /Only groups/ }));
    expect(screen.getByText(/Every group had the same/)).toBeInTheDocument();
    expect(screen.queryByText('Invalid reply')).toBeNull();
  });
  it('uses an existing draft across explorer visits without silently replacing a prior brief', () => {
    const ui = render(<ProjectRun catalog={catalog} onFinish={vi.fn()} />);
    change('Agent and model', 'Local');
    change('Same task in all trials', 'First goal');
    ui.rerender(<ProjectRun catalog={catalog} entry={{ goal: '', context: 'First' }} onFinish={vi.fn()} />);
    expect(byLabel('Agent and model')).toHaveValue('Local');
    expect(byLabel('Same task in all trials')).toHaveValue('First goal');
    expect(byLabel('Context brief')).toHaveValue('First');
    ui.rerender(
      <ProjectRun catalog={catalog} entry={{ goal: 'Updated goal', context: 'Second' }} onFinish={vi.fn()} />,
    );
    expect(byLabel('Context brief')).toHaveValue('First');
    fireEvent.click(button('Use new brief'));
    expect(byLabel('Context brief')).toHaveValue('Second');
    expect(byLabel('Same task in all trials')).toHaveValue('Updated goal');
  });

  it('defaults to recorded results, keeps an invalid import out and exports both summaries with separate pricing', async () => {
    render(<AgentLab ai={ai} active onBusy={vi.fn()} />);
    await screen.findByRole('heading', { level: 2, name: 'Correct repairs' });
    expect(fetchWithTimeout).toHaveBeenCalledWith('/api/lab');
    expect(fetchAiJson).not.toHaveBeenCalled();
    expect(byLabel('Results JSON')).not.toBeVisible();
    fireEvent.change(byLabel('Results JSON'), { target: { files: [new File([''], 'huge.json')] } });
    expect(await screen.findByRole('alert')).toHaveTextContent('complete Agent Lab report');
    change('Chart metric', 'cost');
    fireEvent.click(button(/Estimate|Enter rates/));
    const rates = screen.getAllByLabelText(/^(Input|Output) rate$/);
    expect(rates).toHaveLength(4);
    rates.forEach((input, i) => fireEvent.change(input, { target: { value: i < 2 ? '10' : '1' } }));
    fireEvent.click(button('.md'));
    expect(download.mock.calls[0][0]).toContain('$0.0077');
    expect(download.mock.calls[0][0]).toContain('$0.0008');
    expect(download.mock.calls[0][0]).toContain('$0.0231');
    expect(download.mock.calls[0][0]).toContain('$0.0023');
    expect(download.mock.calls[0][0]).toContain('other');
    fireEvent.click(button('JSON'));
    expect(JSON.parse(download.mock.calls[1][0])).toEqual(report);
  });
  it('retries catalog load only on request', async () => {
    fetchWithTimeout.mockResolvedValueOnce({ ok: false });
    render(<AgentLab ai={ai} active onBusy={vi.fn()} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('could not load');
    expect(fetchWithTimeout).toHaveBeenCalledOnce();
    fireEvent.click(button('Retry'));
    await screen.findByRole('heading', { level: 2, name: 'Correct repairs' });
    expect(fetchWithTimeout).toHaveBeenCalledTimes(2);
  });
});
