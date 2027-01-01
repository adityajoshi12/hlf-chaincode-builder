// Rich Hyperledger Fabric domain templates with multi-asset schemas and wired graph flows

export const CHAINCODE_TEMPLATES = [
  {
    id: 'basic-crud',
    name: 'Basic Asset CRUD',
    badge: 'Starter',
    description: 'InitLedger + Create, Read, Update, Delete, and Query All for a standard Asset.',
    chaincodeName: 'AssetTransfer',
    chaincodeVersion: '1.0',
    assets: [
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
    ],
    nodes: [
      { id: 'n_init', blockId: 'init', position: { x: 60, y: 60 }, props: { functionName: 'InitLedger', message: 'Initializing AssetTransfer ledger', seedSampleData: true, assetId: 'asset_default' } },
      { id: 'n_create', blockId: 'createAsset', position: { x: 60, y: 200 }, props: { assetId: 'asset_default', functionName: '', checkExists: true } },
      { id: 'n_read', blockId: 'readAsset', position: { x: 340, y: 60 }, props: { assetId: 'asset_default', functionName: '' } },
      { id: 'n_update', blockId: 'updateAsset', position: { x: 340, y: 200 }, props: { assetId: 'asset_default', functionName: '' } },
      { id: 'n_delete', blockId: 'deleteAsset', position: { x: 620, y: 60 }, props: { assetId: 'asset_default', functionName: '' } },
      { id: 'n_query', blockId: 'query', position: { x: 620, y: 200 }, props: { assetId: 'asset_default', functionName: '' } },
    ],
    edges: [],
  },

  {
    id: 'crud-abac-events',
    name: 'CRUD + ABAC & Events',
    badge: 'Access Control',
    description: 'Asset CRUD protected by X.509 ABAC attribute guard and emitting chaincode events on writes.',
    chaincodeName: 'SecuredAssetCC',
    chaincodeVersion: '1.0',
    assets: [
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
    ],
    nodes: [
      { id: 'n_init', blockId: 'init', position: { x: 60, y: 40 }, props: { functionName: 'InitLedger', message: 'Initializing secured ledger', seedSampleData: true, assetId: 'asset_default' } },
      { id: 'n_acl', blockId: 'checkACL', position: { x: 60, y: 180 }, props: { attribute: 'role', value: 'admin', errorMessage: 'Only admin role can create or delete assets' } },
      { id: 'n_create', blockId: 'createAsset', position: { x: 360, y: 140 }, props: { assetId: 'asset_default', functionName: '', checkExists: true } },
      { id: 'n_delete', blockId: 'deleteAsset', position: { x: 360, y: 280 }, props: { assetId: 'asset_default', functionName: '' } },
      { id: 'n_evt', blockId: 'emitEvent', position: { x: 660, y: 140 }, props: { eventName: 'AssetCreated', payload: '{"action":"create"}', includeAssetPayload: true, functionName: 'EmitAssetCreated' } },
      { id: 'n_read', blockId: 'readAsset', position: { x: 360, y: 40 }, props: { assetId: 'asset_default', functionName: '' } },
      { id: 'n_update', blockId: 'updateAsset', position: { x: 660, y: 280 }, props: { assetId: 'asset_default', functionName: '' } },
    ],
    edges: [
      { id: 'e_acl_create', source: 'n_acl', target: 'n_create' },
      { id: 'e_acl_delete', source: 'n_acl', target: 'n_delete' },
      { id: 'e_create_evt', source: 'n_create', target: 'n_evt' },
    ],
  },

  {
    id: 'supply-chain',
    name: 'Supply Chain Tracking',
    badge: 'Multi-Asset',
    description: 'Multi-asset Product & Shipment tracking with MSP org guards, ownership transfer, audit history, and events.',
    chaincodeName: 'SupplyChainCC',
    chaincodeVersion: '2.0',
    assets: [
      {
        id: 'asset_product',
        name: 'Product',
        fields: [
          { name: 'ID', type: 'string', jsonTag: 'id', isId: true },
          { name: 'SKU', type: 'string', jsonTag: 'sku' },
          { name: 'Owner', type: 'string', jsonTag: 'owner' },
          { name: 'Status', type: 'string', jsonTag: 'status' },
          { name: 'Temperature', type: 'float64', jsonTag: 'temperature' },
        ],
      },
      {
        id: 'asset_shipment',
        name: 'Shipment',
        fields: [
          { name: 'ID', type: 'string', jsonTag: 'id', isId: true },
          { name: 'ProductID', type: 'string', jsonTag: 'productId' },
          { name: 'Carrier', type: 'string', jsonTag: 'carrier' },
          { name: 'Delivered', type: 'bool', jsonTag: 'delivered' },
        ],
      },
    ],
    nodes: [
      { id: 'n_init', blockId: 'init', position: { x: 40, y: 40 }, props: { functionName: 'InitLedger', message: 'Seeding initial supply chain products', seedSampleData: true, assetId: 'asset_product' } },
      { id: 'n_msp', blockId: 'checkMSP', position: { x: 40, y: 180 }, props: { allowedMSPs: 'ManufacturerMSP,Org1MSP', errorMessage: 'Only authorized manufacturers may register products' } },
      { id: 'n_create_p', blockId: 'createAsset', position: { x: 340, y: 140 }, props: { assetId: 'asset_product', functionName: '', checkExists: true } },
      { id: 'n_transfer_p', blockId: 'transferAsset', position: { x: 340, y: 280 }, props: { assetId: 'asset_product', ownerField: 'Owner', functionName: '' } },
      { id: 'n_evt_p', blockId: 'emitEvent', position: { x: 640, y: 200 }, props: { eventName: 'ProductLifecycleEvent', payload: '{"event":"updated"}', includeAssetPayload: true, functionName: 'EmitProductEvent' } },
      { id: 'n_hist_p', blockId: 'getHistory', position: { x: 340, y: 40 }, props: { assetId: 'asset_product', functionName: '' } },
      { id: 'n_create_s', blockId: 'createAsset', position: { x: 640, y: 40 }, props: { assetId: 'asset_shipment', functionName: '', checkExists: true } },
      { id: 'n_read_s', blockId: 'readAsset', position: { x: 640, y: 340 }, props: { assetId: 'asset_shipment', functionName: '' } },
    ],
    edges: [
      { id: 'e_msp_create', source: 'n_msp', target: 'n_create_p' },
      { id: 'e_create_evt', source: 'n_create_p', target: 'n_evt_p' },
      { id: 'e_transfer_evt', source: 'n_transfer_p', target: 'n_evt_p' },
    ],
  },

  {
    id: 'healthcare-pdc',
    name: 'Healthcare EHR (Private Data)',
    badge: 'PDC + ABAC',
    description: 'HIPAA-friendly PatientRecord stored in Private Data Collections with doctor ABAC enforcement & audit history.',
    chaincodeName: 'HealthcareEHR',
    chaincodeVersion: '1.0',
    assets: [
      {
        id: 'asset_record',
        name: 'PatientRecord',
        fields: [
          { name: 'ID', type: 'string', jsonTag: 'id', isId: true },
          { name: 'PatientName', type: 'string', jsonTag: 'patientName' },
          { name: 'Diagnosis', type: 'string', jsonTag: 'diagnosis' },
          { name: 'DoctorID', type: 'string', jsonTag: 'doctorId' },
          { name: 'ConsentGranted', type: 'bool', jsonTag: 'consentGranted' },
        ],
      },
    ],
    nodes: [
      { id: 'n_acl', blockId: 'checkACL', position: { x: 40, y: 140 }, props: { attribute: 'role', value: 'doctor', errorMessage: 'Access denied: only certified doctors can access EHR records' } },
      { id: 'n_put_pdc', blockId: 'putPrivateData', position: { x: 340, y: 80 }, props: { assetId: 'asset_record', collectionName: 'collectionHospitalPrivate', transientKey: 'patient_record', functionName: 'StorePatientRecord', policy: "OR('HospitalMSP.member','Org1MSP.member')", requiredPeerCount: 0, maxPeerCount: 1, blockToLive: 0, memberOnlyRead: true, memberOnlyWrite: true } },
      { id: 'n_get_pdc', blockId: 'getPrivateData', position: { x: 340, y: 220 }, props: { assetId: 'asset_record', collectionName: 'collectionHospitalPrivate', functionName: 'ReadPatientRecord', hashOnly: false } },
      { id: 'n_hash_pdc', blockId: 'getPrivateData', position: { x: 340, y: 360 }, props: { assetId: 'asset_record', collectionName: 'collectionHospitalPrivate', functionName: 'VerifyPatientRecordHash', hashOnly: true } },
      { id: 'n_evt', blockId: 'emitEvent', position: { x: 640, y: 80 }, props: { eventName: 'PatientRecordStored', payload: '{"collection":"collectionHospitalPrivate"}', includeAssetPayload: false, functionName: 'EmitRecordEvent' } },
    ],
    edges: [
      { id: 'e_acl_put', source: 'n_acl', target: 'n_put_pdc' },
      { id: 'e_acl_get', source: 'n_acl', target: 'n_get_pdc' },
      { id: 'e_put_evt', source: 'n_put_pdc', target: 'n_evt' },
    ],
  },

  {
    id: 'land-registry',
    name: 'Land & Property Registry',
    badge: 'CouchDB + History',
    description: 'Property title registration with Registry MSP checks, title transfers, CouchDB rich queries, and full provenance.',
    chaincodeName: 'LandRegistryCC',
    chaincodeVersion: '1.0',
    assets: [
      {
        id: 'asset_property',
        name: 'Property',
        fields: [
          { name: 'ID', type: 'string', jsonTag: 'id', isId: true },
          { name: 'Address', type: 'string', jsonTag: 'address' },
          { name: 'Owner', type: 'string', jsonTag: 'owner' },
          { name: 'AreaSqFt', type: 'float64', jsonTag: 'areaSqFt' },
          { name: 'Encumbered', type: 'bool', jsonTag: 'encumbered' },
        ],
      },
    ],
    nodes: [
      { id: 'n_msp', blockId: 'checkMSP', position: { x: 40, y: 120 }, props: { allowedMSPs: 'RegistryMSP,Org1MSP', errorMessage: 'Only Land Registry authority may register titles' } },
      { id: 'n_create', blockId: 'createAsset', position: { x: 340, y: 80 }, props: { assetId: 'asset_property', functionName: 'RegisterProperty', checkExists: true } },
      { id: 'n_transfer', blockId: 'transferAsset', position: { x: 340, y: 220 }, props: { assetId: 'asset_property', ownerField: 'Owner', functionName: 'TransferTitle' } },
      { id: 'n_evt', blockId: 'emitEvent', position: { x: 640, y: 220 }, props: { eventName: 'TitleTransferred', payload: '{}', includeAssetPayload: true, functionName: 'EmitTitleTransfer' } },
      { id: 'n_rich', blockId: 'richQuery', position: { x: 640, y: 80 }, props: { assetId: 'asset_property', functionName: 'QueryPropertiesByOwner', queryField: 'owner', operator: '$eq', usePagination: false, customSelector: '', createIndex: true } },
      { id: 'n_hist', blockId: 'getHistory', position: { x: 340, y: 360 }, props: { assetId: 'asset_property', functionName: 'GetTitleHistory' } },
    ],
    edges: [
      { id: 'e_msp_reg', source: 'n_msp', target: 'n_create' },
      { id: 'e_tr_evt', source: 'n_transfer', target: 'n_evt' },
    ],
  },

  {
    id: 'carbon-credit',
    name: 'Carbon Credit Ledger',
    badge: 'Composite Keys',
    description: 'Issue, audit, query, and retire carbon credits using ABAC auditor guards, composite keys, and range queries.',
    chaincodeName: 'CarbonCreditCC',
    chaincodeVersion: '1.0',
    assets: [
      {
        id: 'asset_credit',
        name: 'CarbonCredit',
        fields: [
          { name: 'ID', type: 'string', jsonTag: 'id', isId: true },
          { name: 'ProjectName', type: 'string', jsonTag: 'projectName' },
          { name: 'Owner', type: 'string', jsonTag: 'owner' },
          { name: 'TonnesCO2', type: 'float64', jsonTag: 'tonnesCO2' },
          { name: 'Retired', type: 'bool', jsonTag: 'retired' },
        ],
      },
    ],
    nodes: [
      { id: 'n_acl', blockId: 'checkACL', position: { x: 40, y: 100 }, props: { attribute: 'role', value: 'auditor', errorMessage: 'Only certified auditors can issue carbon credits' } },
      { id: 'n_create', blockId: 'createAsset', position: { x: 340, y: 100 }, props: { assetId: 'asset_credit', functionName: 'IssueCarbonCredit', checkExists: true } },
      { id: 'n_evt', blockId: 'emitEvent', position: { x: 640, y: 100 }, props: { eventName: 'CarbonCreditIssued', payload: '{}', includeAssetPayload: true, functionName: 'EmitIssueEvent' } },
      { id: 'n_comp', blockId: 'createCompositeKey', position: { x: 340, y: 240 }, props: { functionName: 'IndexCreditByOwner', objectType: 'owner~credit', attributes: 'owner,id', operation: 'put' } },
      { id: 'n_range', blockId: 'getStateByRange', position: { x: 640, y: 240 }, props: { functionName: 'QueryCreditsByRange', startKeyParam: 'startId', endKeyParam: 'endId' } },
      { id: 'n_creator', blockId: 'getCreator', position: { x: 40, y: 240 }, props: { functionName: 'GetAuditorIdentity', enforceOwnerField: '' } },
    ],
    edges: [
      { id: 'e_acl_issue', source: 'n_acl', target: 'n_create' },
      { id: 'e_issue_evt', source: 'n_create', target: 'n_evt' },
    ],
  },
];
