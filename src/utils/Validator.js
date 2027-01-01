import {
  GO_KEYWORDS,
  findAssetById,
  findIdField,
  isNodeAttachedToTransaction,
  resolveFunctionName,
} from './CodeGenUtils';

const VALID_IDENT_RE = /^[A-Za-z][A-Za-z0-9_]*$/;
const VALID_GO_EXPORTED_RE = /^[A-Z][A-Za-z0-9_]*$/;

/**
 * Validates the chaincode design and returns structured diagnostics plus per-node issue maps.
 */
export function validateProject({
  chaincodeName = '',
  chaincodeVersion = '',
  targetLanguage = 'go',
  assets = [],
  nodes = [],
  edges = [],
}) {
  const issues = [];
  const addIssue = (issue) => {
    issues.push({ id: `issue_${issues.length + 1}`, ...issue });
  };

  // 1. Chaincode metadata checks
  if (!chaincodeName || !chaincodeName.trim()) {
    addIssue({
      severity: 'error',
      message: 'Chaincode name cannot be empty.',
      hint: 'Enter a valid name in the top header.',
    });
  } else if (!/^[A-Za-z][A-Za-z0-9_-]*$/.test(chaincodeName.trim())) {
    addIssue({
      severity: 'warning',
      message: `Chaincode name "${chaincodeName}" contains unusual characters.`,
      hint: 'Use letters, numbers, hyphens, or underscores starting with a letter.',
    });
  }

  if (!chaincodeVersion || !chaincodeVersion.trim()) {
    addIssue({
      severity: 'warning',
      message: 'Chaincode version is empty (defaulting to 1.0).',
    });
  }

  // 2. Canvas emptiness
  if (nodes.length === 0) {
    addIssue({
      severity: 'info',
      message: 'Canvas is empty. Drag blocks from the left palette or choose a template to begin.',
    });
  }

  // 3. Asset model checks
  const seenAssetNames = new Set();
  assets.forEach((asset) => {
    if (!asset.name || !VALID_IDENT_RE.test(asset.name)) {
      addIssue({
        severity: 'error',
        assetId: asset.id,
        message: `Asset name "${asset.name || '(empty)'}" is not a valid identifier.`,
        hint: 'Use PascalCase letters and numbers (e.g. Product, PatientRecord).',
      });
    } else if (seenAssetNames.has(asset.name.toLowerCase())) {
      addIssue({
        severity: 'error',
        assetId: asset.id,
        message: `Duplicate asset model name "${asset.name}".`,
      });
    } else {
      seenAssetNames.add(asset.name.toLowerCase());
    }

    if (!asset.fields || asset.fields.length === 0) {
      addIssue({
        severity: 'error',
        assetId: asset.id,
        message: `Asset "${asset.name}" has no fields defined.`,
        hint: 'Add at least an ID field in the Asset Models tab.',
      });
    } else {
      const seenFieldNames = new Set();
      asset.fields.forEach((f) => {
        if (!f.name || !VALID_IDENT_RE.test(f.name)) {
          addIssue({
            severity: 'error',
            assetId: asset.id,
            message: `Field "${f.name}" on ${asset.name} is not a valid identifier.`,
          });
        } else if (targetLanguage === 'go' && !VALID_GO_EXPORTED_RE.test(f.name)) {
          addIssue({
            severity: 'warning',
            assetId: asset.id,
            message: `Field "${f.name}" on ${asset.name} should start with an uppercase letter in Go so it exports for JSON serialization.`,
          });
        }
        if (seenFieldNames.has(f.name)) {
          addIssue({
            severity: 'error',
            assetId: asset.id,
            message: `Duplicate field "${f.name}" on ${asset.name}.`,
          });
        }
        seenFieldNames.add(f.name);

        if (GO_KEYWORDS.has((f.jsonTag || '').toLowerCase())) {
          addIssue({
            severity: 'info',
            assetId: asset.id,
            message: `JSON tag "${f.jsonTag}" on ${asset.name}.${f.name} is a Go keyword; parameter name will be auto-suffixed.`,
          });
        }
      });

      const idField = findIdField(asset.fields);
      if (!idField) {
        addIssue({
          severity: 'warning',
          assetId: asset.id,
          message: `Asset "${asset.name}" has no explicit ID field marked.`,
        });
      }
    }
  });

  // 4. Node & graph checks
  const fnNameOwners = new Map();

  nodes.forEach((node) => {
    const bId = node.data?.blockId;
    const props = node.data?.props || {};
    const attached = isNodeAttachedToTransaction(node.id, nodes, edges);

    // Pure guards must be connected to at least one transaction
    if (bId === 'checkACL' || bId === 'checkMSP') {
      if (!attached) {
        addIssue({
          severity: 'warning',
          nodeId: node.id,
          message: `${bId === 'checkACL' ? 'Check ACL' : 'Check Org MSP'} is not connected to any transaction block.`,
          hint: 'Drag a connection from its right handle to a transaction block to enforce this guard.',
        });
      }
      if (bId === 'checkACL' && (!props.attribute?.trim() || !props.value?.trim())) {
        addIssue({
          severity: 'error',
          nodeId: node.id,
          message: 'Check ACL requires both an attribute name and expected value.',
        });
      }
      if (bId === 'checkMSP' && !props.allowedMSPs?.trim()) {
        addIssue({
          severity: 'error',
          nodeId: node.id,
          message: 'Check Org MSP requires at least one allowed MSP ID (e.g. Org1MSP).',
        });
      }
    }

    if (bId === 'emitEvent' && !props.eventName?.trim()) {
      addIssue({
        severity: 'error',
        nodeId: node.id,
        message: 'Emit Event block is missing an Event Name.',
      });
    }

    if (bId === 'putPrivateData' || bId === 'getPrivateData') {
      if (!props.collectionName?.trim()) {
        addIssue({
          severity: 'error',
          nodeId: node.id,
          message: 'Private Data block requires a collection name.',
        });
      }
    }

    if (bId === 'transferAsset') {
      const asset = findAssetById(assets, props.assetId);
      const ownerField = props.ownerField || 'Owner';
      if (asset && !asset.fields.some((f) => f.name === ownerField)) {
        addIssue({
          severity: 'warning',
          nodeId: node.id,
          message: `Transfer Asset expects field "${ownerField}" on ${asset.name}, which does not exist.`,
          hint: 'Select an existing string field as Owner Field in Block Properties.',
        });
      }
    }

    if (bId === 'richQuery' && props.customSelector?.trim()) {
      try {
        JSON.parse(props.customSelector);
      } catch {
        addIssue({
          severity: 'error',
          nodeId: node.id,
          message: 'CouchDB Rich Query has invalid custom JSON selector.',
          hint: 'Fix the JSON syntax or clear it to use the visual field/operator selector.',
        });
      }
    }

    if (bId === 'createCompositeKey' && !props.objectType?.trim()) {
      addIssue({
        severity: 'error',
        nodeId: node.id,
        message: 'Composite Key block requires an Object Type (e.g. owner~asset).',
      });
    }

    // Duplicate generated method names check
    if (
      bId !== 'checkACL' &&
      bId !== 'checkMSP' &&
      !((bId === 'getCreator' || bId === 'verifySignature' || bId === 'emitEvent') && attached)
    ) {
      const fnName = resolveFunctionName(node, assets);
      if (fnName) {
        if (fnNameOwners.has(fnName)) {
          addIssue({
            severity: 'warning',
            nodeId: node.id,
            message: `Duplicate function name "${fnName}" (auto-numbered in generated code).`,
            hint: 'Set a custom Function Name in Block Properties or assign a different Asset model.',
          });
        } else {
          fnNameOwners.set(fnName, node.id);
        }
      }
    }
  });

  // Per-node issue map for canvas badges
  const nodeIssues = {};
  issues.forEach((iss) => {
    if (!iss.nodeId) return;
    if (!nodeIssues[iss.nodeId]) nodeIssues[iss.nodeId] = [];
    nodeIssues[iss.nodeId].push(iss);
  });

  const errorCount = issues.filter((i) => i.severity === 'error').length;
  const warningCount = issues.filter((i) => i.severity === 'warning').length;

  return {
    issues,
    nodeIssues,
    errorCount,
    warningCount,
    isValid: errorCount === 0,
  };
}
