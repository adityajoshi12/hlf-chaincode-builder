import { useState, useRef, useEffect, useCallback } from 'react';
import { Sliders, Layers, Link2, Unlink } from 'lucide-react';
import { useTheme } from '../ThemeContext';
import AssetFieldsManager from './AssetFieldsManager';
import { getBlockDef } from '../data/blockDefinitions';
import { findAssetById, getConnectedGuards, getConnectedPostHooks } from '../utils/CodeGenUtils';

const DEFAULT_WIDTH = 310;
const MIN_WIDTH = 240;
const MAX_WIDTH = 560;

export default function PropertyPanel({
  selectedNodeId,
  nodes,
  edges,
  assets,
  onUpdateNodeProps,
  onRemoveEdge,
  onAddAsset,
  onRenameAsset,
  onDeleteAsset,
  onAddField,
  onUpdateField,
  onRemoveField,
  onSetIdField,
}) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  const [activeTab, setActiveTab] = useState('properties');
  const [width, setWidth] = useState(() => {
    const saved = localStorage.getItem('propertyPanelWidth');
    const parsed = saved ? parseInt(saved, 10) : DEFAULT_WIDTH;
    return Number.isFinite(parsed) ? Math.max(MIN_WIDTH, Math.min(parsed, MAX_WIDTH)) : DEFAULT_WIDTH;
  });
  const [isResizing, setIsResizing] = useState(false);
  const panelRef = useRef(null);

  // Switch to properties tab automatically when user selects a node
  useEffect(() => {
    if (selectedNodeId) {
      setActiveTab('properties');
    }
  }, [selectedNodeId]);

  // Persist width to localStorage
  useEffect(() => {
    localStorage.setItem('propertyPanelWidth', String(width));
  }, [width]);

  const handleMouseMove = useCallback((e) => {
    if (!panelRef.current?.parentElement) return;
    const containerRect = panelRef.current.parentElement.getBoundingClientRect();
    const newWidth = containerRect.right - e.clientX;
    setWidth(Math.max(MIN_WIDTH, Math.min(newWidth, MAX_WIDTH)));
  }, []);

  const handleMouseUp = useCallback(() => {
    setIsResizing(false);
    document.body.style.cursor = 'auto';
  }, []);

  useEffect(() => {
    if (!isResizing) return;
    document.body.style.cursor = 'ew-resize';
    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);
    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
      document.body.style.cursor = 'auto';
    };
  }, [isResizing, handleMouseMove, handleMouseUp]);

  const selectedNode = nodes.find((n) => n.id === selectedNodeId);
  const blockDef = selectedNode ? getBlockDef(selectedNode.data?.blockId) : null;
  const props = selectedNode?.data?.props || {};

  const update = (patch) => {
    if (selectedNode) {
      onUpdateNodeProps(selectedNode.id, patch);
    }
  };

  const labelCls = `block text-xs font-medium mb-1 ${isDark ? 'text-gray-300' : 'text-gray-700'}`;
  const inputCls = `w-full px-2.5 py-1.5 text-xs border rounded-md focus:outline-none focus:ring-1 focus:ring-indigo-500 ${
    isDark
      ? 'bg-gray-900 border-gray-600 text-gray-100 placeholder-gray-500'
      : 'bg-white border-gray-300 text-gray-900 placeholder-gray-400'
  }`;

  const renderAssetSelect = () => (
    <div>
      <label className={labelCls}>Target Asset Model</label>
      <select
        value={props.assetId || assets[0]?.id || ''}
        onChange={(e) => update({ assetId: e.target.value })}
        className={inputCls}
      >
        {assets.map((a) => (
          <option key={a.id} value={a.id}>
            {a.name} ({a.fields.length} fields)
          </option>
        ))}
      </select>
    </div>
  );

  const renderFnNameInput = (placeholder = 'Auto-generated from Asset') => (
    <div>
      <label className={labelCls}>Function Name (optional override)</label>
      <input
        type="text"
        value={props.functionName || ''}
        onChange={(e) => update({ functionName: e.target.value })}
        placeholder={placeholder}
        className={inputCls}
      />
    </div>
  );

  const renderBlockProperties = () => {
    if (!selectedNode) {
      return (
        <p className={`text-xs italic ${isDark ? 'text-gray-400' : 'text-gray-500'}`}>
          Select any block on the canvas to configure its properties, or switch to the{' '}
          <button
            type="button"
            onClick={() => setActiveTab('assets')}
            className="text-indigo-500 underline not-italic font-medium"
          >
            Asset Models
          </button>{' '}
          tab to define structs.
        </p>
      );
    }

    const bId = selectedNode.data?.blockId;
    const asset = findAssetById(assets, props.assetId);

    switch (bId) {
      case 'init':
        return (
          <div className="space-y-3">
            {renderFnNameInput('InitLedger')}
            <div>
              <label className={labelCls}>Startup Log Message</label>
              <input
                type="text"
                value={props.message || ''}
                onChange={(e) => update({ message: e.target.value })}
                className={inputCls}
              />
            </div>
            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={props.seedSampleData !== false}
                onChange={(e) => update({ seedSampleData: e.target.checked })}
                className="rounded text-indigo-600"
              />
              Seed 3 sample assets on ledger init
            </label>
            {props.seedSampleData !== false && renderAssetSelect()}
          </div>
        );

      case 'customTx':
        return (
          <div className="space-y-3">
            <div>
              <label className={labelCls}>Function Name</label>
              <input
                type="text"
                value={props.functionName || ''}
                onChange={(e) => update({ functionName: e.target.value })}
                placeholder="ExecuteAction"
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Description</label>
              <input
                type="text"
                value={props.description || ''}
                onChange={(e) => update({ description: e.target.value })}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Parameters (Go syntax, comma-separated)</label>
              <input
                type="text"
                value={props.params || ''}
                onChange={(e) => update({ params: e.target.value })}
                placeholder="key string, amount int"
                className={`${inputCls} font-mono`}
              />
            </div>
            <div>
              <label className={labelCls}>Return Type</label>
              <select
                value={props.returnType || 'string'}
                onChange={(e) => update({ returnType: e.target.value })}
                className={inputCls}
              >
                <option value="string">string</option>
                <option value="int">int</option>
                <option value="float64">float64</option>
                <option value="bool">bool</option>
                <option value="void">void (error only)</option>
              </select>
            </div>
            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(props.readOnly)}
                onChange={(e) => update({ readOnly: e.target.checked })}
                className="rounded text-indigo-600"
              />
              Read-only query (@Transaction(false))
            </label>
            <div>
              <label className={labelCls}>Implementation Note</label>
              <textarea
                rows={2}
                value={props.bodyNote || ''}
                onChange={(e) => update({ bodyNote: e.target.value })}
                className={inputCls}
              />
            </div>
          </div>
        );

      case 'createAsset':
        return (
          <div className="space-y-3">
            {renderAssetSelect()}
            {renderFnNameInput(`Create${asset.name}`)}
            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={props.checkExists !== false}
                onChange={(e) => update({ checkExists: e.target.checked })}
                className="rounded text-indigo-600"
              />
              Reject duplicate IDs (check existence first)
            </label>
          </div>
        );

      case 'readAsset':
      case 'updateAsset':
      case 'deleteAsset':
      case 'query':
      case 'getHistory':
        return (
          <div className="space-y-3">
            {renderAssetSelect()}
            {renderFnNameInput()}
          </div>
        );

      case 'transferAsset':
        return (
          <div className="space-y-3">
            {renderAssetSelect()}
            {renderFnNameInput(`Transfer${asset.name}`)}
            <div>
              <label className={labelCls}>Owner Field to Update</label>
              <select
                value={props.ownerField || 'Owner'}
                onChange={(e) => update({ ownerField: e.target.value })}
                className={inputCls}
              >
                {asset.fields.map((f) => (
                  <option key={f.name} value={f.name}>
                    {f.name} ({f.type})
                  </option>
                ))}
              </select>
            </div>
          </div>
        );

      case 'richQuery':
        return (
          <div className="space-y-3">
            {renderAssetSelect()}
            {renderFnNameInput()}
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className={labelCls}>JSON Field</label>
                <input
                  type="text"
                  value={props.queryField || ''}
                  onChange={(e) => update({ queryField: e.target.value })}
                  placeholder="owner"
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Operator</label>
                <select
                  value={props.operator || '$eq'}
                  onChange={(e) => update({ operator: e.target.value })}
                  className={inputCls}
                >
                  <option value="$eq">$eq (equals)</option>
                  <option value="$ne">$ne (not equals)</option>
                  <option value="$gt">$gt (&gt;)</option>
                  <option value="$gte">$gte (&gt;=)</option>
                  <option value="$lt">$lt (&lt;)</option>
                  <option value="$lte">$lte (&lt;=)</option>
                  <option value="$regex">$regex (match)</option>
                </select>
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(props.usePagination)}
                onChange={(e) => update({ usePagination: e.target.checked })}
                className="rounded text-indigo-600"
              />
              Enable pagination (pageSize &amp; bookmark)
            </label>
            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={props.createIndex !== false}
                onChange={(e) => update({ createIndex: e.target.checked })}
                className="rounded text-indigo-600"
              />
              Generate CouchDB index JSON file
            </label>
            <div>
              <label className={labelCls}>Custom Mango Selector JSON (optional)</label>
              <textarea
                rows={3}
                value={props.customSelector || ''}
                onChange={(e) => update({ customSelector: e.target.value })}
                placeholder='{"selector":{"owner":"Alice"}}'
                className={`${inputCls} font-mono`}
              />
            </div>
          </div>
        );

      case 'putState':
        return (
          <div className="space-y-3">
            {renderFnNameInput('PutRawState')}
            <div>
              <label className={labelCls}>Key Parameter Name</label>
              <input
                type="text"
                value={props.keyParam || 'key'}
                onChange={(e) => update({ keyParam: e.target.value })}
                className={`${inputCls} font-mono`}
              />
            </div>
            <div>
              <label className={labelCls}>Value Parameter Name</label>
              <input
                type="text"
                value={props.valueParam || 'value'}
                onChange={(e) => update({ valueParam: e.target.value })}
                className={`${inputCls} font-mono`}
              />
            </div>
          </div>
        );

      case 'getState':
      case 'delState':
        return (
          <div className="space-y-3">
            {renderFnNameInput()}
            <div>
              <label className={labelCls}>Key Parameter Name</label>
              <input
                type="text"
                value={props.keyParam || 'key'}
                onChange={(e) => update({ keyParam: e.target.value })}
                className={`${inputCls} font-mono`}
              />
            </div>
          </div>
        );

      case 'getStateByRange':
        return (
          <div className="space-y-3">
            {renderFnNameInput('GetStateByRange')}
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className={labelCls}>Start Key Param</label>
                <input
                  type="text"
                  value={props.startKeyParam || 'startKey'}
                  onChange={(e) => update({ startKeyParam: e.target.value })}
                  className={`${inputCls} font-mono`}
                />
              </div>
              <div>
                <label className={labelCls}>End Key Param</label>
                <input
                  type="text"
                  value={props.endKeyParam || 'endKey'}
                  onChange={(e) => update({ endKeyParam: e.target.value })}
                  className={`${inputCls} font-mono`}
                />
              </div>
            </div>
          </div>
        );

      case 'createCompositeKey':
        return (
          <div className="space-y-3">
            {renderFnNameInput()}
            <div>
              <label className={labelCls}>Operation Mode</label>
              <select
                value={props.operation || 'put'}
                onChange={(e) => update({ operation: e.target.value })}
                className={inputCls}
              >
                <option value="put">Create &amp; Store Composite Key</option>
                <option value="queryByPartial">Query By Partial Composite Key</option>
              </select>
            </div>
            <div>
              <label className={labelCls}>Object Type</label>
              <input
                type="text"
                value={props.objectType || ''}
                onChange={(e) => update({ objectType: e.target.value })}
                placeholder="owner~asset"
                className={`${inputCls} font-mono`}
              />
            </div>
            <div>
              <label className={labelCls}>Attributes (comma-separated)</label>
              <input
                type="text"
                value={props.attributes || ''}
                onChange={(e) => update({ attributes: e.target.value })}
                placeholder="owner,id"
                className={`${inputCls} font-mono`}
              />
            </div>
          </div>
        );

      case 'putPrivateData':
        return (
          <div className="space-y-3">
            {renderAssetSelect()}
            {renderFnNameInput(`PutPrivate${asset.name}`)}
            <div>
              <label className={labelCls}>Collection Name</label>
              <input
                type="text"
                value={props.collectionName || ''}
                onChange={(e) => update({ collectionName: e.target.value })}
                className={`${inputCls} font-mono`}
              />
            </div>
            <div>
              <label className={labelCls}>Transient Map Key</label>
              <input
                type="text"
                value={props.transientKey || ''}
                onChange={(e) => update({ transientKey: e.target.value })}
                className={`${inputCls} font-mono`}
              />
            </div>
            <div>
              <label className={labelCls}>Collection Policy (collections_config.json)</label>
              <input
                type="text"
                value={props.policy || ''}
                onChange={(e) => update({ policy: e.target.value })}
                placeholder="OR('Org1MSP.member')"
                className={`${inputCls} font-mono`}
              />
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              <div>
                <label className={labelCls}>Req Peers</label>
                <input
                  type="number"
                  min={0}
                  value={props.requiredPeerCount ?? 0}
                  onChange={(e) => update({ requiredPeerCount: Number(e.target.value) })}
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Max Peers</label>
                <input
                  type="number"
                  min={1}
                  value={props.maxPeerCount ?? 1}
                  onChange={(e) => update({ maxPeerCount: Number(e.target.value) })}
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>TTL Blocks</label>
                <input
                  type="number"
                  min={0}
                  value={props.blockToLive ?? 1000}
                  onChange={(e) => update({ blockToLive: Number(e.target.value) })}
                  className={inputCls}
                />
              </div>
            </div>
            <div className="flex gap-4">
              <label className="flex items-center gap-1.5 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={props.memberOnlyRead !== false}
                  onChange={(e) => update({ memberOnlyRead: e.target.checked })}
                />
                Member-only Read
              </label>
              <label className="flex items-center gap-1.5 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={props.memberOnlyWrite !== false}
                  onChange={(e) => update({ memberOnlyWrite: e.target.checked })}
                />
                Member-only Write
              </label>
            </div>
          </div>
        );

      case 'getPrivateData':
        return (
          <div className="space-y-3">
            {renderAssetSelect()}
            {renderFnNameInput()}
            <div>
              <label className={labelCls}>Collection Name</label>
              <input
                type="text"
                value={props.collectionName || ''}
                onChange={(e) => update({ collectionName: e.target.value })}
                className={`${inputCls} font-mono`}
              />
            </div>
            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(props.hashOnly)}
                onChange={(e) => update({ hashOnly: e.target.checked })}
              />
              Return on-chain SHA-256 hash only (GetPrivateDataHash)
            </label>
          </div>
        );

      case 'checkACL':
        return (
          <div className="space-y-3">
            <div>
              <label className={labelCls}>Certificate Attribute Name</label>
              <input
                type="text"
                value={props.attribute || ''}
                onChange={(e) => update({ attribute: e.target.value })}
                placeholder="role"
                className={`${inputCls} font-mono`}
              />
            </div>
            <div>
              <label className={labelCls}>Required Value</label>
              <input
                type="text"
                value={props.value || ''}
                onChange={(e) => update({ value: e.target.value })}
                placeholder="admin"
                className={`${inputCls} font-mono`}
              />
            </div>
            <div>
              <label className={labelCls}>Rejection Error Message</label>
              <textarea
                rows={2}
                value={props.errorMessage || ''}
                onChange={(e) => update({ errorMessage: e.target.value })}
                className={inputCls}
              />
            </div>
            <p className={`text-[11px] ${isDark ? 'text-amber-300/80' : 'text-amber-700'}`}>
              Tip: Drag an edge from this block&apos;s right handle to any transaction block to protect it.
            </p>
          </div>
        );

      case 'checkMSP':
        return (
          <div className="space-y-3">
            <div>
              <label className={labelCls}>Allowed Org MSP IDs (comma-separated)</label>
              <input
                type="text"
                value={props.allowedMSPs || ''}
                onChange={(e) => update({ allowedMSPs: e.target.value })}
                placeholder="Org1MSP,Org2MSP"
                className={`${inputCls} font-mono`}
              />
            </div>
            <div>
              <label className={labelCls}>Rejection Error Message</label>
              <textarea
                rows={2}
                value={props.errorMessage || ''}
                onChange={(e) => update({ errorMessage: e.target.value })}
                className={inputCls}
              />
            </div>
            <p className={`text-[11px] ${isDark ? 'text-amber-300/80' : 'text-amber-700'}`}>
              Tip: Connect this block to any transaction to restrict execution by Fabric Org MSP.
            </p>
          </div>
        );

      case 'getCreator':
        return (
          <div className="space-y-3">
            {renderFnNameInput('GetCallerIdentity')}
            <p className={`text-[11px] ${isDark ? 'text-gray-400' : 'text-gray-500'}`}>
              Use standalone to expose a caller-identity query, or connect into a transaction to capture
              clientID &amp; MSP inside that function.
            </p>
          </div>
        );

      case 'verifySignature':
        return (
          <div className="space-y-3">
            {renderFnNameInput('VerifyPayloadSignature')}
            <div>
              <label className={labelCls}>Verification Algorithm</label>
              <select
                value={props.algorithm || 'ecdsa'}
                onChange={(e) => update({ algorithm: e.target.value })}
                className={inputCls}
              >
                <option value="ecdsa">ECDSA (ASN.1 + PEM Public Key)</option>
                <option value="sha256">SHA-256 Digest Verification</option>
              </select>
            </div>
            <p className={`text-[11px] ${isDark ? 'text-gray-400' : 'text-gray-500'}`}>
              Connect into a transaction to enforce signature verification via transient data, or leave
              unconnected for a standalone verifier method.
            </p>
          </div>
        );

      case 'emitEvent':
        return (
          <div className="space-y-3">
            <div>
              <label className={labelCls}>Event Name</label>
              <input
                type="text"
                value={props.eventName || ''}
                onChange={(e) => update({ eventName: e.target.value })}
                placeholder="AssetCreated"
                className={`${inputCls} font-mono`}
              />
            </div>
            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={props.includeAssetPayload !== false}
                onChange={(e) => update({ includeAssetPayload: e.target.checked })}
              />
              Use transaction asset JSON as event payload
            </label>
            <div>
              <label className={labelCls}>Fallback / Static Payload</label>
              <textarea
                rows={3}
                value={props.payload || ''}
                onChange={(e) => update({ payload: e.target.value })}
                className={`${inputCls} font-mono`}
              />
            </div>
            {renderFnNameInput('EmitCustomEvent')}
          </div>
        );

      default:
        return null;
    }
  };

  // Connected edges summary for selected node
  const connectedGuards = selectedNode ? getConnectedGuards(selectedNode.id, nodes, edges) : [];
  const connectedHooks = selectedNode ? getConnectedPostHooks(selectedNode.id, nodes, edges) : [];
  const directEdges = selectedNode
    ? edges.filter((e) => e.source === selectedNode.id || e.target === selectedNode.id)
    : [];

  return (
    <div className="relative flex flex-shrink-0 h-full">
      {/* Resize Handle (drag to resize, double-click to reset) */}
      <div
        onMouseDown={(e) => {
          e.preventDefault();
          setIsResizing(true);
        }}
        onDoubleClick={() => setWidth(DEFAULT_WIDTH)}
        title="Drag to resize panel (double-click to reset)"
        className={`w-1.5 h-full cursor-ew-resize z-10 transition-colors ${
          isResizing
            ? 'bg-indigo-500'
            : isDark
              ? 'bg-gray-700 hover:bg-indigo-500'
              : 'bg-gray-300 hover:bg-indigo-400'
        }`}
      />

      <aside
        ref={panelRef}
        style={{ width: `${width}px` }}
        className={`flex flex-col h-full overflow-hidden ${
          isDark ? 'bg-gray-800 text-gray-200' : 'bg-gray-100 text-gray-900'
        }`}
      >
        {/* Tab Switcher */}
        <div
          className={`grid grid-cols-2 border-b text-xs font-semibold ${
            isDark ? 'border-gray-700 bg-gray-900/40' : 'border-gray-200 bg-gray-200/60'
          }`}
        >
          <button
            type="button"
            onClick={() => setActiveTab('properties')}
            className={`flex items-center justify-center gap-1.5 py-2.5 border-b-2 transition-colors ${
              activeTab === 'properties'
                ? 'border-indigo-500 text-indigo-500 dark:text-indigo-400 bg-transparent'
                : 'border-transparent opacity-70 hover:opacity-100'
            }`}
          >
            <Sliders className="w-3.5 h-3.5" />
            Block Props
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('assets')}
            className={`flex items-center justify-center gap-1.5 py-2.5 border-b-2 transition-colors ${
              activeTab === 'assets'
                ? 'border-indigo-500 text-indigo-500 dark:text-indigo-400 bg-transparent'
                : 'border-transparent opacity-70 hover:opacity-100'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            Assets ({assets.length})
          </button>
        </div>

        {/* Panel Body */}
        <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
          {activeTab === 'assets' ? (
            <AssetFieldsManager
              assets={assets}
              onAddAsset={onAddAsset}
              onRenameAsset={onRenameAsset}
              onDeleteAsset={onDeleteAsset}
              onAddField={onAddField}
              onUpdateField={onUpdateField}
              onRemoveField={onRemoveField}
              onSetIdField={onSetIdField}
            />
          ) : (
            <>
              {selectedNode && blockDef && (
                <div
                  className={`p-2.5 rounded-lg border ${
                    isDark ? 'bg-gray-900/60 border-gray-700' : 'bg-white border-gray-200'
                  }`}
                >
                  <div className="flex items-center gap-2 mb-1">
                    <span className={`w-2.5 h-2.5 rounded-full ${blockDef.color}`} />
                    <span className="font-bold text-sm">{blockDef.name}</span>
                  </div>
                  <p className={`text-[11px] leading-snug ${isDark ? 'text-gray-400' : 'text-gray-500'}`}>
                    {blockDef.description}
                  </p>
                </div>
              )}

              {renderBlockProperties()}

              {/* Wired Connections Section */}
              {selectedNode && directEdges.length > 0 && (
                <div
                  className={`pt-3 border-t space-y-2 ${
                    isDark ? 'border-gray-700' : 'border-gray-200'
                  }`}
                >
                  <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider opacity-75">
                    <Link2 className="w-3.5 h-3.5" />
                    Wired Connections ({directEdges.length})
                  </div>
                  {connectedGuards.length > 0 && (
                    <div className="text-[11px] text-amber-500">
                      Protected by {connectedGuards.length} guard(s)
                    </div>
                  )}
                  {connectedHooks.length > 0 && (
                    <div className="text-[11px] text-pink-500">
                      Emits {connectedHooks.length} post-hook event(s)
                    </div>
                  )}
                  <div className="space-y-1">
                    {directEdges.map((edge) => {
                      const otherId = edge.source === selectedNode.id ? edge.target : edge.source;
                      const otherNode = nodes.find((n) => n.id === otherId);
                      const otherDef = otherNode ? getBlockDef(otherNode.data?.blockId) : null;
                      const dir = edge.source === selectedNode.id ? '->' : '<-';
                      return (
                        <div
                          key={edge.id}
                          className={`flex items-center justify-between px-2 py-1 rounded text-xs ${
                            isDark ? 'bg-gray-900/70' : 'bg-white border border-gray-200'
                          }`}
                        >
                          <span className="truncate">
                            <span className="font-mono text-indigo-400 mr-1">{dir}</span>
                            {otherDef?.name || otherId}
                          </span>
                          <button
                            type="button"
                            onClick={() => onRemoveEdge(edge.id)}
                            title="Disconnect"
                            className="p-0.5 text-red-500 hover:text-red-400"
                          >
                            <Unlink className="w-3 h-3" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </aside>
    </div>
  );
}
