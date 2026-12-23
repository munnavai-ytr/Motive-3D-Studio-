'use client';

import { useState } from 'react';
import { Download } from 'lucide-react';
import { usePWAInstall } from './usePWAInstall';

export function PWAInstallButton({ compact = false }: { compact?: boolean }) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={`flex items-center gap-2 rounded-md bg-[#3B82F6] text-white font-medium hover:bg-[#2563EB] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
          compact ? 'px-3 py-1.5 text-xs min-h-[36px]' : 'px-4 py-2 text-sm min-h-[44px]'
        }`}
      >
        <Download className="w-4 h-4 shrink-0" />
        Install App
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="flex items-center gap-2 rounded-md border border-[#2A2F3A] bg-[#1E222B] px-3 py-2 text-xs font-medium text-[#F0F2F5] hover:bg-[#262B36] transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[40px]"
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          Install on iOS
        </button>
        {showIOSGuide && (
          <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-4">
            <div className="w-full max-w-sm rounded-lg border border-[#2A2F3A] bg-[#161920] p-6">
              <h3 className="text-base font-semibold text-[#F0F2F5]">Install MOTIVE 3D Studio</h3>
              <p className="mt-2 text-sm text-[#9BA3B0] leading-relaxed">
                1. Tap the <strong className="text-[#F0F2F5]">Share</strong> button in Safari.
                <br />
                2. Scroll and tap <strong className="text-[#F0F2F5]">Add to Home Screen</strong>.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full rounded-md bg-[#3B82F6] py-2.5 text-sm font-medium text-white hover:bg-[#2563EB] cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}
