import { useEffect } from 'react';
import { Box, FolderKanban, Home, Settings, Sparkles } from 'lucide-react';
import { useStudioStore } from '@/src/lib/store/useStudioStore';
import type { AppRoute } from '@/src/lib/types/studio';
import { HomeView } from '@/src/components/views/HomeView';
import { AssetsView } from '@/src/components/views/AssetsView';
import { SettingsView } from '@/src/components/views/SettingsView';
import { AIStudioView } from '@/src/components/views/AIStudioView';
import { WorkspaceView } from '@/src/components/workspace/WorkspaceView';
import { OfflineBanner } from '@/src/components/pwa/OfflineBanner';
import { PWAInstallButton } from '@/src/components/pwa/PWAInstallButton';
import { ToastStack } from '@/src/components/ui/ToastStack';

const NAV_ITEMS: Array<{ id: AppRoute; label: string; icon: typeof Home }> = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'workspace', label: 'Workspace', icon: Box },
  { id: 'ai-studio', label: 'AI Studio', icon: Sparkles },
  { id: 'assets', label: 'Assets', icon: FolderKanban },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function StudioShell() {
  const route = useStudioStore((s) => s.route);
  const setRoute = useStudioStore((s) => s.setRoute);
  const engine = useStudioStore((s) => s.engine);
  const hydrateFromIndexedDB = useStudioStore((s) => s.hydrateFromIndexedDB);

  useEffect(() => {
    hydrateFromIndexedDB();
  }, [hydrateFromIndexedDB]);

  useEffect(() => {
    if (route === 'workspace' && engine) {
      requestAnimationFrame(() => engine.handleResize());
    }
  }, [route, engine]);

  return (
    <div className="flex h-dvh w-screen flex-col overflow-hidden bg-[#0F1115] text-[#F0F2F5]">
      <header className="hidden h-12 shrink-0 items-center justify-between border-b border-[#2A2F3A] bg-[#161920] px-4 md:flex">
        <div className="flex items-center gap-2.5">
          <img src="/icon.svg" alt="MOTIVE 3D" className="h-6 w-6 rounded" />
          <span className="text-sm font-semibold tracking-tight text-[#F0F2F5]">
            MOTIVE 3D Studio
          </span>
        </div>

        <nav className="flex items-center gap-1" aria-label="Primary Navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = route === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setRoute(item.id)}
                className={`flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-medium transition-colors ${
                  active
                    ? 'bg-[#3B82F6]/20 text-[#F0F2F5]'
                    : 'text-[#9BA3B0] hover:bg-[#1E222B] hover:text-[#F0F2F5]'
                }`}
              >
                <Icon className={`h-3.5 w-3.5 ${active ? 'text-[#3B82F6]' : ''}`} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-2">
          <PWAInstallButton compact />
        </div>
      </header>

      <OfflineBanner />

      <main className="relative min-h-0 flex-1 overflow-hidden">
        {/* Keep Workspace mounted so the single authoritative Babylon.js scene persists across tabs */}
        <div className={`h-full w-full ${route === 'workspace' ? 'block' : 'hidden'}`}>
          <WorkspaceView />
        </div>
        {route === 'home' && <HomeView />}
        {route === 'ai-studio' && <AIStudioView />}
        {route === 'assets' && <AssetsView />}
        {route === 'settings' && <SettingsView />}
      </main>

      <nav
        className="fixed bottom-0 left-0 right-0 z-40 grid h-[calc(56px+env(safe-area-inset-bottom))] grid-cols-5 border-t border-[#2A2F3A] bg-[#161920] pb-[env(safe-area-inset-bottom)] md:hidden"
        aria-label="Mobile Navigation"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = route === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setRoute(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors ${
                active ? 'text-[#3B82F6]' : 'text-[#9BA3B0]'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      <ToastStack />
    </div>
  );
}
