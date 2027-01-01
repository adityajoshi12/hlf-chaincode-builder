import { useRef, useState, useEffect } from 'react';
import {
  Database,
  Code,
  Moon,
  Sun,
  Play,
  Workflow,
  ChevronDown,
  Download,
  Upload,
  LayoutTemplate,
} from 'lucide-react';
import { useTheme } from '../ThemeContext';

export default function Header({
  chaincodeName,
  setChaincodeName,
  chaincodeVersion,
  setChaincodeVersion,
  targetLanguage,
  setTargetLanguage,
  workspaceMode,
  setWorkspaceMode,
  onOpenCodeModal,
  onExportProject,
  onImportProject,
  templates = [],
  onSelectTemplate,
  onNotify,
}) {
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === 'dark';
  const fileInputRef = useRef(null);
  const dropdownRef = useRef(null);
  const [templateOpen, setTemplateOpen] = useState(false);

  // Close template dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setTemplateOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const json = JSON.parse(event.target.result);
        onImportProject(json);
      } catch {
        onNotify?.('Invalid project JSON file.', 'error');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <header
      className={`${
        isDark ? 'bg-gray-950 border-gray-800' : 'bg-slate-900 border-slate-800'
      } text-white px-4 py-2.5 border-b flex flex-wrap items-center justify-between gap-3 z-30`}
    >
      {/* Left: Brand + Workspace Mode Switcher */}
      <div className="flex items-center gap-4">
        <div className="flex items-center gap-2">
          <div className="p-1.5 rounded-lg bg-indigo-600 text-white shadow">
            <Database className="h-4 w-4" />
          </div>
          <div className="leading-tight">
            <h1 className="text-sm font-bold tracking-tight">HLF Chaincode Studio</h1>
            <p className="text-[10px] text-gray-400">Hyperledger Fabric Visual Builder</p>
          </div>
        </div>

        {/* Mode Switcher */}
        <div className="flex bg-gray-800 p-0.5 rounded-lg border border-gray-700 text-xs">
          <button
            type="button"
            onClick={() => setWorkspaceMode('design')}
            className={`flex items-center gap-1.5 px-3 py-1 rounded-md font-semibold transition-colors ${
              workspaceMode === 'design'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'text-gray-400 hover:text-white'
            }`}
          >
            <Workflow className="w-3.5 h-3.5" />
            Design
          </button>
          <button
            type="button"
            onClick={() => setWorkspaceMode('simulate')}
            className={`flex items-center gap-1.5 px-3 py-1 rounded-md font-semibold transition-colors ${
              workspaceMode === 'simulate'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'text-gray-400 hover:text-white'
            }`}
          >
            <Play className="w-3.5 h-3.5" />
            Simulate
          </button>
        </div>
      </div>

      {/* Right: Metadata, Templates, Language, Export */}
      <div className="flex flex-wrap items-center gap-2">
        {/* Name & Version */}
        <div className="flex items-center gap-1.5 bg-gray-800/80 border border-gray-700 rounded-md px-2 py-1">
          <input
            type="text"
            value={chaincodeName}
            onChange={(e) => setChaincodeName(e.target.value)}
            aria-label="Chaincode Name"
            placeholder="ChaincodeName"
            className="bg-transparent text-xs font-semibold text-white w-28 focus:outline-none"
          />
          <span className="text-gray-500 text-xs">v</span>
          <input
            type="text"
            value={chaincodeVersion}
            onChange={(e) => setChaincodeVersion(e.target.value)}
            aria-label="Chaincode Version"
            placeholder="1.0"
            className="bg-transparent text-xs font-mono text-indigo-300 w-10 focus:outline-none"
          />
        </div>

        {/* Target Language Toggle */}
        <div className="flex bg-gray-800 rounded-md p-0.5 border border-gray-700 text-xs">
          <button
            type="button"
            onClick={() => setTargetLanguage('go')}
            className={`px-2 py-1 rounded font-semibold transition-colors ${
              targetLanguage === 'go' ? 'bg-sky-600 text-white' : 'text-gray-400 hover:text-white'
            }`}
          >
            Go v2
          </button>
          <button
            type="button"
            onClick={() => setTargetLanguage('typescript')}
            className={`px-2 py-1 rounded font-semibold transition-colors ${
              targetLanguage === 'typescript' ? 'bg-blue-600 text-white' : 'text-gray-400 hover:text-white'
            }`}
          >
            TS
          </button>
        </div>

        {/* Templates Dropdown */}
        <div className="relative" ref={dropdownRef}>
          <button
            type="button"
            onClick={() => setTemplateOpen((v) => !v)}
            className="flex items-center gap-1.5 bg-gray-800 hover:bg-gray-700 border border-gray-700 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors"
          >
            <LayoutTemplate className="w-3.5 h-3.5 text-indigo-400" />
            Templates
            <ChevronDown className="w-3 h-3 opacity-70" />
          </button>
          {templateOpen && (
            <div
              className={`absolute right-0 mt-2 w-80 rounded-xl shadow-2xl border z-50 overflow-hidden ${
                isDark ? 'bg-gray-900 border-gray-700 text-gray-100' : 'bg-white border-gray-200 text-gray-900'
              }`}
            >
              <div className="px-3 py-2 text-[11px] font-bold uppercase tracking-wider opacity-60 border-b border-gray-200 dark:border-gray-800">
                Hyperledger Fabric Domain Templates
              </div>
              <div className="max-h-96 overflow-y-auto divide-y divide-gray-100 dark:divide-gray-800">
                {templates.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => {
                      onSelectTemplate(tpl);
                      setTemplateOpen(false);
                    }}
                    className={`w-full text-left px-3 py-2.5 transition-colors ${
                      isDark ? 'hover:bg-gray-800' : 'hover:bg-indigo-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-xs">{tpl.name}</span>
                      <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-500">
                        {tpl.badge}
                      </span>
                    </div>
                    <p className="text-[11px] opacity-70 mt-0.5 leading-snug">{tpl.description}</p>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Project JSON Import / Export */}
        <button
          type="button"
          onClick={onExportProject}
          title="Export project JSON"
          className="flex items-center gap-1 bg-gray-800 hover:bg-gray-700 border border-gray-700 px-2.5 py-1.5 rounded-md text-xs font-medium"
        >
          <Download className="w-3.5 h-3.5" />
          <span className="hidden lg:inline">Export</span>
        </button>
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          title="Import project JSON (supports v1 & v2)"
          className="flex items-center gap-1 bg-gray-800 hover:bg-gray-700 border border-gray-700 px-2.5 py-1.5 rounded-md text-xs font-medium"
        >
          <Upload className="w-3.5 h-3.5" />
          <span className="hidden lg:inline">Import</span>
        </button>
        <input
          type="file"
          accept="application/json"
          ref={fileInputRef}
          className="hidden"
          onChange={handleFileChange}
        />

        {/* Theme Toggle */}
        <button
          type="button"
          onClick={toggleTheme}
          className="p-1.5 rounded-md bg-gray-800 hover:bg-gray-700 border border-gray-700 text-gray-300"
          aria-label="Toggle theme"
          title="Toggle light/dark theme"
        >
          {isDark ? <Sun className="h-4 w-4 text-amber-300" /> : <Moon className="h-4 w-4" />}
        </button>

        {/* Generate Code CTA */}
        <button
          type="button"
          onClick={onOpenCodeModal}
          className="flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 px-3 py-1.5 rounded-md text-xs font-semibold shadow transition-colors"
        >
          <Code className="h-4 w-4" />
          Generate &amp; Export
        </button>
      </div>
    </header>
  );
}
