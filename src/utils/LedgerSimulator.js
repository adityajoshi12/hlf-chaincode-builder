import {
  findAssetById,
  findIdField,
  generateSampleRawValue,
  getConnectedGuards,
  getConnectedPostHooks,
  isNodeAttachedToTransaction,
  parseCustomParams,
  resolveFunctionName,
  toCamelCase,
} from './CodeGenUtils';

function simpleHashHex(input) {
  // Deterministic lightweight SHA-like hex digest (works synchronously in browser & Node tests)
  const str = String(input ?? '');
  let h1 = 0xdeadbeef ^ str.length;
  let h2 = 0x41c6ce57 ^ str.length;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const part1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const part2 = (h2 >>> 0).toString(16).padStart(8, '0');
  return `${part1}${part2}${part1}${part2}${part1}${part2}${part1}${part2}`;
}

function coerceFieldValue(raw, type) {
  if (raw === undefined || raw === null) return '';
  switch (type) {
    case 'int':
      return Number.isNaN(parseInt(raw, 10)) ? 0 : parseInt(raw, 10);
    case 'float64':
      return Number.isNaN(parseFloat(raw)) ? 0 : parseFloat(raw);
    case 'bool':
      return raw === true || String(raw).toLowerCase() === 'true';
    case '[]string':
      if (Array.isArray(raw)) return raw;
      try {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      } catch {
        // Fallback to comma-separated
      }
      return String(raw)
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
    case 'map[string]string':
      if (typeof raw === 'object') return raw;
      try {
        return JSON.parse(raw);
      } catch {
        return { value: String(raw) };
      }
    default:
      return String(raw);
  }
}

/**
 * Inspects the project graph and returns metadata for every callable transaction
 * so the Simulator UI can render typed invocation forms automatically.
 */
export function getCallableFunctions({ assets = [], nodes = [], edges = [] }) {
  const usedNames = new Set();
  const callables = [];

  nodes.forEach((node) => {
    const bId = node.data?.blockId;
    const props = node.data?.props || {};
    const attached = isNodeAttachedToTransaction(node.id, nodes, edges);

    if (bId === 'checkACL' || bId === 'checkMSP') return;
    if ((bId === 'getCreator' || bId === 'verifySignature' || bId === 'emitEvent') && attached) {
      return;
    }

    const baseName = resolveFunctionName(node, assets);
    if (!baseName) return;
    let fnName = baseName;
    let counter = 2;
    while (usedNames.has(fnName)) {
      fnName = `${baseName}${counter++}`;
    }
    usedNames.add(fnName);

    const asset = findAssetById(assets, props.assetId);
    const guards = getConnectedGuards(node.id, nodes, edges);
    const hooks = getConnectedPostHooks(node.id, nodes, edges);
    const needsTransientSig = guards.some((g) => g.data?.blockId === 'verifySignature');

    let params = [];
    let isQuery = false;
    let usesTransient = needsTransientSig;
    let transientKey = '';

    switch (bId) {
      case 'init':
        params = [];
        break;
      case 'createAsset':
      case 'updateAsset':
        params = asset.fields.map((f, idx) => ({
          name: f.jsonTag || toCamelCase(f.name, `field${idx}`),
          label: f.name,
          type: f.type,
          defaultValue: String(
            typeof generateSampleRawValue(f, 1) === 'object'
              ? JSON.stringify(generateSampleRawValue(f, 1))
              : generateSampleRawValue(f, 1)
          ),
        }));
        break;
      case 'readAsset':
      case 'getHistory':
        isQuery = true;
        params = [{ name: 'id', label: 'Asset ID', type: 'string', defaultValue: 'asset1' }];
        break;
      case 'deleteAsset':
        params = [{ name: 'id', label: 'Asset ID', type: 'string', defaultValue: 'asset1' }];
        break;
      case 'transferAsset':
        params = [
          { name: 'id', label: 'Asset ID', type: 'string', defaultValue: 'asset1' },
          { name: 'newOwner', label: 'New Owner', type: 'string', defaultValue: 'Bob' },
        ];
        break;
      case 'query':
        isQuery = true;
        params = [];
        break;
      case 'richQuery':
        isQuery = true;
        params = [
          { name: 'filterValue', label: `Filter (${props.queryField || 'owner'})`, type: 'string', defaultValue: 'User1' },
        ];
        if (props.usePagination) {
          params.push({ name: 'pageSize', label: 'Page Size', type: 'int', defaultValue: '10' });
          params.push({ name: 'bookmark', label: 'Bookmark', type: 'string', defaultValue: '' });
        }
        break;
      case 'putState':
        params = [
          { name: props.keyParam || 'key', label: 'Key', type: 'string', defaultValue: 'k1' },
          { name: props.valueParam || 'value', label: 'Value', type: 'string', defaultValue: 'hello' },
        ];
        break;
      case 'getState':
        isQuery = true;
        params = [{ name: props.keyParam || 'key', label: 'Key', type: 'string', defaultValue: 'k1' }];
        break;
      case 'delState':
        params = [{ name: props.keyParam || 'key', label: 'Key', type: 'string', defaultValue: 'k1' }];
        break;
      case 'getStateByRange':
        isQuery = true;
        params = [
          { name: props.startKeyParam || 'startKey', label: 'Start Key', type: 'string', defaultValue: '' },
          { name: props.endKeyParam || 'endKey', label: 'End Key', type: 'string', defaultValue: '' },
        ];
        break;
      case 'createCompositeKey': {
        const attrs = String(props.attributes || 'owner,id')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
        if (props.operation === 'queryByPartial') {
          isQuery = true;
          params = [{ name: attrs[0] || 'prefix', label: attrs[0] || 'Prefix', type: 'string', defaultValue: 'User1' }];
        } else {
          params = attrs.map((a) => ({
            name: a,
            label: a,
            type: 'string',
            defaultValue: a === 'id' ? 'asset1' : 'User1',
          }));
        }
        break;
      }
      case 'putPrivateData': {
        usesTransient = true;
        transientKey = props.transientKey || 'asset_properties';
        const sampleObj = {};
        asset.fields.forEach((f) => {
          sampleObj[f.jsonTag || toCamelCase(f.name)] = generateSampleRawValue(f, 1);
        });
        params = [
          {
            name: transientKey,
            label: `Transient JSON (${transientKey})`,
            type: 'json',
            defaultValue: JSON.stringify(sampleObj, null, 2),
          },
        ];
        break;
      }
      case 'getPrivateData':
        isQuery = true;
        params = [{ name: 'id', label: 'Private Asset ID', type: 'string', defaultValue: 'asset1' }];
        break;
      case 'getCreator':
        isQuery = true;
        params = [];
        break;
      case 'verifySignature':
        isQuery = true;
        if ((props.algorithm || 'ecdsa') === 'sha256') {
          params = [
            { name: 'payload', label: 'Payload', type: 'string', defaultValue: 'hello' },
            { name: 'expectedHexDigest', label: 'Expected Digest', type: 'string', defaultValue: simpleHashHex('hello') },
          ];
        } else {
          params = [
            { name: 'publicKeyPEM', label: 'Public Key PEM', type: 'string', defaultValue: '-----BEGIN PUBLIC KEY-----' },
            { name: 'payload', label: 'Payload', type: 'string', defaultValue: 'hello' },
            { name: 'signatureHex', label: 'Signature Hex', type: 'string', defaultValue: 'deadbeef' },
          ];
        }
        break;
      case 'emitEvent':
        params = [{ name: 'payload', label: 'Event Payload', type: 'string', defaultValue: props.payload || '{"status":"ok"}' }];
        break;
      case 'customTx': {
        isQuery = Boolean(props.readOnly);
        const parsed = parseCustomParams(props.params);
        params = parsed.map((p) => ({
          name: p.name,
          label: p.name,
          type: p.type,
          defaultValue: p.type === 'int' ? '100' : `sample_${p.name}`,
        }));
        break;
      }
      default:
        break;
    }

    callables.push({
      nodeId: node.id,
      blockId: bId,
      fnName,
      isQuery,
      asset,
      props,
      params,
      usesTransient,
      transientKey,
      guards: guards.map((g) => ({ id: g.id, blockId: g.data?.blockId, props: g.data?.props || {} })),
      hooks: hooks.map((h) => ({ id: h.id, blockId: h.data?.blockId, props: h.data?.props || {} })),
    });
  });

  return callables;
}

/**
 * Stateful in-memory Hyperledger Fabric Ledger Simulator.
 */
export class LedgerSimulator {
  constructor() {
    this.reset();
  }

  reset() {
    this.blockNumber = 0;
    this.txCounter = 0;
    this.worldState = {}; // key -> { value, version, txId, updatedAt }
    this.privateData = {}; // collection -> { key -> { value, hash, txId, updatedAt } }
    this.keyHistory = {}; // key -> Array<{ txId, timestamp, value, isDelete, mspId, clientId }>
    this.txLog = [];
    this.events = [];
  }

  getSnapshot() {
    return {
      blockNumber: this.blockNumber,
      worldState: { ...this.worldState },
      privateData: JSON.parse(JSON.stringify(this.privateData)),
      keyHistory: JSON.parse(JSON.stringify(this.keyHistory)),
      txLog: [...this.txLog],
      events: [...this.events],
    };
  }

  _nextTxMeta() {
    this.txCounter += 1;
    this.blockNumber += 1;
    return {
      txId: `tx_${String(this.txCounter).padStart(4, '0')}_${simpleHashHex(`${this.txCounter}:${Date.now()}`).slice(0, 8)}`,
      blockNumber: this.blockNumber,
      timestamp: new Date().toISOString(),
    };
  }

  _putWorldState(key, value, meta, caller) {
    const prev = this.worldState[key];
    const version = prev ? prev.version + 1 : 1;
    this.worldState[key] = {
      value,
      version,
      txId: meta.txId,
      updatedAt: meta.timestamp,
    };
    if (!this.keyHistory[key]) this.keyHistory[key] = [];
    this.keyHistory[key].push({
      txId: meta.txId,
      timestamp: meta.timestamp,
      value,
      isDelete: false,
      mspId: caller.mspId,
      clientId: caller.clientId,
    });
  }

  _delWorldState(key, meta, caller) {
    delete this.worldState[key];
    if (!this.keyHistory[key]) this.keyHistory[key] = [];
    this.keyHistory[key].push({
      txId: meta.txId,
      timestamp: meta.timestamp,
      value: null,
      isDelete: true,
      mspId: caller.mspId,
      clientId: caller.clientId,
    });
  }

  _checkGuards(guards, caller, transientMap = {}) {
    for (const guard of guards) {
      const p = guard.props || {};
      if (guard.blockId === 'checkACL') {
        const attr = p.attribute || 'role';
        const expected = p.value || 'admin';
        const actual = caller.attributes?.[attr];
        if (actual !== expected) {
          throw new Error(
            p.errorMessage || `ABAC check failed: attribute "${attr}" must be "${expected}" (got "${actual ?? 'unset'}")`
          );
        }
      } else if (guard.blockId === 'checkMSP') {
        const allowed = String(p.allowedMSPs || 'Org1MSP')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
        if (!allowed.includes(caller.mspId)) {
          throw new Error(
            `${p.errorMessage || 'MSP access denied'} (got ${caller.mspId}, allowed: ${allowed.join(', ')})`
          );
        }
      } else if (guard.blockId === 'verifySignature') {
        const algo = p.algorithm || 'ecdsa';
        if (algo === 'sha256') {
          if (!transientMap.payload || !transientMap.expectedHash) {
            throw new Error("Signature guard failed: missing transient 'payload' or 'expectedHash'");
          }
          if (simpleHashHex(transientMap.payload) !== transientMap.expectedHash) {
            throw new Error('Signature guard failed: SHA-256 digest mismatch');
          }
        } else {
          if (!transientMap.publicKey || !transientMap.signature || !transientMap.payload) {
            throw new Error("Signature guard failed: missing transient 'publicKey', 'signature', or 'payload'");
          }
        }
      }
    }
  }

  _emitPostHooks(hooks, payloadVal, meta) {
    const emitted = [];
    for (const hook of hooks) {
      if (hook.blockId !== 'emitEvent') continue;
      const p = hook.props || {};
      const name = p.eventName || 'ChaincodeEvent';
      const payload =
        p.includeAssetPayload !== false && payloadVal !== undefined && payloadVal !== null
          ? typeof payloadVal === 'string'
            ? payloadVal
            : JSON.stringify(payloadVal)
          : p.payload || '{}';
      const evt = {
        id: `evt_${this.events.length + 1}`,
        name,
        payload,
        txId: meta.txId,
        blockNumber: meta.blockNumber,
        timestamp: meta.timestamp,
      };
      this.events.unshift(evt);
      emitted.push(evt);
    }
    return emitted;
  }

  /**
   * Invoke a callable function metadata object with user arguments & mock caller identity.
   */
  invoke(callable, args = {}, caller = { mspId: 'Org1MSP', clientId: 'x509::CN=alice,OU=client', attributes: { role: 'admin' } }, transientMap = {}) {
    const meta = this._nextTxMeta();
    const bId = callable.blockId;
    const props = callable.props || {};
    const asset = callable.asset;
    const idField = findIdField(asset?.fields || []);
    const idKey = idField ? idField.jsonTag || toCamelCase(idField.name, 'id') : 'id';

    try {
      this._checkGuards(callable.guards || [], caller, transientMap);

      let result = null;
      let eventPayload = null;

      switch (bId) {
        case 'init': {
          const seeded = [];
          if (props.seedSampleData !== false && asset?.fields?.length > 0) {
            for (let i = 1; i <= 3; i++) {
              const obj = {};
              asset.fields.forEach((f) => {
                obj[f.jsonTag || toCamelCase(f.name)] = generateSampleRawValue(f, i);
              });
              const k = String(obj[idKey]);
              this._putWorldState(k, obj, meta, caller);
              seeded.push(obj);
            }
          }
          result = { message: props.message || 'Initialized', seededCount: seeded.length, seeded };
          break;
        }

        case 'createAsset': {
          const obj = {};
          asset.fields.forEach((f) => {
            const k = f.jsonTag || toCamelCase(f.name);
            obj[k] = coerceFieldValue(args[k], f.type);
          });
          const key = String(obj[idKey] || '');
          if (!key) throw new Error(`Field "${idKey}" cannot be empty`);
          if (props.checkExists !== false && this.worldState[key]) {
            throw new Error(`The ${asset.name.toLowerCase()} ${key} already exists`);
          }
          this._putWorldState(key, obj, meta, caller);
          result = obj;
          eventPayload = obj;
          break;
        }

        case 'readAsset': {
          const key = String(args.id || '');
          const entry = this.worldState[key];
          if (!entry) throw new Error(`The ${asset.name.toLowerCase()} ${key} does not exist`);
          result = entry.value;
          eventPayload = entry.value;
          break;
        }

        case 'updateAsset': {
          const obj = {};
          asset.fields.forEach((f) => {
            const k = f.jsonTag || toCamelCase(f.name);
            obj[k] = coerceFieldValue(args[k], f.type);
          });
          const key = String(obj[idKey] || '');
          if (!this.worldState[key]) {
            throw new Error(`The ${asset.name.toLowerCase()} ${key} does not exist`);
          }
          this._putWorldState(key, obj, meta, caller);
          result = obj;
          eventPayload = obj;
          break;
        }

        case 'deleteAsset': {
          const key = String(args.id || '');
          if (!this.worldState[key]) {
            throw new Error(`The ${asset.name.toLowerCase()} ${key} does not exist`);
          }
          this._delWorldState(key, meta, caller);
          result = { deleted: key };
          eventPayload = key;
          break;
        }

        case 'transferAsset': {
          const key = String(args.id || '');
          const newOwner = String(args.newOwner || '');
          const entry = this.worldState[key];
          if (!entry) throw new Error(`The ${asset.name.toLowerCase()} ${key} does not exist`);
          const ownerField =
            asset.fields.find((f) => f.name === (props.ownerField || 'Owner')) ||
            asset.fields.find((f) => f.name.toLowerCase().includes('owner'));
          const ownerKey = ownerField ? ownerField.jsonTag || toCamelCase(ownerField.name, 'owner') : 'owner';
          const updated = { ...entry.value };
          const oldOwner = String(updated[ownerKey] ?? '');
          updated[ownerKey] = newOwner;
          this._putWorldState(key, updated, meta, caller);
          result = { previousOwner: oldOwner, newOwner, asset: updated };
          eventPayload = updated;
          break;
        }

        case 'query': {
          result = Object.values(this.worldState)
            .map((e) => e.value)
            .filter((v) => typeof v === 'object' && v !== null);
          break;
        }

        case 'getHistory': {
          const key = String(args.id || '');
          result = this.keyHistory[key] || [];
          break;
        }

        case 'richQuery': {
          const field = props.queryField || 'owner';
          const op = props.operator || '$eq';
          const filterVal = String(args.filterValue ?? '');
          const all = Object.values(this.worldState)
            .map((e) => e.value)
            .filter((v) => typeof v === 'object' && v !== null);

          const matched = all.filter((rec) => {
            const val = rec[field];
            if (val === undefined) return false;
            if (op === '$eq') return String(val) === filterVal;
            if (op === '$ne') return String(val) !== filterVal;
            if (op === '$gt') return Number(val) > Number(filterVal);
            if (op === '$gte') return Number(val) >= Number(filterVal);
            if (op === '$lt') return Number(val) < Number(filterVal);
            if (op === '$lte') return Number(val) <= Number(filterVal);
            if (op === '$regex') return new RegExp(filterVal, 'i').test(String(val));
            return String(val) === filterVal;
          });

          if (props.usePagination) {
            const pageSize = Math.max(1, parseInt(args.pageSize, 10) || 10);
            result = {
              records: matched.slice(0, pageSize),
              fetchedRecordsCount: Math.min(matched.length, pageSize),
              bookmark: matched.length > pageSize ? `bm_${pageSize}` : '',
            };
          } else {
            result = matched;
          }
          break;
        }

        case 'putState': {
          const k = String(args[props.keyParam || 'key'] || '');
          const v = String(args[props.valueParam || 'value'] ?? '');
          if (!k) throw new Error('Key cannot be empty');
          this._putWorldState(k, v, meta, caller);
          result = { key: k, value: v };
          eventPayload = v;
          break;
        }

        case 'getState': {
          const k = String(args[props.keyParam || 'key'] || '');
          const entry = this.worldState[k];
          if (!entry) throw new Error(`Key ${k} does not exist`);
          result = entry.value;
          break;
        }

        case 'delState': {
          const k = String(args[props.keyParam || 'key'] || '');
          this._delWorldState(k, meta, caller);
          result = { deleted: k };
          eventPayload = k;
          break;
        }

        case 'getStateByRange': {
          const start = String(args[props.startKeyParam || 'startKey'] || '');
          const end = String(args[props.endKeyParam || 'endKey'] || '');
          const out = {};
          Object.keys(this.worldState)
            .sort()
            .forEach((k) => {
              const afterStart = !start || k >= start;
              const beforeEnd = !end || k < end;
              if (afterStart && beforeEnd) {
                out[k] = this.worldState[k].value;
              }
            });
          result = out;
          break;
        }

        case 'createCompositeKey': {
          const objectType = props.objectType || 'owner~asset';
          const attrs = String(props.attributes || 'owner,id')
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);
          if (props.operation === 'queryByPartial') {
            const prefix = `${objectType}\u0000${args[attrs[0] || 'prefix'] || ''}`;
            const matched = Object.keys(this.worldState)
              .filter((k) => k.startsWith(prefix))
              .map((k) => k.split('\u0000').filter(Boolean).slice(-1)[0]);
            result = matched;
          } else {
            const parts = attrs.map((a) => String(args[a] || ''));
            const compKey = `${objectType}\u0000${parts.join('\u0000')}\u0000`;
            this._putWorldState(compKey, 'INDEX', meta, caller);
            result = { compositeKey: compKey.split('\u0000').join('~') };
            eventPayload = result.compositeKey;
          }
          break;
        }

        case 'putPrivateData': {
          const collection = props.collectionName || 'collectionOrg1Private';
          const tKey = props.transientKey || 'asset_properties';
          const rawJson = args[tKey] || transientMap[tKey];
          if (!rawJson) throw new Error(`Transient key "${tKey}" not provided`);
          const parsed = typeof rawJson === 'string' ? JSON.parse(rawJson) : rawJson;
          const k = String(parsed[idKey] || '');
          if (!k) throw new Error(`Private object must include "${idKey}"`);
          if (!this.privateData[collection]) this.privateData[collection] = {};
          const hash = simpleHashHex(JSON.stringify(parsed));
          this.privateData[collection][k] = {
            value: parsed,
            hash,
            txId: meta.txId,
            updatedAt: meta.timestamp,
          };
          result = { collection, key: k, hash };
          eventPayload = k;
          break;
        }

        case 'getPrivateData': {
          const collection = props.collectionName || 'collectionOrg1Private';
          const k = String(args.id || '');
          const entry = this.privateData[collection]?.[k];
          if (!entry) throw new Error(`Private data ${k} in collection "${collection}" does not exist`);
          result = props.hashOnly ? entry.hash : entry.value;
          break;
        }

        case 'getCreator': {
          result = { clientID: caller.clientId, mspID: caller.mspId, attributes: caller.attributes };
          break;
        }

        case 'verifySignature': {
          if ((props.algorithm || 'ecdsa') === 'sha256') {
            const actual = simpleHashHex(args.payload || '');
            result = { valid: actual === args.expectedHexDigest, actualDigest: actual };
          } else {
            const ok = Boolean(args.publicKeyPEM && args.payload && args.signatureHex);
            result = { valid: ok, note: 'Simulated ECDSA check (verify real keys in Fabric runtime)' };
          }
          break;
        }

        case 'emitEvent': {
          const evt = {
            id: `evt_${this.events.length + 1}`,
            name: props.eventName || 'CustomEvent',
            payload: String(args.payload || props.payload || '{}'),
            txId: meta.txId,
            blockNumber: meta.blockNumber,
            timestamp: meta.timestamp,
          };
          this.events.unshift(evt);
          result = { emitted: evt };
          break;
        }

        case 'customTx': {
          const parsed = parseCustomParams(props.params);
          if (!props.readOnly && parsed.length > 0) {
            const k = String(args[parsed[0].name] || 'custom_key');
            const v = parsed[1] ? args[parsed[1].name] : k;
            this._putWorldState(k, v, meta, caller);
            eventPayload = v;
            result = { key: k, value: v };
          } else if (parsed.length > 0) {
            const k = String(args[parsed[0].name] || '');
            result = this.worldState[k]?.value ?? null;
          } else {
            result = { ok: true };
          }
          break;
        }

        default:
          result = { ok: true };
      }

      const emittedEvents = this._emitPostHooks(callable.hooks || [], eventPayload, meta);

      const entry = {
        ...meta,
        fnName: callable.fnName,
        args,
        caller: { ...caller },
        status: 'SUCCESS',
        result,
        error: null,
        events: emittedEvents,
      };
      this.txLog.unshift(entry);
      return entry;
    } catch (err) {
      const entry = {
        ...meta,
        fnName: callable.fnName,
        args,
        caller: { ...caller },
        status: 'ERROR',
        result: null,
        error: err.message || String(err),
        events: [],
      };
      this.txLog.unshift(entry);
      return entry;
    }
  }
}
