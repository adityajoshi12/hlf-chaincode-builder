import { useState, useCallback, useEffect, useMemo, useRef } from 'react';
import { addEdge } from '@xyflow/react';
import { useTheme } from './ThemeContext';

import Header from './components/Header';
import BlockPalette from './components/BlockPalette';
import Canvas from './components/Canvas';
import PropertyPanel from './components/PropertyPanel';
import CodeModal from './components/CodeModal';
import LiveCodePanel from './components/LiveCodePanel';
import ValidationDrawer from './components/ValidationDrawer';
import SimulatorView from './components/SimulatorView';
import ToastContainer from './components/ToastContainer';

import {
  BLOCK_CATEGORIES,
  BLOCK_DEFINITIONS,
  getBlockDef,
  getDefaultPropsForBlock,
} from './data/blockDefinitions';
import { CHAINCODE_TEMPLATES } from './data/templates';
import {
  PROJECT_SCHEMA_VERSION,
  buildFlowFromTemplate,
  createDefaultProject,
  normalizeProject,
} from './utils/projectMigration';
import { generateProjectFiles, downloadProjectZip } from './utils/ChaincodeGenerator';
import { validateProject } from './utils/Validator';
import { computeAutoLayout } from './utils/autoLayout';

const STORAGE_KEY = 'hlfChaincodeBuilderProject';
const MAX_HISTORY = 40;

function loadInitialProject() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      return normalizeProject(JSON.parse(saved));
    }
  } catch {
    // Fallback to default project
  }
  return createDefaultProject();
}

export default function ChaincodeStudioApp() {
  const { theme } = useTheme();
  const initial = useMemo(() => loadInitialProject(), []);

  // Core project state
  const [chaincodeName, setChaincodeName] = useState(initial.chaincodeName);
  const [chaincodeVersion, setChaincodeVersion] = useState(initial.chaincodeVersion);
  const [targetLanguage, setTargetLanguage] = useState(initial.targetLanguage || 'go');
  const [assets, setAssets] = useState(initial.assets);
  const [nodes, setNodes] = useState(initial.nodes);
  const [edges, setEdges] = useState(initial.edges);

  // UI state
  const [workspaceMode, setWorkspaceMode] = useState('design'); // 'design' | 'simulate'
  const [selectedNodeId, setSelectedNodeId] = useState(null);
  const [showCodeModal, setShowCodeModal] = useState(false);
  const [showLiveCode, setShowLiveCode] = useState(true);
  const [showValidation, setShowValidation] = useState(false);
  const [toasts, setToasts] = useState([]);

  // Undo / Redo stacks for graph + asset mutations
  const historyPastRef = useRef([]);
  const historyFutureRef = useRef([]);
  const [historyMeta, setHistoryMeta] = useState({ canUndo: false, canRedo: false });

  const syncHistoryFlags = useCallback(() => {
    setHistoryMeta({
      canUndo: historyPastRef.current.length > 0,
      canRedo: historyFutureRef.current.length > 0,
    });
  }, []);

  const pushHistorySnapshot = useCallback(
    (snapshot) => {
      historyPastRef.current = [...historyPastRef.current.slice(-(MAX_HISTORY - 1)), snapshot];
      historyFutureRef.current = [];
      syncHistoryFlags();
    },
    [syncHistoryFlags]
  );

  const notify = useCallback((message, type = 'success') => {
    const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3200);
  }, []);

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Derived project object
  const project = useMemo(
    () => ({
      schemaVersion: PROJECT_SCHEMA_VERSION,
      chaincodeName,
      chaincodeVersion,
      targetLanguage,
      assets,
      nodes,
      edges,
    }),
    [chaincodeName, chaincodeVersion, targetLanguage, assets, nodes, edges]
  );

  // Live code generation & validation
  const generated = useMemo(() => generateProjectFiles(project), [project]);
  const validation = useMemo(() => validateProject(project), [project]);

  // Persist to localStorage
  useEffect(() => {
    try {
      const serializableNodes = nodes.map((n) => ({
        id: n.id,
        type: n.type,
        position: n.position,
        data: {
          blockId: n.data?.blockId,
          props: n.data?.props,
          label: n.data?.label,
        },
      }));
      const serializableEdges = edges.map((e) => ({
        id: e.id,
        source: e.source,
        target: e.target,
      }));
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          schemaVersion: PROJECT_SCHEMA_VERSION,
          chaincodeName,
          chaincodeVersion,
          targetLanguage,
          assets,
          nodes: serializableNodes,
          edges: serializableEdges,
        })
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [chaincodeName, chaincodeVersion, targetLanguage, assets, nodes, edges]);

  // Undo / Redo handlers
  const handleUndo = useCallback(() => {
    const prev = historyPastRef.current.pop();
    if (!prev) return;
    historyFutureRef.current.push({ nodes, edges, assets });
    setNodes(prev.nodes);
    setEdges(prev.edges);
    setAssets(prev.assets);
    syncHistoryFlags();
    notify('Undid last change', 'info');
  }, [nodes, edges, assets, syncHistoryFlags, notify]);

  const handleRedo = useCallback(() => {
    const next = historyFutureRef.current.pop();
    if (!next) return;
    historyPastRef.current.push({ nodes, edges, assets });
    setNodes(next.nodes);
    setEdges(next.edges);
    setAssets(next.assets);
    syncHistoryFlags();
    notify('Redid change', 'info');
  }, [nodes, edges, assets, syncHistoryFlags, notify]);

  // Global Undo/Redo keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e) => {
      const tag = e.target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo]);

  // React Flow graph handlers (@xyflow/react v13 Changeset API)
  const onNodesChange = useCallback((changes) => {
    setNodes((nds) => changes.applyTo(nds));
  }, []);

  const onEdgesChange = useCallback((changes) => {
    setEdges((eds) => changes.applyTo(eds));
  }, []);

  const onConnect = useCallback(
    (connection) => {
      if (connection.source === connection.target) return;
      pushHistorySnapshot({ nodes, edges, assets });
      setEdges((eds) =>
        addEdge(
          {
            ...connection,
            id: `edge_${connection.source}_${connection.target}_${Date.now()}`,
            type: 'smoothstep',
            animated: true,
          },
          eds
        )
      );
    },
    [nodes, edges, assets, pushHistorySnapshot]
  );

  const createNodeAt = useCallback(
    (blockId, position) => {
      const def = getBlockDef(blockId);
      if (!def) return;
      pushHistorySnapshot({ nodes, edges, assets });
      const defaultAssetId = assets[0]?.id || 'asset_default';
      const newNode = {
        id: `${blockId}_${Date.now()}`,
        type: 'chaincodeNode',
        position,
        data: {
          blockId,
          label: def.name,
          props: getDefaultPropsForBlock(blockId, defaultAssetId),
        },
      };
      setNodes((nds) => [...nds, newNode]);
      setSelectedNodeId(newNode.id);
    },
    [nodes, edges, assets, pushHistorySnapshot]
  );

  const handleAddBlockFromPalette = useCallback(
    (blockId) => {
      const offset = (nodes.length % 6) * 32;
      createNodeAt(blockId, { x: 120 + offset, y: 80 + offset });
    },
    [nodes.length, createNodeAt]
  );

  const handleDeleteNode = useCallback(
    (nodeId) => {
      pushHistorySnapshot({ nodes, edges, assets });
      setNodes((nds) => nds.filter((n) => n.id !== nodeId));
      setEdges((eds) => eds.filter((e) => e.source !== nodeId && e.target !== nodeId));
      setSelectedNodeId((prev) => (prev === nodeId ? null : prev));
    },
    [nodes, edges, assets, pushHistorySnapshot]
  );

  const handleRemoveEdge = useCallback(
    (edgeId) => {
      pushHistorySnapshot({ nodes, edges, assets });
      setEdges((eds) => eds.filter((e) => e.id !== edgeId));
    },
    [nodes, edges, assets, pushHistorySnapshot]
  );

  const handleUpdateNodeProps = useCallback((nodeId, patch) => {
    setNodes((nds) =>
      nds.map((n) =>
        n.id === nodeId
          ? {
              ...n,
              data: {
                ...n.data,
                props: { ...(n.data?.props || {}), ...patch },
              },
            }
          : n
      )
    );
  }, []);

  const handleAutoLayout = useCallback(() => {
    pushHistorySnapshot({ nodes, edges, assets });
    setNodes((nds) => computeAutoLayout(nds, edges));
    notify('Blocks arranged automatically', 'info');
  }, [nodes, edges, assets, pushHistorySnapshot, notify]);

  const handleClearCanvas = useCallback(() => {
    if (nodes.length === 0) return;
    pushHistorySnapshot({ nodes, edges, assets });
    setNodes([]);
    setEdges([]);
    setSelectedNodeId(null);
    notify('Canvas cleared (Ctrl+Z to undo)', 'info');
  }, [nodes, edges, assets, pushHistorySnapshot, notify]);

  // Multi-asset management handlers
  const handleAddAsset = useCallback(
    (name) => {
      pushHistorySnapshot({ nodes, edges, assets });
      const id = `asset_${Date.now()}`;
      setAssets((prev) => [
        ...prev,
        {
          id,
          name,
          fields: [
            { name: 'ID', type: 'string', jsonTag: 'id', isId: true },
            { name: 'Owner', type: 'string', jsonTag: 'owner' },
          ],
        },
      ]);
      notify(`Created asset model "${name}"`);
      return id;
    },
    [nodes, edges, assets, pushHistorySnapshot, notify]
  );

  const handleRenameAsset = useCallback((assetId, newName) => {
    setAssets((prev) => prev.map((a) => (a.id === assetId ? { ...a, name: newName } : a)));
  }, []);

  const handleDeleteAsset = useCallback(
    (assetId) => {
      if (assets.length <= 1) return;
      pushHistorySnapshot({ nodes, edges, assets });
      const fallback = assets.find((a) => a.id !== assetId);
      setAssets((prev) => prev.filter((a) => a.id !== assetId));
      // Re-point any nodes referencing deleted asset to fallback
      if (fallback) {
        setNodes((nds) =>
          nds.map((n) =>
            n.data?.props?.assetId === assetId
              ? { ...n, data: { ...n.data, props: { ...n.data.props, assetId: fallback.id } } }
              : n
          )
        );
      }
      notify('Asset model removed', 'info');
    },
    [assets, nodes, edges, pushHistorySnapshot, notify]
  );

  const handleAddField = useCallback((assetId, field) => {
    setAssets((prev) =>
      prev.map((a) => {
        if (a.id !== assetId) return a;
        if (a.fields.some((f) => f.name === field.name)) return a;
        return { ...a, fields: [...a.fields, field] };
      })
    );
  }, []);

  const handleUpdateField = useCallback((assetId, oldFieldName, updatedField) => {
    setAssets((prev) =>
      prev.map((a) => {
        if (a.id !== assetId) return a;
        return {
          ...a,
          fields: a.fields.map((f) =>
            f.name === oldFieldName ? { ...f, ...updatedField } : f
          ),
        };
      })
    );
  }, []);

  const handleRemoveField = useCallback((assetId, fieldName) => {
    setAssets((prev) =>
      prev.map((a) =>
        a.id === assetId ? { ...a, fields: a.fields.filter((f) => f.name !== fieldName) } : a
      )
    );
  }, []);

  const handleSetIdField = useCallback((assetId, fieldName) => {
    setAssets((prev) =>
      prev.map((a) =>
        a.id === assetId
          ? { ...a, fields: a.fields.map((f) => ({ ...f, isId: f.name === fieldName })) }
          : a
      )
    );
  }, []);

  // Templates & Import/Export
  const handleSelectTemplate = useCallback(
    (template) => {
      pushHistorySnapshot({ nodes, edges, assets });
      const built = buildFlowFromTemplate(template);
      setChaincodeName(built.chaincodeName);
      setChaincodeVersion(built.chaincodeVersion);
      setAssets(built.assets);
      setNodes(built.nodes);
      setEdges(built.edges);
      setSelectedNodeId(null);
      notify(`Loaded "${template.name}" template`);
    },
    [nodes, edges, assets, pushHistorySnapshot, notify]
  );

  const handleExportProject = useCallback(() => {
    const clean = {
      schemaVersion: PROJECT_SCHEMA_VERSION,
      chaincodeName,
      chaincodeVersion,
      targetLanguage,
      assets,
      nodes: nodes.map((n) => ({
        id: n.id,
        type: n.type,
        position: n.position,
        data: { blockId: n.data?.blockId, props: n.data?.props, label: n.data?.label },
      })),
      edges: edges.map((e) => ({ id: e.id, source: e.source, target: e.target })),
    };
    const blob = new Blob([JSON.stringify(clean, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${chaincodeName || 'chaincode'}-project.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    notify('Exported project JSON');
  }, [chaincodeName, chaincodeVersion, targetLanguage, assets, nodes, edges, notify]);

  const handleImportProject = useCallback(
    (rawJson) => {
      pushHistorySnapshot({ nodes, edges, assets });
      const migrated = normalizeProject(rawJson);
      setChaincodeName(migrated.chaincodeName);
      setChaincodeVersion(migrated.chaincodeVersion);
      setTargetLanguage(migrated.targetLanguage);
      setAssets(migrated.assets);
      setNodes(migrated.nodes);
      setEdges(migrated.edges);
      setSelectedNodeId(null);
      notify(`Imported "${migrated.chaincodeName}" (${migrated.nodes.length} blocks)`);
    },
    [nodes, edges, assets, pushHistorySnapshot, notify]
  );

  const handleDownloadZip = useCallback(async () => {
    try {
      await downloadProjectZip(project);
      notify(`Downloaded ${chaincodeName} package (.zip)`);
    } catch {
      notify('Failed to build ZIP package', 'error');
    }
  }, [project, chaincodeName, notify]);

  return (
    <div
      className={`flex flex-col h-screen w-screen overflow-hidden ${
        theme === 'dark' ? 'bg-gray-900 text-gray-100' : 'bg-gray-100 text-gray-900'
      }`}
    >
      <Header
        chaincodeName={chaincodeName}
        setChaincodeName={setChaincodeName}
        chaincodeVersion={chaincodeVersion}
        setChaincodeVersion={setChaincodeVersion}
        targetLanguage={targetLanguage}
        setTargetLanguage={setTargetLanguage}
        workspaceMode={workspaceMode}
        setWorkspaceMode={setWorkspaceMode}
        onOpenCodeModal={() => setShowCodeModal(true)}
        onExportProject={handleExportProject}
        onImportProject={handleImportProject}
        templates={CHAINCODE_TEMPLATES}
        onSelectTemplate={handleSelectTemplate}
        onNotify={notify}
      />

      {workspaceMode === 'simulate' ? (
        <SimulatorView project={project} onNotify={notify} />
      ) : (
        <div className="flex flex-1 overflow-hidden">
          <BlockPalette
            blocks={BLOCK_DEFINITIONS}
            categories={BLOCK_CATEGORIES}
            onAddBlock={handleAddBlockFromPalette}
          />

          {/* Center Column: Interactive Canvas + Optional Validation / Live Code Drawers */}
          <div className="flex-1 flex flex-col overflow-hidden min-w-0">
            <div className="flex-1 relative overflow-hidden">
              <Canvas
                nodes={nodes}
                edges={edges}
                assets={assets}
                nodeIssues={validation.nodeIssues}
                validation={validation}
                onNodesChange={onNodesChange}
                onEdgesChange={onEdgesChange}
                onConnect={onConnect}
                onDropBlock={createNodeAt}
                onSelectNode={setSelectedNodeId}
                onDeleteNode={handleDeleteNode}
                onAutoLayout={handleAutoLayout}
                onClearCanvas={handleClearCanvas}
                onUndo={handleUndo}
                onRedo={handleRedo}
                canUndo={historyMeta.canUndo}
                canRedo={historyMeta.canRedo}
                showLiveCode={showLiveCode}
                setShowLiveCode={setShowLiveCode}
                showValidation={showValidation}
                setShowValidation={setShowValidation}
                onLoadStarterTemplate={() => handleSelectTemplate(CHAINCODE_TEMPLATES[2])}
              />
            </div>

            {showValidation && (
              <ValidationDrawer
                validation={validation}
                onSelectNode={(nodeId) => setSelectedNodeId(nodeId)}
                onClose={() => setShowValidation(false)}
              />
            )}

            {showLiveCode && (
              <LiveCodePanel
                projectFiles={generated.files}
                functionLocations={generated.functionLocations}
                selectedNodeId={selectedNodeId}
                onClose={() => setShowLiveCode(false)}
                onExpandModal={() => setShowCodeModal(true)}
                onDownloadZip={handleDownloadZip}
                onNotify={notify}
              />
            )}
          </div>

          <PropertyPanel
            selectedNodeId={selectedNodeId}
            nodes={nodes}
            edges={edges}
            assets={assets}
            onUpdateNodeProps={handleUpdateNodeProps}
            onRemoveEdge={handleRemoveEdge}
            onAddAsset={handleAddAsset}
            onRenameAsset={handleRenameAsset}
            onDeleteAsset={handleDeleteAsset}
            onAddField={handleAddField}
            onUpdateField={handleUpdateField}
            onRemoveField={handleRemoveField}
            onSetIdField={handleSetIdField}
          />
        </div>
      )}

      <CodeModal
        showCodeModal={showCodeModal}
        setShowCodeModal={setShowCodeModal}
        projectFiles={generated.files}
        targetLanguage={targetLanguage}
        setTargetLanguage={setTargetLanguage}
        onDownloadZip={handleDownloadZip}
        onNotify={notify}
      />

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
