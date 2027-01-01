import { ShieldAlert, AlertTriangle, Info, X, CheckCircle2 } from 'lucide-react';
import { useTheme } from '../ThemeContext';

export default function ValidationDrawer({ validation, onSelectNode, onClose }) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  return (
    <div
      className={`h-52 flex-shrink-0 flex flex-col border-t ${
        isDark ? 'bg-gray-900 border-gray-700 text-gray-200' : 'bg-white border-gray-200 text-gray-800'
      }`}
    >
      <div
        className={`flex items-center justify-between px-3 py-2 border-b text-xs font-semibold ${
          isDark ? 'border-gray-700 bg-gray-800/80' : 'border-gray-200 bg-gray-50'
        }`}
      >
        <div className="flex items-center gap-3">
          <span>Validation Diagnostics</span>
          <span className="text-red-500">{validation.errorCount} Errors</span>
          <span className="text-amber-500">{validation.warningCount} Warnings</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1 rounded hover:bg-gray-200 dark:hover:bg-gray-700"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
        {validation.issues.length === 0 ? (
          <div className="h-full flex items-center justify-center gap-2 text-emerald-500 text-xs font-medium">
            <CheckCircle2 className="w-4 h-4" />
            All checks passed! Your chaincode design is ready to export or simulate.
          </div>
        ) : (
          validation.issues.map((issue) => {
            const Icon =
              issue.severity === 'error'
                ? ShieldAlert
                : issue.severity === 'warning'
                  ? AlertTriangle
                  : Info;
            const colorCls =
              issue.severity === 'error'
                ? 'text-red-500'
                : issue.severity === 'warning'
                  ? 'text-amber-500'
                  : 'text-blue-400';

            return (
              <div
                key={issue.id}
                onClick={() => issue.nodeId && onSelectNode(issue.nodeId)}
                className={`flex items-start gap-2.5 px-3 py-2 rounded-md text-xs border ${
                  issue.nodeId ? 'cursor-pointer hover:border-indigo-500' : ''
                } ${isDark ? 'bg-gray-800/70 border-gray-700' : 'bg-gray-50 border-gray-200'}`}
              >
                <Icon className={`w-4 h-4 mt-0.5 flex-shrink-0 ${colorCls}`} />
                <div className="min-w-0 flex-1">
                  <div className="font-medium">{issue.message}</div>
                  {issue.hint && (
                    <div className={`text-[11px] mt-0.5 ${isDark ? 'text-gray-400' : 'text-gray-500'}`}>
                      {issue.hint}
                    </div>
                  )}
                </div>
                {issue.nodeId && (
                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-400">
                    Focus Block
                  </span>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
