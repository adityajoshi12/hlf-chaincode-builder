import { useCallback, useMemo, useRef } from 'react';
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  Panel,
  MarkerType,
  useReactFlow,
  ReactFlowProvider,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  LayoutGrid,
  Undo2,
  Redo2,
  Trash2,
  Code2,
  AlertTriangle,
  CheckCircle2,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { useTheme } from '../ThemeContext';
import ChaincodeNode from './ChaincodeNode';
import { getBlockDef } from '../data/blockDefinitions';

const nodeTypes = {
  chaincodeNode: ChaincodeNode,
};

function CanvasInner({
  nodes,
  edges,
  assets,
  nodeIssues,
  validation,
  onNodesChange,
  onEdgesChange,
  onConnect,
  onDropBlock,
  onSelectNode,
  onDeleteNode,
  onAutoLayout,
  onClearCanvas,
  onUndo,
  onRedo,
  canUndo,
  canRedo,
  showLiveCode,
  setShowLiveCode,
  showValidation,
  setShowValidation,
  onLoadStarterTemplate,
}) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const wrapperRef = useRef(null);
  const { screenToFlowPosition, fitView } = useReactFlow();

  // Inject live context into each node's data for ChaincodeNode rendering
  const enrichedNodes = useMemo(
    () =>
      nodes.map((n) => ({
        ...n,
        data: {
          ...n.data,
          assets,
          theme,
          issues: nodeIssues[n.id] || [],
          onDelete: onDeleteNode,
        },
      })),
    [nodes, assets, theme, nodeIssues, onDeleteNode]
  );

  // Style edges dynamically based on source/target roles (Guard = Amber, Event = Pink, Flow = Indigo)
  const styledEdges = useMemo(() => {
    const nodeById = new Map(nodes.map((n) => [n.id, n]));
    return edges.map((e) => {
      const srcDef = getBlockDef(nodeById.get(e.source)?.data?.blockId);
      const tgtDef = getBlockDef(nodeById.get(e.target)?.data?.blockId);

      let stroke = '#6366f1';
      let label = '';
      if (srcDef?.role === 'guard') {
        stroke = '#f59e0b';
        label = 'guard';
      } else if (tgtDef?.role === 'hook') {
        stroke = '#ec4899';
        label = 'emit';
      }

      return {
        ...e,
        type: 'smoothstep',
        animated: true,
        label,
        labelStyle: {
          fill: isDark ? '#e5e7eb' : '#374151',
          fontSize: 10,
          fontWeight: 600,
        },
        labelBgStyle: {
          fill: isDark ? '#1f2937' : '#ffffff',
          fillOpacity: 0.85,
        },
        style: { stroke, strokeWidth: 2 },
        markerEnd: { type: MarkerType.ArrowClosed, color: stroke },
      };
    });
  }, [edges, nodes, isDark]);

  const handleDragOver = useCallback((e) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
  }, []);

  const handleDrop = useCallback(
    (e) => {
      e.preventDefault();
      const blockId = e.dataTransfer.getData('application/hlf-block') || e.dataTransfer.getData('blockId');
      if (!blockId) return;
      const position = screenToFlowPosition({ x: e.clientX, y: e.clientY });
      onDropBlock(blockId, position);
    },
    [screenToFlowPosition, onDropBlock]
  );

  const handleAutoLayoutClick = () => {
    onAutoLayout();
    setTimeout(() => fitView({ padding: 0.2, duration: 300 }), 50);
  };

  return (
    <div
      ref={wrapperRef}
      className={`flex-1 relative h-full ${isDark ? 'bg-gray-900' : 'bg-slate-50'}`}
      onDragOver={handleDragOver}
      onDrop={handleDrop}
    >
      <ReactFlow
        nodes={enrichedNodes}
        edges={styledEdges}
        nodeTypes={nodeTypes}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        onNodeClick={(_, node) => onSelectNode(node.id)}
        onPaneClick={() => onSelectNode(null)}
        deleteKeyCode={['Backspace', 'Delete']}
        fitView={nodes.length > 0}
        snapToGrid
        snapGrid={[15, 15]}
        colorMode={isDark ? 'dark' : 'light'}
        proOptions={{ hideAttribution: true }}
      >
        <Background gap={20} size={1} color={isDark ? '#374151' : '#cbd5e1'} />
        <Controls position="bottom-left" />
        <MiniMap
          position="bottom-right"
          pannable
          zoomable
          nodeColor={(n) => getBlockDef(n.data?.blockId)?.accent || '#64748b'}
          style={{
            backgroundColor: isDark ? '#111827' : '#ffffff',
            border: isDark ? '1px solid #374151' : '1px solid #cbd5e1',
          }}
        />

        {/* Top-left Canvas Toolbar */}
        <Panel position="top-left">
          <div
            className={`flex items-center gap-1 p-1.5 rounded-lg shadow-md border ${
              isDark ? 'bg-gray-800/95 border-gray-700 text-gray-200' : 'bg-white/95 border-gray-200 text-gray-700'
            }`}
          >
            <button
              type="button"
              onClick={onUndo}
              disabled={!canUndo}
              title="Undo (Ctrl+Z)"
              className="p-1.5 rounded hover:bg-gray-200 dark:hover:bg-gray-700 disabled:opacity-35 transition-colors"
            >
              <Undo2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onRedo}
              disabled={!canRedo}
              title="Redo (Ctrl+Y)"
              className="p-1.5 rounded hover:bg-gray-200 dark:hover:bg-gray-700 disabled:opacity-35 transition-colors"
            >
              <Redo2 className="w-4 h-4" />
            </button>
            <div className="w-px h-4 bg-gray-300 dark:bg-gray-600 mx-0.5" />
            <button
              type="button"
              onClick={handleAutoLayoutClick}
              disabled={nodes.length === 0}
              title="Auto-arrange blocks left-to-right"
              className="flex items-center gap-1 px-2 py-1 text-xs font-medium rounded hover:bg-gray-200 dark:hover:bg-gray-700 disabled:opacity-35 transition-colors"
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              Auto Layout
            </button>
            <button
              type="button"
              onClick={onClearCanvas}
              disabled={nodes.length === 0}
              title="Clear canvas"
              className="flex items-center gap-1 px-2 py-1 text-xs font-medium rounded text-red-500 hover:bg-red-50 dark:hover:bg-red-900/30 disabled:opacity-35 transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear
            </button>
          </div>
        </Panel>

        {/* Top-right Validation & Live Code Toggles */}
        <Panel position="top-right">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowValidation((v) => !v)}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold shadow-md border transition-colors ${
                showValidation ? 'ring-2 ring-indigo-400' : ''
              } ${
                validation.errorCount > 0
                  ? 'bg-red-600 text-white border-red-500 hover:bg-red-700'
                  : validation.warningCount > 0
                    ? 'bg-amber-500 text-white border-amber-400 hover:bg-amber-600'
                    : isDark
                      ? 'bg-gray-800/95 text-emerald-400 border-gray-700 hover:bg-gray-700'
                      : 'bg-white/95 text-emerald-700 border-gray-200 hover:bg-gray-50'
              }`}
              title="Toggle validation diagnostics"
            >
              {validation.errorCount > 0 ? (
                <>
                  <ShieldAlert className="w-3.5 h-3.5" />
                  {validation.errorCount} Error{validation.errorCount > 1 ? 's' : ''}
                </>
              ) : validation.warningCount > 0 ? (
                <>
                  <AlertTriangle className="w-3.5 h-3.5" />
                  {validation.warningCount} Warning{validation.warningCount > 1 ? 's' : ''}
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Valid
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => setShowLiveCode((v) => !v)}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold shadow-md border transition-colors ${
                showLiveCode
                  ? 'bg-indigo-600 text-white border-indigo-500 hover:bg-indigo-700'
                  : isDark
                    ? 'bg-gray-800/95 text-gray-200 border-gray-700 hover:bg-gray-700'
                    : 'bg-white/95 text-gray-700 border-gray-200 hover:bg-gray-50'
              }`}
              title="Toggle live code preview drawer"
            >
              <Code2 className="w-3.5 h-3.5" />
              Live Code
            </button>
          </div>
        </Panel>
      </ReactFlow>

      {/* Empty Canvas Guide */}
      {nodes.length === 0 && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div
            className={`pointer-events-auto max-w-md text-center p-6 rounded-xl border shadow-sm ${
              isDark
                ? 'bg-gray-800/90 border-gray-700 text-gray-200'
                : 'bg-white/90 border-gray-200 text-gray-700'
            }`}
          >
            <Sparkles className="w-8 h-8 mx-auto mb-2 text-indigo-500" />
            <h3 className="font-bold text-base mb-1">Design Your Fabric Smart Contract</h3>
            <p className={`text-xs mb-4 leading-relaxed ${isDark ? 'text-gray-400' : 'text-gray-500'}`}>
              Drag or click blocks from the left palette onto the canvas. Connect{' '}
              <span className="text-amber-500 font-semibold">Guards</span> (ABAC / MSP) into transactions,
              and wire transactions into <span className="text-pink-500 font-semibold">Events</span>.
            </p>
            <button
              type="button"
              onClick={onLoadStarterTemplate}
              className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition-colors"
            >
              Load Supply Chain Starter Template
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function Canvas(props) {
  return (
    <ReactFlowProvider>
      <CanvasInner {...props} />
    </ReactFlowProvider>
  );
}
