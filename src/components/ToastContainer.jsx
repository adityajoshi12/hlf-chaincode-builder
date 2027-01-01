import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';

export default function ToastContainer({ toasts, onDismiss }) {
  if (!toasts || toasts.length === 0) return null;

  return (
    <div className="fixed bottom-4 right-4 z-[60] flex flex-col gap-2 max-w-sm">
      {toasts.map((toast) => {
        const Icon =
          toast.type === 'error'
            ? AlertCircle
            : toast.type === 'info'
              ? Info
              : CheckCircle2;
        const bgCls =
          toast.type === 'error'
            ? 'bg-red-600 text-white'
            : toast.type === 'info'
              ? 'bg-indigo-600 text-white'
              : 'bg-emerald-600 text-white';

        return (
          <div
            key={toast.id}
            className={`flex items-center gap-2 px-3.5 py-2.5 rounded-lg shadow-xl text-xs font-medium ${bgCls}`}
          >
            <Icon className="w-4 h-4 flex-shrink-0" />
            <span className="flex-1">{toast.message}</span>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              className="opacity-75 hover:opacity-100"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
