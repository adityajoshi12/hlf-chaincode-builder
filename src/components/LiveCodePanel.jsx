import { useState, useEffect } from 'react';
import { Copy, Check, Package, X, Maximize2 } from 'lucide-react';
import { useTheme } from '../ThemeContext';
import CodeHighlighter from './CodeHighlighter';

export default function LiveCodePanel({
  projectFiles,
  functionLocations,
  selectedNodeId,
  onClose,
  onExpandModal,
  onDownloadZip,
  onNotify,
}) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  const [activePath, setActivePath] = useState(projectFiles[0]?.path || '');
  const [copied, setCopied] = useState(false);

  // Keep active tab valid when language switches
  useEffect(() => {
    if (!projectFiles.some((f) => f.path === activePath) && projectFiles[0]) {
      setActivePath(projectFiles[0].path);
    }
  }, [projectFiles, activePath]);

  const activeFile = projectFiles.find((f) => f.path === activePath) || projectFiles[0];
  const highlightRange =
    activeFile?.isMain && selectedNodeId ? functionLocations[selectedNodeId] || null : null;

  const handleCopy = () => {
    if (!activeFile) return;
    navigator.clipboard.writeText(activeFile.content).then(() => {
      setCopied(true);
      onNotify?.(`Copied ${activeFile.path} to clipboard`);
      setTimeout(() => setCopied(false), 1800);
    });
  };

  return (
    <div
      className={`h-72 flex-shrink-0 flex flex-col border-t ${
        isDark ? 'bg-gray-900 border-gray-700 text-gray-200' : 'bg-gray-900 border-gray-300 text-gray-100'
      }`}
    >
      {/* Top File Tabs & Actions */}
      <div className="flex items-center justify-between px-2 py-1.5 bg-gray-950 border-b border-gray-800 gap-2">
        <div className="flex items-center gap-1 overflow-x-auto">
          {projectFiles.map((file) => {
            const isActive = file.path === activeFile?.path;
            return (
              <button
                key={file.path}
                type="button"
                onClick={() => setActivePath(file.path)}
                className={`px-2.5 py-1 rounded text-xs font-mono whitespace-nowrap transition-colors ${
                  isActive
                    ? 'bg-indigo-600 text-white font-semibold'
                    : 'text-gray-400 hover:text-gray-200 hover:bg-gray-800'
                }`}
              >
                {file.path}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1.5 flex-shrink-0">
          {highlightRange && (
            <span className="hidden md:inline text-[11px] font-mono text-indigo-300 bg-indigo-950/80 border border-indigo-700/60 px-2 py-0.5 rounded">
              {highlightRange.fnName}() · L{highlightRange.startLine}-{highlightRange.endLine}
            </span>
          )}
          <button
            type="button"
            onClick={handleCopy}
            className="flex items-center gap-1 px-2 py-1 rounded text-xs bg-gray-800 hover:bg-gray-700 text-gray-200"
            title="Copy current file"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Copied' : 'Copy'}
          </button>
          <button
            type="button"
            onClick={onDownloadZip}
            className="flex items-center gap-1 px-2 py-1 rounded text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-medium"
            title="Download full Fabric package (.zip)"
          >
            <Package className="w-3.5 h-3.5" />
            ZIP
          </button>
          <button
            type="button"
            onClick={onExpandModal}
            className="p-1 rounded text-gray-400 hover:text-white hover:bg-gray-800"
            title="Open full Code Studio modal"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded text-gray-400 hover:text-white hover:bg-gray-800"
            title="Close live code drawer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Code Viewport */}
      <div className="flex-1 overflow-hidden">
        {activeFile && (
          <CodeHighlighter
            code={activeFile.content}
            language={activeFile.language}
            highlightRange={highlightRange}
          />
        )}
      </div>
    </div>
  );
}
