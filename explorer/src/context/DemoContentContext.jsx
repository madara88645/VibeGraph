import { createContext, useCallback, useContext, useMemo, useState } from 'react';

import { useLocale } from '../i18n/locale';
import { turkishLesson, turkishQuestions } from '../i18n/demo';

const DemoContentContext = createContext(null);

export function DemoContentProvider({ children }) {
  const {language}=useLocale();
  const [content, setContent] = useState(null);

  const setDemoContent = useCallback((next) => {
    setContent(next && typeof next === 'object' ? next : null);
  }, []);
  const clearDemoContent = useCallback(() => setContent(null), []);

  const getBakedExplanation = useCallback(
    (nodeId, level) => {
      const entry = content?.explanations?.[nodeId];
      const detail = (language==='tr' && turkishLesson(nodeId,level)) || entry?.levels?.[level];
      if (!entry || !detail) {
        return null;
      }
      return { node_id: nodeId, explanation: detail, snippet: entry.snippet ?? '' };
    },
    [content,language]
  );

  const getCannedChats = useCallback(
    (nodeId) => language==='tr' && content ? turkishQuestions(nodeId) : (content?.chat ?? []).filter((c) => c.nodeId === nodeId),
    [content,language]
  );

  const value = useMemo(
    () => ({
      isDemo: Boolean(content),
      setDemoContent,
      clearDemoContent,
      getBakedExplanation,
      getCannedChats,
    }),
    [content, setDemoContent, clearDemoContent, getBakedExplanation, getCannedChats]
  );

  return <DemoContentContext.Provider value={value}>{children}</DemoContentContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useDemoContent() {
  const ctx = useContext(DemoContentContext);
  if (!ctx) {
    // Safe no-op shape so consumers work without a provider (e.g. isolated tests).
    return {
      isDemo: false,
      setDemoContent: () => {},
      clearDemoContent: () => {},
      getBakedExplanation: () => null,
      getCannedChats: () => [],
    };
  }
  return ctx;
}
