// Shared utilities for Go & TypeScript code generation, graph traversal, and naming

export const GO_KEYWORDS = new Set([
  'break', 'default', 'func', 'interface', 'select',
  'case', 'defer', 'go', 'map', 'struct',
  'chan', 'else', 'goto', 'package', 'switch',
  'const', 'fallthrough', 'if', 'range', 'type',
  'continue', 'for', 'import', 'return', 'var',
  'ctx', 'err', 's', 'nil', 'true', 'false',
]);

export const TS_KEYWORDS = new Set([
  'break', 'case', 'catch', 'class', 'const', 'continue', 'debugger',
  'default', 'delete', 'do', 'else', 'enum', 'export', 'extends',
  'false', 'finally', 'for', 'function', 'if', 'import', 'in',
  'instanceof', 'new', 'null', 'return', 'super', 'switch', 'this',
  'throw', 'true', 'try', 'typeof', 'var', 'void', 'while', 'with',
  'yield', 'let', 'static', 'implements', 'interface', 'package',
  'private', 'protected', 'public', 'ctx',
]);

export function sanitizeIdentifier(raw, fallback = 'value', language = 'go') {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_]/g, '_')
    .replace(/^[^a-zA-Z_]+/, '');
  let ident = cleaned || fallback;
  const keywords = language === 'typescript' ? TS_KEYWORDS : GO_KEYWORDS;
  if (keywords.has(ident)) {
    ident = `${ident}Val`;
  }
  return ident;
}

export function toPascalCase(str, fallback = 'Asset') {
  const cleaned = String(str || '')
    .replace(/[^a-zA-Z0-9]+/g, ' ')
    .trim();
  if (!cleaned) return fallback;
  return cleaned
    .split(/\s+/)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join('');
}

export function toCamelCase(str, fallback = 'asset') {
  const pascal = toPascalCase(str, fallback);
  return pascal.charAt(0).toLowerCase() + pascal.slice(1);
}

export function escapeGoString(str) {
  return String(str ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\n/g, '\\n');
}

export function escapeTsString(str) {
  return String(str ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/\n/g, '\\n');
}

export function goTypeToTs(goType) {
  switch (goType) {
    case 'int':
    case 'float64':
      return 'number';
    case 'bool':
      return 'boolean';
    case '[]string':
      return 'string[]';
    case 'map[string]string':
      return 'Record<string, string>';
    case 'string':
    default:
      return 'string';
  }
}

export function findAssetById(assets, assetId) {
  if (!Array.isArray(assets) || assets.length === 0) {
    return {
      id: 'asset_default',
      name: 'Asset',
      fields: [
        { name: 'ID', type: 'string', jsonTag: 'id', isId: true },
        { name: 'Description', type: 'string', jsonTag: 'description' },
        { name: 'Owner', type: 'string', jsonTag: 'owner' },
        { name: 'Value', type: 'int', jsonTag: 'value' },
      ],
    };
  }
  return assets.find((a) => a.id === assetId) || assets[0];
}

export function findIdField(fields = []) {
  return (
    fields.find((f) => f.isId) ||
    fields.find(
      (f) =>
        f.name.toLowerCase() === 'id' ||
        (f.jsonTag || '').toLowerCase() === 'id'
    ) ||
    fields[0] ||
    null
  );
}

export function generateSampleValue(field, index, language = 'go') {
  const lowerName = (field.name || '').toLowerCase();
  const lowerTag = (field.jsonTag || '').toLowerCase();

  switch (field.type) {
    case 'string':
      if (field.isId || lowerName === 'id' || lowerTag === 'id') {
        return `"asset${index}"`;
      }
      if (lowerName.includes('owner') || lowerTag.includes('owner')) {
        return `"User${index}"`;
      }
      if (lowerName.includes('status') || lowerTag.includes('status')) {
        const statuses = ['CREATED', 'IN_TRANSIT', 'DELIVERED'];
        return `"${statuses[(index - 1) % statuses.length]}"`;
      }
      return `"Sample ${field.name} ${index}"`;
    case 'int':
      return String(index * 100);
    case 'float64':
      return String(Number((index * 10.5).toFixed(1)));
    case 'bool':
      return index % 2 === 0 ? 'true' : 'false';
    case '[]string':
      return language === 'typescript'
        ? `['item${index}-1', 'item${index}-2']`
        : `[]string{"item${index}-1", "item${index}-2"}`;
    case 'map[string]string':
      return language === 'typescript'
        ? `{ key${index}: 'value${index}' }`
        : `map[string]string{"key${index}": "value${index}"}`;
    default:
      return `"${field.name}${index}"`;
  }
}

export function generateSampleRawValue(field, index) {
  const lowerName = (field.name || '').toLowerCase();
  switch (field.type) {
    case 'string':
      if (field.isId || lowerName === 'id') return `asset${index}`;
      if (lowerName.includes('owner')) return `User${index}`;
      if (lowerName.includes('status')) return ['CREATED', 'IN_TRANSIT', 'DELIVERED'][(index - 1) % 3];
      return `Sample ${field.name} ${index}`;
    case 'int':
      return index * 100;
    case 'float64':
      return Number((index * 10.5).toFixed(1));
    case 'bool':
      return index % 2 === 0;
    case '[]string':
      return [`item${index}-1`, `item${index}-2`];
    case 'map[string]string':
      return { [`key${index}`]: `value${index}` };
    default:
      return `${field.name}${index}`;
  }
}

export function generateFunctionParams(assetFields, language = 'go') {
  const paramList = [];
  const structInitializers = [];
  const paramNames = [];
  const usedNames = new Set();

  assetFields.forEach((field, i) => {
    const rawParam = field.jsonTag || toCamelCase(field.name, `field${i}`);
    let paramName = sanitizeIdentifier(toCamelCase(rawParam, `field${i}`), `field${i}`, language);
    if (usedNames.has(paramName)) {
      paramName = `${paramName}${i}`;
    }
    usedNames.add(paramName);
    paramNames.push(paramName);

    if (language === 'typescript') {
      paramList.push(`${paramName}: ${goTypeToTs(field.type)}`);
      structInitializers.push(`            ${field.jsonTag || paramName}: ${paramName},`);
    } else {
      paramList.push(`${paramName} ${field.type}`);
      structInitializers.push(`\t\t${field.name}:`.padEnd(22) + `${paramName},`);
    }
  });

  return { paramList, structInitializers, paramNames };
}

/**
 * Parse custom param list like "key string, amount int" into structured entries.
 */
export function parseCustomParams(paramsStr = '') {
  if (!paramsStr || !paramsStr.trim()) return [];
  return paramsStr
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part, idx) => {
      const tokens = part.split(/\s+/);
      const name = sanitizeIdentifier(tokens[0] || `arg${idx}`, `arg${idx}`, 'go');
      const type = tokens[1] || 'string';
      return { name, type, tsType: goTypeToTs(type) };
    });
}

/**
 * Deterministically resolve the generated contract method name for any node.
 */
export function resolveFunctionName(node, assets) {
  const blockId = node.data?.blockId || node.blockId;
  const props = node.data?.props || {};
  const asset = findAssetById(assets, props.assetId);
  const assetName = toPascalCase(asset.name, 'Asset');

  if (props.functionName && props.functionName.trim()) {
    return toPascalCase(props.functionName.trim(), 'CustomFunc');
  }

  switch (blockId) {
    case 'init':
      return 'InitLedger';
    case 'customTx':
      return toPascalCase(props.functionName || 'ExecuteAction', 'ExecuteAction');
    case 'createAsset':
      return `Create${assetName}`;
    case 'readAsset':
      return `Read${assetName}`;
    case 'updateAsset':
      return `Update${assetName}`;
    case 'deleteAsset':
      return `Delete${assetName}`;
    case 'transferAsset':
      return `Transfer${assetName}`;
    case 'query':
      return `QueryAll${assetName}s`;
    case 'getHistory':
      return `Get${assetName}History`;
    case 'richQuery': {
      const fieldPart = toPascalCase(props.queryField || 'Field', 'Field');
      return `Query${assetName}sBy${fieldPart}`;
    }
    case 'putState':
      return 'PutRawState';
    case 'getState':
      return 'GetRawState';
    case 'delState':
      return 'DeleteRawState';
    case 'getStateByRange':
      return 'GetStateByRange';
    case 'createCompositeKey':
      return props.operation === 'queryByPartial' ? 'QueryByCompositeKey' : 'CreateIndexKey';
    case 'putPrivateData':
      return `PutPrivate${assetName}`;
    case 'getPrivateData':
      return props.hashOnly ? `GetPrivate${assetName}Hash` : `GetPrivate${assetName}`;
    case 'getCreator':
      return 'GetCallerIdentity';
    case 'verifySignature':
      return 'VerifyPayloadSignature';
    case 'emitEvent':
      return 'EmitCustomEvent';
    case 'checkACL':
    case 'checkMSP':
      return null; // Guards don't generate standalone methods
    default:
      return toPascalCase(blockId, 'Method');
  }
}

const GUARD_BLOCK_IDS = new Set(['checkACL', 'checkMSP', 'getCreator', 'verifySignature']);
const HOOK_BLOCK_IDS = new Set(['emitEvent']);

/**
 * Walk upstream incoming edges to collect all guard nodes attached to targetNodeId.
 * Supports chained guards like checkMSP -> checkACL -> createAsset.
 */
export function getConnectedGuards(targetNodeId, nodes, edges) {
  const nodeById = new Map(nodes.map((n) => [n.id, n]));
  const visited = new Set();
  const guards = [];

  function walkUpstream(currId) {
    const incoming = edges.filter((e) => e.target === currId);
    for (const edge of incoming) {
      if (visited.has(edge.source)) continue;
      visited.add(edge.source);
      const srcNode = nodeById.get(edge.source);
      if (srcNode && GUARD_BLOCK_IDS.has(srcNode.data?.blockId)) {
        // Walk further upstream first so outer guards run before inner guards
        walkUpstream(srcNode.id);
        guards.push(srcNode);
      }
    }
  }

  walkUpstream(targetNodeId);
  return guards;
}

/**
 * Walk downstream outgoing edges to collect all post-hooks (e.g. emitEvent) attached to sourceNodeId.
 */
export function getConnectedPostHooks(sourceNodeId, nodes, edges) {
  const nodeById = new Map(nodes.map((n) => [n.id, n]));
  const visited = new Set();
  const hooks = [];

  function walkDownstream(currId) {
    const outgoing = edges.filter((e) => e.source === currId);
    for (const edge of outgoing) {
      if (visited.has(edge.target)) continue;
      visited.add(edge.target);
      const tgtNode = nodeById.get(edge.target);
      if (tgtNode && HOOK_BLOCK_IDS.has(tgtNode.data?.blockId)) {
        hooks.push(tgtNode);
        walkDownstream(tgtNode.id);
      }
    }
  }

  walkDownstream(sourceNodeId);
  return hooks;
}

/**
 * Check if a guard/hook node is connected to any transaction node (directly or via chain).
 */
export function isNodeAttachedToTransaction(nodeId, nodes, edges) {
  const nodeById = new Map(nodes.map((n) => [n.id, n]));
  const node = nodeById.get(nodeId);
  if (!node) return false;
  const blockId = node.data?.blockId;

  if (GUARD_BLOCK_IDS.has(blockId)) {
    // Walk downstream looking for a transaction node
    const visited = new Set([nodeId]);
    const queue = [nodeId];
    while (queue.length > 0) {
      const curr = queue.shift();
      for (const edge of edges.filter((e) => e.source === curr)) {
        if (visited.has(edge.target)) continue;
        visited.add(edge.target);
        const target = nodeById.get(edge.target);
        if (!target) continue;
        if (!GUARD_BLOCK_IDS.has(target.data?.blockId) && !HOOK_BLOCK_IDS.has(target.data?.blockId)) {
          return true;
        }
        queue.push(target.id);
      }
    }
    return false;
  }

  if (HOOK_BLOCK_IDS.has(blockId)) {
    // Walk upstream looking for a transaction node
    const visited = new Set([nodeId]);
    const queue = [nodeId];
    while (queue.length > 0) {
      const curr = queue.shift();
      for (const edge of edges.filter((e) => e.target === curr)) {
        if (visited.has(edge.source)) continue;
        visited.add(edge.source);
        const source = nodeById.get(edge.source);
        if (!source) continue;
        if (!HOOK_BLOCK_IDS.has(source.data?.blockId) && !GUARD_BLOCK_IDS.has(source.data?.blockId)) {
          return true;
        }
        queue.push(source.id);
      }
    }
    return false;
  }

  return false;
}

/**
 * Determine which assets are referenced by at least one block on the canvas.
 */
export function getReferencedAssets(nodes, assets) {
  const assetBlockIds = new Set([
    'init',
    'createAsset',
    'readAsset',
    'updateAsset',
    'deleteAsset',
    'transferAsset',
    'query',
    'getHistory',
    'richQuery',
    'putPrivateData',
    'getPrivateData',
  ]);
  const ids = new Set();
  nodes.forEach((n) => {
    const bId = n.data?.blockId;
    if (assetBlockIds.has(bId)) {
      if (bId === 'init' && n.data?.props?.seedSampleData === false) {
        return;
      }
      const asset = findAssetById(assets, n.data?.props?.assetId);
      if (asset) ids.add(asset.id);
    }
  });
  return assets.filter((a) => ids.has(a.id));
}
