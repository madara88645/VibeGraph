import { useRef, useState } from 'react';
import { FileCheck2 } from 'lucide-react';
import { useLocale } from '../i18n/locale';
import { junitCounts, xmlLimit } from './junit';

export default function TestReport({ expectedNames, counts, onChange, pending, setPending }) {
  const { t } = useLocale();
  const [invalid, setInvalid] = useState(false);
  const upload = useRef(null);
  async function read(event) {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    setPending(true);
    setInvalid(false);
    try {
      if (file.size > xmlLimit) throw new Error('Size');
      onChange(junitCounts(await file.text(), expectedNames));
    } catch {
      onChange(null);
      setInvalid(true);
    } finally {
      setPending(false);
    }
  }
  return (
    <div className="lab-junit">
      <div className="lab-actions">
        <button
          type="button"
          className="vg-button"
          disabled={pending}
          onClick={() => upload.current?.click()}
        >
          <FileCheck2 size={15} />
          {t('Read JUnit XML', 'JUnit XML oku')}
        </button>
        {counts && (
          <button type="button" className="text-btn" disabled={pending} onClick={() => onChange(null)}>
            {t('Remove report', 'Raporu kaldır')}
          </button>
        )}
        <input
          type="file"
          hidden
          ref={upload}
          accept=".xml,text/xml,application/xml"
          aria-label={t('JUnit report', 'JUnit raporu')}
          onChange={read}
        />
      </div>
      {invalid ? (
        <small role="alert">
          {expectedNames
            ? t(
                'Choose results.xml from this checkout example. All four named checks are required.',
                'Bu sipariş örneğinin results.xml dosyasını seç. Dört kontrolün de adı bulunmalı.',
              )
            : t(
                'Use a complete JUnit XML file with test cases, up to 2 MiB.',
                'Test içeren eksiksiz bir JUnit XML dosyası seç. En fazla 2 MiB olabilir.',
              )}
        </small>
      ) : counts ? (
        <small role="status">
          {counts.passed} {t('passed', 'geçti')} · {counts.failed} {t('failed', 'başarısız')} ·{' '}
          {counts.skipped} {t('skipped', 'atlandı')}.{' '}
          {t(
            'Confirm the report covers all acceptance criteria.',
            'Raporun tüm kabul koşullarını kapsadığını doğrula.',
          )}
        </small>
      ) : (
        <small>
          {t(
            'Optional. Read locally. Only test counts are saved.',
            'İsteğe bağlı. Yerel okunur. Yalnızca test sayıları kaydedilir.',
          )}
        </small>
      )}
    </div>
  );
}
