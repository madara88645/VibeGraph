import { useEffect, useRef, useState } from 'react';
import { FileDown, FileUp, LockKeyhole, Play, Settings2, Square } from 'lucide-react';
import { useLocale } from '../i18n/locale';
import { offline } from '../workspace/offline';
import { fetchAiJson } from '../utils/aiClient';
import { download } from '../workspace/snapshot';
import TokenPrices from './TokenPrices';
import {
  saveProgress,
  importProgress,
  cost,
  dollars,
  forecast,
  cleanRow,
  format,
  modes,
  names,
  packageText,
  schedule,
} from './experiment';

export function InputPreview({ catalog, caseId }) {
  const { t } = useLocale();
  const [mode, setMode] = useState('brief');
  const labels = names(t);
  const task = catalog.tasks.find((task) => task.id === caseId);
  return (
    <section className="lab-card lab-preview">
      <h3>{t('Exact model input', 'Modele gönderilecek metin')}</h3>
      <div className="lab-chips">
        {modes.map((m) => (
          <button key={m} aria-pressed={m === mode} onClick={() => setMode(m)}>
            {labels[m]}
          </button>
        ))}
      </div>
      <p className="lab-note">
        {t(
          'All conditions use the same English task, example files, and response format.',
          'Tüm koşullarda aynı İngilizce görev, örnek dosyalar ve yanıt biçimi kullanılır.',
        )}
      </p>
      <pre tabIndex={0} lang="en" aria-label={t('Prompt preview', 'İstek önizlemesi')}>
        {catalog.system}
        {'\n\n'}
        {packageText(task, mode, catalog)}
      </pre>
    </section>
  );
}

function reason(status, provider, t) {
  if (status === 404)
    return provider === 'ollama'
      ? t(
          'Ollama could not find this model for generation. Check the installed model tag and AI Settings.',
          'Ollama bu modelle yanıt üretemedi. Kurulu model etiketini ve YZ ayarlarını kontrol et.',
        )
      : t(
          'This model is unavailable. Select an accessible model in AI Settings.',
          'Bu modele erişilemiyor. YZ ayarlarından erişebildiğin bir model seç.',
        );
  if (status === 400)
    return t(
      'Check the model name and supported options in AI Settings.',
      'YZ ayarlarında model adını ve desteklenen seçenekleri kontrol et.',
    );
  if (status === 504)
    return t(
      'The provider took too long. Try again when it is available.',
      'Sağlayıcının yanıtı gecikti. Kullanılabilir olduğunda tekrar dene.',
    );
  if (status === 401 || status === 403)
    return t(
      'Check the credentials and model access in AI Settings.',
      'YZ ayarlarında anahtarı ve model erişimini kontrol et.',
    );
  if (status === 429)
    return t(
      'Rate or billing limit reached. Wait before retrying.',
      'Hız veya harcama sınırına ulaşıldı. Tekrar denemeden önce bekle.',
    );
  if (status === 409)
    return t('The exercises changed. Reload this page.', 'Görev sürümü değişti. Sayfayı yenile.');
  return t(
    'The provider request could not be verified. Check your model and connection.',
    'Sağlayıcı yanıtı doğrulanamadı. Modeli ve bağlantını kontrol et.',
  );
}

export default function ModelRun({ catalog, ai, busy, onBusy, onFinish, preview, setPreview }) {
  const { t, language } = useLocale();
  const [selected, setSelected] = useState([catalog.tasks[0].id]);
  const [repeats, setRepeats] = useState(1);
  const [seed, setSeed] = useState(41);
  const [current, setCurrent] = useState(null);
  const [stopping, setStopping] = useState(false);
  const [issue, setIssue] = useState(null);
  const [restored, setRestored] = useState(false);
  const [reading, setReading] = useState(false);
  const [badFile, setBadFile] = useState(false);
  const upload = useRef(null);
  const stop = useRef(false);
  const alive = useRef(true);
  const running = useRef(false);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      stop.current = true;
    };
  }, []);
  const { provider, effectiveModel: model } = ai;
  const [pricing, setPricing] = useState(null);
  const rates = pricing?.provider === provider && pricing.model === model ? pricing.rates : ['', ''];
  const ready = !offline && (provider === 'ollama' || (!!ai.apiKey?.trim() && ai.aiStatus !== 'invalid'));
  const configured = !current || (current.provider === provider && current.model === model);
  const total = selected.length * 3 * repeats;
  const completed = current?.rows.length || 0;
  const remaining = total - completed;
  const usage =
    offline || !Number.isInteger(seed) || seed < 0 || seed > 65535
      ? null
      : forecast(catalog, provider, schedule({ cases: selected, repeats, seed }).slice(completed));
  const taskName = (task) => (language === 'tr' ? task.titleTr : task.title);

  async function restore(event) {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file || running.current || current) return;
    setReading(true);
    setBadFile(false);
    try {
      if (file.size > 256 * 1024) throw new Error('Size');
      const report = importProgress(await file.text(), catalog);
      if (!alive.current || running.current) return;
      setSeed(report.seed);
      setSelected(report.cases);
      setPreview(schedule(report)[report.rows.length].caseId);
      setRepeats(report.repeats);
      setIssue(null);
      setCurrent(report);
      setRestored(true);
    } catch {
      setBadFile(true);
    } finally {
      setReading(false);
    }
  }

  async function run() {
    if (reading || !ready || running.current || !configured || !remaining || !selected.length) return;
    running.current = true;
    setBadFile(false);
    stop.current = false;
    setIssue(null);
    setStopping(false);
    const report = current || {
      format,
      revision: catalog.revision,
      provider,
      model,
      cases: selected,
      repeats,
      seed,
      rows: [],
    };
    const trials = schedule(report);
    let state = report;
    setCurrent(state);
    onBusy(true);
    try {
      for (const id of trials.slice(completed)) {
        if (stop.current || !alive.current) break;
        // One deliberately initiated request per cell. No project paths, no
        // retry helper and no credentials in saved results.
        const response = await fetchAiJson('/api/lab/trial', {
          apiKey: ai.apiKey,
          provider,
          language: 'en',
          timeoutMs: 90000,
          body: { revision: report.revision, model, caseId: id.caseId, mode: id.mode },
        });
        if (!alive.current) return;
        if (
          response.revision !== report.revision ||
          response.model !== model ||
          response.provider !== provider
        ) {
          throw new Error('Configuration mismatch');
        }
        const row = cleanRow({ ...response, round: id.round }, id, catalog);
        const decoding = response.decoding || 'prompt';
        if (!['object', 'prompt'].includes(decoding) || (state.decoding && state.decoding !== decoding))
          throw new Error('Output mode changed');
        state = { ...state, ...(response.decoding ? { decoding } : {}), rows: [...state.rows, row] };
        setCurrent(state);
      }
      if (state.rows.length === trials.length && alive.current) {
        setCurrent(null);
        onFinish(state, rates, restored);
        setRestored(false);
      }
    } catch (error) {
      if (alive.current) setIssue(error.status || 'network');
    } finally {
      running.current = false;
      if (alive.current) onBusy(false);
    }
  }

  return (
    <div className="lab-split">
      <section className="lab-card lab-setup">
        <h2>{t('Run a controlled comparison', 'Kontrollü karşılaştırma')}</h2>
        <p className="lab-note">
          {t(
            'One fresh request per condition. The model chooses a numeric edit and a related test. VibeGraph checks the result against four fixed examples.',
            'Her koşulda yeni bir istek yapılır. Model sayısal bir düzeltme ve ilgili testi seçer. VibeGraph sonucu dört sabit örnekle kontrol eder.',
          )}
        </p>
        <fieldset disabled={busy || reading || !!current}>
          <legend>{t('Exercises', 'Görevler')}</legend>
          {catalog.tasks.map((task) => (
            <div className="lab-choice" key={task.id}>
              <label>
                <input
                  type="checkbox"
                  checked={selected.includes(task.id)}
                  onChange={(e) => {
                    const next = selected.includes(task.id)
                      ? selected.filter((x) => x !== task.id)
                      : [...selected, task.id];
                    setSelected(catalog.tasks.map((x) => x.id).filter((id) => next.includes(id)));
                    if (e.target.checked) setPreview(task.id);
                  }}
                />
                <span>
                  {taskName(task)}
                  <small>{language === 'tr' ? task.taskTr : task.task}</small>
                </span>
              </label>
              <button
                type="button"
                className="text-btn"
                aria-pressed={preview === task.id}
                onClick={() => setPreview(task.id)}
              >
                {t('Inspect', 'İncele')}
              </button>
            </div>
          ))}
          <div className="lab-input-row">
            <label>
              {t('Repeats per task', 'Görev başına tekrar')}
              <select value={repeats} onChange={(e) => setRepeats(+e.target.value)}>
                {[1, 3, 5].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
            <label>
              {t('Order seed', 'Sıralama tohumu')}
              <input
                type="number"
                value={seed}
                min="0"
                max="65535"
                onChange={(e) => setSeed(e.target.value === '' ? '' : Number(e.target.value))}
              />
            </label>
          </div>
        </fieldset>
        {offline ? (
          <p className="lab-notice">
            {t(
              'Live runs need a web installation. You can still compare saved reports and record external trials offline.',
              'Canlı deneme için web kurulumu gerekir. Çevrimdışıyken kayıtlı raporları karşılaştırabilir veya harici deneyleri kaydedebilirsin.',
            )}
          </p>
        ) : (
          <>
            <div className="lab-connection">
              <span>
                <small>{t('Active model', 'Etkin model')}</small>
                <b>
                  {ai.aiContext.providerName} · {model}
                </b>
              </span>
              <button className="vg-button" disabled={busy} onClick={() => ai.openAiSettings()}>
                <Settings2 size={15} />
                {t('AI Settings', 'YZ ayarları')}
              </button>
            </div>
            <p className="lab-note lab-privacy">
              <LockKeyhole size={15} />
              {t(
                'Only the built-in examples and instructions go to this model. No uploaded files are included.',
                'Bu modele yalnızca hazır örnekler ve talimatlar gider. Yüklediğin dosyalar dahil edilmez.',
              )}
            </p>
            {usage && configured && (
              <details className="lab-rates">
                <summary>
                  {t('Estimate remaining usage', 'Kalan kullanımı hesapla')} · ~{usage.input}{' '}
                  {t('input tokens', 'girdi tokenı')}
                </summary>
                <p className="lab-note">
                  {t(
                    'Output allowance across the remaining requests',
                    'Kalan isteklerin toplam çıktı sınırı',
                  )}{' '}
                  · {usage.output} {t('tokens', 'token')}.{' '}
                  {t(
                    'Enter USD per million tokens. This estimate assumes four characters per input token and full output allowance. Tokenization, reasoning, caching and provider fees vary. This is not a spending cap.',
                    'Milyon token başına USD fiyatlarını gir. Tahmin, girdi tokenı başına dört karakter ve çıktı sınırının tam kullanımını varsayar. Token hesabı, akıl yürütme, önbellek ve sağlayıcı ücretleri değişebilir. Bu bir harcama sınırı sağlamaz.',
                  )}
                </p>
                <TokenPrices
                  preview
                  disabled={busy}
                  rates={rates}
                  onChange={(rates) => setPricing({ provider, model, rates })}
                />
                <p role="status" className="lab-note">
                  {t('Estimated remaining cost', 'Tahmini kalan tutar')} · {dollars(cost(usage, ...rates))}
                </p>
              </details>
            )}
            {current && (
              <div className="lab-progress">
                <progress
                  value={completed}
                  max={total}
                  aria-label={t('Requests completed', 'Tamamlanan istekler')}
                />
                <span role="status">
                  {completed} / {total} · {busy ? t('Running', 'Çalışıyor') : t('Paused', 'Duraklatıldı')}
                </span>
              </div>
            )}
            {restored && (
              <p role="status" className="lab-note">
                {t(
                  'Progress loaded. Verify the model and remaining request count before resuming.',
                  'İlerleme yüklendi. Devam etmeden önce modeli ve kalan istek sayısını doğrula.',
                )}
              </p>
            )}
            {badFile && (
              <p role="alert" className="lab-notice">
                {t(
                  'Choose a paused model run for the current exercises, up to 256 KiB.',
                  'Geçerli görevlerle duraklatılmış bir model deneyi seç. En fazla 256 KiB olabilir.',
                )}
              </p>
            )}
            {!configured && (
              <p className="lab-notice">
                {t(
                  'Switch back to the original model or discard this run.',
                  'Önceki modeli seç veya bu denemeyi sil.',
                )}{' '}
                {current.provider} · {current.model}
              </p>
            )}
            {issue && (
              <p role="alert" className="lab-notice">
                {reason(issue, current.provider, t)}{' '}
                {current.provider === 'ollama'
                  ? t('No automatic retries.', 'Otomatik tekrar yapılmadı.')
                  : t(
                      'No automatic retries. The last request might have been billed.',
                      'Otomatik tekrar yapılmadı. Son istek ücretlendirilmiş olabilir.',
                    )}
              </p>
            )}
            {!busy && (
              <p className="lab-note">
                {!selected.length
                  ? t('Select at least one exercise.', 'En az bir görev seç.')
                  : !ready
                    ? t(
                        'Enter a personal key in AI Settings. Shared keys are disabled for Agent Lab.',
                        'YZ ayarlarında kişisel anahtarını gir. Agent Lab ortak anahtarı kullanmaz.',
                      )
                    : provider === 'ollama'
                      ? t(
                          'Runs on the server’s local Ollama instance.',
                          'Sunucudaki yerel Ollama üzerinde çalışır.',
                        )
                      : t(
                          'Starting sends the indicated number of requests to your provider. Usage may incur charges.',
                          'Başlattığında belirtilen sayıda istek sağlayıcına gönderilir. Kullanım ücretli olabilir.',
                        )}
              </p>
            )}
            <div className="lab-actions">
              {busy ? (
                <button
                  className="vg-button"
                  onClick={() => {
                    stop.current = true;
                    setStopping(true);
                  }}
                  disabled={stopping}
                >
                  <Square size={13} />
                  {stopping
                    ? t('Finishing request…', 'İstek tamamlanıyor…')
                    : t('Stop after this request', 'Bu istekten sonra dur')}
                </button>
              ) : (
                <>
                  {current && (
                    <button
                      className="vg-button"
                      onClick={() => {
                        setIssue(null);
                        setRestored(false);
                        setCurrent(null);
                      }}
                    >
                      {t('Discard run', 'Denemeyi sil')}
                    </button>
                  )}
                  <button
                    className="vg-button primary"
                    onClick={run}
                    disabled={
                      reading ||
                      !ready ||
                      !configured ||
                      !remaining ||
                      !Number.isInteger(seed) ||
                      seed < 0 ||
                      seed > 65535
                    }
                  >
                    <Play size={14} />
                    {current ? t('Resume', 'Devam et') : t('Run', 'Başlat')} · {remaining}{' '}
                    {t(remaining === 1 ? 'request' : 'requests', 'istek')}
                  </button>
                </>
              )}
            </div>
            {!busy && (!current || completed > 0) && (
              <div className="lab-actions lab-resume">
                {current ? (
                  <button
                    className="text-btn"
                    onClick={() =>
                      download(saveProgress(current), 'vibegraph-progress.json', 'application/json')
                    }
                  >
                    <FileDown size={14} />
                    {t('Save model progress', 'Model ilerlemesini kaydet')}
                  </button>
                ) : (
                  <>
                    <input
                      hidden
                      type="file"
                      ref={upload}
                      accept=".json,application/json"
                      aria-label={t('Paused model run', 'Duraklatılmış model deneyi')}
                      onChange={restore}
                    />
                    <button className="text-btn" disabled={reading} onClick={() => upload.current?.click()}>
                      <FileUp size={14} />
                      {t('Open paused run', 'Duraklatılmış deney aç')}
                    </button>
                  </>
                )}
              </div>
            )}
          </>
        )}
      </section>
      <InputPreview catalog={catalog} caseId={preview} />
    </div>
  );
}
