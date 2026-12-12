import { offline } from '../workspace/offline';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocale } from '../i18n/locale';
import { useToast } from './useToast';
import {
  DEFAULT_AI_CONFIG,
  fetchAiConfig,
  getStoredApiKey,
  getStoredModel,
  setStoredApiKey,
  setStoredModel,
  storedProvider,
} from '../utils/aiClient';

function providerList(config) {
  if (config.providers?.length) return config.providers;
  // Older servers expose just the OpenRouter fields at the top level.
  return [{ ...config, id: 'openrouter', name: 'OpenRouter', host: 'openrouter.ai' }];
}

function connectionFor(profile) {
  const model = getStoredModel(profile.id);
  return {
    provider: profile.id,
    model: profile.allowedModels.includes(model) ? model : profile.defaultModel,
    apiKey: offline || profile.id === 'ollama' ? '' : getStoredApiKey(profile.id),
    invalid: false,
  };
}

export function useAiSettings() {
  const { t, language } = useLocale();
  const toast = useToast();
  const [config, setConfig] = useState(DEFAULT_AI_CONFIG);
  const [failed, setFailed] = useState(false);
  const [connection, setConnection] = useState(() => connectionFor(providerList(DEFAULT_AI_CONFIG)[0]));
  const [draft, setDraft] = useState(null);
  const providers = useMemo(() => providerList(config), [config]);
  const profileFor = useCallback((id) => providers.find((p) => p.id === id) || providers[0], [providers]);
  const { apiKey, model: effectiveModel, provider, invalid } = connection;
  const active = profileFor(provider);
  const aiReady = !invalid && (!active.requiresUserKey || Boolean(apiKey.trim()));
  const aiStatus = invalid ? 'invalid' : apiKey ? 'set' : aiReady ? 'ready' : 'needsKey';

  useEffect(() => {
    if (offline) return;
    let cancelled = false;
    fetchAiConfig()
      .then((next) => {
        if (cancelled) return;
        const profiles = providerList(next);
        const chosen = profiles.find((p) => p.id === storedProvider()) || profiles[0];
        setConfig(next);
        setConnection(connectionFor(chosen));
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const openAiSettings = useCallback(
    (message) => {
      if (typeof message === 'string' && message) toast(message, 'info');
      setDraft(connection);
    },
    [connection, toast],
  );

  function save({ apiKey: input, model }) {
    if (!draft) return;
    const target = profileFor(draft.provider);
    const key = target.id === 'ollama' ? '' : input.trim();
    const selected = target.allowedModels.includes(model) ? model : target.defaultModel;
    setStoredApiKey(key, target.id);
    setStoredModel(selected, target.id);
    storedProvider(target.id);
    setConnection({ provider: target.id, apiKey: key, model: selected, invalid: false });
    setDraft(null);
    toast(t('AI settings saved for this tab.', 'Yapay zekâ ayarları bu sekme için kaydedildi.'), 'success');
  }

  function clear() {
    if (!draft) return;
    setStoredApiKey('', draft.provider);
    setDraft({ ...draft, apiKey: '', invalid: false });
    if (connection.provider === draft.provider) {
      setConnection({ ...connection, apiKey: '', invalid: false });
    }
    toast(t('Session API key cleared.', 'Oturum anahtarı silindi.'), 'info');
  }

  const aiContext = useMemo(() => {
    // A late response for an old session must not invalidate a newly saved key.
    const mark = (invalid) =>
      setConnection((old) =>
        old.provider === provider && old.apiKey === apiKey && old.invalid !== invalid
          ? { ...old, invalid }
          : old,
      );
    return {
      aiApiKey: apiKey,
      selectedModel: effectiveModel,
      aiReady,
      provider,
      language,
      providerName: active.name,
      onRequireAiKey: openAiSettings,
      onAuthError: () => mark(true),
      onAuthCleared: () => mark(false),
    };
  }, [aiReady, apiKey, effectiveModel, openAiSettings, provider, language, active.name]);

  return {
    apiKey,
    provider,
    effectiveModel,
    aiContext,
    aiConfig: config,
    openAiSettings,
    aiStatus,
    aiStatusIsWarning: aiStatus === 'invalid' || aiStatus === 'needsKey',
    modal: {
      isOpen: !!draft,
      onClose: () => setDraft(null),
      providers,
      apiConfig: profileFor(draft?.provider || provider),
      configError: failed
        ? t(
            'Provider settings unavailable. Showing local defaults.',
            'Sağlayıcı ayarları alınamadı. Varsayılanlar gösteriliyor.',
          )
        : '',
      draftApiKey: draft?.apiKey || '',
      draftModel: draft?.model || effectiveModel,
      onSave: save,
      onClear: clear,
      onDraftProviderChange: (id) => setDraft(id === provider ? connection : connectionFor(profileFor(id))),
      onDraftApiKeyChange: (apiKey) => setDraft((old) => ({ ...old, apiKey })),
      onDraftModelChange: (model) => setDraft((old) => ({ ...old, model })),
    },
  };
}
