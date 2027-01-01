// Comprehensive Hyperledger Fabric block definitions and categories

export const BLOCK_CATEGORIES = [
  { id: 'core', name: 'Core Functions', description: 'Lifecycle & custom smart contract entrypoints' },
  { id: 'assets', name: 'Asset Operations', description: 'CRUD, transfer, history, and rich queries on ledger assets' },
  { id: 'state', name: 'State Management', description: 'Low-level world state & composite key operations' },
  { id: 'pdc', name: 'Private Data (PDC)', description: 'Off-chain private data collections & hash verification' },
  { id: 'identity', name: 'Identity & Access', description: 'ABAC attributes, Org MSP guards, and caller identity' },
  { id: 'crypto', name: 'Cryptography', description: 'Digital signature and payload integrity verification' },
  { id: 'events', name: 'Events', description: 'Chaincode events emitted upon transaction commit' },
];

export const FIELD_TYPES = [
  { value: 'string', label: 'string', tsType: 'string' },
  { value: 'int', label: 'int', tsType: 'number' },
  { value: 'float64', label: 'float64', tsType: 'number' },
  { value: 'bool', label: 'bool', tsType: 'boolean' },
  { value: '[]string', label: '[]string', tsType: 'string[]' },
  { value: 'map[string]string', label: 'map[string]string', tsType: 'Record<string, string>' },
];

/**
 * Node roles determine how edges connect semantically:
 * - 'guard': Pre-execution middleware (connect guard -> transaction)
 * - 'hook': Post-execution hook (connect transaction -> hook), also works standalone
 * - 'transaction': Standard contract transaction entrypoint
 */
export const BLOCK_DEFINITIONS = [
  // --- Core ---
  {
    id: 'init',
    name: 'Init Ledger',
    category: 'core',
    role: 'transaction',
    color: 'bg-blue-600',
    accent: '#2563eb',
    fabricApi: 'InitLedger()',
    description: 'Initializes the ledger and optionally seeds sample records for your defined asset models.',
    defaultProps: (defaultAssetId) => ({
      functionName: 'InitLedger',
      message: 'Initializing the chaincode',
      seedSampleData: true,
      assetId: defaultAssetId || 'asset_default',
    }),
  },
  {
    id: 'customTx',
    name: 'Custom Transaction',
    category: 'core',
    role: 'transaction',
    color: 'bg-indigo-600',
    accent: '#4f46e5',
    fabricApi: 'Custom Contract Method',
    description: 'Define a custom named smart contract transaction with parameters, read-only flag, and optional guards/events.',
    defaultProps: () => ({
      functionName: 'ExecuteAction',
      description: 'Performs a custom ledger operation',
      params: 'key string, payload string',
      returnType: 'string',
      readOnly: false,
      bodyNote: 'Add custom business logic here',
    }),
  },

  // --- Assets ---
  {
    id: 'createAsset',
    name: 'Create Asset',
    category: 'assets',
    role: 'transaction',
    color: 'bg-emerald-600',
    accent: '#059669',
    fabricApi: 'stub.PutState()',
    description: 'Creates a new asset in world state with optional duplicate-ID protection.',
    defaultProps: (defaultAssetId) => ({
      assetId: defaultAssetId || 'asset_default',
      functionName: '',
      checkExists: true,
    }),
  },
  {
    id: 'readAsset',
    name: 'Read Asset',
    category: 'assets',
    role: 'transaction',
    color: 'bg-emerald-500',
    accent: '#10b981',
    fabricApi: 'stub.GetState()',
    description: 'Fetches and unmarshals a single asset from the ledger by its ID.',
    defaultProps: (defaultAssetId) => ({
      assetId: defaultAssetId || 'asset_default',
      functionName: '',
    }),
  },
  {
    id: 'updateAsset',
    name: 'Update Asset',
    category: 'assets',
    role: 'transaction',
    color: 'bg-emerald-700',
    accent: '#047857',
    fabricApi: 'stub.PutState()',
    description: 'Verifies an asset exists and updates its fields in world state.',
    defaultProps: (defaultAssetId) => ({
      assetId: defaultAssetId || 'asset_default',
      functionName: '',
    }),
  },
  {
    id: 'deleteAsset',
    name: 'Delete Asset',
    category: 'assets',
    role: 'transaction',
    color: 'bg-teal-700',
    accent: '#0f766e',
    fabricApi: 'stub.DelState()',
    description: 'Verifies existence and deletes an asset from world state.',
    defaultProps: (defaultAssetId) => ({
      assetId: defaultAssetId || 'asset_default',
      functionName: '',
    }),
  },
  {
    id: 'transferAsset',
    name: 'Transfer Asset',
    category: 'assets',
    role: 'transaction',
    color: 'bg-cyan-600',
    accent: '#0891b2',
    fabricApi: 'Read -> Update Owner -> PutState',
    description: 'Transfers ownership of an existing asset to a new owner and returns the previous owner.',
    defaultProps: (defaultAssetId) => ({
      assetId: defaultAssetId || 'asset_default',
      ownerField: 'Owner',
      functionName: '',
    }),
  },
  {
    id: 'query',
    name: 'Query All Assets',
    category: 'assets',
    role: 'transaction',
    color: 'bg-green-500',
    accent: '#22c55e',
    fabricApi: 'stub.GetStateByRange("", "")',
    description: 'Iterates over world state and returns all stored instances of the selected asset.',
    defaultProps: (defaultAssetId) => ({
      assetId: defaultAssetId || 'asset_default',
      functionName: '',
    }),
  },
  {
    id: 'getHistory',
    name: 'Asset History',
    category: 'assets',
    role: 'transaction',
    color: 'bg-sky-600',
    accent: '#0284c7',
    fabricApi: 'stub.GetHistoryForKey()',
    description: 'Returns the complete immutable audit trail (TxID, timestamp, value, isDelete) for an asset key.',
    defaultProps: (defaultAssetId) => ({
      assetId: defaultAssetId || 'asset_default',
      functionName: '',
    }),
  },
  {
    id: 'richQuery',
    name: 'CouchDB Rich Query',
    category: 'assets',
    role: 'transaction',
    color: 'bg-teal-600',
    accent: '#0d9488',
    fabricApi: 'stub.GetQueryResult()',
    description: 'Executes a CouchDB Mango JSON query (with optional pagination and CouchDB index generation).',
    defaultProps: (defaultAssetId) => ({
      assetId: defaultAssetId || 'asset_default',
      functionName: '',
      queryField: 'owner',
      operator: '$eq',
      usePagination: false,
      customSelector: '',
      createIndex: true,
    }),
  },

  // --- State Management ---
  {
    id: 'putState',
    name: 'Put State',
    category: 'state',
    role: 'transaction',
    color: 'bg-purple-600',
    accent: '#9333ea',
    fabricApi: 'stub.PutState(key, val)',
    description: 'Writes a raw key-value entry directly to world state.',
    defaultProps: () => ({
      functionName: 'PutRawState',
      keyParam: 'key',
      valueParam: 'value',
    }),
  },
  {
    id: 'getState',
    name: 'Get State',
    category: 'state',
    role: 'transaction',
    color: 'bg-purple-500',
    accent: '#a855f7',
    fabricApi: 'stub.GetState(key)',
    description: 'Reads a raw string/byte value from world state by key.',
    defaultProps: () => ({
      functionName: 'GetRawState',
      keyParam: 'key',
    }),
  },
  {
    id: 'delState',
    name: 'Delete State',
    category: 'state',
    role: 'transaction',
    color: 'bg-purple-700',
    accent: '#7e22ce',
    fabricApi: 'stub.DelState(key)',
    description: 'Deletes a raw key from world state.',
    defaultProps: () => ({
      functionName: 'DeleteRawState',
      keyParam: 'key',
    }),
  },
  {
    id: 'getStateByRange',
    name: 'Get State Range',
    category: 'state',
    role: 'transaction',
    color: 'bg-violet-500',
    accent: '#8b5cf6',
    fabricApi: 'stub.GetStateByRange()',
    description: 'Queries a lexicographical range of keys [startKey, endKey) from world state.',
    defaultProps: () => ({
      functionName: 'GetStateByRange',
      startKeyParam: 'startKey',
      endKeyParam: 'endKey',
    }),
  },
  {
    id: 'createCompositeKey',
    name: 'Composite Key',
    category: 'state',
    role: 'transaction',
    color: 'bg-purple-800',
    accent: '#6b21a8',
    fabricApi: 'stub.CreateCompositeKey()',
    description: 'Creates or queries composite keys (objectType + attributes) for relational lookups.',
    defaultProps: () => ({
      functionName: 'CreateIndexKey',
      objectType: 'owner~asset',
      attributes: 'owner,id',
      operation: 'put', // 'put' | 'queryByPartial'
    }),
  },

  // --- Private Data Collections ---
  {
    id: 'putPrivateData',
    name: 'Put Private Data',
    category: 'pdc',
    role: 'transaction',
    color: 'bg-fuchsia-700',
    accent: '#a21caf',
    fabricApi: 'stub.PutPrivateData()',
    description: 'Reads sensitive input from transient map and writes it into a Private Data Collection. Also generates collections_config.json.',
    defaultProps: (defaultAssetId) => ({
      assetId: defaultAssetId || 'asset_default',
      collectionName: 'collectionOrg1Private',
      transientKey: 'asset_properties',
      functionName: '',
      policy: "OR('Org1MSP.member')",
      requiredPeerCount: 0,
      maxPeerCount: 1,
      blockToLive: 1000,
      memberOnlyRead: true,
      memberOnlyWrite: true,
    }),
  },
  {
    id: 'getPrivateData',
    name: 'Get Private Data',
    category: 'pdc',
    role: 'transaction',
    color: 'bg-fuchsia-600',
    accent: '#c026d3',
    fabricApi: 'stub.GetPrivateData()',
    description: 'Reads a private asset or its on-chain SHA256 hash from a Private Data Collection.',
    defaultProps: (defaultAssetId) => ({
      assetId: defaultAssetId || 'asset_default',
      collectionName: 'collectionOrg1Private',
      functionName: '',
      hashOnly: false,
    }),
  },

  // --- Identity & Access ---
  {
    id: 'checkACL',
    name: 'Check ACL (ABAC)',
    category: 'identity',
    role: 'guard',
    color: 'bg-orange-500',
    accent: '#f97316',
    fabricApi: 'cid.AssertAttributeValue()',
    description: 'Connect to any transaction block to enforce X.509 certificate attribute-based access control (ABAC).',
    defaultProps: () => ({
      attribute: 'role',
      value: 'admin',
      errorMessage: 'Access denied: submitting client lacks required attribute',
    }),
  },
  {
    id: 'checkMSP',
    name: 'Check Org MSP',
    category: 'identity',
    role: 'guard',
    color: 'bg-amber-600',
    accent: '#d97706',
    fabricApi: 'cid.GetMSPID()',
    description: 'Connect to any transaction block to restrict execution to specific Fabric Organization MSP IDs.',
    defaultProps: () => ({
      allowedMSPs: 'Org1MSP',
      errorMessage: 'Access denied: caller organization MSP is not authorized',
    }),
  },
  {
    id: 'getCreator',
    name: 'Get Creator',
    category: 'identity',
    role: 'guard',
    color: 'bg-orange-600',
    accent: '#ea580c',
    fabricApi: 'cid.GetID() / GetMSPID()',
    description: 'Returns caller identity info as a standalone query, or connects to a transaction to capture caller ID & MSP.',
    defaultProps: () => ({
      functionName: 'GetCallerIdentity',
      enforceOwnerField: '',
    }),
  },

  // --- Cryptography ---
  {
    id: 'verifySignature',
    name: 'Verify Signature',
    category: 'crypto',
    role: 'guard',
    color: 'bg-yellow-600',
    accent: '#ca8a04',
    fabricApi: 'ecdsa.VerifyASN1 / sha256',
    description: 'Verifies an ECDSA signature or SHA-256 digest. Connect to a transaction as a pre-check or use standalone.',
    defaultProps: () => ({
      functionName: 'VerifyPayloadSignature',
      algorithm: 'ecdsa', // 'ecdsa' | 'sha256'
    }),
  },

  // --- Events ---
  {
    id: 'emitEvent',
    name: 'Emit Event',
    category: 'events',
    role: 'hook',
    color: 'bg-pink-600',
    accent: '#db2777',
    fabricApi: 'stub.SetEvent()',
    description: 'Connect AFTER a transaction block to emit a Fabric chaincode event on commit, or use standalone.',
    defaultProps: () => ({
      eventName: 'AssetUpdated',
      payload: '{"status":"ok"}',
      includeAssetPayload: true,
      functionName: 'EmitCustomEvent',
    }),
  },
];

export const BLOCK_MAP = Object.fromEntries(
  BLOCK_DEFINITIONS.map((b) => [b.id, b])
);

export function getBlockDef(blockId) {
  return BLOCK_MAP[blockId] || null;
}

export function getDefaultPropsForBlock(blockId, defaultAssetId = 'asset_default') {
  const def = BLOCK_MAP[blockId];
  return def ? def.defaultProps(defaultAssetId) : {};
}
