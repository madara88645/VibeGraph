import { createContext, useContext } from 'react';

export const Locale = createContext({ language: 'en', t: (english) => english, switchLanguage() {} });
export const useLocale = () => useContext(Locale);

export function initialLanguage() {
  const query = new URLSearchParams(location.search).get('lang');
  if (['tr', 'en'].includes(query)) return query;
  try {
    return localStorage.getItem('vg_language') === 'tr' ? 'tr' : 'en';
  } catch {
    return 'en';
  }
}

export function symbolTypes(t) {
  return {
    function: t('function', 'fonksiyon'),
    class: t('class', 'sınıf'),
    module: t('module', 'modül'),
    unresolved: t('unresolved', 'belirsiz'),
    external: t('external', 'harici'),
    builtin: t('built-in', 'yerleşik'),
    imported_local: t('import', 'içe aktarma'),
  };
}
export const languageNames = { python: 'Python', javascript: 'JavaScript', typescript: 'TypeScript' };
