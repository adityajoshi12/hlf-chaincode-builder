import { getBlockDef, getDefaultPropsForBlock } from '../data/blockDefinitions';

export const PROJECT_SCHEMA_VERSION = 2;

export function createDefaultAssets() {
  return [
    {
      id: 'asset_default',
      name: 'Asset',
      fields: [
        { name: 'ID', type: 'string', jsonTag: 'id', isId: true },
        { name: 'Description', type: 'string', jsonTag: 'description' },
        { name: 'Owner', type: 'string', jsonTag: 'owner' },
        { name: 'Value', type: 'int', jsonTag: 'value' },
      ],
    },
  ];
}

export function createDefaultProject() {
  return {
    schemaVersion: PROJECT_SCHEMA_VERSION,
    chaincodeName: 'MyChaincode',
    chaincodeVersion: '1.0',
    targetLanguage: 'go',
    assets: createDefaultAssets(),
    nodes: [],
    edges: [],
  };
}

/**
 * Converts a simplified node/edge specification (like a template) into React Flow nodes/edges.
 */
export function buildFlowFromTemplate(template) {
  const defaultAssetId = template.assets?.[0]?.id || 'asset_default';
  const nodes = (template.nodes || []).map((n) => {
    const def = getBlockDef(n.blockId);
    return {
      id: n.id,
      type: 'chaincodeNode',
      position: n.position || { x: 100, y: 100 },
      data: {
        blockId: n.blockId,
        props: {
          ...getDefaultPropsForBlock(n.blockId, defaultAssetId),
          ...(n.props || {}),
        },
        label: def?.name || n.blockId,
      },
    };
  });

  const edges = (template.edges || []).map((e) => ({
    id: e.id || `edge_${e.source}_${e.target}`,
    source: e.source,
    target: e.target,
    type: 'smoothstep',
    animated: true,
  }));

  return {
    schemaVersion: PROJECT_SCHEMA_VERSION,
    chaincodeName: template.chaincodeName || 'MyChaincode',
    chaincodeVersion: template.chaincodeVersion || '1.0',
    assets: JSON.parse(JSON.stringify(template.assets || createDefaultAssets())),
    nodes,
    edges,
  };
}

/**
 * Migrates v1 (legacy canvas + blockProps + assetFields) OR validates v2 project JSON.
 */
export function normalizeProject(raw) {
  if (!raw || typeof raw !== 'object') {
    return createDefaultProject();
  }

  // Already v2 format
  if (Array.isArray(raw.nodes) && Array.isArray(raw.assets)) {
    const assets = raw.assets.length > 0 ? raw.assets : createDefaultAssets();
    const defaultAssetId = assets[0].id;
    const nodes = raw.nodes.map((n, idx) => {
      const blockId = n.data?.blockId || n.blockId || 'init';
      const def = getBlockDef(blockId);
      return {
        id: n.id || `${blockId}_${Date.now()}_${idx}`,
        type: 'chaincodeNode',
        position: n.position || { x: 80 + idx * 40, y: 80 + idx * 40 },
        data: {
          blockId,
          props: {
            ...getDefaultPropsForBlock(blockId, defaultAssetId),
            ...(n.data?.props || n.props || {}),
          },
          label: def?.name || blockId,
        },
      };
    });
    const nodeIds = new Set(nodes.map((n) => n.id));
    const edges = Array.isArray(raw.edges)
      ? raw.edges
          .filter((e) => nodeIds.has(e.source) && nodeIds.has(e.target))
          .map((e) => ({
            id: e.id || `edge_${e.source}_${e.target}`,
            source: e.source,
            target: e.target,
            type: 'smoothstep',
            animated: true,
          }))
      : [];

    return {
      schemaVersion: PROJECT_SCHEMA_VERSION,
      chaincodeName: raw.chaincodeName || 'MyChaincode',
      chaincodeVersion: raw.chaincodeVersion || '1.0',
      targetLanguage: raw.targetLanguage === 'typescript' ? 'typescript' : 'go',
      assets,
      nodes,
      edges,
    };
  }

  // Migrate v1 legacy format ({ canvas, blockProps, assetFields })
  const legacyCanvas = Array.isArray(raw.canvas) ? raw.canvas : [];
  const legacyBlockProps = raw.blockProps && typeof raw.blockProps === 'object' ? raw.blockProps : {};
  const legacyFields = Array.isArray(raw.assetFields) && raw.assetFields.length > 0
    ? raw.assetFields.map((f) => ({
        name: f.name,
        type: f.type || 'string',
        jsonTag: f.jsonTag || f.name.toLowerCase(),
        isId: f.name.toLowerCase() === 'id' || (f.jsonTag || '').toLowerCase() === 'id',
      }))
    : createDefaultAssets()[0].fields;

  // Detect custom assetType from any legacy createAsset block
  let assetName = 'Asset';
  const createBlock = legacyCanvas.find((b) => b.blockId === 'createAsset');
  if (createBlock && legacyBlockProps[createBlock.instanceId]?.assetType) {
    assetName = legacyBlockProps[createBlock.instanceId].assetType;
  }

  const assets = [
    {
      id: 'asset_default',
      name: assetName,
      fields: legacyFields,
    },
  ];

  const nodes = legacyCanvas.map((b, idx) => {
    const def = getBlockDef(b.blockId);
    const oldProps = legacyBlockProps[b.instanceId] || {};
    return {
      id: b.instanceId || `${b.blockId}_${idx}`,
      type: 'chaincodeNode',
      position: b.position || { x: 80 + idx * 220, y: 100 },
      data: {
        blockId: b.blockId,
        props: {
          ...getDefaultPropsForBlock(b.blockId, 'asset_default'),
          ...oldProps,
          assetId: 'asset_default',
        },
        label: def?.name || b.name || b.blockId,
      },
    };
  });

  // In v1, checkACL implicitly applied to createAsset — auto-wire edges during migration!
  const edges = [];
  const aclNodes = nodes.filter((n) => n.data.blockId === 'checkACL');
  const createNodes = nodes.filter((n) => n.data.blockId === 'createAsset');
  if (aclNodes.length > 0 && createNodes.length > 0) {
    createNodes.forEach((cn) => {
      edges.push({
        id: `edge_${aclNodes[0].id}_${cn.id}`,
        source: aclNodes[0].id,
        target: cn.id,
        type: 'smoothstep',
        animated: true,
      });
    });
  }

  return {
    schemaVersion: PROJECT_SCHEMA_VERSION,
    chaincodeName: raw.chaincodeName || 'MyChaincode',
    chaincodeVersion: raw.chaincodeVersion || '1.0',
    targetLanguage: 'go',
    assets,
    nodes,
    edges,
  };
}
