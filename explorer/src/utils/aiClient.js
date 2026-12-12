const API_KEY_STORAGE_KEY = 'vg_v1_openrouter_key';
const MODEL_STORAGE_KEY = 'vg_v1_ai_model';
const PROVIDER_STORAGE_KEY = 'vg_v1_ai_provider';
const storageKey = (key, provider) => (provider === 'openrouter' ? key : key + '_' + provider);

export function storedProvider(next) {
  try {
    if (next) sessionStorage.setItem(PROVIDER_STORAGE_KEY, next);
    return sessionStorage.getItem(PROVIDER_STORAGE_KEY) || 'openrouter';
  } catch {
    return 'openrouter';
  }
}
const DEFAULT_UPLOAD_LIMITS = {
  maxTotalBytes: 25 * 1024 * 1024,
  maxPerFileBytes: 1024 * 1024,
};

export const DEFAULT_AI_CONFIG = {
  provider: 'openrouter',
  defaultModel: 'deepseek/deepseek-v4-flash',
  allowedModels: [
    'deepseek/deepseek-v4-flash',
    'qwen/qwen3-coder-30b-a3b-instruct',
    'google/gemini-3.1-flash-lite',
    'anthropic/claude-sonnet-4.6',
  ],
  requiresUserKey: true,
  uploadLimits: DEFAULT_UPLOAD_LIMITS,
};

function normalizePositiveNumber(value, fallback) {
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

function normalizeUploadLimits(uploadLimits) {
  return {
    maxTotalBytes: normalizePositiveNumber(
      Number(uploadLimits?.maxTotalBytes),
      DEFAULT_UPLOAD_LIMITS.maxTotalBytes,
    ),
    maxPerFileBytes: normalizePositiveNumber(
      Number(uploadLimits?.maxPerFileBytes),
      DEFAULT_UPLOAD_LIMITS.maxPerFileBytes,
    ),
  };
}

export function getStoredApiKey(provider = 'openrouter') {
  try {
    return window.sessionStorage.getItem(storageKey(API_KEY_STORAGE_KEY, provider)) || '';
  } catch {
    return '';
  }
}

export function setStoredApiKey(value, provider = 'openrouter') {
  try {
    const nextValue = value.trim();
    if (nextValue) {
      window.sessionStorage.setItem(storageKey(API_KEY_STORAGE_KEY, provider), nextValue);
    } else {
      window.sessionStorage.removeItem(storageKey(API_KEY_STORAGE_KEY, provider));
    }
  } catch {
    // Ignore storage issues in private/incognito contexts.
  }
}

export function getStoredModel(provider = 'openrouter') {
  try {
    return window.localStorage.getItem(storageKey(MODEL_STORAGE_KEY, provider)) || '';
  } catch {
    return '';
  }
}

export function setStoredModel(value, provider = 'openrouter') {
  try {
    const nextValue = value.trim();
    if (nextValue) {
      window.localStorage.setItem(storageKey(MODEL_STORAGE_KEY, provider), nextValue);
    } else {
      window.localStorage.removeItem(storageKey(MODEL_STORAGE_KEY, provider));
    }
  } catch {
    // Ignore storage issues in private/incognito contexts.
  }
}

export async function fetchAiConfig() {
  const response = await fetch('/api/ai-config');
  if (!response.ok) {
    throw new Error(`AI config request failed (${response.status})`);
  }

  const data = await response.json();
  const allowedModels =
    Array.isArray(data.allowedModels) && data.allowedModels.length > 0
      ? data.allowedModels
      : DEFAULT_AI_CONFIG.allowedModels;

  return {
    provider: data.provider || DEFAULT_AI_CONFIG.provider,
    providers: Array.isArray(data.providers)
      ? data.providers.filter(
          (p) =>
            typeof p?.id === 'string' &&
            /^[a-z0-9]+$/.test(p.id) &&
            typeof p.name === 'string' &&
            Array.isArray(p.allowedModels) &&
            p.allowedModels.length &&
            p.allowedModels.includes(p.defaultModel),
        )
      : [],
    defaultModel: data.defaultModel || allowedModels[0] || DEFAULT_AI_CONFIG.defaultModel,
    allowedModels,
    uploadLimits: normalizeUploadLimits(data.uploadLimits),
    requiresUserKey:
      typeof data.requiresUserKey === 'boolean' ? data.requiresUserKey : DEFAULT_AI_CONFIG.requiresUserKey,
  };
}

export function buildAiHeaders(apiKey, { includeContentType = true, provider, language } = {}) {
  const headers = {};
  if (includeContentType) {
    headers['Content-Type'] = 'application/json';
  }
  if (provider && provider !== 'openrouter') headers['X-VibeGraph-Provider'] = provider;
  if (language) headers['Accept-Language'] = language;
  if (provider !== 'ollama' && apiKey?.trim()) {
    headers.Authorization = `Bearer ${apiKey.trim()}`;
  }
  return headers;
}

export function ensureAiReady(aiReady, onRequireAiKey, message) {
  if (aiReady) {
    return true;
  }
  onRequireAiKey?.(message || 'Open AI Settings and add your OpenRouter API key.');
  return false;
}

export async function fetchWithTimeout(path, options = {}, timeoutMs = 30000) {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), timeoutMs);

  try {
    return await fetch(path, {
      ...options,
      signal: controller.signal,
    });
  } finally {
    window.clearTimeout(timeoutId);
  }
}

export async function fetchAiJson(
  path,
  { apiKey, provider, language, method = 'POST', body, timeoutMs } = {},
) {
  const response = await fetchWithTimeout(
    path,
    {
      method,
      headers: buildAiHeaders(apiKey, { provider, language }),
      body: body ? JSON.stringify(body) : undefined,
    },
    timeoutMs,
  );

  if (!response.ok) {
    let detail = `Request failed (${response.status})`;
    try {
      const payload = await response.json();
      detail = payload.detail || payload.message || payload.error || detail;
    } catch {
      // Ignore JSON parsing failures and keep the HTTP fallback message.
    }
    const error = new Error(detail);
    error.status = response.status;
    throw error;
  }

  return response.json();
}

// Gateway/proxy statuses that signal a transient backend hiccup (e.g. a Fly.io
// cold start) worth retrying. Client (4xx) errors are deliberately excluded —
// retrying an invalid API key or a bad request just wastes time and money.
const TRANSIENT_HTTP_STATUSES = new Set([502, 503, 504]);

export function isRetryableAiError(error) {
  if (!error) {
    return false;
  }
  const { status } = error;
  if (status === undefined || status === null) {
    // No HTTP status means the request never completed. A plain network
    // failure is worth retrying; an abort/timeout is not — retrying would only
    // compound an already-long wait.
    return error.name !== 'AbortError';
  }
  return TRANSIENT_HTTP_STATUSES.has(status);
}

// Wraps fetchAiJson with bounded, backed-off retries for transient failures.
// Opt-in: callers that should NOT retry (explain, chat) keep using fetchAiJson
// directly, so this keeps the blast radius to the caller that needs it.
export async function fetchAiJsonWithRetry(
  path,
  options = {},
  { retries = 2, delaysMs = [1000, 2000], isRetryable = isRetryableAiError } = {},
) {
  let lastError;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      return await fetchAiJson(path, options);
    } catch (error) {
      lastError = error;
      if (attempt === retries || !isRetryable(error)) {
        throw error;
      }
      const delay = delaysMs[Math.min(attempt, delaysMs.length - 1)] ?? 0;
      if (delay > 0) {
        await new Promise((resolve) => window.setTimeout(resolve, delay));
      }
    }
  }
  // The loop always returns or throws; this satisfies control-flow analysis.
  throw lastError;
}

export function getFriendlyAiErrorMessage(error, fallbackMessage) {
  if (error instanceof Error && error.message) {
    const loweredMessage = error.message.toLowerCase();
    if (
      error.name === 'AbortError' ||
      loweredMessage === 'network error' ||
      loweredMessage.includes('failed to fetch') ||
      loweredMessage.includes('load failed')
    ) {
      return fallbackMessage;
    }
    return error.message;
  }
  return fallbackMessage;
}
