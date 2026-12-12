import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, Download, FileText, FlaskConical, X } from 'lucide-react';
import { useLocale } from '../i18n/locale';
import { buildBrief } from './brief';
import { download } from './snapshot';

export default function BriefDialog({ index, anchor, route, truncated, onClose, onCompare }) {
  const { t, language } = useLocale();
  const [task, setTask] = useState('change');
  const [goal, setGoal] = useState('');
  const [budget, setBudget] = useState(1000);
  const [notice, setNotice] = useState('');
  const dialog = useRef(null);
  const preview = useRef(null);
  const brief = useMemo(
    () => buildBrief(index, anchor, { task, goal, budget, route, truncated, language }),
    [index, anchor, task, goal, budget, route, truncated, language],
  );
  useEffect(() => {
    const el = dialog.current;
    el.showModal();
    return () => el.close();
  }, []);
  async function copy() {
    try {
      await navigator.clipboard.writeText(brief.text);
      setNotice('copied');
    } catch {
      preview.current.select();
      setNotice('selected');
    }
  }
  return (
    <dialog
      className="brief-dialog"
      ref={dialog}
      onCancel={onClose}
      aria-labelledby="brief-title"
      onClick={(e) => {
        if (e.target === dialog.current) onClose();
      }}
    >
      <div className="brief-body" onChange={() => setNotice('')}>
        <div className="panel-title">
          <FileText size={18} />
          <h2 id="brief-title">{t('Agent context', 'Ajan bağlamı')}</h2>
          <button className="icon-btn" onClick={onClose} aria-label={t('Close context', 'Bağlamı kapat')}>
            <X size={17} />
          </button>
        </div>
        <p>
          {t(
            'Review this Markdown before sharing it with your coding agent. It contains project paths and symbol names, without source code.',
            'Kodlama ajanına göndermeden önce Markdown metnini incele. Dosya yolları ve sembol adları yer alır. Kaynak kodu eklenmez.',
          )}
        </p>
        <div className="brief-options">
          <label>
            {t('Task', 'Görev')}
            <select value={task} onChange={(e) => setTask(e.target.value)}>
              <option value="change">{t('Plan a change', 'Değişiklik planı')}</option>
              <option value="debug">{t('Investigate a bug', 'Hata inceleme')}</option>
              <option value="explain">{t('Explain the flow', 'Akışı açıkla')}</option>
            </select>
          </label>
          <label>
            {t('Target size', 'Hedef uzunluk')}
            <select value={budget} onChange={(e) => setBudget(Number(e.target.value))}>
              {[500, 1000, 2000, 4000].map((n) => (
                <option key={n} value={n}>
                  ~{n} {t('tokens', 'token')}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label>
          {t('Goal (optional)', 'Hedef (isteğe bağlı)')}
          <input
            value={goal}
            onChange={(e) => setGoal(e.target.value)}
            maxLength={480}
            placeholder={t('What should the agent investigate?', 'Ajan neyi incelemeli?')}
          />
        </label>
        <textarea
          aria-label={t('Context preview', 'Bağlam önizlemesi')}
          readOnly
          ref={preview}
          value={brief.text}
        />
        <small>
          {brief.count} {t(brief.count === 1 ? 'symbol' : 'symbols', 'sembol')} · ~{brief.estimate}{' '}
          {t('tokens at 4 characters per token', 'token (token başına 4 karakter)')}
        </small>
        {onCompare && (
          <button
            className="text-btn brief-lab"
            type="button"
            onClick={() => {
              const context = buildBrief(index, anchor, { task, budget, route, truncated, language });
              onCompare({ context: context.text, goal: goal.trim() });
            }}
          >
            <FlaskConical size={15} />
            {t('Compare this context in Agent Lab', 'Bu bağlamı Agent Lab’de karşılaştır')}
          </button>
        )}
        <div className="brief-actions">
          <small role="status">
            {notice === 'selected'
              ? t('Text selected. Use Ctrl/Cmd+C.', 'Metin seçildi. Ctrl/Cmd+C ile kopyala.')
              : t('Nothing sent', 'Paylaşım yapılmadı')}
          </small>
          <button className="vg-button" onClick={() => download(brief.text, 'vibegraph-context.md')}>
            <Download size={15} />
            .md
          </button>
          <button className="vg-button primary" onClick={copy}>
            {notice === 'copied' ? (
              <>
                <Check size={16} />
                {t('Copied', 'Kopyalandı')}
              </>
            ) : (
              <>
                <Copy size={16} />
                {t('Copy', 'Kopyala')}
              </>
            )}
          </button>
        </div>
      </div>
    </dialog>
  );
}
