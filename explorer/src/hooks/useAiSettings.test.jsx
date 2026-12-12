import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import AISettingsModal from '../components/AISettingsModal';
import { useAiSettings } from './useAiSettings';
import { buildAiHeaders, getStoredApiKey } from '../utils/aiClient';
import { ToastContext } from './useToast';

const profiles = ['openrouter', 'openai', 'groq', 'ollama'].map((id) => ({
  id,
  name: id,
  host: id + '.example',
  defaultModel: id + '-1',
  allowedModels: [id + '-1', id + '-2'],
  requiresUserKey: id !== 'ollama',
}));

function Connection() {
  const settings = useAiSettings();
  return (
    <>
      <output>
        {settings.provider} {settings.effectiveModel} {settings.aiStatus}
      </output>
      <button onClick={() => settings.openAiSettings()}>Open</button>
      <AISettingsModal {...settings.modal} />
    </>
  );
}
describe('provider credentials', () => {
  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({ providers: profiles }),
    });
  });
  afterEach(() => vi.restoreAllMocks());

  it('resets the draft across providers, saves a separate session key and clears only that provider', async () => {
    const user = userEvent.setup();
    sessionStorage.setItem('vg_v1_openrouter_key', 'router-test');
    render(
      <ToastContext.Provider value={vi.fn()}>
        <Connection />
      </ToastContext.Provider>,
    );
    await screen.findByText('openrouter openrouter-1 set');
    await user.click(screen.getByText('Open'));
    expect(screen.getByLabelText('openrouter API Key')).toHaveValue('router-test');
    await user.selectOptions(screen.getByLabelText('Provider'), 'openai');
    const field = screen.getByLabelText('openai API Key');
    expect(field).toHaveValue('');
    await user.type(field, 'other-test');
    await user.selectOptions(screen.getByLabelText('Model'), 'openai-2');
    await user.click(screen.getByText('Save'));
    expect(getStoredApiKey('openai')).toBe('other-test');
    expect(getStoredApiKey()).toBe('router-test');
    expect(JSON.stringify(localStorage)).not.toContain('other-test');
    expect(screen.getByText('openai openai-2 set')).toBeInTheDocument();
    await user.click(screen.getByText('Open'));
    await user.click(screen.getByText('Clear Key'));
    expect(getStoredApiKey('openai')).toBe('');
    expect(getStoredApiKey()).toBe('router-test');
    await user.selectOptions(screen.getByLabelText('Provider'), 'ollama');
    expect(screen.queryByLabelText(/API Key/)).not.toBeInTheDocument();
    expect(buildAiHeaders('private', { provider: 'ollama' })).not.toHaveProperty('Authorization');
  });

  it('sends only an explicit model check and ignores stale results', async () => {
    const user = userEvent.setup();
    render(
      <ToastContext.Provider value={vi.fn()}>
        <Connection />
      </ToastContext.Provider>,
    );
    await screen.findByText('openrouter openrouter-1 needsKey');
    await user.click(screen.getByText('Open'));
    await user.selectOptions(screen.getByLabelText('Provider'), 'groq');
    await user.type(screen.getByLabelText('groq API Key'), 'tab-key');
    let finish;
    globalThis.fetch.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    await user.click(screen.getByText('Check connection'));
    await waitFor(() => expect(globalThis.fetch).toHaveBeenCalledTimes(2));
    const [url, options] = globalThis.fetch.mock.calls[1];
    expect(url).toBe('/api/ai-check');
    expect(JSON.parse(options.body)).toEqual({ model: 'groq-1' });
    expect(options.headers).toMatchObject({
      'X-VibeGraph-Provider': 'groq',
      Authorization: 'Bearer tab-key',
    });
    await user.selectOptions(screen.getByLabelText('Model'), 'groq-2');
    await act(async () => finish({ ok: true, json: async () => ({ listed: true }) }));
    expect(screen.queryByText(/Model listed/)).not.toBeInTheDocument();
  });
});
