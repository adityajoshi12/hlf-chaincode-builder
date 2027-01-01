import { describe, it, expect } from 'vitest';
import {
  generateGoChaincode,
  generateTypeScriptChaincode,
  generateProjectFiles,
} from '../ChaincodeGenerator';
import { BLOCK_DEFINITIONS, getDefaultPropsForBlock } from '../../data/blockDefinitions';
import { CHAINCODE_TEMPLATES } from '../../data/templates';
import { buildFlowFromTemplate, createDefaultAssets } from '../projectMigration';

describe('Go & TypeScript Chaincode Generators', () => {
  it('generates clean Go v2 & TypeScript code for every template without TODOs', () => {
    for (const tpl of CHAINCODE_TEMPLATES) {
      const built = buildFlowFromTemplate(tpl);

      const goRes = generateGoChaincode(built);
      expect(goRes.code).toContain('github.com/hyperledger/fabric-contract-api-go/v2/contractapi');
      expect(goRes.code).not.toContain('TODO: Implement');
      expect(goRes.methods.length).toBeGreaterThan(0);

      const tsRes = generateTypeScriptChaincode(built);
      expect(tsRes.code).toContain("from 'fabric-contract-api'");
      expect(tsRes.code).toContain('extends Contract');
      expect(tsRes.code).not.toContain('TODO: Implement');
      expect(tsRes.methods.length).toBeGreaterThan(0);
    }
  });

  it('implements all 21 blocks without falling back to TODO stubs', () => {
    const assets = createDefaultAssets();
    const nodes = BLOCK_DEFINITIONS.map((def, idx) => ({
      id: `n_${idx}`,
      type: 'chaincodeNode',
      position: { x: idx * 50, y: 0 },
      data: {
        blockId: def.id,
        props: getDefaultPropsForBlock(def.id, assets[0].id),
      },
    }));

    // Connect checkACL and checkMSP to createAsset so guards are tested too
    const aclNode = nodes.find((n) => n.data.blockId === 'checkACL');
    const mspNode = nodes.find((n) => n.data.blockId === 'checkMSP');
    const createNode = nodes.find((n) => n.data.blockId === 'createAsset');
    const emitNode = nodes.find((n) => n.data.blockId === 'emitEvent');

    const edges = [
      { id: 'e1', source: aclNode.id, target: createNode.id },
      { id: 'e2', source: mspNode.id, target: createNode.id },
      { id: 'e3', source: createNode.id, target: emitNode.id },
    ];

    const goRes = generateGoChaincode({
      chaincodeName: 'FullFeatureCC',
      chaincodeVersion: '2.0',
      assets,
      nodes,
      edges,
    });

    expect(goRes.code).not.toContain('TODO');
    expect(goRes.code).toContain('AssertAttributeValue("role", "admin")');
    expect(goRes.code).toContain('GetMSPID()');
    expect(goRes.code).toContain('SetEvent("AssetUpdated"');
    expect(goRes.code).toContain('GetHistoryForKey');
    expect(goRes.code).toContain('GetQueryResult');
    expect(goRes.code).toContain('PutPrivateData');
    expect(goRes.code).toContain('GetPrivateData');
    expect(goRes.code).toContain('CreateCompositeKey');
    expect(goRes.code).toContain('verifyECDSASignature');

    const tsRes = generateTypeScriptChaincode({
      chaincodeName: 'FullFeatureCC',
      chaincodeVersion: '2.0',
      assets,
      nodes,
      edges,
    });

    expect(tsRes.code).not.toContain('TODO');
    expect(tsRes.code).toContain("assertAttributeValue('role', 'admin')");
    expect(tsRes.code).toContain('ctx.clientIdentity.getMSPID()');
    expect(tsRes.code).toContain("setEvent('AssetUpdated'");
    expect(tsRes.code).toContain('getHistoryForKey');
    expect(tsRes.code).toContain('putPrivateData');
    expect(tsRes.code).toContain('createCompositeKey');
  });

  it('fixes v1 Go compile bugs: InitLedger return nil, standalone DeleteAsset exists helper, standalone Query struct, minimal imports', () => {
    const assets = createDefaultAssets();

    // 1. InitLedger with seedSampleData=false should NOT import unused encoding/json
    const initOnly = generateGoChaincode({
      chaincodeName: 'InitOnly',
      chaincodeVersion: '1.0',
      assets,
      nodes: [
        {
          id: 'n1',
          data: { blockId: 'init', props: { seedSampleData: false, message: 'Hello' } },
        },
      ],
      edges: [],
    });
    expect(initOnly.code).not.toContain('"encoding/json"');
    expect(initOnly.code).toContain('\treturn nil\n}');

    // 2. InitLedger with seedSampleData=true MUST end with return nil
    const initSeed = generateGoChaincode({
      chaincodeName: 'InitSeed',
      chaincodeVersion: '1.0',
      assets,
      nodes: [
        {
          id: 'n1',
          data: { blockId: 'init', props: { seedSampleData: true, assetId: 'asset_default' } },
        },
      ],
      edges: [],
    });
    expect(initSeed.code).toContain('"encoding/json"');
    expect(initSeed.code).toMatch(/InitLedger[\s\S]*\treturn nil\n\}/);

    // 3. DeleteAsset alone MUST generate AssetExists helper
    const delOnly = generateGoChaincode({
      chaincodeName: 'DelOnly',
      chaincodeVersion: '1.0',
      assets,
      nodes: [
        {
          id: 'n_del',
          data: { blockId: 'deleteAsset', props: { assetId: 'asset_default' } },
        },
      ],
      edges: [],
    });
    expect(delOnly.code).toContain('func (s *SmartContract) AssetExists(');
    expect(delOnly.code).toContain('type Asset struct');

    // 4. Query alone MUST generate Asset struct
    const queryOnly = generateGoChaincode({
      chaincodeName: 'QueryOnly',
      chaincodeVersion: '1.0',
      assets,
      nodes: [
        {
          id: 'n_q',
          data: { blockId: 'query', props: { assetId: 'asset_default' } },
        },
      ],
      edges: [],
    });
    expect(queryOnly.code).toContain('type Asset struct');
  });

  it('sanitizes Go keyword field tags and deduplicates repeated function names', () => {
    const assets = [
      {
        id: 'asset_kw',
        name: 'Item',
        fields: [
          { name: 'ID', type: 'string', jsonTag: 'id', isId: true },
          { name: 'Type', type: 'string', jsonTag: 'type' },
          { name: 'MapData', type: 'string', jsonTag: 'map' },
        ],
      },
    ];

    const res = generateGoChaincode({
      chaincodeName: 'KwTest',
      chaincodeVersion: '1.0',
      assets,
      nodes: [
        { id: 'c1', data: { blockId: 'createAsset', props: { assetId: 'asset_kw' } } },
        { id: 'c2', data: { blockId: 'createAsset', props: { assetId: 'asset_kw' } } },
      ],
      edges: [],
    });

    expect(res.code).toContain('typeVal string');
    expect(res.code).toContain('mapVal string');
    expect(res.code).toContain('func (s *SmartContract) CreateItem(');
    expect(res.code).toContain('func (s *SmartContract) CreateItem2(');
  });

  it('generates full project package files including PDC collections_config.json and CouchDB indexes', () => {
    const healthcare = buildFlowFromTemplate(
      CHAINCODE_TEMPLATES.find((t) => t.id === 'healthcare-pdc')
    );
    const goPkg = generateProjectFiles({ ...healthcare, targetLanguage: 'go' });
    const goPaths = goPkg.files.map((f) => f.path);

    expect(goPaths).toContain('chaincode.go');
    expect(goPaths).toContain('go.mod');
    expect(goPaths).toContain('chaincode_test.go');
    expect(goPaths).toContain('Dockerfile');
    expect(goPaths).toContain('collections_config.json');
    expect(goPaths).toContain('README.md');

    const land = buildFlowFromTemplate(
      CHAINCODE_TEMPLATES.find((t) => t.id === 'land-registry')
    );
    const tsPkg = generateProjectFiles({ ...land, targetLanguage: 'typescript' });
    const tsPaths = tsPkg.files.map((f) => f.path);

    expect(tsPaths).toContain('src/chaincode.ts');
    expect(tsPaths).toContain('src/index.ts');
    expect(tsPaths).toContain('package.json');
    expect(tsPaths).toContain('tsconfig.json');
    expect(tsPaths).toContain('Dockerfile');
    expect(tsPaths).toContain('META-INF/statedb/couchdb/indexes/index_owner.json');
    expect(tsPaths).toContain('README.md');
  });
});
