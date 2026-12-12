import {offline, bundled} from '../workspace/offline';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { GraduationCap,ChevronLeft,ChevronRight,X } from 'lucide-react';
import { useLocale } from '../i18n/locale';

import {
  fetchAiJsonWithRetry,
  getFriendlyAiErrorMessage,
} from '../utils/aiClient';
import { pathOf } from '../workspace/graph';
import { getShortName } from '../utils/stringUtils';

function reasonInTurkish(step) {
  const signals = step.signals;
  if (!signals) return step.reason;
  const text = [];
  if (signals.entry_point) text.push('Olası bir başlangıç noktası.');
  if (signals.api_boundary) text.push('Dışarıdan gelen istekleri karşılar.');
  else if (signals.public_api) text.push('Bu bileşenin dışarıya sunduğu arayüzün parçası.');
  if (signals.hub_score >= 15) text.push('Çok sayıda çağrıyı birbirine bağlıyor.');
  if (signals.side_effect_boundary) text.push('Dosya, ağ veya veritabanı işlemleri içerebilir.');
  return text.join(' ') || 'Genel akışı anladıktan sonra bu yardımcı işlevi incele.';
}

const LearningPath = ({
  selectedFile,
  allNodes,
  allNodesMap,
  allEdges,
  onSelectNode,
  onSelectFile,
  isOpen,
  onToggle,
  apiKey,
  aiReady = false,
  provider,
  selectedModel,
  topOffset,
}) => {
  const { t, language } = useLocale();
  const [refined, setRefined] = useState(false);
  const [steps, setSteps] = useState([]);
  const [currentStep, setCurrentStep] = useState(0);
  const [loading, setLoading] = useState(isOpen && allNodes.length > 0);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && !document.querySelector('dialog[open]')) {
        if (['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) return;
        onToggle();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onToggle]);

  // Monotonic id so a superseded or unmounted request never applies its result.
  const requestIdRef = useRef(0);

  // The path is repo-wide and the API only echoes selected_file back, so read it
  // from a ref: goToStep() changes the selected file, and rebuilding the path on
  // that change would reset the step index right after the user moved.
  const firstStep = useRef(onSelectNode);
  useEffect(()=>{firstStep.current=onSelectNode;},[onSelectNode]);
  const selectedFileRef = useRef(selectedFile);
  useEffect(() => {
    selectedFileRef.current = selectedFile;
  }, [selectedFile]);

  const runFetch = useCallback(async (refine = false) => {
    const requestId = (requestIdRef.current += 1);
    setLoading(true);
    setError(null);
    setSteps([]);
    setCurrentStep(0);

    try {
      // fetchAiJsonWithRetry silently retries transient gateway errors (e.g. a
      // Fly.io cold-start 503) before surfacing failure to the user.
      const data = offline ? {steps:bundled().steps} : await fetchAiJsonWithRetry('/api/learning-path', {
        apiKey: refine ? apiKey : undefined, provider: refine ? provider : undefined, language,
        body: {
          refine,
          nodes: allNodes,
          edges: allEdges || [],
          selected_file: selectedFileRef.current,
          model: refine ? selectedModel || null : null,
        },
      });

      if (requestIdRef.current !== requestId) {
        return;
      }
      if (data.steps && data.steps.length > 0) {
        setSteps(data.steps);
        setRefined(refine);
        const first=allNodes.find(n=>n.id===data.steps[0].node_id);
        if(first) firstStep.current?.(first);
      }
    } catch (requestError) {
      if (requestIdRef.current !== requestId) {
        return;
      }
      setError(getFriendlyAiErrorMessage(requestError, 'Could not build learning path.'));
    } finally {
      if (requestIdRef.current === requestId) {
        setLoading(false);
      }
    }
  }, [allEdges, allNodes, apiKey, selectedModel, provider, language]);

  useEffect(() => {
    if (!isOpen || allNodes.length === 0) {
      return undefined;
    }

    // The first Strict Mode mount is cleaned up before this microtask.
    let active = true;
    queueMicrotask(() => { if (active) runFetch(); });

    return () => {
      active = false;
      // Invalidate any in-flight request when inputs change or the panel closes.
      requestIdRef.current += 1;
    };
  }, [isOpen, allNodes, runFetch]);

  const goToStep = useCallback(
    (idx) => {
      if (idx < 0 || idx >= steps.length) {
        return;
      }
      setCurrentStep(idx);

      const step = steps[idx];
      if (!step) {
        return;
      }

      // PERFORMANCE OPTIMIZATION (Bolt): Replaced O(N) array find() with O(1) Map lookup
      // to eliminate functional callback overhead and array traversal.
      const node = allNodesMap ? allNodesMap.get(step.node_id) : allNodes.find((candidate) => candidate.id === step.node_id);

      if (node) {
        const nextFile = step.file_path || node.data?.file;
        if (nextFile) {
          onSelectFile?.(nextFile);
        }
        onSelectNode(node);

      }
    },
    [allNodes, allNodesMap, onSelectFile, onSelectNode, steps]
  );

  if (!isOpen) {
    return null;
  }

  const progress = steps.length > 0 ? ((currentStep + 1) / steps.length) * 100 : 0;
  const activeStep = steps[currentStep] || null;
  const activeFile = activeStep?.file_path || '';
  const fileName = getShortName(activeFile);
  const activeNodeName = activeStep?.node_name || activeStep?.node_id || '';
  const reason = activeStep && !refined && language === 'tr' ? reasonInTurkish(activeStep) : activeStep?.reason;
  const hasStepContent = !loading && !error && steps.length > 0 && activeStep;

  return (
    <div
      id="learning-path-panel"
      className="lp-bar"
      style={topOffset ? { top: `${topOffset}px` } : undefined}
    >
      <div className="lp-bar-row lp-bar-row-top">
        <div className="lp-bar-heading">
          <GraduationCap size={17} aria-hidden="true"/>
          <span className="lp-bar-title">{t('Learning Path', 'Öğrenme yolu')}</span>
          {aiReady && !loading && steps.length > 0 && (
            <button type="button" className="lp-bar-retry" onClick={() => runFetch(!refined)}
              title={t('Ask your model to review up to eight steps. This may use API credits.', 'Modelin ilk sekiz adımı incelemesini iste. API kredisi harcayabilir.')}>
              {refined ? t('Use static order', 'Sabit sıraya dön') : t('Review with AI', 'Yapay zekâ ile incele')}
            </button>
          )}
        </div>

        <div className="lp-bar-controls" data-testid="learning-path-controls">
          <span className="lp-bar-step">
            {steps.length > 0 && !loading && !error
              ? t(`Step ${currentStep + 1} of ${steps.length}`,`Adım ${currentStep + 1} / ${steps.length}`)
              : t('Path status', 'Yol durumu')}
          </span>

          <span
            style={{ display: 'inline-flex' }}
            title={loading ? t('Building learning path...', 'Öğrenme yolu hazırlanıyor...') : currentStep === 0 ? t('Already at first step', 'İlk adımdasın') : t('Previous step', 'Önceki adım')}
          >
            <button
              className="lp-bar-nav"
              onClick={() => goToStep(currentStep - 1)}
              disabled={currentStep === 0 || loading}
              aria-label={t('Previous step', 'Önceki adım')}
            >
              {loading ? (
                <span
                  className="vibe-spinner"
                  style={{ width: '12px', height: '12px', borderWidth: '2px' }}
                  aria-hidden="true"
                />
              ) : (
                <ChevronLeft size={17} aria-hidden="true"/>
              )}
            </button>
          </span>

          <span
            style={{ display: 'inline-flex' }}
            title={
              loading
                ? t('Building learning path...', 'Öğrenme yolu hazırlanıyor...')
                : currentStep === steps.length - 1
                  ? t('Already at last step', 'Son adımdasın')
                  : t('Next step', 'Sonraki adım')
            }
          >
            <button
              className="lp-bar-nav"
              onClick={() => goToStep(currentStep + 1)}
              disabled={currentStep === steps.length - 1 || loading || steps.length === 0}
              aria-label={t('Next step', 'Sonraki adım')}
            >
              {loading ? (
                <span
                  className="vibe-spinner"
                  style={{ width: '12px', height: '12px', borderWidth: '2px' }}
                  aria-hidden="true"
                />
              ) : (
                <ChevronRight size={17} aria-hidden="true"/>
              )}
            </button>
          </span>

          <button
            className="lp-bar-close"
            onClick={onToggle}
            title={t('Close Learning Path (Press Esc)', 'Öğrenme yolunu kapat (Esc)')}
            aria-label={t('Close Learning Path (Press Esc)', 'Öğrenme yolunu kapat (Esc)')}
          >
            <X size={16} aria-hidden="true"/>
          </button>
        </div>
      </div>

      {loading ? (
        <div className="lp-bar-status">
          <span className="lp-bar-loading">{t('Building learning path...', 'Öğrenme yolu hazırlanıyor...')}</span>
        </div>
      ) : error ? (
        <div className="lp-bar-status">
          <span className="lp-bar-error">{error}</span>
          <button
            type="button"
            className="lp-bar-retry"
            onClick={() => runFetch()}
            aria-label={t('Retry building learning path', 'Öğrenme yolunu tekrar oluştur')}
          >
            {t('Retry', 'Tekrar dene')}
          </button>
        </div>
      ) : hasStepContent ? (
        <>
          <div className="lp-bar-row lp-bar-row-meta" data-testid="learning-path-metadata">
            <div className="lp-bar-meta-block">
              <span className="lp-bar-meta-label">{t('Node', 'Düğüm')}</span>
              <button type="button" className="lp-bar-node" onClick={() => goToStep(currentStep)} title={activeNodeName}>
                {activeNodeName}
              </button>
            </div>

            {fileName ? (
              <div className="lp-bar-meta-block">
                <span className="lp-bar-meta-label">{t('File', 'Dosya')}</span>
                <span className="lp-bar-file" title={pathOf({data:{file:activeFile}}) || fileName}>
                  {fileName}
                </span>
              </div>
            ) : null}
          </div>

          <div
            className="lp-bar-row lp-bar-row-description"
            data-testid="learning-path-description"
            title={reason || ''}
          >
            {reason ? (
              <span className="lp-bar-reason">{reason}</span>
            ) : (
              <span className="lp-bar-empty">{t('No explanation available for this step yet.', 'Bu adım için henüz açıklama yok.')}</span>
            )}
          </div>
        </>
      ) : (
        <div className="lp-bar-status">
          <span className="lp-bar-empty">
            {allNodes.length === 0 ? t('Upload a project to build a learning path', 'Öğrenme yolu için proje yükle') : t('No path generated.', 'Yol oluşturulamadı.')}
          </span>
        </div>
      )}

      {steps.length > 0 ? (
        <div
          className="lp-bar-progress"
          role="progressbar"
          aria-valuenow={progress}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={t('Learning path progress', 'Öğrenme yolundaki ilerleme')}
        >
          <div className="lp-bar-progress-fill" style={{ width: `${progress}%` }} />
        </div>
      ) : null}
    </div>
  );
};

export default React.memo(LearningPath);
