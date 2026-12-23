import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { useStudioStore } from '@/src/lib/store/useStudioStore';

export function ToastStack() {
  const toasts = useStudioStore((s) => s.toasts);
  const dismissToast = useStudioStore((s) => s.dismissToast);

  if (toasts.length === 0) return null;

  return (
    <div className="pointer-events-none fixed bottom-20 left-1/2 z-[60] flex w-[calc(100%-24px)] max-w-md -translate-x-1/2 flex-col gap-2 md:bottom-5 md:left-auto md:right-5 md:translate-x-0">
      {toasts.map((t) => {
        const Icon =
          t.tone === 'success'
            ? CheckCircle2
            : t.tone === 'error'
              ? XCircle
              : t.tone === 'warning'
                ? AlertTriangle
                : Info;
        const border =
          t.tone === 'success'
            ? 'border-emerald-500/40'
            : t.tone === 'error'
              ? 'border-red-500/40'
              : t.tone === 'warning'
                ? 'border-amber-500/40'
                : 'border-[#2A2F3A]';
        const iconColor =
          t.tone === 'success'
            ? 'text-emerald-400'
            : t.tone === 'error'
              ? 'text-red-400'
              : t.tone === 'warning'
                ? 'text-amber-400'
                : 'text-[#3B82F6]';

        return (
          <div
            key={t.id}
            role="status"
            className={`pointer-events-auto flex items-start gap-2.5 rounded-md border ${border} bg-[#161920] px-3.5 py-2.5 text-xs text-[#F0F2F5] shadow-lg`}
          >
            <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${iconColor}`} />
            <span className="flex-1 leading-relaxed">{t.message}</span>
            <button
              type="button"
              onClick={() => dismissToast(t.id)}
              className="shrink-0 rounded p-0.5 text-[#9BA3B0] hover:bg-[#1E222B] hover:text-[#F0F2F5]"
              aria-label="Dismiss notification"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
