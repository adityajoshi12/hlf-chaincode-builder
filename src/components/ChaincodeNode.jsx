import { memo } from 'react';
import { Handle, Position } from '@xyflow/react';
import { X, ShieldAlert, AlertTriangle, Zap, ShieldCheck, Code2 } from 'lucide-react';
import { getBlockDef } from '../data/blockDefinitions';
import { findAssetById, resolveFunctionName } from '../utils/CodeGenUtils';

function getNodeSubtitle(blockId, props, assets) {
  const asset = findAssetById(assets, props?.assetId);
  switch (blockId) {
    case 'checkACL':
      return `${props.attribute || 'role'} == "${props.value || 'admin'}"`;
    case 'checkMSP':
      return props.allowedMSPs || 'Org1MSP';
    case 'emitEvent':
      return `Event: ${props.eventName || 'Event'}`;
    case 'putPrivateData':
    case 'getPrivateData':
      return `PDC: ${props.collectionName || 'collection'}`;
    case 'richQuery':
      return `${props.queryField || 'owner'} ${props.operator || '$eq'} ?`;
    case 'createCompositeKey':
      return `${props.objectType || 'obj~key'} (${props.operation || 'put'})`;
    case 'verifySignature':
      return `Algo: ${(props.algorithm || 'ecdsa').toUpperCase()}`;
    case 'init':
      return props.seedSampleData !== false ? `Seeds ${asset.name}` : 'Empty Init';
    case 'createAsset':
    case 'readAsset':
    case 'updateAsset':
    case 'deleteAsset':
    case 'transferAsset':
    case 'query':
    case 'getHistory':
      return `Model: ${asset.name}`;
    case 'customTx':
      return props.readOnly ? 'Read-Only Query' : 'Write Transaction';
    default:
      return props.keyParam ? `Key: ${props.keyParam}` : '';
  }
}

const ChaincodeNode = memo(function ChaincodeNode({ id, data, selected }) {
  const def = getBlockDef(data.blockId);
  const props = data.props || {};
  const assets = data.assets || [];
  const issues = data.issues || [];
  const isDark = data.theme === 'dark';

  const hasError = issues.some((i) => i.severity === 'error');
  const hasWarning = !hasError && issues.some((i) => i.severity === 'warning');

  const fnName = resolveFunctionName({ id, data }, assets);
  const subtitle = getNodeSubtitle(data.blockId, props, assets);

  const roleBadge =
    def?.role === 'guard'
      ? { label: 'GUARD', icon: ShieldCheck, cls: 'bg-amber-500/20 text-amber-200 border-amber-400/40' }
      : def?.role === 'hook'
        ? { label: 'EVENT', icon: Zap, cls: 'bg-pink-500/20 text-pink-200 border-pink-400/40' }
        : { label: 'TX', icon: Code2, cls: 'bg-white/15 text-white/90 border-white/25' };

  const RoleIcon = roleBadge.icon;

  return (
    <div
      className={`group relative w-56 rounded-lg shadow-lg transition-all border ${
        selected
          ? 'ring-2 ring-blue-400 border-blue-400 scale-[1.01]'
          : hasError
            ? 'border-red-500 ring-1 ring-red-500/60'
            : hasWarning
              ? 'border-amber-400'
              : isDark
                ? 'border-gray-600 hover:border-gray-400'
                : 'border-gray-300 hover:border-gray-400'
      } ${isDark ? 'bg-gray-800 text-gray-100' : 'bg-white text-gray-900'}`}
    >
      {/* Left Target Handle */}
      <Handle
        type="target"
        position={Position.Left}
        className="!w-3 !h-3 !bg-indigo-500 !border-2 !border-white dark:!border-gray-900 hover:!scale-125 transition-transform"
        title="Connect upstream guard or transaction here"
      />

      {/* Colored Header Bar */}
      <div
        className={`${def?.color || 'bg-gray-600'} text-white px-2.5 py-1.5 rounded-t-md flex items-center justify-between gap-1`}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <span
            className={`inline-flex items-center gap-0.5 text-[10px] font-semibold px-1.5 py-0.5 rounded border ${roleBadge.cls}`}
          >
            <RoleIcon className="w-2.5 h-2.5" />
            {roleBadge.label}
          </span>
          <span className="font-semibold text-xs truncate">{def?.name || data.blockId}</span>
        </div>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            data.onDelete?.(id);
          }}
          className="p-0.5 rounded hover:bg-black/25 text-white/80 hover:text-white transition-colors"
          title="Remove block"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Node Body */}
      <div className="px-2.5 py-2 space-y-1">
        {fnName && (
          <div
            className={`font-mono text-[11px] font-semibold truncate ${
              isDark ? 'text-blue-300' : 'text-blue-700'
            }`}
            title={fnName}
          >
            {fnName}()
          </div>
        )}
        {subtitle && (
          <div
            className={`text-[11px] truncate ${isDark ? 'text-gray-300' : 'text-gray-600'}`}
            title={subtitle}
          >
            {subtitle}
          </div>
        )}
        <div className={`text-[10px] font-mono truncate ${isDark ? 'text-gray-500' : 'text-gray-400'}`}>
          {def?.fabricApi}
        </div>
      </div>

      {/* Validation Status Badge */}
      {(hasError || hasWarning) && (
        <div
          className={`absolute -top-2 -right-2 rounded-full p-1 shadow ${
            hasError ? 'bg-red-600 text-white' : 'bg-amber-500 text-white'
          }`}
          title={issues.map((i) => i.message).join('\n')}
        >
          {hasError ? <ShieldAlert className="w-3 h-3" /> : <AlertTriangle className="w-3 h-3" />}
        </div>
      )}

      {/* Right Source Handle */}
      <Handle
        type="source"
        position={Position.Right}
        className="!w-3 !h-3 !bg-emerald-500 !border-2 !border-white dark:!border-gray-900 hover:!scale-125 transition-transform"
        title="Drag to connect to a transaction or event"
      />
    </div>
  );
});

export default ChaincodeNode;
