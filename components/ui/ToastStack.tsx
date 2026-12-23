'use client';

import { X } from 'lucide-react';
import { useStudioStore } from '@/lib/store/useStudioStore';

export function ToastStack() {
  const toasts = useStudioStore((s) => s.toasts);
  const dismissToast = useStudioStore((s) => s.dismissToast);

  if (toasts.length === 0) return null;

  return (
    <div className="fixed top-14 right-3 z-[80] flex flex-col gap-2 max-w-[92vw] sm:max-w-sm pointer-events-none">
      {toasts.map((t) => {
        const toneClasses =
          t.tone === 'error'
            ? 'border-red-500/50 bg-[#231416] text-red-100'
            : t.tone === 'warning'
              ? 'border-amber-500/50 bg-[#231C12] text-amber-100'
              : t.tone === 'success'
                ? 'border-emerald-500/40 bg-[#132018] text-emerald-100'
                : 'border-[#2A2F3A] bg-[#161920] text-[#F0F2F5]';
        return (
          <div
            key={t.id}
            className={`pointer-events-auto flex items-start justify-between gap-3 rounded-md border px-3.5 py-2.5 text-xs leading-relaxed ${toneClasses}`}
          >
            <span>{t.message}</span>
            <button
              type="button"
              onClick={() => dismissToast(t.id)}
              className="text-current/70 hover:text-current shrink-0 cursor-pointer"
              aria-label="Dismiss message"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
