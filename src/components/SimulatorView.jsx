import { useState, useMemo, useRef, useEffect } from 'react';
import {
  Play,
  RotateCcw,
  UserCheck,
  Database,
  Lock,
  History,
  Zap,
  Plus,
  Trash2,
  CheckCircle2,
  XCircle,
  ShieldCheck,
} from 'lucide-react';
import { useTheme } from '../ThemeContext';
import { LedgerSimulator, getCallableFunctions } from '../utils/LedgerSimulator';

export default function SimulatorView({ project, onNotify }) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  const simulatorRef = useRef(new LedgerSimulator());
  const [snapshot, setSnapshot] = useState(() => simulatorRef.current.getSnapshot());

  // Mock Caller Identity state
  const [mspId, setMspId] = useState('Org1MSP');
  const [clientId, setClientId] = useState('x509::CN=alice,OU=client,O=Org1');
  const [attributes, setAttributes] = useState([
    { key: 'role', value: 'admin' },
  ]);
  const [newAttr, setNewAttr] = useState({ key: '', value: '' });

  // Callable functions derived from current visual design
  const callables = useMemo(() => getCallableFunctions(project), [project]);
  const [selectedNodeId, setSelectedNodeId] = useState(callables[0]?.nodeId || null);
  const [argValues, setArgValues] = useState({});
  const [transientJson, setTransientJson] = useState('');
  const [lastTx, setLastTx] = useState(null);
  const [inspectorTab, setInspectorTab] = useState('world');

  const activeCallable = callables.find((c) => c.nodeId === selectedNodeId) || callables[0] || null;

  const activeCallableId = activeCallable?.nodeId || null;

  // Initialize form defaults whenever selected callable changes
  useEffect(() => {
    const current = callables.find((c) => c.nodeId === activeCallableId);
    if (!current) return;
    setSelectedNodeId(current.nodeId);
    const defaults = {};
    current.params.forEach((p) => {
      defaults[p.name] = p.defaultValue ?? '';
    });
    setArgValues(defaults);
    setTransientJson('');
  }, [activeCallableId, callables]);

  const handleReset = () => {
    simulatorRef.current.reset();
    setSnapshot(simulatorRef.current.getSnapshot());
    setLastTx(null);
    onNotify?.('Simulated ledger state reset');
  };

  const handleAddAttribute = () => {
    if (!newAttr.key.trim()) return;
    setAttributes((prev) => [
      ...prev.filter((a) => a.key !== newAttr.key.trim()),
      { key: newAttr.key.trim(), value: newAttr.value.trim() },
    ]);
    setNewAttr({ key: '', value: '' });
  };

  const handleExecute = () => {
    if (!activeCallable) return;
    const attrMap = Object.fromEntries(attributes.map((a) => [a.key, a.value]));
    let parsedTransient = {};
    if (transientJson.trim()) {
      try {
        parsedTransient = JSON.parse(transientJson);
      } catch {
        onNotify?.('Invalid Transient Data JSON', 'error');
        return;
      }
    }

    const tx = simulatorRef.current.invoke(
      activeCallable,
      argValues,
      { mspId, clientId, attributes: attrMap },
      parsedTransient
    );
    setLastTx(tx);
    setSnapshot(simulatorRef.current.getSnapshot());
  };

  const cardCls = `rounded-xl border ${
    isDark ? 'bg-gray-800 border-gray-700 text-gray-100' : 'bg-white border-gray-200 text-gray-900'
  }`;
  const inputCls = `w-full px-2.5 py-1.5 text-xs rounded-md border focus:outline-none focus:ring-1 focus:ring-indigo-500 ${
    isDark
      ? 'bg-gray-900 border-gray-600 text-gray-100 placeholder-gray-500'
      : 'bg-white border-gray-300 text-gray-900 placeholder-gray-400'
  }`;

  const worldEntries = Object.entries(snapshot.worldState);
  const pdcCollections = Object.entries(snapshot.privateData);

  return (
    <div
      className={`flex-1 flex flex-col overflow-hidden ${
        isDark ? 'bg-gray-900 text-gray-100' : 'bg-slate-50 text-gray-900'
      }`}
    >
      {/* Top Banner */}
      <div
        className={`px-4 py-2.5 border-b flex items-center justify-between ${
          isDark ? 'bg-gray-800/80 border-gray-700' : 'bg-white border-gray-200'
        }`}
      >
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-500">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            In-Browser Fabric Sandbox
          </span>
          <span className="text-xs opacity-75">
            Block Height: <strong className="font-mono">{snapshot.blockNumber}</strong> · World State Keys:{' '}
            <strong className="font-mono">{worldEntries.length}</strong> · Events:{' '}
            <strong className="font-mono">{snapshot.events.length}</strong>
          </span>
        </div>

        <button
          type="button"
          onClick={handleReset}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-red-600/15 text-red-500 hover:bg-red-600/25 transition-colors"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Reset Ledger
        </button>
      </div>

      {/* 3-Column Playground Layout */}
      <div className="flex-1 grid grid-cols-12 gap-4 p-4 overflow-hidden">
        {/* Column 1: Mock Identity + Callable Transactions */}
        <div className="col-span-3 flex flex-col gap-4 overflow-hidden">
          {/* Mock Caller Identity */}
          <div className={`${cardCls} p-3 space-y-2.5 flex-shrink-0`}>
            <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-500">
              <UserCheck className="w-4 h-4" />
              Mock Caller Identity
            </div>

            <div>
              <label className="block text-[11px] opacity-75 mb-1">Organization MSP ID</label>
              <input
                type="text"
                value={mspId}
                onChange={(e) => setMspId(e.target.value)}
                list="msp-presets"
                className={`${inputCls} font-mono`}
              />
              <datalist id="msp-presets">
                <option value="Org1MSP" />
                <option value="Org2MSP" />
                <option value="ManufacturerMSP" />
                <option value="HospitalMSP" />
                <option value="RegistryMSP" />
              </datalist>
            </div>

            <div>
              <label className="block text-[11px] opacity-75 mb-1">X.509 Client ID</label>
              <input
                type="text"
                value={clientId}
                onChange={(e) => setClientId(e.target.value)}
                className={`${inputCls} font-mono text-[11px]`}
              />
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold opacity-80">ABAC Certificate Attributes</div>
              {attributes.map((attr) => (
                <div
                  key={attr.key}
                  className={`flex items-center justify-between px-2 py-1 rounded text-xs font-mono ${
                    isDark ? 'bg-gray-900' : 'bg-gray-100'
                  }`}
                >
                  <span>
                    <span className="text-indigo-400">{attr.key}</span>={attr.value}
                  </span>
                  <button
                    type="button"
                    onClick={() => setAttributes((prev) => prev.filter((a) => a.key !== attr.key))}
                    className="text-red-500 hover:text-red-400"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))}
              <div className="flex gap-1">
                <input
                  type="text"
                  placeholder="attr (e.g. role)"
                  value={newAttr.key}
                  onChange={(e) => setNewAttr((a) => ({ ...a, key: e.target.value }))}
                  className={`${inputCls} font-mono`}
                />
                <input
                  type="text"
                  placeholder="val (e.g. doctor)"
                  value={newAttr.value}
                  onChange={(e) => setNewAttr((a) => ({ ...a, value: e.target.value }))}
                  onKeyDown={(e) => e.key === 'Enter' && handleAddAttribute()}
                  className={`${inputCls} font-mono`}
                />
                <button
                  type="button"
                  onClick={handleAddAttribute}
                  className="px-2 rounded bg-indigo-600 hover:bg-indigo-700 text-white"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>

          {/* Callable Functions List */}
          <div className={`${cardCls} p-3 flex-1 flex flex-col overflow-hidden`}>
            <div className="text-xs font-bold uppercase tracking-wider opacity-75 mb-2">
              Contract Methods ({callables.length})
            </div>
            <div className="flex-1 overflow-y-auto space-y-1.5">
              {callables.length === 0 ? (
                <p className="text-xs opacity-60 italic">
                  Add transaction blocks in the Designer tab to test them here.
                </p>
              ) : (
                callables.map((c) => {
                  const isActive = c.nodeId === activeCallable?.nodeId;
                  return (
                    <button
                      key={c.nodeId}
                      type="button"
                      onClick={() => setSelectedNodeId(c.nodeId)}
                      className={`w-full text-left px-2.5 py-2 rounded-lg border transition-colors ${
                        isActive
                          ? 'bg-indigo-600 text-white border-indigo-500 shadow-sm'
                          : isDark
                            ? 'bg-gray-900/60 border-gray-700 hover:border-gray-500'
                            : 'bg-gray-50 border-gray-200 hover:border-gray-400'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-mono text-xs font-semibold truncate">{c.fnName}()</span>
                        <span
                          className={`text-[10px] px-1.5 py-0.5 rounded font-semibold ${
                            isActive
                              ? 'bg-white/20 text-white'
                              : c.isQuery
                                ? 'bg-sky-500/15 text-sky-500'
                                : 'bg-emerald-500/15 text-emerald-500'
                          }`}
                        >
                          {c.isQuery ? 'QUERY' : 'INVOKE'}
                        </span>
                      </div>
                      {(c.guards.length > 0 || c.hooks.length > 0) && (
                        <div className="flex items-center gap-2 mt-1 text-[10px] opacity-80">
                          {c.guards.length > 0 && (
                            <span className="inline-flex items-center gap-0.5">
                              <ShieldCheck className="w-3 h-3" /> {c.guards.length} guard
                            </span>
                          )}
                          {c.hooks.length > 0 && (
                            <span className="inline-flex items-center gap-0.5">
                              <Zap className="w-3 h-3" /> {c.hooks.length} event
                            </span>
                          )}
                        </div>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>

        {/* Column 2: Transaction Form & Execution Result */}
        <div className="col-span-4 flex flex-col gap-4 overflow-hidden">
          <div className={`${cardCls} p-4 flex-1 flex flex-col overflow-hidden`}>
            {activeCallable ? (
              <>
                <div className="flex items-center justify-between mb-3">
                  <div>
                    <h3 className="font-mono font-bold text-sm">{activeCallable.fnName}()</h3>
                    <p className="text-[11px] opacity-65">
                      {activeCallable.isQuery ? 'Evaluates against current state' : 'Commits a new simulated block'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleExecute}
                    className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow"
                  >
                    <Play className="w-3.5 h-3.5" />
                    {activeCallable.isQuery ? 'Query' : 'Submit Tx'}
                  </button>
                </div>

                {/* Active Guards Banner */}
                {activeCallable.guards.length > 0 && (
                  <div className="mb-3 p-2 rounded-lg bg-amber-500/10 border border-amber-500/30 text-[11px] space-y-1">
                    <div className="font-semibold text-amber-500 flex items-center gap-1">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      Enforced Guards:
                    </div>
                    {activeCallable.guards.map((g) => (
                      <div key={g.id} className="font-mono opacity-85">
                        {g.blockId === 'checkACL' && `ABAC: ${g.props.attribute} == "${g.props.value}"`}
                        {g.blockId === 'checkMSP' && `MSP in [${g.props.allowedMSPs}]`}
                        {g.blockId === 'verifySignature' && `Crypto: ${(g.props.algorithm || 'ecdsa').toUpperCase()} transient check`}
                        {g.blockId === 'getCreator' && 'Identity: Captures clientID & MSP'}
                      </div>
                    ))}
                  </div>
                )}

                {/* Parameters Form */}
                <div className="flex-1 overflow-y-auto space-y-2.5 pr-1">
                  {activeCallable.params.length === 0 ? (
                    <p className="text-xs opacity-60 italic">This function takes no arguments.</p>
                  ) : (
                    activeCallable.params.map((param) => (
                      <div key={param.name}>
                        <label className="block text-xs font-medium mb-1">
                          {param.label}{' '}
                          <span className="font-mono text-[10px] opacity-60">({param.type})</span>
                        </label>
                        {param.type === 'json' ? (
                          <textarea
                            rows={6}
                            value={argValues[param.name] ?? ''}
                            onChange={(e) =>
                              setArgValues((prev) => ({ ...prev, [param.name]: e.target.value }))
                            }
                            className={`${inputCls} font-mono`}
                          />
                        ) : (
                          <input
                            type="text"
                            value={argValues[param.name] ?? ''}
                            onChange={(e) =>
                              setArgValues((prev) => ({ ...prev, [param.name]: e.target.value }))
                            }
                            className={`${inputCls} font-mono`}
                          />
                        )}
                      </div>
                    ))
                  )}

                  {activeCallable.usesTransient && activeCallable.blockId !== 'putPrivateData' && (
                    <div>
                      <label className="block text-xs font-medium mb-1">
                        Transient Map JSON (for Signature Guard)
                      </label>
                      <textarea
                        rows={3}
                        placeholder='{"payload":"hello","expectedHash":"..."}'
                        value={transientJson}
                        onChange={(e) => setTransientJson(e.target.value)}
                        className={`${inputCls} font-mono`}
                      />
                    </div>
                  )}
                </div>
              </>
            ) : (
              <div className="h-full flex items-center justify-center text-xs opacity-60">
                No callable functions on the canvas yet.
              </div>
            )}
          </div>

          {/* Last Execution Output */}
          <div className={`${cardCls} p-3 h-52 flex flex-col overflow-hidden`}>
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-xs font-bold uppercase tracking-wider opacity-75">
                Last Execution Output
              </span>
              {lastTx && (
                <span
                  className={`inline-flex items-center gap-1 text-xs font-semibold ${
                    lastTx.status === 'SUCCESS' ? 'text-emerald-500' : 'text-red-500'
                  }`}
                >
                  {lastTx.status === 'SUCCESS' ? (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  ) : (
                    <XCircle className="w-3.5 h-3.5" />
                  )}
                  {lastTx.status} (Block #{lastTx.blockNumber})
                </span>
              )}
            </div>
            <pre className="flex-1 overflow-auto p-2.5 rounded-lg bg-[#0d1117] text-xs font-mono text-gray-200">
              {!lastTx
                ? '// Click Query or Submit Tx to see output here'
                : lastTx.status === 'ERROR'
                  ? `ERROR: ${lastTx.error}`
                  : JSON.stringify(lastTx.result, null, 2)}
            </pre>
          </div>
        </div>

        {/* Column 3: Live Ledger Inspector */}
        <div className={`${cardCls} col-span-5 flex flex-col overflow-hidden`}>
          <div
            className={`grid grid-cols-4 border-b text-xs font-semibold ${
              isDark ? 'border-gray-700 bg-gray-900/40' : 'border-gray-200 bg-gray-50'
            }`}
          >
            {[
              { id: 'world', label: `World (${worldEntries.length})`, icon: Database },
              { id: 'pdc', label: `Private (${pdcCollections.length})`, icon: Lock },
              { id: 'txlog', label: `Tx Log (${snapshot.txLog.length})`, icon: History },
              { id: 'events', label: `Events (${snapshot.events.length})`, icon: Zap },
            ].map((tab) => {
              const Icon = tab.icon;
              const isActive = inspectorTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setInspectorTab(tab.id)}
                  className={`flex items-center justify-center gap-1 py-2.5 border-b-2 transition-colors ${
                    isActive
                      ? 'border-indigo-500 text-indigo-500'
                      : 'border-transparent opacity-65 hover:opacity-100'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span className="truncate">{tab.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-2">
            {inspectorTab === 'world' &&
              (worldEntries.length === 0 ? (
                <p className="text-xs opacity-60 italic text-center mt-8">
                  World state is empty. Invoke InitLedger or CreateAsset to populate state.
                </p>
              ) : (
                worldEntries.map(([key, entry]) => (
                  <div
                    key={key}
                    className={`p-2.5 rounded-lg border text-xs ${
                      isDark ? 'bg-gray-900/60 border-gray-700' : 'bg-gray-50 border-gray-200'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className="font-mono font-bold text-indigo-400">{key}</span>
                      <span className="text-[10px] font-mono opacity-60">
                        v{entry.version} · {entry.txId}
                      </span>
                    </div>
                    <pre className="font-mono text-[11px] overflow-x-auto whitespace-pre-wrap opacity-90">
                      {typeof entry.value === 'string'
                        ? entry.value
                        : JSON.stringify(entry.value, null, 2)}
                    </pre>
                  </div>
                ))
              ))}

            {inspectorTab === 'pdc' &&
              (pdcCollections.length === 0 ? (
                <p className="text-xs opacity-60 italic text-center mt-8">
                  No Private Data Collections written yet.
                </p>
              ) : (
                pdcCollections.map(([colName, records]) => (
                  <div key={colName} className="space-y-1.5">
                    <div className="text-xs font-mono font-bold text-fuchsia-400">{colName}</div>
                    {Object.entries(records).map(([k, entry]) => (
                      <div
                        key={k}
                        className={`p-2.5 rounded-lg border text-xs ${
                          isDark ? 'bg-gray-900/60 border-gray-700' : 'bg-gray-50 border-gray-200'
                        }`}
                      >
                        <div className="flex items-center justify-between mb-1">
                          <span className="font-mono font-bold">{k}</span>
                          <span className="text-[10px] font-mono text-fuchsia-400">
                            hash: {entry.hash.slice(0, 12)}...
                          </span>
                        </div>
                        <pre className="font-mono text-[11px] overflow-x-auto">
                          {JSON.stringify(entry.value, null, 2)}
                        </pre>
                      </div>
                    ))}
                  </div>
                ))
              ))}

            {inspectorTab === 'txlog' &&
              (snapshot.txLog.length === 0 ? (
                <p className="text-xs opacity-60 italic text-center mt-8">
                  No transactions submitted yet.
                </p>
              ) : (
                snapshot.txLog.map((tx) => (
                  <div
                    key={tx.txId}
                    className={`p-2.5 rounded-lg border text-xs space-y-1 ${
                      isDark ? 'bg-gray-900/60 border-gray-700' : 'bg-gray-50 border-gray-200'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-bold">{tx.fnName}()</span>
                      <span
                        className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                          tx.status === 'SUCCESS'
                            ? 'bg-emerald-500/15 text-emerald-500'
                            : 'bg-red-500/15 text-red-500'
                        }`}
                      >
                        {tx.status} · #{tx.blockNumber}
                      </span>
                    </div>
                    <div className="text-[10px] font-mono opacity-65">
                      Caller: {tx.caller.mspId} · {tx.txId}
                    </div>
                    {tx.error && <div className="text-red-400 font-mono text-[11px]">{tx.error}</div>}
                  </div>
                ))
              ))}

            {inspectorTab === 'events' &&
              (snapshot.events.length === 0 ? (
                <p className="text-xs opacity-60 italic text-center mt-8">
                  No chaincode events emitted yet. Wire an Emit Event block to a transaction!
                </p>
              ) : (
                snapshot.events.map((evt) => (
                  <div
                    key={evt.id}
                    className={`p-2.5 rounded-lg border text-xs space-y-1 ${
                      isDark ? 'bg-gray-900/60 border-pink-900/40' : 'bg-pink-50/50 border-pink-200'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-bold text-pink-500">{evt.name}</span>
                      <span className="text-[10px] font-mono opacity-60">Block #{evt.blockNumber}</span>
                    </div>
                    <pre className="font-mono text-[11px] overflow-x-auto whitespace-pre-wrap">
                      {evt.payload}
                    </pre>
                  </div>
                ))
              ))}
          </div>
        </div>
      </div>
    </div>
  );
}
