import { useState, useEffect } from 'react';
import { X, Download, FileCode2, Copy, Check, Package } from 'lucide-react';
import { useTheme } from '../ThemeContext';
import CodeHighlighter from './CodeHighlighter';

export default function CodeModal({
  showCodeModal,
  setShowCodeModal,
  projectFiles = [],
  targetLanguage,
  setTargetLanguage,
  onDownloadZip,
  onNotify,
}) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const [activePath, setActivePath] = useState(projectFiles[0]?.path || '');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!projectFiles.some((f) => f.path === activePath) && projectFiles[0]) {
      setActivePath(projectFiles[0].path);
    }
  }, [projectFiles, activePath]);

  if (!showCodeModal) return null;

  const activeFile = projectFiles.find((f) => f.path === activePath) || projectFiles[0];

  const handleCopy = () => {
    if (!activeFile) return;
    navigator.clipboard.writeText(activeFile.content).then(() => {
      setCopied(true);
      onNotify?.(`Copied ${activeFile.path} to clipboard`);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  const handleDownloadSingle = () => {
    if (!activeFile) return;
    const blob = new Blob([activeFile.content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = activeFile.path.split('/').pop();
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fixed inset-0 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4 z-50">
      <div
        className={`${
          isDark ? 'bg-gray-900 border-gray-700 text-gray-100' : 'bg-white border-gray-300 text-gray-900'
        } border rounded-xl shadow-2xl w-11/12 max-w-6xl h-[85vh] flex flex-col overflow-hidden`}
      >
        {/* Modal Header */}
        <div className="bg-gray-950 text-white px-4 py-3 flex items-center justify-between border-b border-gray-800">
          <div className="flex items-center gap-3">
            <FileCode2 className="h-5 w-5 text-indigo-400" />
            <div>
              <h3 className="font-bold text-sm">Generated Chaincode Package</h3>
              <p className="text-[11px] text-gray-400">
                {projectFiles.length} production files ready for Hyperledger Fabric v2+
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {/* Language Switcher */}
            <div className="flex bg-gray-800 rounded-md p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setTargetLanguage('go')}
                className={`px-2.5 py-1 rounded font-medium transition-colors ${
                  targetLanguage === 'go' ? 'bg-indigo-600 text-white' : 'text-gray-400 hover:text-white'
                }`}
              >
                Go (v2)
              </button>
              <button
                type="button"
                onClick={() => setTargetLanguage('typescript')}
                className={`px-2.5 py-1 rounded font-medium transition-colors ${
                  targetLanguage === 'typescript' ? 'bg-indigo-600 text-white' : 'text-gray-400 hover:text-white'
                }`}
              >
                TypeScript
              </button>
            </div>

            <button
              type="button"
              onClick={() => setShowCodeModal(false)}
              className="p-1 rounded text-gray-400 hover:text-white hover:bg-gray-800"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* File Sidebar + Code Viewport */}
        <div className="flex flex-1 overflow-hidden">
          <div className="w-60 bg-gray-900 border-r border-gray-800 p-2.5 overflow-y-auto flex-shrink-0 space-y-1">
            <div className="text-[10px] font-bold uppercase tracking-wider text-gray-500 px-2 pb-1">
              Package Files
            </div>
            {projectFiles.map((file) => {
              const isActive = file.path === activeFile?.path;
              return (
                <button
                  key={file.path}
                  type="button"
                  onClick={() => setActivePath(file.path)}
                  className={`w-full text-left px-2.5 py-1.5 rounded-md text-xs font-mono truncate transition-colors ${
                    isActive
                      ? 'bg-indigo-600 text-white font-semibold'
                      : 'text-gray-300 hover:bg-gray-800'
                  }`}
                  title={file.path}
                >
                  {file.path}
                </button>
              );
            })}
          </div>

          <div className="flex-1 flex flex-col overflow-hidden relative">
            <div className="flex items-center justify-between px-3 py-1.5 bg-[#161b22] border-b border-gray-800 text-xs">
              <span className="font-mono text-gray-300">{activeFile?.path}</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopy}
                  className="flex items-center gap-1 px-2.5 py-1 rounded bg-gray-800 hover:bg-gray-700 text-gray-200 text-xs"
                >
                  {copied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Copy File
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleDownloadSingle}
                  className="flex items-center gap-1 px-2.5 py-1 rounded bg-gray-800 hover:bg-gray-700 text-gray-200 text-xs"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download File
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-hidden">
              {activeFile && (
                <CodeHighlighter code={activeFile.content} language={activeFile.language} />
              )}
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="bg-gray-950 border-t border-gray-800 px-4 py-3 flex items-center justify-between">
          <p className="text-xs text-gray-400">
            Includes chaincode source, module config, unit tests, Dockerfile, and CLI invoke README.
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowCodeModal(false)}
              className="px-4 py-1.5 rounded-md bg-gray-800 hover:bg-gray-700 text-gray-200 text-xs font-medium"
            >
              Close
            </button>
            <button
              type="button"
              onClick={onDownloadZip}
              className="flex items-center gap-1.5 px-4 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow"
            >
              <Package className="h-4 w-4" />
              Download Full Package (.zip)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
