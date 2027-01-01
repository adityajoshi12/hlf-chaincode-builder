import {
  escapeGoString,
  findAssetById,
  findIdField,
  generateFunctionParams,
  generateSampleValue,
  getConnectedGuards,
  getConnectedPostHooks,
  getReferencedAssets,
  isNodeAttachedToTransaction,
  parseCustomParams,
  resolveFunctionName,
  sanitizeIdentifier,
  toCamelCase,
  toPascalCase,
} from '../CodeGenUtils';

function renderGoGuardSnippet(guards, zeroReturn, imports) {
  let out = '';
  let hasCreatorVars = false;

  guards.forEach((g) => {
    const bId = g.data?.blockId;
    const p = g.data?.props || {};
    const retPrefix = zeroReturn ? `return ${zeroReturn}, ` : 'return ';

    if (bId === 'checkACL') {
      const attr = escapeGoString(p.attribute || 'role');
      const val = escapeGoString(p.value || 'admin');
      const errMsg = escapeGoString(
        p.errorMessage || `submitting client lacks required attribute ${attr}=${val}`
      );
      imports.add('fmt');
      out += `\t// Guard (ABAC): Require client attribute "${attr}" == "${val}"\n`;
      out += `\tif err := ctx.GetClientIdentity().AssertAttributeValue("${attr}", "${val}"); err != nil {\n`;
      out += `\t\t${retPrefix}fmt.Errorf("${errMsg}: %w", err)\n`;
      out += `\t}\n\n`;
    } else if (bId === 'checkMSP') {
      const msps = String(p.allowedMSPs || 'Org1MSP')
        .split(',')
        .map((m) => m.trim())
        .filter(Boolean);
      const errMsg = escapeGoString(
        p.errorMessage || `caller MSP is not authorized`
      );
      imports.add('fmt');
      out += `\t// Guard (MSP): Restrict to allowed organizations\n`;
      out += `\tcallerMSP, err := ctx.GetClientIdentity().GetMSPID()\n`;
      out += `\tif err != nil {\n`;
      out += `\t\t${retPrefix}fmt.Errorf("failed to get client MSPID: %w", err)\n`;
      out += `\t}\n`;
      const cond = msps.map((m) => `callerMSP != "${escapeGoString(m)}"`).join(' && ');
      out += `\tif ${cond || 'callerMSP == ""'} {\n`;
      out += `\t\t${retPrefix}fmt.Errorf("${errMsg} (got %s)", callerMSP)\n`;
      out += `\t}\n\n`;
    } else if (bId === 'getCreator') {
      if (!hasCreatorVars) {
        hasCreatorVars = true;
        imports.add('fmt');
        out += `\t// Identity: Capture submitting client ID and MSP\n`;
        out += `\tclientID, err := ctx.GetClientIdentity().GetID()\n`;
        out += `\tif err != nil {\n`;
        out += `\t\t${retPrefix}fmt.Errorf("failed to read client identity: %w", err)\n`;
        out += `\t}\n`;
        out += `\t_ = clientID // Available for ownership/audit checks\n\n`;
      }
    } else if (bId === 'verifySignature') {
      imports.add('fmt');
      const algo = p.algorithm || 'ecdsa';
      out += `\t// Guard (Crypto): Verify transient signature (${algo.toUpperCase()})\n`;
      out += `\ttransientMap, err := ctx.GetStub().GetTransient()\n`;
      out += `\tif err != nil {\n`;
      out += `\t\t${retPrefix}fmt.Errorf("failed to read transient data for signature check: %w", err)\n`;
      out += `\t}\n`;
      if (algo === 'sha256') {
        imports.add('crypto/sha256');
        imports.add('encoding/hex');
        out += `\texpectedHash := string(transientMap["expectedHash"])\n`;
        out += `\tpayloadBytes := transientMap["payload"]\n`;
        out += `\tif expectedHash == "" || len(payloadBytes) == 0 {\n`;
        out += `\t\t${retPrefix}fmt.Errorf("missing transient 'payload' or 'expectedHash' for SHA-256 verification")\n`;
        out += `\t}\n`;
        out += `\tsum := sha256.Sum256(payloadBytes)\n`;
        out += `\tif hex.EncodeToString(sum[:]) != expectedHash {\n`;
        out += `\t\t${retPrefix}fmt.Errorf("SHA-256 payload digest mismatch")\n`;
        out += `\t}\n\n`;
      } else {
        imports.add('crypto/ecdsa');
        imports.add('crypto/sha256');
        imports.add('crypto/x509');
        imports.add('encoding/pem');
        out += `\tpubKeyPEM := transientMap["publicKey"]\n`;
        out += `\tsigBytes := transientMap["signature"]\n`;
        out += `\tmsgBytes := transientMap["payload"]\n`;
        out += `\tif len(pubKeyPEM) == 0 || len(sigBytes) == 0 || len(msgBytes) == 0 {\n`;
        out += `\t\t${retPrefix}fmt.Errorf("missing transient 'publicKey', 'signature', or 'payload'")\n`;
        out += `\t}\n`;
        out += `\tif err := verifyECDSASignature(pubKeyPEM, msgBytes, sigBytes); err != nil {\n`;
        out += `\t\t${retPrefix}err\n`;
        out += `\t}\n\n`;
      }
    }
  });

  return out;
}

function renderGoPostHooks(hooks, payloadExpr, zeroReturn, imports) {
  let out = '';
  const retPrefix = zeroReturn ? `return ${zeroReturn}, ` : 'return ';

  hooks.forEach((h) => {
    if (h.data?.blockId !== 'emitEvent') return;
    const p = h.data?.props || {};
    const evtName = escapeGoString(p.eventName || 'ChaincodeEvent');
    const useAssetPayload = p.includeAssetPayload !== false && payloadExpr;
    const staticPayload = escapeGoString(p.payload || '{}');
    imports.add('fmt');

    out += `\t// Post-Hook (Event): Emit "${evtName}"\n`;
    if (useAssetPayload) {
      out += `\tif err := ctx.GetStub().SetEvent("${evtName}", ${payloadExpr}); err != nil {\n`;
    } else {
      out += `\tif err := ctx.GetStub().SetEvent("${evtName}", []byte("${staticPayload}")); err != nil {\n`;
    }
    out += `\t\t${retPrefix}fmt.Errorf("failed to emit event ${evtName}: %w", err)\n`;
    out += `\t}\n\n`;
  });

  return out;
}

/**
 * Generates modern, compilable Hyperledger Fabric Contract API v2 Go chaincode
 * along with per-node line number locations for live code highlighting.
 */
export function generateGoChaincode({
  chaincodeName = 'MyChaincode',
  chaincodeVersion = '1.0',
  assets = [],
  nodes = [],
  edges = [],
}) {
  const imports = new Set([
    'fmt',
    'github.com/hyperledger/fabric-contract-api-go/v2/contractapi',
  ]);

  const referencedAssets = getReferencedAssets(nodes, assets);
  const existsHelpersNeeded = new Set(); // asset ids needing <Asset>Exists
  let needsHistoryStruct = false;
  let needsPaginatedStruct = false;
  let needsECDSAHelper = false;

  // Pre-scan for helper structs / functions
  nodes.forEach((node) => {
    const bId = node.data?.blockId;
    const p = node.data?.props || {};
    if (
      bId === 'updateAsset' ||
      bId === 'deleteAsset' ||
      bId === 'transferAsset' ||
      (bId === 'createAsset' && p.checkExists !== false)
    ) {
      const asset = findAssetById(assets, p.assetId);
      if (asset) existsHelpersNeeded.add(asset.id);
    }
    if (bId === 'getHistory') needsHistoryStruct = true;
    if (bId === 'richQuery' && p.usePagination) needsPaginatedStruct = true;
    if (bId === 'verifySignature' && (p.algorithm || 'ecdsa') === 'ecdsa') {
      needsECDSAHelper = true;
    }
  });

  // Build method blocks first so we know exact imports before assembling the file header
  const methodBlocks = []; // { nodeId, fnName, code }
  const usedFnNames = new Set();

  const dedupeFnName = (name) => {
    let candidate = name;
    let counter = 2;
    while (usedFnNames.has(candidate)) {
      candidate = `${name}${counter++}`;
    }
    usedFnNames.add(candidate);
    return candidate;
  };

  nodes.forEach((node) => {
    const bId = node.data?.blockId;
    const props = node.data?.props || {};
    const guards = getConnectedGuards(node.id, nodes, edges);
    const hooks = getConnectedPostHooks(node.id, nodes, edges);

    // Check if any connected guard uses ECDSA
    guards.forEach((g) => {
      if (g.data?.blockId === 'verifySignature' && (g.data?.props?.algorithm || 'ecdsa') === 'ecdsa') {
        needsECDSAHelper = true;
      }
    });

    // Skip pure guards (they are injected into connected transactions)
    if (bId === 'checkACL' || bId === 'checkMSP') {
      return;
    }
    // Skip hybrid guard/hooks if they are attached to a transaction
    if (
      (bId === 'getCreator' || bId === 'verifySignature' || bId === 'emitEvent') &&
      isNodeAttachedToTransaction(node.id, nodes, edges)
    ) {
      return;
    }

    const baseFnName = resolveFunctionName(node, assets);
    if (!baseFnName) return;
    const fnName = dedupeFnName(baseFnName);
    const asset = findAssetById(assets, props.assetId);
    const assetName = toPascalCase(asset.name, 'Asset');
    const assetVar = toCamelCase(assetName, 'asset');
    const idField = findIdField(asset.fields);
    const idGoField = idField ? idField.name : 'ID';
    const idParam = idField
      ? sanitizeIdentifier(toCamelCase(idField.jsonTag || idField.name, 'id'), 'id', 'go')
      : 'id';

    let blockCode = '';

    switch (bId) {
      case 'init': {
        const message = escapeGoString(props.message || 'Initializing the chaincode');
        const seedSampleData = props.seedSampleData !== false && asset.fields.length > 0;
        blockCode += `// ${fnName} initializes the ledger state\n`;
        blockCode += `func (s *SmartContract) ${fnName}(ctx contractapi.TransactionContextInterface) error {\n`;
        blockCode += renderGoGuardSnippet(guards, '', imports);
        blockCode += `\tfmt.Println("${message}")\n`;

        if (seedSampleData) {
          imports.add('encoding/json');
          blockCode += `\n\t${assetVar}s := []${assetName}{\n`;
          for (let i = 1; i <= 3; i++) {
            blockCode += `\t\t{\n`;
            asset.fields.forEach((field) => {
              const sampleVal = generateSampleValue(field, i, 'go');
              blockCode += `\t\t\t${field.name}:`.padEnd(24) + `${sampleVal},\n`;
            });
            blockCode += `\t\t},\n`;
          }
          blockCode += `\t}\n\n`;
          blockCode += `\tfor _, item := range ${assetVar}s {\n`;
          blockCode += `\t\titemJSON, err := json.Marshal(item)\n`;
          blockCode += `\t\tif err != nil {\n`;
          blockCode += `\t\t\treturn err\n`;
          blockCode += `\t\t}\n`;
          blockCode += `\t\tif err := ctx.GetStub().PutState(fmt.Sprint(item.${idGoField}), itemJSON); err != nil {\n`;
          blockCode += `\t\t\treturn fmt.Errorf("failed to put to world state: %w", err)\n`;
          blockCode += `\t\t}\n`;
          blockCode += `\t}\n\n`;
        }
        blockCode += renderGoPostHooks(hooks, null, '', imports);
        blockCode += `\treturn nil\n`;
        blockCode += `}\n`;
        break;
      }

      case 'customTx': {
        const parsedParams = parseCustomParams(props.params);
        const paramSig = parsedParams.map((p) => `${p.name} ${p.type}`).join(', ');
        const retType = (props.returnType || 'string').trim();
        const hasReturnVal = retType && retType !== 'error' && retType !== 'void';
        const zeroRet =
          retType === 'string'
            ? '""'
            : retType === 'int' || retType === 'float64'
              ? '0'
              : retType === 'bool'
                ? 'false'
                : 'nil';
        const returnSig = hasReturnVal ? `(${retType}, error)` : 'error';
        const desc = props.description || `Custom transaction ${fnName}`;

        blockCode += `// ${fnName} - ${desc}\n`;
        blockCode += `func (s *SmartContract) ${fnName}(ctx contractapi.TransactionContextInterface${paramSig ? `, ${paramSig}` : ''}) ${returnSig} {\n`;
        blockCode += renderGoGuardSnippet(guards, hasReturnVal ? zeroRet : '', imports);
        if (props.bodyNote) {
          blockCode += `\t// ${props.bodyNote}\n`;
        }
        if (parsedParams.length > 0 && !props.readOnly) {
          const firstParam = parsedParams[0].name;
          const valParam = parsedParams[1]?.name || firstParam;
          blockCode += `\tif err := ctx.GetStub().PutState(fmt.Sprint(${firstParam}), []byte(fmt.Sprint(${valParam}))); err != nil {\n`;
          blockCode += `\t\t${hasReturnVal ? `return ${zeroRet}, ` : 'return '}fmt.Errorf("failed to persist state: %w", err)\n`;
          blockCode += `\t}\n\n`;
        } else if (parsedParams.length > 0 && props.readOnly) {
          const firstParam = parsedParams[0].name;
          blockCode += `\tdata, err := ctx.GetStub().GetState(fmt.Sprint(${firstParam}))\n`;
          blockCode += `\tif err != nil {\n`;
          blockCode += `\t\t${hasReturnVal ? `return ${zeroRet}, ` : 'return '}fmt.Errorf("failed to read state: %w", err)\n`;
          blockCode += `\t}\n`;
          blockCode += `\t_ = data\n\n`;
        }
        blockCode += renderGoPostHooks(
          hooks,
          parsedParams[1] ? `[]byte(fmt.Sprint(${parsedParams[1].name}))` : null,
          hasReturnVal ? zeroRet : '',
          imports
        );
        if (hasReturnVal) {
          if (retType === 'string' && parsedParams.length > 0) {
            blockCode += `\treturn fmt.Sprint(${parsedParams[0].name}), nil\n`;
          } else {
            blockCode += `\treturn ${zeroRet}, nil\n`;
          }
        } else {
          blockCode += `\treturn nil\n`;
        }
        blockCode += `}\n`;
        break;
      }

      case 'createAsset': {
        imports.add('encoding/json');
        const { paramList, structInitializers } = generateFunctionParams(asset.fields, 'go');
        const checkExists = props.checkExists !== false;

        blockCode += `// ${fnName} creates a new ${assetName} in the world state\n`;
        blockCode += `func (s *SmartContract) ${fnName}(ctx contractapi.TransactionContextInterface${paramList.length ? `, ${paramList.join(', ')}` : ''}) error {\n`;
        blockCode += renderGoGuardSnippet(guards, '', imports);
        if (checkExists) {
          blockCode += `\texists, err := s.${assetName}Exists(ctx, fmt.Sprint(${idParam}))\n`;
          blockCode += `\tif err != nil {\n\t\treturn err\n\t}\n`;
          blockCode += `\tif exists {\n\t\treturn fmt.Errorf("the ${assetName.toLowerCase()} %v already exists", ${idParam})\n\t}\n\n`;
        }
        blockCode += `\t${assetVar} := ${assetName}{\n`;
        structInitializers.forEach((initLine) => {
          blockCode += `${initLine}\n`;
        });
        blockCode += `\t}\n\n`;
        blockCode += `\t${assetVar}JSON, err := json.Marshal(${assetVar})\n`;
        blockCode += `\tif err != nil {\n\t\treturn err\n\t}\n\n`;
        blockCode += `\tif err := ctx.GetStub().PutState(fmt.Sprint(${idParam}), ${assetVar}JSON); err != nil {\n`;
        blockCode += `\t\treturn fmt.Errorf("failed to write ${assetName.toLowerCase()}: %w", err)\n`;
        blockCode += `\t}\n\n`;
        blockCode += renderGoPostHooks(hooks, `${assetVar}JSON`, '', imports);
        blockCode += `\treturn nil\n`;
        blockCode += `}\n`;
        break;
      }

      case 'readAsset': {
        imports.add('encoding/json');
        blockCode += `// ${fnName} returns the ${assetName} stored in the world state with the given ID\n`;
        blockCode += `func (s *SmartContract) ${fnName}(ctx contractapi.TransactionContextInterface, id string) (*${assetName}, error) {\n`;
        blockCode += renderGoGuardSnippet(guards, 'nil', imports);
        blockCode += `\t${assetVar}JSON, err := ctx.GetStub().GetState(id)\n`;
        blockCode += `\tif err != nil {\n\t\treturn nil, fmt.Errorf("failed to read from world state: %w", err)\n\t}\n`;
        blockCode += `\tif ${assetVar}JSON == nil {\n\t\treturn nil, fmt.Errorf("the ${assetName.toLowerCase()} %s does not exist", id)\n\t}\n\n`;
        blockCode += `\tvar ${assetVar} ${assetName}\n`;
        blockCode += `\tif err := json.Unmarshal(${assetVar}JSON, &${assetVar}); err != nil {\n\t\treturn nil, err\n\t}\n\n`;
        blockCode += renderGoPostHooks(hooks, `${assetVar}JSON`, 'nil', imports);
        blockCode += `\treturn &${assetVar}, nil\n`;
        blockCode += `}\n`;
        break;
      }

      case 'updateAsset': {
        imports.add('encoding/json');
        const { paramList, structInitializers } = generateFunctionParams(asset.fields, 'go');

        blockCode += `// ${fnName} updates an existing ${assetName} in the world state\n`;
        blockCode += `func (s *SmartContract) ${fnName}(ctx contractapi.TransactionContextInterface${paramList.length ? `, ${paramList.join(', ')}` : ''}) error {\n`;
        blockCode += renderGoGuardSnippet(guards, '', imports);
        blockCode += `\texists, err := s.${assetName}Exists(ctx, fmt.Sprint(${idParam}))\n`;
        blockCode += `\tif err != nil {\n\t\treturn err\n\t}\n`;
        blockCode += `\tif !exists {\n\t\treturn fmt.Errorf("the ${assetName.toLowerCase()} %v does not exist", ${idParam})\n\t}\n\n`;
        blockCode += `\t${assetVar} := ${assetName}{\n`;
        structInitializers.forEach((initLine) => {
          blockCode += `${initLine}\n`;
        });
        blockCode += `\t}\n\n`;
        blockCode += `\t${assetVar}JSON, err := json.Marshal(${assetVar})\n`;
        blockCode += `\tif err != nil {\n\t\treturn err\n\t}\n\n`;
        blockCode += `\tif err := ctx.GetStub().PutState(fmt.Sprint(${idParam}), ${assetVar}JSON); err != nil {\n`;
        blockCode += `\t\treturn fmt.Errorf("failed to update ${assetName.toLowerCase()}: %w", err)\n`;
        blockCode += `\t}\n\n`;
        blockCode += renderGoPostHooks(hooks, `${assetVar}JSON`, '', imports);
        blockCode += `\treturn nil\n`;
        blockCode += `}\n`;
        break;
      }

      case 'deleteAsset': {
        blockCode += `// ${fnName} removes a ${assetName} from the world state\n`;
        blockCode += `func (s *SmartContract) ${fnName}(ctx contractapi.TransactionContextInterface, id string) error {\n`;
        blockCode += renderGoGuardSnippet(guards, '', imports);
        blockCode += `\texists, err := s.${assetName}Exists(ctx, id)\n`;
        blockCode += `\tif err != nil {\n\t\treturn err\n\t}\n`;
        blockCode += `\tif !exists {\n\t\treturn fmt.Errorf("the ${assetName.toLowerCase()} %s does not exist", id)\n\t}\n\n`;
        blockCode += `\tif err := ctx.GetStub().DelState(id); err != nil {\n`;
        blockCode += `\t\treturn fmt.Errorf("failed to delete ${assetName.toLowerCase()}: %w", err)\n`;
        blockCode += `\t}\n\n`;
        blockCode += renderGoPostHooks(hooks, `[]byte(id)`, '', imports);
        blockCode += `\treturn nil\n`;
        blockCode += `}\n`;
        break;
      }

      case 'transferAsset': {
        imports.add('encoding/json');
        const ownerFieldName = props.ownerField || 'Owner';
        const ownerField =
          asset.fields.find((f) => f.name === ownerFieldName) ||
          asset.fields.find((f) => f.name.toLowerCase().includes('owner')) ||
          { name: ownerFieldName, type: 'string' };

        blockCode += `// ${fnName} transfers ownership of a ${assetName} and returns the previous owner\n`;
        blockCode += `func (s *SmartContract) ${fnName}(ctx contractapi.TransactionContextInterface, id string, newOwner string) (string, error) {\n`;
        blockCode += renderGoGuardSnippet(guards, '""', imports);
        blockCode += `\t${assetVar}JSON, err := ctx.GetStub().GetState(id)\n`;
        blockCode += `\tif err != nil {\n\t\treturn "", fmt.Errorf("failed to read from world state: %w", err)\n\t}\n`;
        blockCode += `\tif ${assetVar}JSON == nil {\n\t\treturn "", fmt.Errorf("the ${assetName.toLowerCase()} %s does not exist", id)\n\t}\n\n`;
        blockCode += `\tvar ${assetVar} ${assetName}\n`;
        blockCode += `\tif err := json.Unmarshal(${assetVar}JSON, &${assetVar}); err != nil {\n\t\treturn "", err\n\t}\n\n`;
        blockCode += `\toldOwner := fmt.Sprint(${assetVar}.${ownerField.name})\n`;
        blockCode += `\t${assetVar}.${ownerField.name} = newOwner\n\n`;
        blockCode += `\tupdatedJSON, err := json.Marshal(${assetVar})\n`;
        blockCode += `\tif err != nil {\n\t\treturn "", err\n\t}\n`;
        blockCode += `\tif err := ctx.GetStub().PutState(id, updatedJSON); err != nil {\n\t\treturn "", err\n\t}\n\n`;
        blockCode += renderGoPostHooks(hooks, 'updatedJSON', '""', imports);
        blockCode += `\treturn oldOwner, nil\n`;
        blockCode += `}\n`;
        break;
      }

      case 'query': {
        imports.add('encoding/json');
        blockCode += `// ${fnName} returns all ${assetName} records found in world state\n`;
        blockCode += `func (s *SmartContract) ${fnName}(ctx contractapi.TransactionContextInterface) ([]*${assetName}, error) {\n`;
        blockCode += renderGoGuardSnippet(guards, 'nil', imports);
        blockCode += `\tresultsIterator, err := ctx.GetStub().GetStateByRange("", "")\n`;
        blockCode += `\tif err != nil {\n\t\treturn nil, err\n\t}\n`;
        blockCode += `\tdefer resultsIterator.Close()\n\n`;
        blockCode += `\tvar results []*${assetName}\n`;
        blockCode += `\tfor resultsIterator.HasNext() {\n`;
        blockCode += `\t\tqueryResponse, err := resultsIterator.Next()\n`;
        blockCode += `\t\tif err != nil {\n\t\t\treturn nil, err\n\t\t}\n`;
        blockCode += `\t\tvar item ${assetName}\n`;
        blockCode += `\t\tif err := json.Unmarshal(queryResponse.Value, &item); err != nil {\n\t\t\tcontinue\n\t\t}\n`;
        blockCode += `\t\tresults = append(results, &item)\n`;
        blockCode += `\t}\n\n`;
        blockCode += renderGoPostHooks(hooks, null, 'nil', imports);
        blockCode += `\treturn results, nil\n`;
        blockCode += `}\n`;
        break;
      }

      case 'getHistory': {
        imports.add('encoding/json');
        imports.add('time');
        blockCode += `// ${fnName} returns the full transaction audit history for a ${assetName} key\n`;
        blockCode += `func (s *SmartContract) ${fnName}(ctx contractapi.TransactionContextInterface, id string) ([]HistoryQueryResult, error) {\n`;
        blockCode += renderGoGuardSnippet(guards, 'nil', imports);
        blockCode += `\tresultsIterator, err := ctx.GetStub().GetHistoryForKey(id)\n`;
        blockCode += `\tif err != nil {\n\t\treturn nil, err\n\t}\n`;
        blockCode += `\tdefer resultsIterator.Close()\n\n`;
        blockCode += `\tvar records []HistoryQueryResult\n`;
        blockCode += `\tfor resultsIterator.HasNext() {\n`;
        blockCode += `\t\tresponse, err := resultsIterator.Next()\n`;
        blockCode += `\t\tif err != nil {\n\t\t\treturn nil, err\n\t\t}\n`;
        blockCode += `\t\tvar record interface{}\n`;
        blockCode += `\t\tif len(response.Value) > 0 {\n`;
        blockCode += `\t\t\tvar item ${assetName}\n`;
        blockCode += `\t\t\tif err := json.Unmarshal(response.Value, &item); err == nil {\n`;
        blockCode += `\t\t\t\trecord = &item\n`;
        blockCode += `\t\t\t}\n`;
        blockCode += `\t\t}\n`;
        blockCode += `\t\ttimestamp := time.Unix(response.Timestamp.Seconds, int64(response.Timestamp.Nanos)).UTC()\n`;
        blockCode += `\t\trecords = append(records, HistoryQueryResult{\n`;
        blockCode += `\t\t\tRecord:    record,\n`;
        blockCode += `\t\t\tTxId:      response.TxId,\n`;
        blockCode += `\t\t\tTimestamp: timestamp,\n`;
        blockCode += `\t\t\tIsDelete:  response.IsDelete,\n`;
        blockCode += `\t\t})\n`;
        blockCode += `\t}\n\n`;
        blockCode += `\treturn records, nil\n`;
        blockCode += `}\n`;
        break;
      }

      case 'richQuery': {
        imports.add('encoding/json');
        const queryField = escapeGoString(props.queryField || 'owner');
        const operator = props.operator || '$eq';
        const customSelector = (props.customSelector || '').trim();
        const usePagination = Boolean(props.usePagination);

        if (usePagination) {
          blockCode += `// ${fnName} executes a paginated CouchDB Mango query on ${assetName}\n`;
          blockCode += `func (s *SmartContract) ${fnName}(ctx contractapi.TransactionContextInterface, filterValue string, pageSize int32, bookmark string) (*PaginatedQueryResult, error) {\n`;
          blockCode += renderGoGuardSnippet(guards, 'nil', imports);
          if (customSelector) {
            blockCode += `\tqueryString := \`${customSelector.replace(/`/g, '')}\`\n`;
          } else {
            blockCode += `\tqueryString := fmt.Sprintf(\`{"selector":{"${queryField}":{"${operator}":"%s"}}}\`, filterValue)\n`;
          }
          blockCode += `\tresultsIterator, responseMetadata, err := ctx.GetStub().GetQueryResultWithPagination(queryString, pageSize, bookmark)\n`;
          blockCode += `\tif err != nil {\n\t\treturn nil, err\n\t}\n`;
          blockCode += `\tdefer resultsIterator.Close()\n\n`;
          blockCode += `\tvar records []interface{}\n`;
          blockCode += `\tfor resultsIterator.HasNext() {\n`;
          blockCode += `\t\tqueryResponse, err := resultsIterator.Next()\n`;
          blockCode += `\t\tif err != nil {\n\t\t\treturn nil, err\n\t\t}\n`;
          blockCode += `\t\tvar item ${assetName}\n`;
          blockCode += `\t\tif err := json.Unmarshal(queryResponse.Value, &item); err != nil {\n\t\t\treturn nil, err\n\t\t}\n`;
          blockCode += `\t\trecords = append(records, &item)\n`;
          blockCode += `\t}\n\n`;
          blockCode += `\treturn &PaginatedQueryResult{\n`;
          blockCode += `\t\tRecords:             records,\n`;
          blockCode += `\t\tFetchedRecordsCount: responseMetadata.FetchedRecordsCount,\n`;
          blockCode += `\t\tBookmark:            responseMetadata.Bookmark,\n`;
          blockCode += `\t}, nil\n`;
          blockCode += `}\n`;
        } else {
          blockCode += `// ${fnName} executes a CouchDB Mango rich query on ${assetName}\n`;
          blockCode += `func (s *SmartContract) ${fnName}(ctx contractapi.TransactionContextInterface, filterValue string) ([]*${assetName}, error) {\n`;
          blockCode += renderGoGuardSnippet(guards, 'nil', imports);
          if (customSelector) {
            blockCode += `\tqueryString := \`${customSelector.replace(/`/g, '')}\`\n`;
          } else {
            blockCode += `\tqueryString := fmt.Sprintf(\`{"selector":{"${queryField}":{"${operator}":"%s"}}}\`, filterValue)\n`;
          }
          blockCode += `\tresultsIterator, err := ctx.GetStub().GetQueryResult(queryString)\n`;
          blockCode += `\tif err != nil {\n\t\treturn nil, err\n\t}\n`;
          blockCode += `\tdefer resultsIterator.Close()\n\n`;
          blockCode += `\tvar results []*${assetName}\n`;
          blockCode += `\tfor resultsIterator.HasNext() {\n`;
          blockCode += `\t\tqueryResponse, err := resultsIterator.Next()\n`;
          blockCode += `\t\tif err != nil {\n\t\t\treturn nil, err\n\t\t}\n`;
          blockCode += `\t\tvar item ${assetName}\n`;
          blockCode += `\t\tif err := json.Unmarshal(queryResponse.Value, &item); err != nil {\n\t\t\treturn nil, err\n\t\t}\n`;
          blockCode += `\t\tresults = append(results, &item)\n`;
          blockCode += `\t}\n\n`;
          blockCode += `\treturn results, nil\n`;
          blockCode += `}\n`;
        }
        break;
      }

      case 'putState': {
        const keyParam = sanitizeIdentifier(props.keyParam || 'key', 'key', 'go');
        const valParam = sanitizeIdentifier(props.valueParam || 'value', 'value', 'go');
        blockCode += `// ${fnName} writes a raw key-value pair to world state\n`;
        blockCode += `func (s *SmartContract) ${fnName}(ctx contractapi.TransactionContextInterface, ${keyParam} string, ${valParam} string) error {\n`;
        blockCode += renderGoGuardSnippet(guards, '', imports);
        blockCode += `\tif err := ctx.GetStub().PutState(${keyParam}, []byte(${valParam})); err != nil {\n`;
        blockCode += `\t\treturn fmt.Errorf("failed to put state for key %s: %w", ${keyParam}, err)\n`;
        blockCode += `\t}\n\n`;
        blockCode += renderGoPostHooks(hooks, `[]byte(${valParam})`, '', imports);
        blockCode += `\treturn nil\n`;
        blockCode += `}\n`;
        break;
      }

      case 'getState': {
        const keyParam = sanitizeIdentifier(props.keyParam || 'key', 'key', 'go');
        blockCode += `// ${fnName} reads a raw value from world state by key\n`;
        blockCode += `func (s *SmartContract) ${fnName}(ctx contractapi.TransactionContextInterface, ${keyParam} string) (string, error) {\n`;
        blockCode += renderGoGuardSnippet(guards, '""', imports);
        blockCode += `\tvalBytes, err := ctx.GetStub().GetState(${keyParam})\n`;
        blockCode += `\tif err != nil {\n\t\treturn "", fmt.Errorf("failed to read state: %w", err)\n\t}\n`;
        blockCode += `\tif valBytes == nil {\n\t\treturn "", fmt.Errorf("key %s does not exist", ${keyParam})\n\t}\n\n`;
        blockCode += `\treturn string(valBytes), nil\n`;
        blockCode += `}\n`;
        break;
      }

      case 'delState': {
        const keyParam = sanitizeIdentifier(props.keyParam || 'key', 'key', 'go');
        blockCode += `// ${fnName} removes a raw key from world state\n`;
        blockCode += `func (s *SmartContract) ${fnName}(ctx contractapi.TransactionContextInterface, ${keyParam} string) error {\n`;
        blockCode += renderGoGuardSnippet(guards, '', imports);
        blockCode += `\tif err := ctx.GetStub().DelState(${keyParam}); err != nil {\n`;
        blockCode += `\t\treturn fmt.Errorf("failed to delete key %s: %w", ${keyParam}, err)\n`;
        blockCode += `\t}\n\n`;
        blockCode += renderGoPostHooks(hooks, `[]byte(${keyParam})`, '', imports);
        blockCode += `\treturn nil\n`;
        blockCode += `}\n`;
        break;
      }

      case 'getStateByRange': {
        const startParam = sanitizeIdentifier(props.startKeyParam || 'startKey', 'startKey', 'go');
        const endParam = sanitizeIdentifier(props.endKeyParam || 'endKey', 'endKey', 'go');
        blockCode += `// ${fnName} returns all key-value pairs in the lexicographical range [${startParam}, ${endParam})\n`;
        blockCode += `func (s *SmartContract) ${fnName}(ctx contractapi.TransactionContextInterface, ${startParam} string, ${endParam} string) (map[string]string, error) {\n`;
        blockCode += renderGoGuardSnippet(guards, 'nil', imports);
        blockCode += `\tresultsIterator, err := ctx.GetStub().GetStateByRange(${startParam}, ${endParam})\n`;
        blockCode += `\tif err != nil {\n\t\treturn nil, err\n\t}\n`;
        blockCode += `\tdefer resultsIterator.Close()\n\n`;
        blockCode += `\tresults := make(map[string]string)\n`;
        blockCode += `\tfor resultsIterator.HasNext() {\n`;
        blockCode += `\t\tresponse, err := resultsIterator.Next()\n`;
        blockCode += `\t\tif err != nil {\n\t\t\treturn nil, err\n\t\t}\n`;
        blockCode += `\t\tresults[response.Key] = string(response.Value)\n`;
        blockCode += `\t}\n\n`;
        blockCode += `\treturn results, nil\n`;
        blockCode += `}\n`;
        break;
      }

      case 'createCompositeKey': {
        const objectType = escapeGoString(props.objectType || 'owner~asset');
        const attrs = String(props.attributes || 'owner,id')
          .split(',')
          .map((a) => sanitizeIdentifier(a.trim(), 'attr', 'go'))
          .filter(Boolean);
        const paramSig = attrs.map((a) => `${a} string`).join(', ');
        const operation = props.operation || 'put';

        if (operation === 'queryByPartial') {
          blockCode += `// ${fnName} queries composite keys matching objectType "${objectType}"\n`;
          blockCode += `func (s *SmartContract) ${fnName}(ctx contractapi.TransactionContextInterface, ${attrs[0] || 'prefix'} string) ([]string, error) {\n`;
          blockCode += renderGoGuardSnippet(guards, 'nil', imports);
          blockCode += `\titerator, err := ctx.GetStub().GetStateByPartialCompositeKey("${objectType}", []string{${attrs[0] || 'prefix'}})\n`;
          blockCode += `\tif err != nil {\n\t\treturn nil, err\n\t}\n`;
          blockCode += `\tdefer iterator.Close()\n\n`;
          blockCode += `\tvar keys []string\n`;
          blockCode += `\tfor iterator.HasNext() {\n`;
          blockCode += `\t\tresp, err := iterator.Next()\n`;
          blockCode += `\t\tif err != nil {\n\t\t\treturn nil, err\n\t\t}\n`;
          blockCode += `\t\t_, compositeKeyParts, err := ctx.GetStub().SplitCompositeKey(resp.Key)\n`;
          blockCode += `\t\tif err != nil {\n\t\t\treturn nil, err\n\t\t}\n`;
          blockCode += `\t\tif len(compositeKeyParts) > 0 {\n`;
          blockCode += `\t\t\tkeys = append(keys, compositeKeyParts[len(compositeKeyParts)-1])\n`;
          blockCode += `\t\t}\n`;
          blockCode += `\t}\n\n`;
          blockCode += `\treturn keys, nil\n`;
          blockCode += `}\n`;
        } else {
          blockCode += `// ${fnName} creates and persists a composite index key for "${objectType}"\n`;
          blockCode += `func (s *SmartContract) ${fnName}(ctx contractapi.TransactionContextInterface${paramSig ? `, ${paramSig}` : ''}) (string, error) {\n`;
          blockCode += renderGoGuardSnippet(guards, '""', imports);
          blockCode += `\tcompositeKey, err := ctx.GetStub().CreateCompositeKey("${objectType}", []string{${attrs.join(', ')}})\n`;
          blockCode += `\tif err != nil {\n\t\treturn "", fmt.Errorf("failed to create composite key: %w", err)\n\t}\n\n`;
          blockCode += `\tif err := ctx.GetStub().PutState(compositeKey, []byte{0x00}); err != nil {\n`;
          blockCode += `\t\treturn "", fmt.Errorf("failed to store composite key: %w", err)\n`;
          blockCode += `\t}\n\n`;
          blockCode += renderGoPostHooks(hooks, '[]byte(compositeKey)', '""', imports);
          blockCode += `\treturn compositeKey, nil\n`;
          blockCode += `}\n`;
        }
        break;
      }

      case 'putPrivateData': {
        imports.add('encoding/json');
        const collection = escapeGoString(props.collectionName || 'collectionOrg1Private');
        const transientKey = escapeGoString(props.transientKey || 'asset_properties');

        blockCode += `// ${fnName} stores a private ${assetName} from transient data into collection "${collection}"\n`;
        blockCode += `func (s *SmartContract) ${fnName}(ctx contractapi.TransactionContextInterface) error {\n`;
        blockCode += renderGoGuardSnippet(guards, '', imports);
        blockCode += `\ttransientMap, err := ctx.GetStub().GetTransient()\n`;
        blockCode += `\tif err != nil {\n\t\treturn fmt.Errorf("error getting transient data: %w", err)\n\t}\n\n`;
        blockCode += `\ttransientJSON, ok := transientMap["${transientKey}"]\n`;
        blockCode += `\tif !ok {\n\t\treturn fmt.Errorf("transient key '${transientKey}' not found in transient map")\n\t}\n\n`;
        blockCode += `\tvar ${assetVar} ${assetName}\n`;
        blockCode += `\tif err := json.Unmarshal(transientJSON, &${assetVar}); err != nil {\n\t\treturn fmt.Errorf("failed to decode private ${assetName}: %w", err)\n\t}\n\n`;
        blockCode += `\tkey := fmt.Sprint(${assetVar}.${idGoField})\n`;
        blockCode += `\tif key == "" {\n\t\treturn fmt.Errorf("${idGoField} field must be non-empty")\n\t}\n\n`;
        blockCode += `\t${assetVar}JSON, err := json.Marshal(${assetVar})\n`;
        blockCode += `\tif err != nil {\n\t\treturn err\n\t}\n`;
        blockCode += `\tif err := ctx.GetStub().PutPrivateData("${collection}", key, ${assetVar}JSON); err != nil {\n`;
        blockCode += `\t\treturn fmt.Errorf("failed to put private data: %w", err)\n`;
        blockCode += `\t}\n\n`;
        blockCode += renderGoPostHooks(hooks, '[]byte(key)', '', imports);
        blockCode += `\treturn nil\n`;
        blockCode += `}\n`;
        break;
      }

      case 'getPrivateData': {
        const collection = escapeGoString(props.collectionName || 'collectionOrg1Private');
        const hashOnly = Boolean(props.hashOnly);

        if (hashOnly) {
          imports.add('encoding/hex');
          blockCode += `// ${fnName} returns the on-chain SHA-256 hash of a private ${assetName} in "${collection}"\n`;
          blockCode += `func (s *SmartContract) ${fnName}(ctx contractapi.TransactionContextInterface, id string) (string, error) {\n`;
          blockCode += renderGoGuardSnippet(guards, '""', imports);
          blockCode += `\thashBytes, err := ctx.GetStub().GetPrivateDataHash("${collection}", id)\n`;
          blockCode += `\tif err != nil {\n\t\treturn "", fmt.Errorf("failed to read private data hash: %w", err)\n\t}\n`;
          blockCode += `\tif len(hashBytes) == 0 {\n\t\treturn "", fmt.Errorf("private data hash for %s does not exist", id)\n\t}\n\n`;
          blockCode += `\treturn hex.EncodeToString(hashBytes), nil\n`;
          blockCode += `}\n`;
        } else {
          imports.add('encoding/json');
          blockCode += `// ${fnName} reads a private ${assetName} from collection "${collection}"\n`;
          blockCode += `func (s *SmartContract) ${fnName}(ctx contractapi.TransactionContextInterface, id string) (*${assetName}, error) {\n`;
          blockCode += renderGoGuardSnippet(guards, 'nil', imports);
          blockCode += `\t${assetVar}JSON, err := ctx.GetStub().GetPrivateData("${collection}", id)\n`;
          blockCode += `\tif err != nil {\n\t\treturn nil, fmt.Errorf("failed to read private data: %w", err)\n\t}\n`;
          blockCode += `\tif ${assetVar}JSON == nil {\n\t\treturn nil, fmt.Errorf("private ${assetName.toLowerCase()} %s does not exist", id)\n\t}\n\n`;
          blockCode += `\tvar ${assetVar} ${assetName}\n`;
          blockCode += `\tif err := json.Unmarshal(${assetVar}JSON, &${assetVar}); err != nil {\n\t\treturn nil, err\n\t}\n\n`;
          blockCode += `\treturn &${assetVar}, nil\n`;
          blockCode += `}\n`;
        }
        break;
      }

      case 'getCreator': {
        blockCode += `// ${fnName} returns the submitting client's X.509 identity ID and MSP ID\n`;
        blockCode += `func (s *SmartContract) ${fnName}(ctx contractapi.TransactionContextInterface) (map[string]string, error) {\n`;
        blockCode += `\tclientID, err := ctx.GetClientIdentity().GetID()\n`;
        blockCode += `\tif err != nil {\n\t\treturn nil, fmt.Errorf("failed to get client ID: %w", err)\n\t}\n`;
        blockCode += `\tmspID, err := ctx.GetClientIdentity().GetMSPID()\n`;
        blockCode += `\tif err != nil {\n\t\treturn nil, fmt.Errorf("failed to get MSP ID: %w", err)\n\t}\n\n`;
        blockCode += `\treturn map[string]string{\n`;
        blockCode += `\t\t"clientID": clientID,\n`;
        blockCode += `\t\t"mspID":    mspID,\n`;
        blockCode += `\t}, nil\n`;
        blockCode += `}\n`;
        break;
      }

      case 'verifySignature': {
        const algo = props.algorithm || 'ecdsa';
        if (algo === 'sha256') {
          imports.add('crypto/sha256');
          imports.add('encoding/hex');
          blockCode += `// ${fnName} verifies that a payload matches the expected SHA-256 hex digest\n`;
          blockCode += `func (s *SmartContract) ${fnName}(ctx contractapi.TransactionContextInterface, payload string, expectedHexDigest string) (bool, error) {\n`;
          blockCode += `\tsum := sha256.Sum256([]byte(payload))\n`;
          blockCode += `\tactual := hex.EncodeToString(sum[:])\n`;
          blockCode += `\treturn actual == expectedHexDigest, nil\n`;
          blockCode += `}\n`;
        } else {
          imports.add('encoding/hex');
          blockCode += `// ${fnName} verifies an ASN.1 ECDSA signature against a PEM-encoded public key\n`;
          blockCode += `func (s *SmartContract) ${fnName}(ctx contractapi.TransactionContextInterface, publicKeyPEM string, payload string, signatureHex string) (bool, error) {\n`;
          blockCode += `\tsigBytes, err := hex.DecodeString(signatureHex)\n`;
          blockCode += `\tif err != nil {\n\t\treturn false, fmt.Errorf("invalid hex signature: %w", err)\n\t}\n`;
          blockCode += `\tif err := verifyECDSASignature([]byte(publicKeyPEM), []byte(payload), sigBytes); err != nil {\n`;
          blockCode += `\t\treturn false, err\n`;
          blockCode += `\t}\n`;
          blockCode += `\treturn true, nil\n`;
          blockCode += `}\n`;
        }
        break;
      }

      case 'emitEvent': {
        const evtName = escapeGoString(props.eventName || 'CustomEvent');
        const defaultPayload = escapeGoString(props.payload || '{}');
        blockCode += `// ${fnName} emits a chaincode event named "${evtName}"\n`;
        blockCode += `func (s *SmartContract) ${fnName}(ctx contractapi.TransactionContextInterface, payload string) error {\n`;
        blockCode += `\tif payload == "" {\n\t\tpayload = "${defaultPayload}"\n\t}\n`;
        blockCode += `\treturn ctx.GetStub().SetEvent("${evtName}", []byte(payload))\n`;
        blockCode += `}\n`;
        break;
      }

      default:
        return;
    }

    methodBlocks.push({ nodeId: node.id, fnName, code: blockCode });
  });

  if (needsECDSAHelper) {
    imports.add('crypto/ecdsa');
    imports.add('crypto/sha256');
    imports.add('crypto/x509');
    imports.add('encoding/pem');
  }

  // Sort imports cleanly: standard library first, third-party second
  const stdImports = [...imports].filter((i) => !i.includes('.')).sort();
  const extImports = [...imports].filter((i) => i.includes('.')).sort();

  const lines = [];
  const pushText = (text) => {
    const split = text.split('\n');
    // Remove trailing empty element when text ends with \n
    if (split[split.length - 1] === '') split.pop();
    lines.push(...split);
  };

  pushText(`// Generated Chaincode: ${chaincodeName} v${chaincodeVersion}`);
  pushText(`// Target: Hyperledger Fabric Contract API v2 (Go)`);
  pushText(`package main`);
  pushText(``);
  pushText(`import (`);
  stdImports.forEach((imp) => pushText(`\t"${imp}"`));
  if (stdImports.length > 0 && extImports.length > 0) pushText(``);
  extImports.forEach((imp) => pushText(`\t"${imp}"`));
  pushText(`)`);
  pushText(``);

  // Asset structs
  referencedAssets.forEach((asset) => {
    const assetName = toPascalCase(asset.name, 'Asset');
    pushText(`// ${assetName} describes an asset stored on the ledger`);
    pushText(`type ${assetName} struct {`);
    asset.fields.forEach((field) => {
      pushText(`\t${field.name} ${field.type} \`json:"${field.jsonTag}"\``);
    });
    pushText(`}`);
    pushText(``);
  });

  if (needsHistoryStruct) {
    pushText(`// HistoryQueryResult describes a single historical modification of an asset`);
    pushText(`type HistoryQueryResult struct {`);
    pushText(`\tRecord    interface{} \`json:"record"\``);
    pushText(`\tTxId      string      \`json:"txId"\``);
    pushText(`\tTimestamp time.Time   \`json:"timestamp"\``);
    pushText(`\tIsDelete  bool        \`json:"isDelete"\``);
    pushText(`}`);
    pushText(``);
  }

  if (needsPaginatedStruct) {
    pushText(`// PaginatedQueryResult holds a page of CouchDB query results and a bookmark`);
    pushText(`type PaginatedQueryResult struct {`);
    pushText(`\tRecords             []interface{} \`json:"records"\``);
    pushText(`\tFetchedRecordsCount int32         \`json:"fetchedRecordsCount"\``);
    pushText(`\tBookmark            string        \`json:"bookmark"\``);
    pushText(`}`);
    pushText(``);
  }

  pushText(`// SmartContract provides functions for managing ledger state`);
  pushText(`type SmartContract struct {`);
  pushText(`\tcontractapi.Contract`);
  pushText(`}`);
  pushText(``);

  // Emit each method block and record exact line ranges
  const functionLocations = {};
  methodBlocks.forEach((mb) => {
    const startLine = lines.length + 1;
    pushText(mb.code);
    const endLine = lines.length;
    functionLocations[mb.nodeId] = { startLine, endLine, fnName: mb.fnName };
    pushText(``);
  });

  // Emit <Asset>Exists helpers
  existsHelpersNeeded.forEach((assetId) => {
    const asset = findAssetById(assets, assetId);
    const assetName = toPascalCase(asset.name, 'Asset');
    const assetVar = toCamelCase(assetName, 'asset');
    pushText(`// ${assetName}Exists returns true when a ${assetName} with the given ID exists in world state`);
    pushText(`func (s *SmartContract) ${assetName}Exists(ctx contractapi.TransactionContextInterface, id string) (bool, error) {`);
    pushText(`\t${assetVar}JSON, err := ctx.GetStub().GetState(id)`);
    pushText(`\tif err != nil {`);
    pushText(`\t\treturn false, fmt.Errorf("failed to read from world state: %w", err)`);
    pushText(`\t}`);
    pushText(`\treturn ${assetVar}JSON != nil, nil`);
    pushText(`}`);
    pushText(``);
  });

  // Emit ECDSA verification helper if needed
  if (needsECDSAHelper) {
    pushText(`func verifyECDSASignature(pubKeyPEM, message, signature []byte) error {`);
    pushText(`\tblock, _ := pem.Decode(pubKeyPEM)`);
    pushText(`\tif block == nil {`);
    pushText(`\t\treturn fmt.Errorf("failed to decode PEM block containing public key")`);
    pushText(`\t}`);
    pushText(`\tpubInterface, err := x509.ParsePKIXPublicKey(block.Bytes)`);
    pushText(`\tif err != nil {`);
    pushText(`\t\treturn fmt.Errorf("failed to parse public key: %w", err)`);
    pushText(`\t}`);
    pushText(`\tecdsaPub, ok := pubInterface.(*ecdsa.PublicKey)`);
    pushText(`\tif !ok {`);
    pushText(`\t\treturn fmt.Errorf("public key is not an ECDSA key")`);
    pushText(`\t}`);
    pushText(`\tdigest := sha256.Sum256(message)`);
    pushText(`\tif !ecdsa.VerifyASN1(ecdsaPub, digest[:], signature) {`);
    pushText(`\t\treturn fmt.Errorf("invalid ECDSA signature")`);
    pushText(`\t}`);
    pushText(`\treturn nil`);
    pushText(`}`);
    pushText(``);
  }

  // main()
  pushText(`func main() {`);
  pushText(`\tchaincode, err := contractapi.NewChaincode(&SmartContract{})`);
  pushText(`\tif err != nil {`);
  pushText(`\t\tfmt.Printf("Error creating ${escapeGoString(chaincodeName)} chaincode: %v\\n", err)`);
  pushText(`\t\treturn`);
  pushText(`\t}`);
  pushText(``);
  pushText(`\tif err := chaincode.Start(); err != nil {`);
  pushText(`\t\tfmt.Printf("Error starting ${escapeGoString(chaincodeName)} chaincode: %v\\n", err)`);
  pushText(`\t}`);
  pushText(`}`);

  return {
    code: lines.join('\n') + '\n',
    functionLocations,
    methods: methodBlocks.map(({ nodeId, fnName }) => ({ nodeId, fnName })),
  };
}
