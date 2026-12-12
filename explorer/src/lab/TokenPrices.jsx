import { useLocale } from '../i18n/locale';

export default function TokenPrices({ rates, onChange, preview = false, disabled = false }) {
  const { t } = useLocale();
  const labels = preview
    ? [t('Planned input rate', 'Planlanan girdi fiyatı'), t('Planned output rate', 'Planlanan çıktı fiyatı')]
    : [t('Input rate', 'Girdi fiyatı'), t('Output rate', 'Çıktı fiyatı')];
  return (
    <div className="lab-input-row">
      {labels.map((title, i) => (
        <label key={title}>
          {title}
          <input
            type="number"
            min="0"
            max="1000000"
            step="any"
            placeholder="USD / 1M"
            disabled={disabled}
            value={rates[i]}
            onChange={(e) => onChange(rates.map((r, j) => (i === j ? e.target.value : r)))}
          />
        </label>
      ))}
    </div>
  );
}
