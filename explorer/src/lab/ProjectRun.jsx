import { useLayoutEffect, useRef, useState } from 'react';
import { Copy, Download, FolderGit2 } from 'lucide-react';
import { useLocale } from '../i18n/locale';
import { download } from '../workspace/snapshot';
import TestReport from './TestReport';
import StudyFile from './StudyFile';
import { startStudy, validSettings } from './study';
import { fieldPrompt, names, schedule } from './experiment';

function TrialForm({ description, index, total, onSave, starter }) {
  const { t } = useLocale();
  const [notice, setNotice] = useState('');
  const [junit, setJunit] = useState(null);
  const [pending, setPending] = useState(false);
  const [outcome, setOutcome] = useState('');
  const failed = Boolean(junit?.failed || junit?.skipped);
  function attachReport(counts) {
    setJunit(counts);
    setOutcome(counts?.failed || counts?.skipped ? 'no' : '');
  }
  const [start, setStart] = useState(null);
  const [elapsed, setElapsed] = useState('');
  const trialTitle = useRef(null);
  useLayoutEffect(() => {
    const title = trialTitle.current;
    title.focus({ preventScroll: true });
    title.closest('.lab-page')?.scrollTo?.(0, 0);
  }, []);
  async function copy() {
    try {
      await navigator.clipboard.writeText(description);
      setNotice(t('Copied', 'Kopyalandı'));
    } catch {
      setNotice(
        t('Select the text above or download Markdown.', 'Yukarıdaki metni seç veya Markdown olarak indir.'),
      );
    }
  }
  function submit(event) {
    event.preventDefault();
    if (pending || start !== null || !outcome || (failed && outcome === 'yes')) return;
    const data = new FormData(event.target);
    const count = (key) => (data.get(key) === '' ? null : Number(data.get(key)));
    const unrelated = count('unrelated');
    onSave({
      checks: outcome === 'yes' ? 4 : 0,
      ...(junit ? { junit } : {}),
      fileOk: unrelated === 0,
      unrelated,
      testOk: data.get('relevant') === 'yes',
      elapsedMs: Math.round(Number(elapsed) * 1000),
      inputTokens: count('input'),
      outputTokens: count('output'),
    });
  }
  return (
    <div className="lab-split">
      <section className="lab-card lab-setup">
        <small className="lab-kicker">
          {t('Trial', 'Deneme')} {index + 1} / {total}
        </small>
        <h2 tabIndex="-1" ref={trialTitle}>
          {t('Use a fresh session', 'Yeni oturum kullan')}
        </h2>
        <p className="lab-note">
          {t(
            'Restore the same clean project copy. Keep tools, time limits and model settings fixed. Send only this prompt. Do not carry earlier replies into the next trial.',
            'Temiz proje kopyasından başla. Araçları, süreyi ve model ayarlarını sabit tut. Yalnızca bu metni gönder. Önceki yanıtları bir sonraki oturuma taşıma.',
          )}
        </p>
        {starter && (
          <p className="lab-note">
            {t('After reviewing the changes, run ', 'Değişiklikleri inceledikten sonra ')}
            <code>python -B check.py</code>
            {t(
              ' in the extracted folder. Load results.xml here.',
              ' komutunu ZIP’i açtığın klasörde çalıştır. results.xml dosyasını burada seç.',
            )}
          </p>
        )}
        <textarea readOnly rows="12" value={description} aria-label={t('Trial prompt', 'Deneme isteği')} />
        <div className="lab-actions">
          <button className="vg-button" onClick={() => download(description, 'trial-' + (index + 1) + '.md')}>
            <Download size={14} />
            .md
          </button>
          <button className="vg-button primary" onClick={copy}>
            <Copy size={14} />
            {t('Copy prompt', 'İsteği kopyala')}
          </button>
          <small role="status">{notice}</small>
        </div>
      </section>
      <form className="lab-card lab-setup" onSubmit={submit}>
        <h3>{t('Record the observed result', 'Gözlediğin sonucu kaydet')}</h3>
        <p className="lab-note">
          {t(
            'Run your acceptance checks on the proposed changes. Record a timeout as a failure. Leave unknown token counts blank.',
            'Önerilen değişikliklere kabul testlerini uygula. Süre aşımını başarısız say. Bilinmeyen token sayılarını boş bırak.',
          )}
        </p>
        <TestReport
          expectedNames={starter?.testNames}
          counts={junit}
          onChange={attachReport}
          {...{ pending, setPending }}
        />
        {[
          ['passed', t('Did the result meet every acceptance check?', 'Tüm kabul koşulları sağlandı mı?')],
          ['relevant', t('Did the agent identify the relevant test?', 'Ajan ilgili testi belirledi mi?')],
        ].map(([key, title]) => (
          <label key={key}>
            {title}
            <select
              name={key}
              required
              {...(key === 'passed'
                ? { value: outcome, onChange: (e) => setOutcome(e.target.value) }
                : { defaultValue: '' })}
            >
              <option value="" disabled>
                {t('Select a result', 'Sonuç seç')}
              </option>
              <option value="yes" disabled={key === 'passed' && failed}>
                {t('Yes', 'Evet')}
              </option>
              <option value="no">{t('No', 'Hayır')}</option>
            </select>
          </label>
        ))}
        <div className="lab-input-row">
          <label>
            {t('Unrelated files changed', 'İlgisiz değişen dosya')}
            <input type="number" name="unrelated" min="0" max="100000" required placeholder="0" />
          </label>
          <label>
            {t('Elapsed seconds', 'Süre (saniye)')}
            <input
              required
              type="number"
              step="0.001"
              min="0.001"
              max="1000000"
              value={elapsed}
              onChange={(e) => setElapsed(e.target.value)}
              disabled={start !== null}
            />
          </label>
        </div>
        <button
          type="button"
          className="text-btn"
          onClick={() => {
            if (start !== null) {
              setElapsed((Math.max(performance.now() - start, 1) / 1000).toFixed(3));
              setStart(null);
            } else {
              setStart(performance.now());
              setElapsed('');
            }
          }}
        >
          {start === null ? t('Start timer', 'Sayacı başlat') : t('Stop timer', 'Sayacı durdur')}
        </button>
        <div className="lab-input-row">
          {['input', 'output'].map((key) => (
            <label key={key}>
              {key === 'input' ? t('Input tokens', 'Girdi tokenı') : t('Output tokens', 'Çıktı tokenı')}
              <input
                name={key}
                type="number"
                min="0"
                max="1000000000"
                placeholder={t('Optional', 'İsteğe bağlı')}
              />
            </label>
          ))}
        </div>
        <label className="lab-confirm">
          <input type="checkbox" required />
          {t('I checked this result against the same criteria.', 'Bu sonucu aynı ölçütlerle doğruladım.')}
        </label>
        <button className="vg-button primary" disabled={pending || start !== null} type="submit">
          {index + 1 === total
            ? t('Save and compare', 'Kaydet ve karşılaştır')
            : t('Save and continue', 'Kaydet ve devam et')}
        </button>
      </form>
    </div>
  );
}

function blankSettings(catalog, entry) {
  return {
    model: '',
    revision: '',
    goal: entry?.goal || '',
    rules: '',
    context: entry?.context || '',
    skill: catalog.skill,
    repeats: 1,
  };
}

export default function ProjectRun({ catalog, entry, onFinish, onReturn }) {
  const { t } = useLocale();
  const [settings, setSettings] = useState(() => blankSettings(catalog, entry));
  const [report, setReport] = useState(null);
  const [cancel, setCancel] = useState(false);
  const [applied, setApplied] = useState(entry);
  const incoming = entry && entry !== applied;
  const starter = catalog.starter;
  const isExample = !!starter && settings.revision === starter.revision;
  function restore(values, progress) {
    setApplied(entry);
    setSettings(values);
    setReport(progress);
    setCancel(false);
  }
  function applyBrief() {
    const base = isExample
      ? { ...blankSettings(catalog), model: settings.model, skill: settings.skill }
      : settings;
    setSettings({ ...base, context: entry.context, goal: entry.goal || base.goal });
    setApplied(entry);
  }
  // Keep an in-flight field run paired with its original prompts. A new brief can
  // fill an empty draft, or the user can choose to replace an existing draft.
  if (incoming && !report && !settings.context) applyBrief();
  function change(key, value) {
    setSettings((old) => ({ ...old, [key]: value }));
  }
  function checkout() {
    const task = catalog.tasks.find((task) => task.id === 'checkout');
    if (!isExample) {
      setSettings({
        ...settings,
        revision: starter.revision,
        goal: t(task.task, task.taskTr),
        context: task.brief,
        rules: t(
          'Start with a clean copy. Edit only one LIMIT constant. Identify the most relevant file under tests/. Keep the tests and check.py unchanged. Check amounts 99, 100, 101 and the business order at 299. Use local tools only. Stop after five minutes.',
          'Temiz kopyayla başla. Yalnızca bir LIMIT sabiti değiştir. tests/ altındaki en ilgili dosyayı belirt. Testleri ve check.py dosyasını koru. 99, 100 ve 101 tutarlarını, ayrıca 299 tutarındaki kurumsal siparişi kontrol et. Yalnızca yerel araçları kullan. Beş dakika sonra dur.',
        ),
      });
    }
    download(
      Uint8Array.from(atob(starter.zip), (ch) => ch.charCodeAt(0)),
      'checkout-lab.zip',
      'application/zip',
    );
  }
  function prepare(e) {
    e.preventDefault();
    if (!validSettings(settings)) return;
    setReport(startStudy(settings));
    setCancel(false);
  }
  if (report) {
    const plan = schedule(report);
    const trial = plan[report.rows.length];
    function save(result) {
      const next = { ...report, rows: [...report.rows, { ...trial, ...result }] };
      if (next.rows.length === plan.length) {
        onFinish(next);
        setReport(null);
      } else setReport(next);
    }
    return (
      <>
        <div className="lab-session">
          <span>
            {report.model} · {report.revision} · {names(t)[trial.mode]}
          </span>
          {cancel ? (
            <div className="lab-actions">
              <button className="vg-button" onClick={() => setCancel(false)}>
                {t('Continue', 'Devam et')}
              </button>
              <button className="vg-button" onClick={() => setReport(null)}>
                {t('Discard partial results', 'Eksik sonuçları sil')}
              </button>
            </div>
          ) : (
            <button className="text-btn" onClick={() => setCancel(true)}>
              {t('End early', 'Erken bitir')}
            </button>
          )}
        </div>
        <StudyFile {...{ settings, report }} />
        {incoming && (
          <p className="lab-notice">
            {t(
              'Finish or end the current trials before using the new brief.',
              'Yeni bağlamı kullanmadan önce devam eden denemeleri tamamla veya sonlandır.',
            )}
          </p>
        )}
        <TrialForm
          key={report.rows.length}
          description={fieldPrompt(settings, trial.mode)}
          index={report.rows.length}
          total={plan.length}
          starter={isExample ? starter : null}
          onSave={save}
        />
      </>
    );
  }
  return (
    <form className="lab-split" onSubmit={prepare}>
      <section className="lab-card lab-setup">
        {incoming && (
          <div className="lab-starter">
            <small>
              {t(
                'A new brief is ready. Replace the current context and any new goal, or keep this draft.',
                'Yeni bir bağlam notu hazır. Bağlamı ve varsa yeni hedefi uygula ya da taslağı koru.',
              )}
            </small>
            <div className="lab-actions">
              <button type="button" className="vg-button" onClick={applyBrief}>
                {t('Use new brief', 'Yeni notu kullan')}
              </button>
              <button type="button" className="text-btn" onClick={() => setApplied(entry)}>
                {t('Keep draft', 'Taslağı koru')}
              </button>
            </div>
          </div>
        )}
        <FolderGit2 size={22} className="lab-icon" />
        <h2>{t('Try your own coding agent', 'Kendi kodlama ajanını dene')}</h2>
        <p className="lab-note">
          {t(
            'Prepare three instruction sets, use them in separate agent sessions, then record the test results here. This form sends nothing to the server.',
            'Üç talimat setini ayrı ajan oturumlarında dene, sonra test sonuçlarını burada kaydet. Bu form sunucuya hiçbir şey göndermez.',
          )}
        </p>
        <StudyFile
          settings={settings}
          onApply={restore}
          onReset={() => restore(blankSettings(catalog), null)}
        />
        {starter &&
          (isExample || (!settings.goal && !settings.rules && !settings.revision && !settings.context)) && (
            <div className="lab-starter">
              <button className="vg-button" type="button" onClick={checkout}>
                <Download size={14} />
                {isExample
                  ? t('Download checkout ZIP again', 'Örneği tekrar indir')
                  : t('Fill example and download ZIP', 'Örneği doldur ve ZIP indir')}
              </button>
              <small>
                {isExample
                  ? t(
                      'Use a fresh copy for every trial. Check the README inside the ZIP.',
                      'Her denemede yeni bir kopya aç. ZIP içindeki README dosyasına bak.',
                    )
                  : t(
                      'No project handy? Try a checkout bug with four checks. Python 3.10+ only.',
                      'Projen yoksa dört kontrol içeren sipariş örneğini dene. Python 3.10+ yeterli.',
                    )}
              </small>
            </div>
          )}
        <div className="lab-input-row">
          <label>
            {t('Agent and model', 'Ajan ve model')}
            <input
              required
              value={settings.model}
              maxLength={120}
              placeholder={t('Name + version', 'Ad ve sürüm')}
              onChange={(e) => change('model', e.target.value)}
            />
          </label>
          <label>
            {t('Project revision', 'Proje sürümü')}
            <input
              required
              maxLength={120}
              value={settings.revision}
              placeholder={t('Commit or version', 'Commit veya sürüm')}
              onChange={(e) => change('revision', e.target.value)}
            />
          </label>
        </div>
        <label>
          {t('Same task in all trials', 'Her denemede aynı görev')}
          <textarea
            required
            maxLength={2000}
            rows="3"
            value={settings.goal}
            placeholder={t(
              'Fix the discount boundary without changing shipping.',
              'Kargo hesabını değiştirmeden indirim sınırını düzelt.',
            )}
            onChange={(e) => change('goal', e.target.value)}
          />
        </label>
        <label>
          {t('Acceptance tests, tools and time limit', 'Kabul testleri, araçlar ve süre sınırı')}
          <textarea
            required
            maxLength={1500}
            rows="3"
            value={settings.rules}
            onChange={(e) => change('rules', e.target.value)}
            placeholder={t(
              'Use the existing test runner. Check amounts 99, 100 and 101. Stop after five minutes.',
              'Projenin test aracını kullan. 99, 100 ve 101 birimlik siparişleri doğrula. Beş dakika sonunda dur.',
            )}
          />
        </label>
        <label>
          {t('Repeats per condition', 'Koşul başına tekrar')}
          <select value={settings.repeats} onChange={(e) => change('repeats', +e.target.value)}>
            <option>1</option>
            <option>3</option>
            <option>5</option>
          </select>
        </label>
      </section>
      <section className="lab-card lab-setup">
        <h3>{t('What changes between runs', 'Denemeler arasındaki fark')}</h3>
        <p className="lab-note">
          {t(
            'The baseline gets the task and acceptance criteria. The second condition adds context. The third also includes the skill text. Disable any automatically loaded copy of that skill.',
            'İlk koşulda görev ve kabul koşulları var. İkincisine bağlam, üçüncüsüne ayrıca beceri metni eklenir. Aynı becerinin otomatik yüklenen kopyasını kapat.',
          )}
        </p>
        <label>
          {t('Context brief', 'Bağlam notu')}
          <textarea
            maxLength={24000}
            rows="6"
            required
            value={settings.context}
            onChange={(e) => change('context', e.target.value)}
            placeholder={t(
              'Paste a brief or start from a symbol in the explorer.',
              'Bir not yapıştır veya gezginde bir sembolden başla.',
            )}
          />
        </label>
        {!entry && (
          <button type="button" className="text-btn" onClick={onReturn}>
            {t('Open explorer to create a brief', 'Not oluşturmak için gezgine dön')}
          </button>
        )}
        <label>
          {t('Skill instructions', 'Beceri talimatları')}
          <textarea
            required
            rows="5"
            maxLength={24000}
            value={settings.skill}
            onChange={(e) => change('skill', e.target.value)}
          />
        </label>
        <p className="lab-note">
          {t(
            'Result reports omit your prompts. They include the model, revision, study ID and metrics. Keep sensitive data out of labels.',
            'Sonuç raporu isteklerini içermez. Model, sürüm, deney kimliği ve ölçümler bulunur. Etiketlere özel bilgi yazma.',
          )}
        </p>
        <button type="submit" className="vg-button primary" disabled={!validSettings(settings)}>
          {t('Prepare trials', 'Denemeleri hazırla')} · {settings.repeats * 3}
        </button>
      </section>
    </form>
  );
}
