import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import AISettingsModal from './AISettingsModal';

describe('AISettingsModal', () => {
  it('shows the provider destination, a no-code connection check and exact allowed model IDs', () => {
    render(
      <AISettingsModal
        isOpen
        onClose={vi.fn()}
        apiConfig={{
          provider: 'openrouter',
          defaultModel: 'deepseek/deepseek-v4-flash',
          allowedModels: [
            'deepseek/deepseek-v4-flash',
            'qwen/qwen3-coder-30b-a3b-instruct',
            'google/gemini-3.1-flash-lite',
            'anthropic/claude-sonnet-4.6',
          ],
          requiresUserKey: true,
        }}
        draftApiKey=""
        draftModel="qwen/qwen3-coder-30b-a3b-instruct"
        configError=""
        onSave={vi.fn()}
        onClear={vi.fn()}
        onDraftApiKeyChange={vi.fn()}
        onDraftModelChange={vi.fn()}
      />
    );

    expect(screen.getByText(/This tab keeps your key for OpenRouter/)).toHaveTextContent('openrouter.ai');
    expect(screen.getByText(/without sending code/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Check connection' })).toBeDisabled();
    expect(screen.getByRole('option', { name: 'qwen/qwen3-coder-30b-a3b-instruct' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'deepseek/deepseek-v4-flash' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /grok-4\.1-fast/i })).not.toBeInTheDocument();
  });

  it('disables Clear Key and explains why when the draft key is empty', () => {
    render(
      <AISettingsModal
        isOpen
        onClose={vi.fn()}
        apiConfig={{
          provider: 'openrouter',
          defaultModel: 'deepseek/deepseek-v4-flash',
          allowedModels: ['deepseek/deepseek-v4-flash'],
          requiresUserKey: true,
        }}
        draftApiKey=""
        draftModel="deepseek/deepseek-v4-flash"
        configError=""
        onSave={vi.fn()}
        onClear={vi.fn()}
        onDraftApiKeyChange={vi.fn()}
        onDraftModelChange={vi.fn()}
      />
    );

    const clearKeyButton = screen.getByRole('button', { name: 'Clear Key' });
    expect(clearKeyButton).toBeDisabled();
    expect(clearKeyButton.closest('span')).toHaveAttribute('title', 'Key is already clear');
  });
});
