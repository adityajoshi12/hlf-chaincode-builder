import { useState } from 'react';
import { Trash2, Plus, Key, Pencil, Check, X, Layers } from 'lucide-react';
import { useTheme } from '../ThemeContext';
import { FIELD_TYPES } from '../data/blockDefinitions';
import { toCamelCase } from '../utils/CodeGenUtils';

export default function AssetFieldsManager({
  assets,
  onAddAsset,
  onRenameAsset,
  onDeleteAsset,
  onAddField,
  onUpdateField,
  onRemoveField,
  onSetIdField,
}) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  const [activeAssetId, setActiveAssetId] = useState(assets[0]?.id || 'asset_default');
  const [newAssetName, setNewAssetName] = useState('');
  const [showNewAssetForm, setShowNewAssetForm] = useState(false);

  const [editingAssetName, setEditingAssetName] = useState(false);
  const [assetNameDraft, setAssetNameDraft] = useState('');

  const [newField, setNewField] = useState({ name: '', type: 'string', jsonTag: '' });
  const [editingFieldName, setEditingFieldName] = useState(null);
  const [editDraft, setEditDraft] = useState({ name: '', type: 'string', jsonTag: '' });

  const activeAsset = assets.find((a) => a.id === activeAssetId) || assets[0];

  const inputCls = `px-2 py-1 border rounded text-xs focus:outline-none focus:ring-1 focus:ring-indigo-500 ${
    isDark
      ? 'bg-gray-900 border-gray-600 text-gray-100 placeholder-gray-500'
      : 'bg-white border-gray-300 text-gray-900 placeholder-gray-400'
  }`;

  const handleCreateAsset = () => {
    const trimmed = newAssetName.trim();
    if (!trimmed) return;
    const createdId = onAddAsset(trimmed);
    if (createdId) setActiveAssetId(createdId);
    setNewAssetName('');
    setShowNewAssetForm(false);
  };

  const handleAddField = () => {
    if (!activeAsset || !newField.name.trim()) return;
    const tag = newField.jsonTag.trim() || toCamelCase(newField.name.trim());
    onAddField(activeAsset.id, {
      name: newField.name.trim(),
      type: newField.type,
      jsonTag: tag,
      isId: activeAsset.fields.length === 0,
    });
    setNewField({ name: '', type: 'string', jsonTag: '' });
  };

  const startEditField = (field) => {
    setEditingFieldName(field.name);
    setEditDraft({ name: field.name, type: field.type, jsonTag: field.jsonTag });
  };

  const saveEditField = () => {
    if (!activeAsset || !editDraft.name.trim()) return;
    onUpdateField(activeAsset.id, editingFieldName, {
      name: editDraft.name.trim(),
      type: editDraft.type,
      jsonTag: editDraft.jsonTag.trim() || toCamelCase(editDraft.name.trim()),
    });
    setEditingFieldName(null);
  };

  return (
    <div className="space-y-3">
      {/* Asset Model Selector */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider opacity-80">
          <Layers className="w-3.5 h-3.5" />
          Asset Models ({assets.length})
        </div>
        <button
          type="button"
          onClick={() => setShowNewAssetForm((v) => !v)}
          className="inline-flex items-center gap-1 text-xs px-2 py-1 rounded bg-indigo-600 hover:bg-indigo-700 text-white font-medium"
        >
          <Plus className="w-3 h-3" />
          New Asset
        </button>
      </div>

      {showNewAssetForm && (
        <div className="flex gap-1.5">
          <input
            type="text"
            placeholder="e.g. Shipment, Order"
            value={newAssetName}
            onChange={(e) => setNewAssetName(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleCreateAsset()}
            className={`flex-1 ${inputCls}`}
            autoFocus
          />
          <button
            type="button"
            onClick={handleCreateAsset}
            className="px-2 py-1 text-xs rounded bg-emerald-600 hover:bg-emerald-700 text-white"
          >
            Add
          </button>
        </div>
      )}

      {/* Model Pill Tabs */}
      <div className="flex flex-wrap gap-1.5">
        {assets.map((asset) => {
          const isActive = asset.id === activeAsset?.id;
          return (
            <button
              key={asset.id}
              type="button"
              onClick={() => {
                setActiveAssetId(asset.id);
                setEditingAssetName(false);
                setEditingFieldName(null);
              }}
              className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors ${
                isActive
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : isDark
                    ? 'bg-gray-700 text-gray-300 hover:bg-gray-600'
                    : 'bg-white text-gray-700 border border-gray-300 hover:bg-gray-50'
              }`}
            >
              {asset.name}
            </button>
          );
        })}
      </div>

      {/* Active Asset Header */}
      {activeAsset && (
        <div
          className={`p-2.5 rounded-lg border space-y-2.5 ${
            isDark ? 'bg-gray-900/50 border-gray-700' : 'bg-white border-gray-200'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            {editingAssetName ? (
              <div className="flex items-center gap-1 flex-1">
                <input
                  type="text"
                  value={assetNameDraft}
                  onChange={(e) => setAssetNameDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && assetNameDraft.trim()) {
                      onRenameAsset(activeAsset.id, assetNameDraft.trim());
                      setEditingAssetName(false);
                    }
                  }}
                  className={`flex-1 ${inputCls}`}
                  autoFocus
                />
                <button
                  type="button"
                  onClick={() => {
                    if (assetNameDraft.trim()) onRenameAsset(activeAsset.id, assetNameDraft.trim());
                    setEditingAssetName(false);
                  }}
                  className="p-1 text-emerald-500 hover:text-emerald-400"
                >
                  <Check className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setEditingAssetName(false)}
                  className="p-1 text-gray-400 hover:text-gray-300"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <>
                <div className="font-mono text-xs font-bold">
                  type <span className="text-indigo-500 dark:text-indigo-400">{activeAsset.name}</span> struct
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setAssetNameDraft(activeAsset.name);
                      setEditingAssetName(true);
                    }}
                    title="Rename asset model"
                    className="p-1 rounded hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-500 dark:text-gray-400"
                  >
                    <Pencil className="w-3 h-3" />
                  </button>
                  {assets.length > 1 && (
                    <button
                      type="button"
                      onClick={() => {
                        onDeleteAsset(activeAsset.id);
                        const remaining = assets.find((a) => a.id !== activeAsset.id);
                        if (remaining) setActiveAssetId(remaining.id);
                      }}
                      title="Delete asset model"
                      className="p-1 rounded hover:bg-red-100 dark:hover:bg-red-900/40 text-red-500"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </>
            )}
          </div>

          {/* Fields List */}
          <div className="space-y-1.5">
            {activeAsset.fields.map((field) => (
              <div
                key={field.name}
                className={`rounded px-2 py-1.5 text-xs ${
                  isDark ? 'bg-gray-800 border border-gray-700' : 'bg-gray-50 border border-gray-200'
                }`}
              >
                {editingFieldName === field.name ? (
                  <div className="space-y-1.5">
                    <div className="grid grid-cols-3 gap-1">
                      <input
                        type="text"
                        placeholder="Field"
                        value={editDraft.name}
                        onChange={(e) => setEditDraft((d) => ({ ...d, name: e.target.value }))}
                        className={inputCls}
                      />
                      <select
                        value={editDraft.type}
                        onChange={(e) => setEditDraft((d) => ({ ...d, type: e.target.value }))}
                        className={inputCls}
                      >
                        {FIELD_TYPES.map((t) => (
                          <option key={t.value} value={t.value}>
                            {t.label}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        placeholder="json"
                        value={editDraft.jsonTag}
                        onChange={(e) => setEditDraft((d) => ({ ...d, jsonTag: e.target.value }))}
                        className={inputCls}
                      />
                    </div>
                    <div className="flex justify-end gap-1">
                      <button
                        type="button"
                        onClick={() => setEditingFieldName(null)}
                        className="px-2 py-0.5 rounded bg-gray-500 text-white text-[11px]"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={saveEditField}
                        className="px-2 py-0.5 rounded bg-indigo-600 text-white text-[11px]"
                      >
                        Save
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-1">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <button
                        type="button"
                        onClick={() => onSetIdField(activeAsset.id, field.name)}
                        title={field.isId ? 'Primary Ledger Key (ID)' : 'Set as Primary Key'}
                        className={`p-0.5 rounded transition-colors ${
                          field.isId
                            ? 'text-amber-500'
                            : 'text-gray-400 opacity-40 hover:opacity-100'
                        }`}
                      >
                        <Key className="w-3 h-3" />
                      </button>
                      <span
                        onClick={() => startEditField(field)}
                        className="font-mono font-medium truncate cursor-pointer hover:underline"
                      >
                        {field.name}
                      </span>
                      <span className={`font-mono text-[10px] ${isDark ? 'text-indigo-300' : 'text-indigo-600'}`}>
                        {field.type}
                      </span>
                      <span className="text-[10px] text-gray-400 truncate">"{field.jsonTag}"</span>
                    </div>

                    <div className="flex items-center gap-1 flex-shrink-0">
                      <button
                        type="button"
                        onClick={() => startEditField(field)}
                        className="p-0.5 text-blue-500 hover:text-blue-400"
                        title="Edit field"
                      >
                        <Pencil className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemoveField(activeAsset.id, field.name)}
                        className="p-0.5 text-red-500 hover:text-red-400"
                        title="Delete field"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* Add Field Row */}
          <div className="pt-1 border-t border-gray-200 dark:border-gray-700 space-y-1.5">
            <div className="grid grid-cols-3 gap-1">
              <input
                type="text"
                placeholder="Name (e.g. Status)"
                value={newField.name}
                onChange={(e) => {
                  const val = e.target.value;
                  setNewField((f) => ({
                    ...f,
                    name: val,
                    jsonTag: f.jsonTag === '' || f.jsonTag === toCamelCase(f.name) ? toCamelCase(val) : f.jsonTag,
                  }));
                }}
                onKeyDown={(e) => e.key === 'Enter' && handleAddField()}
                className={inputCls}
              />
              <select
                value={newField.type}
                onChange={(e) => setNewField((f) => ({ ...f, type: e.target.value }))}
                className={inputCls}
              >
                {FIELD_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
              <input
                type="text"
                placeholder="json tag"
                value={newField.jsonTag}
                onChange={(e) => setNewField((f) => ({ ...f, jsonTag: e.target.value }))}
                onKeyDown={(e) => e.key === 'Enter' && handleAddField()}
                className={inputCls}
              />
            </div>
            <button
              type="button"
              onClick={handleAddField}
              disabled={!newField.name.trim()}
              className="w-full flex items-center justify-center gap-1 py-1 text-xs font-medium rounded bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Field
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
