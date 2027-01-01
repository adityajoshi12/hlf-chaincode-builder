import {
  escapeTsString,
  findAssetById,
  findIdField,
  generateFunctionParams,
  generateSampleValue,
  getConnectedGuards,
  getConnectedPostHooks,
  getReferencedAssets,
  goTypeToTs,
  isNodeAttachedToTransaction,
  parseCustomParams,
  resolveFunctionName,
  sanitizeIdentifier,
  toCamelCase,
  toPascalCase,
} from '../CodeGenUtils';

function renderTsGuardSnippet(guards, needsCryptoImportRef) {
  let out = '';
  let hasCreatorVars = false;

  guards.forEach((g) => {
    const bId = g.data?.blockId;
    const p = g.data?.props || {};

    if (bId === 'checkACL') {
      const attr = escapeTsString(p.attribute || 'role');
      const val = escapeTsString(p.value || 'admin');
      const errMsg = escapeTsString(
        p.errorMessage || `Submitting client lacks required attribute ${attr}=${val}`
      );
      out += `        // Guard (ABAC): Require client attribute '${attr}' === '${val}'\n`;
      out += `        if (!ctx.clientIdentity.assertAttributeValue('${attr}', '${val}')) {\n`;
      out += `            throw new Error('${errMsg}');\n`;
      out += `        }\n\n`;
    } else if (bId === 'checkMSP') {
      const msps = String(p.allowedMSPs || 'Org1MSP')
        .split(',')
        .map((m) => `'${escapeTsString(m.trim())}'`)
        .filter((m) => m !== "''");
      const errMsg = escapeTsString(p.errorMessage || 'Caller MSP is not authorized');
      out += `        // Guard (MSP): Restrict to allowed organizations\n`;
      out += `        const callerMSP = ctx.clientIdentity.getMSPID();\n`;
      out += `        const allowedMSPs = [${msps.join(', ') || "'Org1MSP'"}];\n`;
      out += `        if (!allowedMSPs.includes(callerMSP)) {\n`;
      out += `            throw new Error(\`${errMsg} (got \${callerMSP})\`);\n`;
      out += `        }\n\n`;
    } else if (bId === 'getCreator') {
      if (!hasCreatorVars) {
        hasCreatorVars = true;
        out += `        // Identity: Capture submitting client ID and MSP\n`;
        out += `        const clientID = ctx.clientIdentity.getID();\n`;
        out += `        const creatorMSP = ctx.clientIdentity.getMSPID();\n`;
        out += `        void clientID; void creatorMSP;\n\n`;
      }
    } else if (bId === 'verifySignature') {
      needsCryptoImportRef.current = true;
      const algo = p.algorithm || 'ecdsa';
      out += `        // Guard (Crypto): Verify transient signature (${algo.toUpperCase()})\n`;
      out += `        const transientMap = ctx.stub.getTransient();\n`;
      if (algo === 'sha256') {
        out += `        const payloadBuf = transientMap.get('payload');\n`;
        out += `        const expectedHash = transientMap.get('expectedHash')?.toString('utf8');\n`;
        out += `        if (!payloadBuf || !expectedHash) {\n`;
        out += `            throw new Error("Missing transient 'payload' or 'expectedHash'");\n`;
        out += `        }\n`;
        out += `        const actualHash = crypto.createHash('sha256').update(payloadBuf).digest('hex');\n`;
        out += `        if (actualHash !== expectedHash) {\n`;
        out += `            throw new Error('SHA-256 payload digest mismatch');\n`;
        out += `        }\n\n`;
      } else {
        out += `        const pubKeyBuf = transientMap.get('publicKey');\n`;
        out += `        const sigBuf = transientMap.get('signature');\n`;
        out += `        const payloadBuf = transientMap.get('payload');\n`;
        out += `        if (!pubKeyBuf || !sigBuf || !payloadBuf) {\n`;
        out += `            throw new Error("Missing transient 'publicKey', 'signature', or 'payload'");\n`;
        out += `        }\n`;
        out += `        const verify = crypto.createVerify('SHA256');\n`;
        out += `        verify.update(payloadBuf);\n`;
        out += `        verify.end();\n`;
        out += `        if (!verify.verify(pubKeyBuf.toString('utf8'), sigBuf)) {\n`;
        out += `            throw new Error('Invalid ECDSA signature');\n`;
        out += `        }\n\n`;
      }
    }
  });

  return out;
}

function renderTsPostHooks(hooks, payloadExpr) {
  let out = '';
  hooks.forEach((h) => {
    if (h.data?.blockId !== 'emitEvent') return;
    const p = h.data?.props || {};
    const evtName = escapeTsString(p.eventName || 'ChaincodeEvent');
    const useAssetPayload = p.includeAssetPayload !== false && payloadExpr;
    const staticPayload = escapeTsString(p.payload || '{}');

    out += `        // Post-Hook (Event): Emit '${evtName}'\n`;
    if (useAssetPayload) {
      out += `        ctx.stub.setEvent('${evtName}', ${payloadExpr});\n\n`;
    } else {
      out += `        ctx.stub.setEvent('${evtName}', Buffer.from('${staticPayload}'));\n\n`;
    }
  });
  return out;
}

/**
 * Generates Hyperledger Fabric TypeScript smart contract code (`fabric-contract-api`)
 * with per-node line mappings.
 */
export function generateTypeScriptChaincode({
  chaincodeName = 'MyChaincode',
  chaincodeVersion = '1.0',
  assets = [],
  nodes = [],
  edges = [],
}) {
  const referencedAssets = getReferencedAssets(nodes, assets);
  const existsHelpersNeeded = new Set();
  const needsCryptoImportRef = { current: false };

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
    if (bId === 'verifySignature') {
      needsCryptoImportRef.current = true;
    }
  });

  const methodBlocks = [];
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

    if (bId === 'checkACL' || bId === 'checkMSP') return;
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
    const idJsonKey = idField ? idField.jsonTag || toCamelCase(idField.name, 'id') : 'id';
    const idParam = idField
      ? sanitizeIdentifier(toCamelCase(idJsonKey, 'id'), 'id', 'typescript')
      : 'id';

    let blockCode = '';

    switch (bId) {
      case 'init': {
        const message = escapeTsString(props.message || 'Initializing the chaincode');
        const seedSampleData = props.seedSampleData !== false && asset.fields.length > 0;
        blockCode += `    @Transaction()\n`;
        blockCode += `    public async ${fnName}(ctx: Context): Promise<void> {\n`;
        blockCode += renderTsGuardSnippet(guards, needsCryptoImportRef);
        blockCode += `        console.info('${message}');\n`;
        if (seedSampleData) {
          blockCode += `\n        const ${assetVar}s: ${assetName}[] = [\n`;
          for (let i = 1; i <= 3; i++) {
            blockCode += `            {\n`;
            asset.fields.forEach((field) => {
              const key = field.jsonTag || toCamelCase(field.name, 'field');
              const sampleVal = generateSampleValue(field, i, 'typescript');
              blockCode += `                ${key}: ${sampleVal},\n`;
            });
            blockCode += `            },\n`;
          }
          blockCode += `        ];\n\n`;
          blockCode += `        for (const item of ${assetVar}s) {\n`;
          blockCode += `            await ctx.stub.putState(String(item.${idJsonKey}), Buffer.from(JSON.stringify(item)));\n`;
          blockCode += `        }\n`;
        }
        blockCode += renderTsPostHooks(hooks, null);
        blockCode += `    }\n`;
        break;
      }

      case 'customTx': {
        const parsedParams = parseCustomParams(props.params);
        const paramSig = parsedParams.map((p) => `${p.name}: ${p.tsType}`).join(', ');
        const retType = (props.returnType || 'string').trim();
        const tsRet = retType === 'void' || retType === 'error' ? 'void' : goTypeToTs(retType);
        const txDec = props.readOnly ? '@Transaction(false)' : '@Transaction()';

        blockCode += `    ${txDec}\n`;
        blockCode += `    public async ${fnName}(ctx: Context${paramSig ? `, ${paramSig}` : ''}): Promise<${tsRet}> {\n`;
        blockCode += renderTsGuardSnippet(guards, needsCryptoImportRef);
        if (props.bodyNote) {
          blockCode += `        // ${props.bodyNote}\n`;
        }
        if (parsedParams.length > 0 && !props.readOnly) {
          const k = parsedParams[0].name;
          const v = parsedParams[1]?.name || k;
          blockCode += `        await ctx.stub.putState(String(${k}), Buffer.from(String(${v})));\n`;
        } else if (parsedParams.length > 0 && props.readOnly) {
          const k = parsedParams[0].name;
          blockCode += `        const data = await ctx.stub.getState(String(${k}));\n`;
          blockCode += `        void data;\n`;
        }
        blockCode += renderTsPostHooks(
          hooks,
          parsedParams[1] ? `Buffer.from(String(${parsedParams[1].name}))` : null
        );
        if (tsRet === 'string') {
          blockCode += `        return ${parsedParams[0] ? `String(${parsedParams[0].name})` : "''"};\n`;
        } else if (tsRet === 'number') {
          blockCode += `        return 0;\n`;
        } else if (tsRet === 'boolean') {
          blockCode += `        return true;\n`;
        }
        blockCode += `    }\n`;
        break;
      }

      case 'createAsset': {
        const { paramList, structInitializers } = generateFunctionParams(asset.fields, 'typescript');
        const checkExists = props.checkExists !== false;
        blockCode += `    @Transaction()\n`;
        blockCode += `    public async ${fnName}(ctx: Context${paramList.length ? `, ${paramList.join(', ')}` : ''}): Promise<void> {\n`;
        blockCode += renderTsGuardSnippet(guards, needsCryptoImportRef);
        if (checkExists) {
          blockCode += `        const exists = await this.${assetName}Exists(ctx, String(${idParam}));\n`;
          blockCode += `        if (exists) {\n            throw new Error(\`The ${assetName.toLowerCase()} \${${idParam}} already exists\`);\n        }\n\n`;
        }
        blockCode += `        const ${assetVar}: ${assetName} = {\n`;
        structInitializers.forEach((line) => {
          blockCode += `${line}\n`;
        });
        blockCode += `        };\n`;
        blockCode += `        const payload = Buffer.from(JSON.stringify(${assetVar}));\n`;
        blockCode += `        await ctx.stub.putState(String(${idParam}), payload);\n`;
        blockCode += renderTsPostHooks(hooks, 'payload');
        blockCode += `    }\n`;
        break;
      }

      case 'readAsset': {
        blockCode += `    @Transaction(false)\n`;
        blockCode += `    public async ${fnName}(ctx: Context, id: string): Promise<string> {\n`;
        blockCode += renderTsGuardSnippet(guards, needsCryptoImportRef);
        blockCode += `        const ${assetVar}JSON = await ctx.stub.getState(id);\n`;
        blockCode += `        if (!${assetVar}JSON || ${assetVar}JSON.length === 0) {\n`;
        blockCode += `            throw new Error(\`The ${assetName.toLowerCase()} \${id} does not exist\`);\n`;
        blockCode += `        }\n`;
        blockCode += renderTsPostHooks(hooks, `${assetVar}JSON`);
        blockCode += `        return ${assetVar}JSON.toString();\n`;
        blockCode += `    }\n`;
        break;
      }

      case 'updateAsset': {
        const { paramList, structInitializers } = generateFunctionParams(asset.fields, 'typescript');
        blockCode += `    @Transaction()\n`;
        blockCode += `    public async ${fnName}(ctx: Context${paramList.length ? `, ${paramList.join(', ')}` : ''}): Promise<void> {\n`;
        blockCode += renderTsGuardSnippet(guards, needsCryptoImportRef);
        blockCode += `        const exists = await this.${assetName}Exists(ctx, String(${idParam}));\n`;
        blockCode += `        if (!exists) {\n            throw new Error(\`The ${assetName.toLowerCase()} \${${idParam}} does not exist\`);\n        }\n\n`;
        blockCode += `        const updated${assetName}: ${assetName} = {\n`;
        structInitializers.forEach((line) => {
          blockCode += `${line}\n`;
        });
        blockCode += `        };\n`;
        blockCode += `        const payload = Buffer.from(JSON.stringify(updated${assetName}));\n`;
        blockCode += `        await ctx.stub.putState(String(${idParam}), payload);\n`;
        blockCode += renderTsPostHooks(hooks, 'payload');
        blockCode += `    }\n`;
        break;
      }

      case 'deleteAsset': {
        blockCode += `    @Transaction()\n`;
        blockCode += `    public async ${fnName}(ctx: Context, id: string): Promise<void> {\n`;
        blockCode += renderTsGuardSnippet(guards, needsCryptoImportRef);
        blockCode += `        const exists = await this.${assetName}Exists(ctx, id);\n`;
        blockCode += `        if (!exists) {\n            throw new Error(\`The ${assetName.toLowerCase()} \${id} does not exist\`);\n        }\n`;
        blockCode += `        await ctx.stub.deleteState(id);\n`;
        blockCode += renderTsPostHooks(hooks, `Buffer.from(id)`);
        blockCode += `    }\n`;
        break;
      }

      case 'transferAsset': {
        const ownerFieldName = props.ownerField || 'Owner';
        const ownerField =
          asset.fields.find((f) => f.name === ownerFieldName) ||
          asset.fields.find((f) => f.name.toLowerCase().includes('owner')) ||
          { name: ownerFieldName, jsonTag: 'owner' };
        const ownerJsonKey = ownerField.jsonTag || toCamelCase(ownerField.name, 'owner');

        blockCode += `    @Transaction()\n`;
        blockCode += `    public async ${fnName}(ctx: Context, id: string, newOwner: string): Promise<string> {\n`;
        blockCode += renderTsGuardSnippet(guards, needsCryptoImportRef);
        blockCode += `        const ${assetVar}Bytes = await ctx.stub.getState(id);\n`;
        blockCode += `        if (!${assetVar}Bytes || ${assetVar}Bytes.length === 0) {\n`;
        blockCode += `            throw new Error(\`The ${assetName.toLowerCase()} \${id} does not exist\`);\n`;
        blockCode += `        }\n`;
        blockCode += `        const ${assetVar}: ${assetName} = JSON.parse(${assetVar}Bytes.toString());\n`;
        blockCode += `        const oldOwner = String(${assetVar}.${ownerJsonKey});\n`;
        blockCode += `        ${assetVar}.${ownerJsonKey} = newOwner;\n`;
        blockCode += `        const payload = Buffer.from(JSON.stringify(${assetVar}));\n`;
        blockCode += `        await ctx.stub.putState(id, payload);\n`;
        blockCode += renderTsPostHooks(hooks, 'payload');
        blockCode += `        return oldOwner;\n`;
        blockCode += `    }\n`;
        break;
      }

      case 'query': {
        blockCode += `    @Transaction(false)\n`;
        blockCode += `    public async ${fnName}(ctx: Context): Promise<string> {\n`;
        blockCode += renderTsGuardSnippet(guards, needsCryptoImportRef);
        blockCode += `        const allResults: ${assetName}[] = [];\n`;
        blockCode += `        const iterator = await ctx.stub.getStateByRange('', '');\n`;
        blockCode += `        let result = await iterator.next();\n`;
        blockCode += `        while (!result.done) {\n`;
        blockCode += `            const strValue = Buffer.from(result.value.value.toString()).toString('utf8');\n`;
        blockCode += `            try {\n`;
        blockCode += `                allResults.push(JSON.parse(strValue));\n`;
        blockCode += `            } catch {\n                // Skip non-JSON records\n            }\n`;
        blockCode += `            result = await iterator.next();\n`;
        blockCode += `        }\n`;
        blockCode += `        await iterator.close();\n`;
        blockCode += `        return JSON.stringify(allResults);\n`;
        blockCode += `    }\n`;
        break;
      }

      case 'getHistory': {
        blockCode += `    @Transaction(false)\n`;
        blockCode += `    public async ${fnName}(ctx: Context, id: string): Promise<string> {\n`;
        blockCode += renderTsGuardSnippet(guards, needsCryptoImportRef);
        blockCode += `        const iterator = await ctx.stub.getHistoryForKey(id);\n`;
        blockCode += `        const history: Array<Record<string, unknown>> = [];\n`;
        blockCode += `        let res = await iterator.next();\n`;
        blockCode += `        while (!res.done) {\n`;
        blockCode += `            const valueStr = res.value.value.toString('utf8');\n`;
        blockCode += `            history.push({\n`;
        blockCode += `                txId: res.value.txId,\n`;
        blockCode += `                timestamp: res.value.timestamp,\n`;
        blockCode += `                isDelete: res.value.isDelete,\n`;
        blockCode += `                record: valueStr ? JSON.parse(valueStr) : null,\n`;
        blockCode += `            });\n`;
        blockCode += `            res = await iterator.next();\n`;
        blockCode += `        }\n`;
        blockCode += `        await iterator.close();\n`;
        blockCode += `        return JSON.stringify(history);\n`;
        blockCode += `    }\n`;
        break;
      }

      case 'richQuery': {
        const queryField = escapeTsString(props.queryField || 'owner');
        const operator = props.operator || '$eq';
        const customSelector = (props.customSelector || '').trim();
        const usePagination = Boolean(props.usePagination);

        blockCode += `    @Transaction(false)\n`;
        if (usePagination) {
          blockCode += `    public async ${fnName}(ctx: Context, filterValue: string, pageSize: number, bookmark: string): Promise<string> {\n`;
          blockCode += renderTsGuardSnippet(guards, needsCryptoImportRef);
          if (customSelector) {
            blockCode += `        const queryString = '${escapeTsString(customSelector)}';\n`;
          } else {
            blockCode += `        const queryString = JSON.stringify({ selector: { '${queryField}': { '${operator}': filterValue } } });\n`;
          }
          blockCode += `        const { iterator, metadata } = await ctx.stub.getQueryResultWithPagination(queryString, pageSize, bookmark);\n`;
          blockCode += `        const records: ${assetName}[] = [];\n`;
          blockCode += `        let res = await iterator.next();\n`;
          blockCode += `        while (!res.done) {\n`;
          blockCode += `            records.push(JSON.parse(res.value.value.toString('utf8')));\n`;
          blockCode += `            res = await iterator.next();\n`;
          blockCode += `        }\n`;
          blockCode += `        await iterator.close();\n`;
          blockCode += `        return JSON.stringify({ records, fetchedRecordsCount: metadata.fetchedRecordsCount, bookmark: metadata.bookmark });\n`;
          blockCode += `    }\n`;
        } else {
          blockCode += `    public async ${fnName}(ctx: Context, filterValue: string): Promise<string> {\n`;
          blockCode += renderTsGuardSnippet(guards, needsCryptoImportRef);
          if (customSelector) {
            blockCode += `        const queryString = '${escapeTsString(customSelector)}';\n`;
          } else {
            blockCode += `        const queryString = JSON.stringify({ selector: { '${queryField}': { '${operator}': filterValue } } });\n`;
          }
          blockCode += `        const iterator = await ctx.stub.getQueryResult(queryString);\n`;
          blockCode += `        const records: ${assetName}[] = [];\n`;
          blockCode += `        let res = await iterator.next();\n`;
          blockCode += `        while (!res.done) {\n`;
          blockCode += `            records.push(JSON.parse(res.value.value.toString('utf8')));\n`;
          blockCode += `            res = await iterator.next();\n`;
          blockCode += `        }\n`;
          blockCode += `        await iterator.close();\n`;
          blockCode += `        return JSON.stringify(records);\n`;
          blockCode += `    }\n`;
        }
        break;
      }

      case 'putState': {
        const keyParam = sanitizeIdentifier(props.keyParam || 'key', 'key', 'typescript');
        const valParam = sanitizeIdentifier(props.valueParam || 'value', 'value', 'typescript');
        blockCode += `    @Transaction()\n`;
        blockCode += `    public async ${fnName}(ctx: Context, ${keyParam}: string, ${valParam}: string): Promise<void> {\n`;
        blockCode += renderTsGuardSnippet(guards, needsCryptoImportRef);
        blockCode += `        await ctx.stub.putState(${keyParam}, Buffer.from(${valParam}));\n`;
        blockCode += renderTsPostHooks(hooks, `Buffer.from(${valParam})`);
        blockCode += `    }\n`;
        break;
      }

      case 'getState': {
        const keyParam = sanitizeIdentifier(props.keyParam || 'key', 'key', 'typescript');
        blockCode += `    @Transaction(false)\n`;
        blockCode += `    public async ${fnName}(ctx: Context, ${keyParam}: string): Promise<string> {\n`;
        blockCode += renderTsGuardSnippet(guards, needsCryptoImportRef);
        blockCode += `        const bytes = await ctx.stub.getState(${keyParam});\n`;
        blockCode += `        if (!bytes || bytes.length === 0) {\n            throw new Error(\`Key \${${keyParam}} does not exist\`);\n        }\n`;
        blockCode += `        return bytes.toString('utf8');\n`;
        blockCode += `    }\n`;
        break;
      }

      case 'delState': {
        const keyParam = sanitizeIdentifier(props.keyParam || 'key', 'key', 'typescript');
        blockCode += `    @Transaction()\n`;
        blockCode += `    public async ${fnName}(ctx: Context, ${keyParam}: string): Promise<void> {\n`;
        blockCode += renderTsGuardSnippet(guards, needsCryptoImportRef);
        blockCode += `        await ctx.stub.deleteState(${keyParam});\n`;
        blockCode += renderTsPostHooks(hooks, `Buffer.from(${keyParam})`);
        blockCode += `    }\n`;
        break;
      }

      case 'getStateByRange': {
        const startParam = sanitizeIdentifier(props.startKeyParam || 'startKey', 'startKey', 'typescript');
        const endParam = sanitizeIdentifier(props.endKeyParam || 'endKey', 'endKey', 'typescript');
        blockCode += `    @Transaction(false)\n`;
        blockCode += `    public async ${fnName}(ctx: Context, ${startParam}: string, ${endParam}: string): Promise<string> {\n`;
        blockCode += renderTsGuardSnippet(guards, needsCryptoImportRef);
        blockCode += `        const iterator = await ctx.stub.getStateByRange(${startParam}, ${endParam});\n`;
        blockCode += `        const results: Record<string, string> = {};\n`;
        blockCode += `        let res = await iterator.next();\n`;
        blockCode += `        while (!res.done) {\n`;
        blockCode += `            results[res.value.key] = res.value.value.toString('utf8');\n`;
        blockCode += `            res = await iterator.next();\n`;
        blockCode += `        }\n`;
        blockCode += `        await iterator.close();\n`;
        blockCode += `        return JSON.stringify(results);\n`;
        blockCode += `    }\n`;
        break;
      }

      case 'createCompositeKey': {
        const objectType = escapeTsString(props.objectType || 'owner~asset');
        const attrs = String(props.attributes || 'owner,id')
          .split(',')
          .map((a) => sanitizeIdentifier(a.trim(), 'attr', 'typescript'))
          .filter(Boolean);
        const paramSig = attrs.map((a) => `${a}: string`).join(', ');
        const operation = props.operation || 'put';

        if (operation === 'queryByPartial') {
          blockCode += `    @Transaction(false)\n`;
          blockCode += `    public async ${fnName}(ctx: Context, ${attrs[0] || 'prefix'}: string): Promise<string> {\n`;
          blockCode += renderTsGuardSnippet(guards, needsCryptoImportRef);
          blockCode += `        const iterator = await ctx.stub.getStateByPartialCompositeKey('${objectType}', [${attrs[0] || 'prefix'}]);\n`;
          blockCode += `        const keys: string[] = [];\n`;
          blockCode += `        let res = await iterator.next();\n`;
          blockCode += `        while (!res.done) {\n`;
          blockCode += `            const split = ctx.stub.splitCompositeKey(res.value.key);\n`;
          blockCode += `            if (split.attributes.length > 0) {\n`;
          blockCode += `                keys.push(split.attributes[split.attributes.length - 1]);\n`;
          blockCode += `            }\n`;
          blockCode += `            res = await iterator.next();\n`;
          blockCode += `        }\n`;
          blockCode += `        await iterator.close();\n`;
          blockCode += `        return JSON.stringify(keys);\n`;
          blockCode += `    }\n`;
        } else {
          blockCode += `    @Transaction()\n`;
          blockCode += `    public async ${fnName}(ctx: Context${paramSig ? `, ${paramSig}` : ''}): Promise<string> {\n`;
          blockCode += renderTsGuardSnippet(guards, needsCryptoImportRef);
          blockCode += `        const compositeKey = ctx.stub.createCompositeKey('${objectType}', [${attrs.join(', ')}]);\n`;
          blockCode += `        await ctx.stub.putState(compositeKey, Buffer.from([0x00]));\n`;
          blockCode += renderTsPostHooks(hooks, 'Buffer.from(compositeKey)');
          blockCode += `        return compositeKey;\n`;
          blockCode += `    }\n`;
        }
        break;
      }

      case 'putPrivateData': {
        const collection = escapeTsString(props.collectionName || 'collectionOrg1Private');
        const transientKey = escapeTsString(props.transientKey || 'asset_properties');
        blockCode += `    @Transaction()\n`;
        blockCode += `    public async ${fnName}(ctx: Context): Promise<void> {\n`;
        blockCode += renderTsGuardSnippet(guards, needsCryptoImportRef);
        blockCode += `        const transientMap = ctx.stub.getTransient();\n`;
        blockCode += `        const transientBytes = transientMap.get('${transientKey}');\n`;
        blockCode += `        if (!transientBytes || transientBytes.length === 0) {\n`;
        blockCode += `            throw new Error("Transient key '${transientKey}' not found");\n`;
        blockCode += `        }\n`;
        blockCode += `        const ${assetVar}: ${assetName} = JSON.parse(transientBytes.toString('utf8'));\n`;
        blockCode += `        const key = String(${assetVar}.${idJsonKey});\n`;
        blockCode += `        await ctx.stub.putPrivateData('${collection}', key, Buffer.from(JSON.stringify(${assetVar})));\n`;
        blockCode += renderTsPostHooks(hooks, 'Buffer.from(key)');
        blockCode += `    }\n`;
        break;
      }

      case 'getPrivateData': {
        const collection = escapeTsString(props.collectionName || 'collectionOrg1Private');
        const hashOnly = Boolean(props.hashOnly);
        blockCode += `    @Transaction(false)\n`;
        blockCode += `    public async ${fnName}(ctx: Context, id: string): Promise<string> {\n`;
        blockCode += renderTsGuardSnippet(guards, needsCryptoImportRef);
        if (hashOnly) {
          blockCode += `        const hashBytes = await ctx.stub.getPrivateDataHash('${collection}', id);\n`;
          blockCode += `        if (!hashBytes || hashBytes.length === 0) {\n`;
          blockCode += `            throw new Error(\`Private data hash for \${id} does not exist\`);\n`;
          blockCode += `        }\n`;
          blockCode += `        return Buffer.from(hashBytes).toString('hex');\n`;
        } else {
          blockCode += `        const data = await ctx.stub.getPrivateData('${collection}', id);\n`;
          blockCode += `        if (!data || data.length === 0) {\n`;
          blockCode += `            throw new Error(\`Private ${assetName.toLowerCase()} \${id} does not exist\`);\n`;
          blockCode += `        }\n`;
          blockCode += `        return data.toString('utf8');\n`;
        }
        blockCode += `    }\n`;
        break;
      }

      case 'getCreator': {
        blockCode += `    @Transaction(false)\n`;
        blockCode += `    public async ${fnName}(ctx: Context): Promise<string> {\n`;
        blockCode += `        return JSON.stringify({\n`;
        blockCode += `            clientID: ctx.clientIdentity.getID(),\n`;
        blockCode += `            mspID: ctx.clientIdentity.getMSPID(),\n`;
        blockCode += `        });\n`;
        blockCode += `    }\n`;
        break;
      }

      case 'verifySignature': {
        const algo = props.algorithm || 'ecdsa';
        blockCode += `    @Transaction(false)\n`;
        if (algo === 'sha256') {
          blockCode += `    public async ${fnName}(_ctx: Context, payload: string, expectedHexDigest: string): Promise<boolean> {\n`;
          blockCode += `        const actual = crypto.createHash('sha256').update(payload).digest('hex');\n`;
          blockCode += `        return actual === expectedHexDigest;\n`;
          blockCode += `    }\n`;
        } else {
          blockCode += `    public async ${fnName}(_ctx: Context, publicKeyPEM: string, payload: string, signatureHex: string): Promise<boolean> {\n`;
          blockCode += `        const verify = crypto.createVerify('SHA256');\n`;
          blockCode += `        verify.update(payload);\n`;
          blockCode += `        verify.end();\n`;
          blockCode += `        return verify.verify(publicKeyPEM, Buffer.from(signatureHex, 'hex'));\n`;
          blockCode += `    }\n`;
        }
        break;
      }

      case 'emitEvent': {
        const evtName = escapeTsString(props.eventName || 'CustomEvent');
        const defaultPayload = escapeTsString(props.payload || '{}');
        blockCode += `    @Transaction()\n`;
        blockCode += `    public async ${fnName}(ctx: Context, payload = '${defaultPayload}'): Promise<void> {\n`;
        blockCode += `        ctx.stub.setEvent('${evtName}', Buffer.from(payload));\n`;
        blockCode += `    }\n`;
        break;
      }

      default:
        return;
    }

    methodBlocks.push({ nodeId: node.id, fnName, code: blockCode });
  });

  const lines = [];
  const pushText = (text) => {
    const split = text.split('\n');
    if (split[split.length - 1] === '') split.pop();
    lines.push(...split);
  };

  const contractClassName = `${toPascalCase(chaincodeName, 'MyChaincode')}Contract`;

  pushText(`// Generated Chaincode: ${chaincodeName} v${chaincodeVersion}`);
  pushText(`// Target: Hyperledger Fabric Contract API (TypeScript)`);
  pushText(`import { Context, Contract, Info, Transaction } from 'fabric-contract-api';`);
  if (needsCryptoImportRef.current) {
    pushText(`import * as crypto from 'crypto';`);
  }
  pushText(``);

  referencedAssets.forEach((asset) => {
    const assetName = toPascalCase(asset.name, 'Asset');
    pushText(`export interface ${assetName} {`);
    asset.fields.forEach((field) => {
      const key = field.jsonTag || toCamelCase(field.name, 'field');
      pushText(`    ${key}: ${goTypeToTs(field.type)};`);
    });
    pushText(`}`);
    pushText(``);
  });

  pushText(`@Info({ title: '${escapeTsString(chaincodeName)}', description: 'Smart contract v${escapeTsString(chaincodeVersion)}' })`);
  pushText(`export class ${contractClassName} extends Contract {`);
  pushText(``);

  const functionLocations = {};
  methodBlocks.forEach((mb) => {
    const startLine = lines.length + 1;
    pushText(mb.code);
    const endLine = lines.length;
    functionLocations[mb.nodeId] = { startLine, endLine, fnName: mb.fnName };
    pushText(``);
  });

  existsHelpersNeeded.forEach((assetId) => {
    const asset = findAssetById(assets, assetId);
    const assetName = toPascalCase(asset.name, 'Asset');
    pushText(`    @Transaction(false)`);
    pushText(`    public async ${assetName}Exists(ctx: Context, id: string): Promise<boolean> {`);
    pushText(`        const assetJSON = await ctx.stub.getState(id);`);
    pushText(`        return Boolean(assetJSON && assetJSON.length > 0);`);
    pushText(`    }`);
    pushText(``);
  });

  pushText(`}`);

  return {
    code: lines.join('\n') + '\n',
    functionLocations,
    methods: methodBlocks.map(({ nodeId, fnName }) => ({ nodeId, fnName })),
  };
}
