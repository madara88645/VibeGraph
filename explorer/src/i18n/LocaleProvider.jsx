import { useEffect, useMemo, useState } from 'react';
import { Locale, initialLanguage } from './locale';

export default function LocaleProvider({ children }) {
  const [language, setLanguage] = useState(initialLanguage);
  useEffect(() => {
    document.documentElement.lang = language;
    document.title = language === 'tr' ? 'VibeGraph · Kod gezgini' : 'VibeGraph · Code explorer';
  }, [language]);
  const value = useMemo(
    () => ({
      language,
      t: (en, tr) => (language === 'tr' ? (tr ?? en) : en),
      switchLanguage: () => {
        const next = language === 'tr' ? 'en' : 'tr';
        setLanguage(next);
        try {
          localStorage.setItem('vg_language', next);
        } catch {
          /* Use the in-memory choice. */
        }
        const url = new URL(location.href);
        if (url.searchParams.has('lang')) {
          url.searchParams.set('lang', next);
          history.replaceState(history.state, '', url);
        }
      },
    }),
    [language],
  );
  return <Locale.Provider value={value}>{children}</Locale.Provider>;
}
