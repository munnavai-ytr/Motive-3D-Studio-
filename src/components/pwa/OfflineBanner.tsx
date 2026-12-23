import { WifiOff } from 'lucide-react';
import { usePWAInstall } from './usePWAInstall';

export function OfflineBanner() {
  const { isOnline } = usePWAInstall();
  if (isOnline) return null;

  return (
    <div
      className="flex items-center justify-center gap-2 border-b border-amber-500/30 bg-amber-950/60 px-3 py-1.5 text-xs text-amber-200"
      role="status"
    >
      <WifiOff className="h-3.5 w-3.5 shrink-0" />
      <span>Offline mode — manual 3D editing, local projects, and exports remain available.</span>
    </div>
  );
}
