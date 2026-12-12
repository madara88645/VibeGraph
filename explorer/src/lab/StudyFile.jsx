import { useRef, useState } from 'react';
import { FileDown, FileUp } from 'lucide-react';
import { useLocale } from '../i18n/locale';
import { download } from '../workspace/snapshot';
import { fieldPrompt } from './experiment';
import { readStudy, saveStudy, studyLimit, validSettings } from './study';

export default function StudyFile({ settings, report, onApply, onReset }) {
  const { t } = useLocale();
  const upload = useRef(null);
  const panel = useRef(null);
  const [preview, setPreview] = useState(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);
  const [reset, setReset] = useState(false);

  async function read(event) {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    setPending(true);
    setPreview(null);
    setReset(false);
    setError(false);
    try {
      if (file.size > studyLimit) throw new Error('Size');
      setPreview(readStudy(await file.text()));
    } catch {
      setError(true);
    } finally {
      setPending(false);
    }
  }
  function close() {
    setPreview(null);
    setReset(false);
    setError(false);
    panel.current.open = false;
  }
  function apply(resume) {
    const { settings: loaded, report: previous } = preview;
    close();
    onApply(loaded, resume ? previous : null);
  }
  const completed = report?.rows.length || 0;
  const previous = preview?.report.rows.length || 0;
  return (
    <details ref={panel} className="lab-study">
      <summary>
        {report
          ? t('Save progress', 'İlerlemeyi kaydet')
          : t('Save or reopen a study', 'Deneyi kaydet veya aç')}
      </summary>
      <p className="lab-note">
        {t(
          'This private JSON contains the task, rules, context, skill and saved trials in plain text. Keep it on a trusted device. Only completed trials are included.',
          'Bu özel JSON dosyası görev, kurallar, bağlam, beceri ve kaydedilmiş denemeleri açık metinle içerir. Güvendiğin bir cihazda sakla. Yalnızca tamamladığın denemeler kaydedilir.',
        )}
      </p>
      <div className="lab-actions">
        <button
          type="button"
          className="vg-button"
          disabled={!validSettings(settings)}
          onClick={() =>
            download(
              saveStudy(settings, report?.rows || []),
              'vibegraph-private-study.json',
              'application/json',
            )
          }
        >
          <FileDown size={14} />
          {t('Save private file', 'Özel dosyayı kaydet')}
          {report && ' · ' + completed + '/' + settings.repeats * 3}
        </button>
        {!report && (
          <>
            <button
              type="button"
              className="vg-button"
              disabled={pending}
              onClick={() => upload.current?.click()}
            >
              <FileUp size={14} />
              {t('Open private file', 'Özel dosya aç')}
            </button>
            <input
              ref={upload}
              hidden
              type="file"
              accept=".json,application/json"
              aria-label={t('Private study file', 'Özel deney dosyası')}
              onChange={read}
            />
            <button
              type="button"
              className="text-btn"
              disabled={pending}
              onClick={() => {
                setReset(true);
                setPreview(null);
                setError(false);
              }}
            >
              {t('Clear draft', 'Taslağı temizle')}
            </button>
          </>
        )}
      </div>
      {error && (
        <p className="lab-caution" role="alert">
          {t(
            'Choose an intact private study from Agent Lab, up to 512 KiB.',
            'Agent Lab’den kaydedilmiş, değişmemiş bir özel deney dosyası seç. En fazla 512 KiB olabilir.',
          )}
        </p>
      )}
      {reset && (
        <div className="lab-actions">
          <small>
            {t(
              'Remove this draft and restore the default skill?',
              'Taslak silinip varsayılan beceri geri yüklensin mi?',
            )}
          </small>
          <button className="text-btn" type="button" onClick={close}>
            {t('Cancel', 'Vazgeç')}
          </button>
          <button
            className="vg-button"
            type="button"
            onClick={() => {
              close();
              onReset();
            }}
          >
            {t('Clear fields', 'Alanları temizle')}
          </button>
        </div>
      )}
      {preview && (
        <div className="lab-study-preview">
          <strong>
            {preview.report.model} · {preview.report.revision} · {previous}/{preview.report.repeats * 3}
          </strong>
          <p className="lab-note">
            {t(
              'Review the full instructions before replacing the draft. Loading a file never sends a prompt or runs a command.',
              'Taslağı değiştirmeden önce tüm talimatları oku. Dosyayı açmak istek göndermez veya komut çalıştırmaz.',
            )}
          </p>
          <textarea
            rows="7"
            readOnly
            aria-label={t('Saved instructions', 'Kayıtlı talimatlar')}
            value={fieldPrompt(preview.settings, 'skill')}
          />
          <div className="lab-actions">
            {!!previous && (
              <button className="vg-button primary" type="button" onClick={() => apply(true)}>
                {t('Resume at trial ', 'Denemeye dön · ')}
                {previous + 1}
              </button>
            )}
            <button className="vg-button" type="button" onClick={() => apply(false)}>
              {t('Use as new draft', 'Yeni taslak olarak kullan')}
            </button>
            <button className="text-btn" type="button" onClick={close}>
              {t('Cancel', 'Vazgeç')}
            </button>
          </div>
        </div>
      )}
    </details>
  );
}
