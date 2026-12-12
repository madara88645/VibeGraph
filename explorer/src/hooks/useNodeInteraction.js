import { useCallback, useRef, useState } from 'react';

import { ensureAiReady, fetchAiJson, getFriendlyAiErrorMessage } from '../utils/aiClient';
import { buildNodeGroundingContext } from '../utils/graphContext';
import { buildNodeCodeContext } from '../utils/nodeMetadata';
import { useLatestRequestGuard } from './useLatestRequestGuard';

const MISSING_KEY_MESSAGE = 'Open AI Settings and add your OpenRouter key to unlock explanations.';
const EXPLAIN_TIMEOUT_MS = 75000;
const EXPLAIN_TIMEOUT_MESSAGE = 'Vibe Teacher is taking longer than usual. Try again in a moment.';
const EXPLAIN_CONNECTIVITY_MESSAGE =
  'Could not connect to Vibe Teacher. Check your connection and try again.';

// Short, non-cryptographic hash so cached explanations are namespaced per API key.
// Switching keys must miss the cache (so a new/invalid key is actually exercised),
// and we must never persist the raw key in the in-memory lookup keys.
function hashApiKey(apiKey) {
  const value = (apiKey || '').trim();
  if (!value) {
    return 'anon';
  }
  let hash = 5381;
  for (let i = 0; i < value.length; i += 1) {
    hash = (hash * 33) ^ value.charCodeAt(i);
  }
  return (hash >>> 0).toString(36);
}

export function useNodeInteraction({
  aiApiKey = '',
  selectedModel = '',
  aiReady = true,
  offline = false,
  provider = 'openrouter',
  providerName = 'OpenRouter',
  language = 'en',
  onRequireAiKey,
  onAuthError,
  onAuthCleared,
  allNodes = [],
  allEdges = [],
  getBakedExplanation = null,
} = {}) {
  const [selectedNode, setSelectedNodeState] = useState(null);
  const [explanation, setExplanation] = useState(null);
  const [loading, setLoading] = useState(false);
  const [cache] = useState(() => new Map());
  const lastFetchedRef = useRef(null);
  const { beginRequest, isLatestRequest, invalidateRequests } = useLatestRequestGuard();
  const setSelectedNode = useCallback(
    (nextNode) => {
      invalidateRequests();
      setSelectedNodeState(nextNode);
      setExplanation(null);
      setLoading(false);
      lastFetchedRef.current = null;
    },
    [invalidateRequests],
  );
  const [codePanelOpen, setCodePanelOpen] = useState(false);
  const [codePanelNode, setCodePanelNode] = useState(null);
  const [chatOpen, setChatOpen] = useState(false);
  const [learningPathOpen, setLearningPathOpen] = useState(false);

  const fetchExplanation = useCallback(
    async (node, type = 'technical', level = 'intermediate') => {
      // The API returns one explanation with two tabs per difficulty level.
      // Share in-flight work across those tabs and retry incomplete responses.
      const cacheKey = JSON.stringify([
        provider,
        language,
        offline,
        node.data?.file,
        node.data?.fingerprint,
        node.id,
        level,
        selectedModel,
        hashApiKey(aiApiKey),
      ]);
      if (lastFetchedRef.current === cacheKey) {
        return;
      }
      lastFetchedRef.current = cacheKey;
      const requestId = beginRequest();

      const cached = cache.get(cacheKey);
      if (cached && (cached.explanation?.[type] || !cached.explanation)) {
        setExplanation(cached);
        setLoading(false);
        return;
      }

      const baked = getBakedExplanation?.(node.id, level);
      if (baked) {
        cache.set(cacheKey, baked);
        setExplanation(baked);
        setLoading(false);
        return;
      }

      if (offline) {
        setExplanation(
          language === 'tr'
            ? 'Bu sembol için hazır açıklama bulunmuyor.'
            : 'No example explanation is available for this symbol.',
        );
        setLoading(false);
        return;
      }
      const message =
        language === 'tr'
          ? `Açıklamaları görmek için ayarlara ${providerName} anahtarını ekle.`
          : MISSING_KEY_MESSAGE.replace('OpenRouter', providerName);
      if (!ensureAiReady(aiReady, onRequireAiKey, message)) {
        setExplanation(message);
        setLoading(false);
        return;
      }

      setLoading(true);
      try {
        const nodeContext = buildNodeCodeContext(node);
        const filePath = nodeContext.file_path;
        const { callers, callees, neighbors } = buildNodeGroundingContext({
          nodeId: node.id,
          allNodes,
          allEdges,
        });
        const payload = {
          ...nodeContext,
          file_path: filePath || null,
          node_id: node.id,
          type,
          level,
          model: selectedModel || null,
          callers,
          callees,
          neighbors,
        };

        const data = await fetchAiJson('/api/explain', {
          apiKey: aiApiKey,
          provider,
          language,
          body: payload,
          timeoutMs: EXPLAIN_TIMEOUT_MS,
        });
        const result = data.explanation ? data : 'No explanation returned.';
        if (isLatestRequest(requestId)) {
          setExplanation(result);
          if (data.explanation?.is_error) {
            lastFetchedRef.current = null;
            if (data.explanation.analogy === 'Invalid API Key') onAuthError?.();
          } else {
            if (cache.size >= 100) cache.delete(cache.keys().next().value);
            cache.set(cacheKey, result);
            if (!(data.explanation?.analogy && data.explanation?.technical)) lastFetchedRef.current = null;
            onAuthCleared?.();
          }
        }
      } catch (error) {
        if (!isLatestRequest(requestId)) {
          return;
        }
        lastFetchedRef.current = null;
        const message =
          error?.status === 410 && language === 'tr'
            ? 'Kaynağın saklama süresi dolmuş. YZ kullanmak için projeyi tekrar yükle.'
            : error instanceof DOMException && error.name === 'AbortError'
              ? EXPLAIN_TIMEOUT_MESSAGE
              : getFriendlyAiErrorMessage(error, EXPLAIN_CONNECTIVITY_MESSAGE);
        if (error?.status === 401 || message.toLowerCase().includes('api key')) {
          onAuthError?.();
          onRequireAiKey?.(message);
        }
        setExplanation(message);
      } finally {
        if (isLatestRequest(requestId)) {
          setLoading(false);
        }
      }
    },
    [
      aiApiKey,
      cache,
      aiReady,
      offline,
      provider,
      providerName,
      language,
      allEdges,
      allNodes,
      getBakedExplanation,
      beginRequest,
      isLatestRequest,
      onAuthCleared,
      onAuthError,
      onRequireAiKey,
      selectedModel,
    ],
  );

  const handleSelectNode = useCallback(
    (node) => {
      setSelectedNode(node);
      setCodePanelNode(node);
    },
    [setSelectedNode],
  );

  const onNodeClick = useCallback(
    async (event, node) => {
      handleSelectNode(node);
      setExplanation(null);
      setLoading(true);
      lastFetchedRef.current = null;
      fetchExplanation(node, 'technical', 'intermediate');
    },
    [fetchExplanation, handleSelectNode],
  );

  const resetInteractionState = useCallback(() => {
    setSelectedNode(null);
    cache.clear();
    setExplanation(null);
    setLoading(false);
    setCodePanelNode(null);
    lastFetchedRef.current = null;
    try {
      localStorage.removeItem('vg_v1_explanationCache');
    } catch {
      // Ignore localStorage remove errors.
    }
  }, [cache, setSelectedNode]);

  return {
    selectedNode,
    setSelectedNode,
    explanation,
    setExplanation,
    loading,
    setLoading,
    codePanelOpen,
    setCodePanelOpen,
    codePanelNode,
    setCodePanelNode,
    chatOpen,
    setChatOpen,
    learningPathOpen,
    setLearningPathOpen,
    fetchExplanation,
    handleSelectNode,
    onNodeClick,
    resetInteractionState,
  };
}
