import { offline, bundled } from './workspace/offline';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import AISettingsModal from './components/AISettingsModal';
import ChatDrawer from './components/ChatDrawer';
import CodePanel from './components/CodePanel';
import ErrorBoundary from './components/ErrorBoundary';
import ExplanationPanel from './components/ExplanationPanel';
import FileSidebar from './components/FileSidebar';
import GhostChoices from './components/GhostChoices';
import GhostNarration from './components/GhostNarration';
import GhostRunSummary from './components/GhostRunSummary';
import GhostTutorialPanel from './components/GhostTutorialPanel';
import Welcome from './workspace/Welcome';
import LearningPath from './components/LearningPath';

import SimulationControls from './components/SimulationControls';
import { ToastProvider } from './components/Toast';
import { useGhostRunner } from './hooks/useGhostRunner';
import { useGraphData } from './hooks/useGraphData';
import { useNodeInteraction } from './hooks/useNodeInteraction';
import { useTheme } from './hooks/useTheme';
import { useToast } from './hooks/useToast';
import { DemoContentProvider, useDemoContent } from './context/DemoContentContext';
import { loadDemoAiContent, loadDemoGraph } from './utils/loadDemoGraph';

import { ArrowLeft, Trash2, Play, X } from 'lucide-react';
import { useAiSettings } from './hooks/useAiSettings';
import LocaleProvider from './i18n/LocaleProvider';
import { useLocale } from './i18n/locale';
import TopBar from './workspace/TopBar';
import Inspector from './workspace/Inspector';
import SymbolTable from './workspace/SymbolTable';
import { ModeBar, Pager } from './workspace/ModeBar';
import BriefDialog from './workspace/BriefDialog';
import { CANVAS_LIMIT, indexGraph, isSymbol, selectView, traverse } from './workspace/graph';
import { makeSnapshot, download, readSnapshot, parseSnapshot } from './workspace/snapshot';

const AgentLab = React.lazy(() => import('./lab/AgentLab'));
const GraphViewer = React.lazy(() => import('./components/GraphViewer'));
const INITIAL = { mode: 'map', depth: 3, page: 0, references: false, anchor: null, destination: null };
const narrow = () => window.matchMedia?.('(max-width: 960px)').matches;

function AppInner() {
  const { t, language } = useLocale();
  const toast = useToast();
  const [nodes, setNodes] = useState([]);
  const [edges, setEdges] = useState([]);
  const { theme, toggleTheme } = useTheme();
  const uploadRef = useRef(null);
  const importRef = useRef(null);
  const readAsBaseline = useRef(false);
  const [projectRevision, setProjectRevision] = useState(0);
  const [home, setHome] = useState(false);
  const [includeRenders, setIncludeRenders] = useState(false);
  const [presentation, setPresentation] = useState('auto');
  const [view, setView] = useState(INITIAL);
  const [baseline, setBaseline] = useState(null);
  const [brief, setBrief] = useState(null);
  const [lab, setLab] = useState(() =>
    new URLSearchParams(window.location.search).get('lab') === '1' ? { open: true, serial: 0 } : null,
  );
  const [labBusy, setLabBusy] = useState(false);
  const inLab = !!lab?.open;
  const [isDemoLoading, setIsDemoLoading] = useState(false);
  const [showTutorial, setShowTutorial] = useState(false);
  const [showRunner, setShowRunner] = useState(false);
  const [narrateFor, setNarrateFor] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [panelOpen, setPanelOpen] = useState(() => !narrow());
  const [explanationDismissed, setExplanationDismissed] = useState(false);
  const ai = useAiSettings();
  const { isDemo, setDemoContent, clearDemoContent, getBakedExplanation, getCannedChats } = useDemoContent();
  const onLoadBaseline = useCallback((previous) => {
    setBaseline(previous);
    setPresentation('auto');
    setPanelOpen(true);
    setView({ ...INITIAL, mode: 'compare' });
  }, []);
  const data = useGraphData(setNodes, setEdges, view, baseline, onLoadBaseline, includeRenders);
  const {
    allNodes,
    allNodesMap,
    allEdges,
    selectedFile,
    setSelectedFile,
    files,
    nodeStats,
    fileDependencies,
    graphMeta,
    handleUploadSuccess,
    currentDegreeMap,
    projectName,
    source,
    visible,
  } = data;
  const index = useMemo(() => data.index || indexGraph(allNodes, allEdges), [data.index, allNodes, allEdges]);
  const snapshot = source === 'snapshot';
  const demo = isDemo || source === 'demo';
  const loaded = allNodes.length > 0;
  const hasGraph = !home && loaded;
  const list = hasGraph && (presentation === 'list' || (presentation === 'auto' && visible?.total > 18));
  const { apiKey, effectiveModel } = ai;
  const aiContext = useMemo(
    () =>
      snapshot || demo ? { ...ai.aiContext, aiApiKey: '', aiReady: false, offline: true } : ai.aiContext,
    [snapshot, demo, ai.aiContext],
  );
  const modelId = ai.provider + '/' + effectiveModel;
  const narrator = useMemo(
    () => ({ ...aiContext, aiReady: aiContext.aiReady && modelId === narrateFor }),
    [aiContext, modelId, narrateFor],
  );
  const interaction = useNodeInteraction({ ...aiContext, allNodes, allEdges, getBakedExplanation });
  const {
    selectedNode,
    setSelectedNode,
    explanation,
    loading,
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
    resetInteractionState,
  } = interaction;

  const {
    isPlaying,
    setIsPlaying,
    stepCount,
    speed,
    setSpeed,
    currentLabel,
    onResetSimulation,
    strategy,
    setStrategy,
    mode,
    setMode,
    visitedCount,
    totalNodes,
    availableNextNodes,
    onUserChooseNext,
    narration,
    clearNarration,
    runSummary,
    ghostTutorial,
    stepSummaries,
  } = useGhostRunner(nodes, edges, setNodes, setEdges, setCodePanelNode, narrator, currentDegreeMap);
  useEffect(() => {
    const escape = (event) => {
      if (event.key !== 'Escape' || event.defaultPrevented || !hasGraph || !narrow()) return;
      if (event.target?.closest?.('dialog, input, textarea, select, [role="dialog"]')) return;
      if (
        inLab ||
        brief ||
        ai.modal.isOpen ||
        !explanationDismissed ||
        learningPathOpen ||
        codePanelOpen ||
        chatOpen
      )
        return;
      if (sidebarOpen) setSidebarOpen(false);
      else if (panelOpen) setPanelOpen(false);
    };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [
    ai.modal.isOpen,
    inLab,
    brief,
    chatOpen,
    codePanelOpen,
    explanationDismissed,
    hasGraph,
    learningPathOpen,
    panelOpen,
    sidebarOpen,
  ]);

  const hideExtras = useCallback(() => {
    setExplanationDismissed(true);
    setChatOpen(false);
    setCodePanelOpen(false);
    setLearningPathOpen(false);
    setSidebarOpen(false);
    setShowRunner(false);
    setNarrateFor('');
    setShowTutorial(false);
    setBrief(null);
    onResetSimulation();
  }, [onResetSimulation, setChatOpen, setCodePanelOpen, setLearningPathOpen]);
  const onUploadSuccess = useCallback(
    (result, _reset, source) => {
      handleUploadSuccess(
        result,
        () => {
          hideExtras();
          resetInteractionState();
          setHome(false);
          setPresentation('auto');
          setProjectRevision((n) => n + 1);
          if (!baseline) setIncludeRenders(false);
          const previous = source === 'demo' || !result.nodes.length ? null : result.baseline || baseline;
          setBaseline(previous);
          setView(previous ? { ...INITIAL, mode: 'compare' } : INITIAL);
          setPanelOpen(!!previous || !narrow());
        },
        source,
      );
    },
    [handleUploadSuccess, hideExtras, resetInteractionState, baseline],
  );

  const handleLoadDemo = useCallback(
    async (choice) => {
      setIsDemoLoading(true);
      try {
        const [project, content] = await Promise.all([loadDemoGraph(), loadDemoAiContent()]);
        setDemoContent(content);
        onUploadSuccess(project, undefined, 'demo');
        if (choice === 'trace' || choice === 'impact') {
          setView({
            ...INITIAL,
            mode: choice,
            anchor: choice === 'trace' ? 'handle_request' : 'create_step',
            destination: 'create_step',
          });
          setPanelOpen(true);
        } else if (choice === 'brief') setBrief('create_step');
      } catch {
        toast(t('Could not load the example. Please retry.', 'Örnek açılamadı. Tekrar dene.'), 'error');
      } finally {
        setIsDemoLoading(false);
      }
    },
    [onUploadSuccess, setDemoContent, toast, t],
  );

  const importFile = (asBaseline = false) => {
    readAsBaseline.current = asBaseline === true;
    importRef.current.click();
  };
  const handleImport = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const compare = readAsBaseline.current;
    e.target.value = '';
    try {
      const project = await readSnapshot(file);
      if (compare) onLoadBaseline(project);
      else {
        clearDemoContent();
        onUploadSuccess(project, undefined, 'snapshot');
      }
    } catch {
      toast(
        t(
          'Open a valid .vibegraph.json snapshot up to 15 MB.',
          '15 MB’a kadar geçerli bir .vibegraph.json dosyası seç.',
        ),
        'error',
      );
    }
  };
  const tryComparison = async () => {
    try {
      const response = offline
        ? new Response(JSON.stringify(bundled().previous))
        : await fetch('/demo_baseline.vibegraph.json');
      if (!response.ok) throw new Error();
      const previous = parseSnapshot(await response.text());
      onLoadBaseline(previous);
    } catch {
      toast(t('Could not load the earlier demo version.', 'Örneğin önceki sürümü açılamadı.'), 'error');
    }
  };
  const exportSnapshot = () => {
    try {
      const payload = makeSnapshot(index, projectName, graphMeta);
      download(JSON.stringify(payload), 'project.vibegraph.json', 'application/json');
    } catch {
      toast(t('Could not save this map.', 'Harita kaydedilemedi.'), 'error');
    }
  };
  const update = (change) => {
    if (stepCount || isPlaying) onResetSimulation();
    setView((v) => ({ ...v, page: 0, ...change }));
  };
  const changeMode = (next, id) => {
    hideExtras();
    setPresentation('auto');
    const symbol = id || (isSymbol(selectedNode) ? selectedNode.id : null);
    let anchor = symbol || view.anchor;
    if (!anchor && next === 'impact') anchor = index.hubs[0]?.id;
    anchor ||= index.roots[0]?.id || index.symbols[0]?.id;
    let destination = null;
    if (next === 'trace' && anchor) {
      const reachable = traverse(index, anchor, 'outgoing').distance;
      destination =
        [...reachable.keys()].reverse().find((k) => k !== anchor && isSymbol(index.byId.get(k))) || null;
      if (!destination) {
        const upstream = [...traverse(index, anchor).distance.keys()];
        if (upstream.length > 1) {
          destination = anchor;
          anchor = upstream.at(-1);
        }
      }
    }
    if (next === 'map') {
      setSelectedNode(null);
      setCodePanelNode(null);
      setSelectedFile(selectedFile === '_external' ? null : selectedFile);
    }
    setView({ ...INITIAL, mode: next, anchor: next === 'map' ? null : anchor, destination });
    setPanelOpen(next !== 'map' || !narrow());
  };

  const selectFile = useCallback(
    (file) => {
      hideExtras();
      setSelectedNode(null);
      setCodePanelNode(null);
      setSelectedFile(file);
      setPresentation('auto');
      setView({ ...INITIAL, references: file === '_external' });
      setPanelOpen(!narrow());
    },
    [hideExtras, setCodePanelNode, setSelectedFile, setSelectedNode],
  );

  const inspect = useCallback(
    (node, navigate = false) => {
      if (!node) return;
      const original = allNodesMap.get(node.id) || node;
      setExplanationDismissed(true);
      handleSelectNode(original);
      setPanelOpen(true);
      setSidebarOpen(false);
      setPresentation('map');
      if (navigate || view.mode !== 'map' || !visible?.nodes.some((n) => n.id === node.id)) {
        const file = original.data.file || '_external';
        const references = !isSymbol(original);
        const selection = selectView(index, file, { references });
        const offset = [...selection.ids].indexOf(original.id);
        setSelectedFile(file);
        setView({
          ...INITIAL,
          references,
          page: Math.max(0, Math.floor(offset / (visible?.pageSize || CANVAS_LIMIT))),
        });
        if (isPlaying || stepCount) onResetSimulation();
      }
    },
    [
      allNodesMap,
      handleSelectNode,
      index,
      isPlaying,
      onResetSimulation,
      setSelectedFile,
      stepCount,
      view.mode,
      visible,
    ],
  );
  const gotoSymbol = useCallback((node) => inspect(node, true), [inspect]);
  const selectOnCanvas = useCallback((_event, node) => inspect(node), [inspect]);
  const onLearn = () => {
    if (!learningPathOpen) hideExtras();
    setLearningPathOpen(!learningPathOpen);
    setExplanationDismissed(true);
    if (narrow()) setPanelOpen(false);
  };
  const showExplanation = hasGraph && !snapshot && !explanationDismissed && !!selectedNode;
  const openSource = (node) => {
    setChatOpen(false);
    setCodePanelNode(node);
    setCodePanelOpen(true);
    if (narrow()) setPanelOpen(false);
  };
  const togglePanel = () => {
    setSidebarOpen(false);
    setExplanationDismissed(true);
    setPanelOpen((prev) => !prev);
  };
  const handleToggleSimulation = useCallback(() => setIsPlaying((prev) => !prev), [setIsPlaying]);
  const disableNarration = () => {
    clearNarration();
    setNarrateFor('');
  };
  const toggleRunner = () => {
    hideExtras();
    setPresentation('map');
    setShowRunner(!showRunner);
    if (narrow()) setPanelOpen(false);
  };
  const selectLesson = (node) => {
    gotoSymbol(node);
    if (narrow()) setPanelOpen(false);
  };
  const disconnectContext = () => {
    setExplanationDismissed(true);
    disableNarration();
    setChatOpen(false);
    setSelectedNode(selectedNode);
  };
  const navigateHome = () => {
    if (!hasGraph) return;
    hideExtras();
    setHome(true);
  };
  const changeLab = (open, entry) => {
    if (labBusy) return;
    if (open) {
      hideExtras();
    }
    setLab((prev) => ({ open, entry: entry || prev?.entry, serial: (prev?.serial || 0) + Number(!!entry) }));
    if (!offline) {
      const url = new URL(window.location.href);
      if (open) url.searchParams.set('lab', '1');
      else url.searchParams.delete('lab');
      history.replaceState(history.state, '', url);
    }
  };
  const clearProject = () => {
    setLab(null);
    clearDemoContent();
    setBaseline(null);
    onUploadSuccess({ nodes: [], edges: [] });
  };

  return (
    <div
      className={`app-shell ${hasGraph && !inLab ? 'with-project' : 'at-home'}${inLab ? ' lab-open' : ''}${panelOpen ? ' inspector-visible' : ''}${showRunner ? ' runner-visible' : ''}${showExplanation ? ' explaining' : ''}${chatOpen ? ' chatting' : ''}${codePanelOpen ? ' reading-code' : ''}`}
    >
      <TopBar
        {...{
          uploadRef,
          hasGraph: hasGraph && !inLab,
          projectName,
          demo,
          snapshot,
          allNodes,
          ai,
          clearDemoContent,
          onUploadSuccess,
          isDemoLoading,
          theme,
          toggleTheme,
          onLearn,
        }}
        inLab={inLab}
        busy={labBusy}
        onLab={() => changeLab(!inLab)}
        onHome={inLab ? () => changeLab(false) : navigateHome}
        onImport={importFile}
        onSelect={gotoSymbol}
        learning={learningPathOpen}
        onLoadDemo={handleLoadDemo}
      />
      <input
        ref={importRef}
        type="file"
        hidden
        onChange={handleImport}
        accept=".json,application/json"
        aria-label={t('Snapshot file', 'Harita dosyası')}
      />
      {lab && (
        <React.Suspense fallback={<div role="status">{t('Loading…', 'Yükleniyor…')}</div>}>
          <AgentLab
            ai={ai}
            active={inLab}
            entry={lab.entry}
            serial={lab.serial}
            onBusy={setLabBusy}
            onReturn={() => changeLab(false)}
          />
        </React.Suspense>
      )}
      {home && loaded && !inLab && (
        <div className="resume-bar">
          <button className="text-btn" onClick={() => setHome(false)}>
            <ArrowLeft size={15} />
            {t('Resume', 'Devam et')} · {projectName}
          </button>
          <button className="text-btn" onClick={clearProject}>
            <Trash2 size={14} />
            {t('Clear project', 'Projeyi temizle')}
          </button>
        </div>
      )}
      {!inLab && (
        <div className="workbench">
          {sidebarOpen && (
            <button
              className="drawer-backdrop"
              onClick={() => setSidebarOpen(false)}
              aria-label={t('Close files', 'Dosyaları kapat')}
            />
          )}
          <FileSidebar
            key={projectRevision}
            files={files}
            selectedFile={view.mode === 'map' ? selectedFile : null}
            onSelectFile={selectFile}
            nodeStats={nodeStats}
            totalNodeCount={allNodes.length}
            mobileOpen={sidebarOpen}
            fileDependencies={fileDependencies}
            collapsed={!hasGraph || collapsed}
            onClose={() => setSidebarOpen(false)}
          />
          <div className="main-area" role={hasGraph ? 'main' : undefined}>
            {hasGraph && (
              <h1 className="visually-hidden">
                {projectName} · {t('Code explorer', 'Kod gezgini')}
              </h1>
            )}
            {hasGraph && (
              <ModeBar
                view={view}
                setMode={changeMode}
                update={update}
                filesOpen={narrow() ? sidebarOpen : !collapsed}
                toggleFiles={() => (narrow() ? setSidebarOpen((v) => !v) : setCollapsed((v) => !v))}
                list={list}
                toggleList={() => {
                  hideExtras();
                  setPresentation(list ? 'map' : 'list');
                }}
                panelOpen={panelOpen}
                togglePanel={togglePanel}
                symbolCount={index.symbols.length}
              />
            )}
            {data.localError && (
              <p role="alert" className="storage-warning">
                {t(
                  'The local map is unavailable. Start VibeGraph from your terminal or open a snapshot.',
                  'Yerel harita açılamadı. VibeGraph’ı terminalden başlat veya kayıtlı bir harita aç.',
                )}
              </p>
            )}
            {hasGraph && data.storageWarning && (
              <p role="status" className="storage-warning">
                {t(
                  'Your browser could not save this project. Export a snapshot before leaving.',
                  'Tarayıcı projeyi kaydedemedi. Çıkmadan önce haritayı indir.',
                )}
              </p>
            )}
            <div className="graph-shell">
              {hasGraph && !snapshot && (
                <LearningPath
                  key={learningPathOpen ? 'open' : 'closed'}
                  selectedFile={selectedFile}
                  allNodes={index.symbols}
                  allNodesMap={allNodesMap}
                  allEdges={index.calls}
                  provider={ai.provider}
                  aiReady={aiContext.aiReady}
                  onSelectNode={selectLesson}
                  isOpen={learningPathOpen}
                  onToggle={() => setLearningPathOpen(false)}
                  apiKey={aiContext.aiApiKey}
                  selectedModel={effectiveModel}
                />
              )}
              <div className="map-space">
                <ErrorBoundary>
                  {!hasGraph ? (
                    <Welcome
                      onLab={() => changeLab(true)}
                      onRequestUpload={() => uploadRef.current?.openModal()}
                      onLoadDemo={handleLoadDemo}
                      onImport={importFile}
                      isDemoLoading={isDemoLoading}
                    />
                  ) : list ? (
                    <SymbolTable
                      key={projectRevision + '-' + view.mode + '-' + selectedFile}
                      index={index}
                      visible={visible}
                      onSelect={gotoSymbol}
                      onSnapshot={exportSnapshot}
                    />
                  ) : (
                    <React.Suspense
                      fallback={
                        <div role="status" className="ep-state">
                          {t('Preparing map…', 'Harita hazırlanıyor…')}
                        </div>
                      }
                    >
                      <GraphViewer
                        focusId={view.mode === 'map' && selectedNode?.id}
                        {...{ nodes, edges, graphMeta, setNodes, setEdges }}
                        onNodeClick={selectOnCanvas}
                        onSnapshot={exportSnapshot}
                      />
                    </React.Suspense>
                  )}
                </ErrorBoundary>
                {hasGraph && (
                  <>
                    {!list && <Pager visible={visible} update={update} />}
                    {showRunner && (
                      <>
                        <GhostTutorialPanel
                          ghostTutorial={ghostTutorial}
                          stepSummaries={stepSummaries}
                          totalNodes={totalNodes}
                          showTutorial={showTutorial}
                          onClose={() => setShowTutorial(false)}
                        />

                        {narrator.aiReady && (
                          <GhostNarration
                            narration={narration}
                            isPlaying={isPlaying}
                            onDisable={disableNarration}
                          />
                        )}
                        <GhostChoices
                          availableNextNodes={availableNextNodes}
                          onChoose={onUserChooseNext}
                          isPlaying={isPlaying}
                          mode={mode}
                        />
                        <GhostRunSummary runSummary={runSummary} isPlaying={isPlaying} />
                      </>
                    )}
                    {!snapshot && (
                      <ErrorBoundary>
                        <ChatDrawer
                          key={projectRevision + modelId}
                          provider={ai.provider}
                          providerName={aiContext.providerName}
                          onAuthError={aiContext.onAuthError}
                          selectedNode={selectedNode}
                          allNodes={allNodes}
                          allEdges={allEdges}
                          isOpen={chatOpen}
                          onToggle={() => {
                            setCodePanelOpen(false);
                            setChatOpen((v) => !v);
                          }}
                          apiKey={apiKey}
                          selectedModel={effectiveModel}
                          aiReady={ai.aiContext.aiReady}
                          onOpenAiSettings={ai.openAiSettings}
                          isDemo={demo}
                          getCannedChats={getCannedChats}
                        />
                      </ErrorBoundary>
                    )}
                  </>
                )}
              </div>
              {hasGraph && !list && totalNodes > 0 && (
                <div className="runner-bar">
                  {showRunner && (
                    <SimulationControls
                      isPlaying={isPlaying}
                      onToggle={handleToggleSimulation}
                      onReset={onResetSimulation}
                      stepCount={stepCount}
                      speed={speed}
                      onSpeedChange={setSpeed}
                      currentLabel={currentLabel}
                      strategy={strategy}
                      onStrategyChange={setStrategy}
                      mode={mode}
                      onModeChange={setMode}
                      visitedCount={visitedCount}
                      totalNodes={totalNodes}
                      showTutorial={showTutorial}
                      onToggleTutorial={() => setShowTutorial((prev) => !prev)}
                    />
                  )}
                  {showRunner && aiContext.aiReady && (
                    <label
                      className="narration-switch"
                      title={t(
                        'Sends a snippet at each step and may use API credits.',
                        'Her adımda kod gönderir ve API kredisi harcayabilir.',
                      )}
                    >
                      <input
                        type="checkbox"
                        checked={narrateFor === modelId}
                        onChange={(e) => (e.target.checked ? setNarrateFor(modelId) : disableNarration())}
                      />
                      {t('AI per step', 'Her adımda YZ')}
                    </label>
                  )}
                  <button className="runner-trigger" onClick={toggleRunner} aria-expanded={showRunner}>
                    {showRunner ? <X size={15} /> : <Play size={14} />}{' '}
                    {showRunner ? t('Close tour', 'Turu kapat') : 'Ghost Runner'}
                  </button>
                </div>
              )}
            </div>
            {hasGraph && !snapshot && (
              <CodePanel
                activeNode={codePanelNode}
                isGhostRunning={isPlaying}
                isOpen={codePanelOpen}
                onToggle={() => {
                  setChatOpen(false);
                  setCodePanelOpen((prev) => !prev);
                }}
              />
            )}
          </div>
          {hasGraph && panelOpen && (
            <>
              <button
                className="inspector-backdrop"
                aria-label={t('Return to map', 'Haritaya dön')}
                onClick={() => (showExplanation ? setExplanationDismissed(true) : togglePanel())}
              />
              <Inspector
                toggleRenders={() => {
                  setIncludeRenders((v) => !v);
                  update({ page: 0 });
                }}
                onTryComparison={tryComparison}
                {...{ index, view, visible, update, baseline, snapshot, onLearn }}
                setMode={changeMode}
                selected={selectedNode}
                onSelect={inspect}
                isDemo={demo}
                truncated={graphMeta?.truncated || graphMeta?.incomplete}
                onBaseline={(arg) =>
                  setBaseline(arg === null ? null : makeSnapshot(index, projectName, graphMeta))
                }
                onRead={() => importFile(true)}
                onClose={togglePanel}
                onBrief={setBrief}
                onCode={openSource}
                onExplain={() => {
                  if (!demo && !aiContext.aiReady) {
                    ai.openAiSettings();
                    return;
                  }
                  setChatOpen(false);
                  setExplanationDismissed(false);
                }}
              />
            </>
          )}
          <ExplanationPanel
            node={showExplanation ? selectedNode : null}
            explanation={explanation}
            loading={loading}
            onClose={() => setExplanationDismissed(true)}
            fetchExplanation={fetchExplanation}
            onOpenAiSettings={ai.openAiSettings}
            demoLanguage={demo ? language : undefined}
          />
        </div>
      )}
      {brief && (
        <BriefDialog
          index={index}
          anchor={brief}
          route={visible?.route}
          truncated={graphMeta?.truncated || graphMeta?.incomplete}
          onCompare={(entry) => changeLab(true, entry)}
          onClose={() => setBrief(null)}
        />
      )}
      <AISettingsModal
        {...ai.modal}
        onSave={(next) => {
          disconnectContext();
          ai.modal.onSave(next);
        }}
        onClear={() => {
          disconnectContext();
          ai.modal.onClear();
        }}
      />
    </div>
  );
}

export default function App() {
  return (
    <LocaleProvider>
      <ErrorBoundary>
        <ToastProvider>
          <DemoContentProvider>
            <AppInner />
          </DemoContentProvider>
        </ToastProvider>
      </ErrorBoundary>
    </LocaleProvider>
  );
}
