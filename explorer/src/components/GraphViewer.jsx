import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ReactFlow, Background, Controls, MiniMap } from '@xyflow/react';
import { ChevronDown, Download, FileJson, Image, PenTool } from 'lucide-react';
import { useToast } from '../hooks/useToast';
import { useLocale } from '../i18n/locale';
import { exportAsPng, exportAsSvg } from '../utils/exportGraph';
import '@xyflow/react/dist/style.css';
import CustomNode from './CustomNode';
import { fitOptions, watchViewport } from '../workspace/camera';

const nodeTypes = { custom: CustomNode };
const minimapColor = (n) =>
  n.data?.entry_point ? '#2faf8a' : n.data?.type === 'class' ? '#a590ec' : '#6b9cd5';

function ExportMenu({ graphRef, onSnapshot }) {
  const { t } = useLocale();
  const toast = useToast();
  const host = useRef(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const outside = (e) => {
      if (!host.current?.contains(e.target)) setOpen(false);
    };
    const key = (e) => {
      if (e.key === 'Escape') {
        setOpen(false);
        host.current?.querySelector('button')?.focus();
      }
    };
    document.addEventListener('mousedown', outside);
    window.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('mousedown', outside);
      window.removeEventListener('keydown', key);
    };
  }, [open]);
  async function save(format, exporter) {
    setBusy(true);
    try {
      await exporter(graphRef.current);
      toast(t('Graph exported as ' + format, 'Grafik ' + format + ' olarak kaydedildi'), 'success');
    } catch {
      toast(t(format + ' export failed', format + ' kaydedilemedi'), 'error');
    } finally {
      setBusy(false);
      setOpen(false);
    }
  }
  return (
    <div className="export-controls" ref={host}>
      <button
        type="button"
        className="export-trigger"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={t('Export', 'Dışa aktar')}
        onClick={() => setOpen(!open)}
        disabled={busy}
      >
        <Download size={15} />
        <span>{busy ? '…' : t('Export', 'Dışa aktar')}</span>
        <ChevronDown size={12} />
      </button>
      {open && (
        <div className="export-menu" role="menu">
          {onSnapshot && (
            <button
              className="export-menu-item"
              role="menuitem"
              onClick={() => {
                onSnapshot();
                setOpen(false);
              }}
            >
              <FileJson size={15} />
              {t('Save snapshot', 'Haritayı kaydet')}
            </button>
          )}
          <button
            className="export-menu-item"
            role="menuitem"
            disabled={busy}
            onClick={() => save('PNG', exportAsPng)}
          >
            <Image size={15} />
            {t('Export as PNG', 'PNG olarak kaydet')}
          </button>
          <button
            className="export-menu-item"
            role="menuitem"
            disabled={busy}
            onClick={() => save('SVG', exportAsSvg)}
          >
            <PenTool size={15} />
            {t('Export as SVG', 'SVG olarak kaydet')}
          </button>
        </div>
      )}
    </div>
  );
}

function GraphViewer({ nodes, edges, focusId, graphMeta, setNodes, setEdges, onNodeClick, onSnapshot }) {
  const { t } = useLocale();
  const host = useRef(null);
  const flow = useRef(null);
  const onNodesChange = useCallback(
    (changes) => setNodes((current) => changes.applyTo(current)),
    [setNodes],
  );
  const onEdgesChange = useCallback(
    (changes) => setEdges((current) => changes.applyTo(current)),
    [setEdges],
  );
  const labels = useMemo(
    () => ({
      'controls.ariaLabel': t('Map controls', 'Harita kontrolleri'),
      'controls.zoomIn.ariaLabel': t('Zoom in', 'Yakınlaştır'),
      'controls.zoomOut.ariaLabel': t('Zoom out', 'Uzaklaştır'),
      'controls.fitView.ariaLabel': t('Fit map', 'Haritayı sığdır'),
      'minimap.ariaLabel': t('Map overview', 'Haritaya genel bakış'),
      'node.a11yDescription.default': t(
        'Press Enter or Space to inspect a symbol. Use the arrow keys to reposition it. Escape clears the selection.',
        'Simgeyi incelemek için Enter veya Boşluk tuşuna bas. Ok tuşlarıyla taşı, Escape ile seçimi kaldır.',
      ),
      'edge.a11yDescription.default': t(
        'Press Enter or Space to select a connection. Escape clears the selection.',
        'Bağlantıyı seçmek için Enter veya Boşluk tuşuna bas. Escape ile seçimi kaldır.',
      ),
      'node.a11yDescription.ariaLiveMessage': ({ x, y }) =>
        t(`Symbol moved to ${x}, ${y}`, `Simgenin konumu ${x}, ${y} oldu`),
    }),
    [t],
  );
  // Flow handles keyboard selection and movement. Also open the same
  // inspector that pointer users get, without affecting map controls.
  function inspectOnKey(event) {
    if (event.repeat || (event.key !== 'Enter' && event.key !== ' ')) return;
    const id = event.target.closest('.react-flow__node')?.dataset.id;
    if (!id) return;
    const node = nodes.find((item) => item.id === id);
    if (node) {
      event.preventDefault();
      onNodeClick?.(event, node);
    }
  }
  const displayed = useMemo(
    () =>
      focusId
        ? nodes.map((n) =>
            n.id === focusId ? { ...n, className: (n.className || '') + ' inspected-node' } : n,
          )
        : nodes,
    [nodes, focusId],
  );
  const nodeKeys = nodes.map((n) => n.id + (n.data?.compact ? ':m' : '')).join('\n');
  useEffect(() => {
    if (!host.current || !nodeKeys) return;
    return watchViewport(host.current, flow, focusId, nodes.length);
  }, [nodeKeys, focusId, nodes.length]);
  if (!nodes.length)
    return (
      <div role="status" className="ep-state">
        {t('Preparing map…', 'Harita hazırlanıyor…')}
      </div>
    );
  return (
    <div className="graph-canvas">
      {graphMeta?.truncated && (
        <div className="graph-summary-banner" role="status" aria-live="polite">
          {t(
            `Showing ${graphMeta.kept_nodes} of ${graphMeta.total_nodes} nodes. This is a summary view for a very large graph.`,
            `Kısmi görünüm. ${graphMeta.total_nodes} düğümden ${graphMeta.kept_nodes} tanesi dahil edildi.`,
          )}
        </div>
      )}
      <div ref={host} className="canvas-content" onKeyDown={inspectOnKey}>
        <ReactFlow
          ariaLabelConfig={labels}
          nodes={displayed}
          edges={edges}
          nodeTypes={nodeTypes}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onNodeClick={onNodeClick}
          onInit={(instance) => {
            flow.current = instance;
          }}
          nodesConnectable={false}
          deleteKeyCode={null}
          fitView
          fitViewOptions={fitOptions}
          minZoom={0.08}
          maxZoom={2}
          proOptions={{ hideAttribution: true }}
        >
          {nodes.length >= 12 && (
            <MiniMap nodeColor={minimapColor} nodeBorderRadius={3} maskColor="rgba(40,60,90,0.13)" />
          )}
          <Controls showInteractive={false} fitViewOptions={fitOptions} />
          <Background variant="dots" color="var(--vg-dot)" gap={21} size={1.1} />
        </ReactFlow>
      </div>
      <ExportMenu graphRef={host} onSnapshot={onSnapshot} />
    </div>
  );
}
export default memo(GraphViewer);
