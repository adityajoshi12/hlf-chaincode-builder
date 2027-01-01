import { describe, it, expect } from 'vitest';
import { validateProject } from '../Validator';
import { normalizeProject, buildFlowFromTemplate, createDefaultAssets } from '../projectMigration';
import { CHAINCODE_TEMPLATES } from '../../data/templates';

describe('Project Migration & Validation Engine', () => {
  it('migrates legacy v1 projects and auto-wires checkACL to createAsset', () => {
    const legacy = {
      chaincodeName: 'LegacyCC',
      chaincodeVersion: '1.2',
      assetFields: [
        { name: 'ID', type: 'string', jsonTag: 'id' },
        { name: 'Title', type: 'string', jsonTag: 'title' },
      ],
      canvas: [
        { instanceId: 'createAsset_1', blockId: 'createAsset', position: { x: 100, y: 100 } },
        { instanceId: 'checkACL_2', blockId: 'checkACL', position: { x: 100, y: 200 } },
      ],
      blockProps: {
        createAsset_1: { assetType: 'Document' },
        checkACL_2: { attribute: 'dept', value: 'legal', errorMessage: 'Legal only' },
      },
    };

    const migrated = normalizeProject(legacy);
    expect(migrated.schemaVersion).toBe(2);
    expect(migrated.chaincodeName).toBe('LegacyCC');
    expect(migrated.assets[0].name).toBe('Document');
    expect(migrated.assets[0].fields).toHaveLength(2);
    expect(migrated.nodes).toHaveLength(2);
    expect(migrated.edges).toHaveLength(1);
    expect(migrated.edges[0].source).toBe('checkACL_2');
    expect(migrated.edges[0].target).toBe('createAsset_1');
  });

  it('validates all built-in templates with zero errors', () => {
    for (const tpl of CHAINCODE_TEMPLATES) {
      const built = buildFlowFromTemplate(tpl);
      const res = validateProject({ ...built, targetLanguage: 'go' });
      expect(res.errorCount).toBe(0);
      expect(res.isValid).toBe(true);
    }
  });

  it('flags unattached guards, invalid CouchDB selector JSON, and empty chaincode name', () => {
    const res = validateProject({
      chaincodeName: '',
      chaincodeVersion: '1.0',
      targetLanguage: 'go',
      assets: createDefaultAssets(),
      nodes: [
        { id: 'g1', data: { blockId: 'checkACL', props: { attribute: 'role', value: 'admin' } } },
        { id: 'r1', data: { blockId: 'richQuery', props: { assetId: 'asset_default', customSelector: '{bad json' } } },
      ],
      edges: [],
    });

    expect(res.isValid).toBe(false);
    expect(res.errorCount).toBeGreaterThanOrEqual(2);
    expect(res.warningCount).toBeGreaterThanOrEqual(1);
    expect(res.nodeIssues['g1']).toBeDefined();
    expect(res.nodeIssues['r1']).toBeDefined();
  });
});
