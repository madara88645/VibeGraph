import { useRef, useState } from 'react';
import { CheckCircle2, Eye, EyeOff, Info, LoaderCircle, Settings2, X } from 'lucide-react';
import Dialog from '../workspace/Dialog';
import { useLocale } from '../i18n/locale';
import { fetchAiJson } from '../utils/aiClient';

export default function AISettingsModal(props) {
  if (!props.isOpen) return null;
  return <ConnectionForm key={props.apiConfig.id || 'openrouter'} {...props} />;
}

function ConnectionForm({
  apiConfig,
  providers,
  draftApiKey,
  draftModel,
  onClose,
  onSave,
  onClear,
  configError,
  onDraftApiKeyChange,
  onDraftModelChange,
  onDraftProviderChange,
}) {
  const { t, language } = useLocale();
  const [visible, setVisible] = useState(false);
  const [check, setCheck] = useState('');
  const attempt = useRef(0);
  const id = apiConfig.id || 'openrouter';
  const name = apiConfig.name || 'OpenRouter';
  const local = id === 'ollama';
  const clearLabel = draftApiKey ? t('Clear Key', 'Anahtarı sil') : t('Key is already clear', 'Anahtar yok');
  const showLabel = visible ? t('Hide key', 'Anahtarı gizle') : t('Show key', 'Anahtarı göster');
  const model = apiConfig.allowedModels.includes(draftModel) ? draftModel : apiConfig.defaultModel;
  const hints = {
    loading: t('Reading model list…', 'Model listesi alınıyor…'),
    ok: t('Model listed. Generation was not tested.', 'Model listede. Yanıt üretimi denenmedi.'),
    unlisted: t(
      'Connected. The selected model was not in the returned list.',
      'Bağlantı kuruldu. Seçilen model dönen listede yok.',
    ),
    denied: t(
      'Access denied. Check this provider’s key.',
      'Erişim reddedildi. Sağlayıcının anahtarını kontrol et.',
    ),
    error: t(
      'Could not read the model list. Check the connection or try again.',
      'Model listesi alınamadı. Bağlantıyı kontrol et veya tekrar dene.',
    ),
  };
  const reset = () => {
    attempt.current++;
    setCheck('');
  };
  async function checkConnection() {
    const request = ++attempt.current;
    setCheck('loading');
    try {
      const result = await fetchAiJson('/api/ai-check', {
        apiKey: draftApiKey,
        provider: id,
        language,
        body: { model },
        timeoutMs: 15000,
      });
      if (attempt.current === request) setCheck(result.listed ? 'ok' : 'unlisted');
    } catch (error) {
      if (attempt.current === request) setCheck([401, 403].includes(error.status) ? 'denied' : 'error');
    }
  }

  return (
    <Dialog className="connection-dialog" titleId="ai-title" onDismiss={onClose}>
      <header className="panel-title">
        <Settings2 size={18} />
        <h2 id="ai-title">{t('AI Settings', 'Yapay zekâ ayarları')}</h2>
        <button
          type="button"
          className="icon-btn"
          aria-label={t('Close AI Settings', 'Ayarları kapat')}
          onClick={onClose}
        >
          <X size={17} />
        </button>
      </header>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onSave({ apiKey: local ? '' : draftApiKey.trim(), model });
        }}
        autoComplete="off"
      >
        <div className="settings-fields">
          {configError && <p role="alert">{configError}</p>}
          <label>
            {t('Provider', 'Sağlayıcı')}
            <select value={id} onChange={(e) => onDraftProviderChange?.(e.target.value)}>
              {(providers || [{ id, name }]).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t('Model', 'Model')}
            <select
              value={model}
              onChange={(e) => {
                reset();
                onDraftModelChange(e.target.value);
              }}
            >
              {apiConfig.allowedModels.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </label>
          {!local && (
            <div className="key-field">
              <label htmlFor="ai-settings-key">
                {name} {t('API Key', 'API anahtarı')}
              </label>
              <div className="key-wrap">
                <input
                  id="ai-settings-key"
                  type={visible ? 'text' : 'password'}
                  spellCheck={false}
                  autoCapitalize="none"
                  autoCorrect="off"
                  autoComplete="off"
                  maxLength={1024}
                  placeholder={t(`Paste your ${name} key`, `${name} anahtarını yapıştır`)}
                  value={draftApiKey}
                  onChange={(event) => {
                    reset();
                    onDraftApiKeyChange(event.target.value);
                  }}
                />
                <button
                  type="button"
                  className="icon-btn"
                  title={showLabel}
                  aria-label={showLabel}
                  onClick={() => setVisible((v) => !v)}
                >
                  {visible ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>
          )}
          <div className="provider-notice">
            <Info size={16} />
            <div>
              {local ? (
                t(
                  'Ollama runs on the VibeGraph server. Verify its location before sending private code. No key is sent.',
                  'Ollama, VibeGraph sunucusunda çalışır. Özel kod göndermeden önce sunucunun konumunu doğrula. Anahtar gönderilmez.',
                )
              ) : (
                <>
                  {apiConfig.requiresUserKey
                    ? t('Use your own API key.', 'Kendi API anahtarını kullan.')
                    : t(
                        'Leave blank to use the server key.',
                        'Sunucunun anahtarını kullanmak için boş bırak.',
                      )}{' '}
                  {t(
                    `This tab keeps your key for ${name}. VibeGraph forwards it and the selected code to ${apiConfig.host || 'openrouter.ai'} for AI requests.`,
                    `Anahtar bu sekmede ${name} için saklanır. Yapay zekâ isteklerinde VibeGraph, anahtarı ve seçilen kodu ${apiConfig.host || 'openrouter.ai'} adresine iletir.`,
                  )}
                </>
              )}
              {id === 'openai' && (
                <p>
                  {t(
                    'OpenAI API billing is separate from ChatGPT subscriptions.',
                    'OpenAI API kullanımı ChatGPT aboneliğinden ayrı ücretlendirilir.',
                  )}
                </p>
              )}
            </div>
          </div>
          <div className="connection-check">
            <button
              className="vg-button"
              type="button"
              disabled={check === 'loading' || (apiConfig.requiresUserKey && !draftApiKey.trim())}
              onClick={checkConnection}
            >
              {check === 'loading' ? <LoaderCircle size={14} className="spin" /> : <CheckCircle2 size={15} />}
              {t('Check connection', 'Bağlantıyı dene')}
            </button>
            <small role="status" data-state={check}>
              {hints[check] ||
                t('Reads the model list without sending code.', 'Kod göndermeden model listesini okur.')}
            </small>
          </div>
        </div>
        <footer className="settings-actions">
          {!local && (
            <span title={clearLabel}>
              <button
                type="button"
                className="text-btn"
                aria-label={t('Clear Key', 'Anahtarı sil')}
                disabled={!draftApiKey}
                onClick={() => {
                  reset();
                  setVisible(false);
                  onClear();
                }}
              >
                {t('Clear Key', 'Anahtarı sil')}
              </button>
            </span>
          )}
          <button className="vg-button" type="button" onClick={onClose}>
            {t('Cancel', 'İptal')}
          </button>
          <button className="vg-button primary" type="submit">
            {t('Save', 'Kaydet')}
          </button>
        </footer>
      </form>
    </Dialog>
  );
}
