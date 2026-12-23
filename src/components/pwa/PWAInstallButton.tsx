import { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from './usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
  className?: string;
}

export function PWAInstallButton({ compact = false, className = '' }: PWAInstallButtonProps) {
  const { canInstall, hasNativePrompt, isIOS, install } = usePWAInstall();
  const [showIOSHelp, setShowIOSHelp] = useState(false);

  if (!canInstall) return null;

  const handleClick = async () => {
    if (hasNativePrompt) {
      await install();
    } else if (isIOS) {
      setShowIOSHelp(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className={`inline-flex items-center justify-center gap-2 rounded-md border border-[#2A2F3A] bg-[#1E222B] text-[#F0F2F5] transition-colors hover:border-[#3B82F6] hover:bg-[#252A36] active:scale-[0.98] ${
          compact ? 'h-9 px-3 text-xs font-medium' : 'min-h-[40px] px-4 py-2 text-xs font-medium'
        } ${className}`}
      >
        <Download className="h-3.5 w-3.5 text-[#3B82F6]" />
        <span>Install App</span>
      </button>

      {showIOSHelp && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Install on iOS"
        >
          <div className="w-full max-w-sm rounded-lg border border-[#2A2F3A] bg-[#161920] p-5 text-[#F0F2F5]">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-semibold">Install MOTIVE 3D Studio</h3>
              <button
                type="button"
                onClick={() => setShowIOSHelp(false)}
                className="flex h-8 w-8 items-center justify-center rounded-md text-[#9BA3B0] hover:bg-[#1E222B] hover:text-[#F0F2F5]"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mb-3 text-xs leading-relaxed text-[#9BA3B0]">
              To install on your iPhone or iPad, tap the browser Share button and select{' '}
              <span className="font-medium text-[#F0F2F5]">Add to Home Screen</span>.
            </p>
            <div className="flex items-center gap-2 rounded-md border border-[#2A2F3A] bg-[#0F1115] px-3 py-2 text-xs text-[#9BA3B0]">
              <Share className="h-4 w-4 shrink-0 text-[#3B82F6]" />
              <span>Safari Share menu → Add to Home Screen</span>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
