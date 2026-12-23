'use client';

import { useEffect } from 'react';
import { Box, FolderOpen, Home, Settings, Wand2 } from 'lucide-react';
import { useStudioStore } from '@/lib/store/useStudioStore';
import type { AppRoute } from '@/lib/types/studio';
import { HomeView } from './views/HomeView';
import { WorkspaceView } from './workspace/WorkspaceView';
import { AIStudioView } from './views/AIStudioView';
import { AssetsView } from './views/AssetsView';
import { SettingsView } from './views/SettingsView';
import { OfflineBanner } from './pwa/OfflineBanner';
import { ToastStack } from './ui/ToastStack';

const NAV_ITEMS: Array<{ id: AppRoute; label: string; icon: React.ReactNode }> = [
  { id: 'home', label: 'Home', icon: <Home className="w-4 h-4" /> },
  { id: 'workspace', label: 'Workspace', icon: <Box className="w-4 h-4" /> },
  { id: 'ai-studio', label: 'AI Studio', icon: <Wand2 className="w-4 h-4" /> },
  { id: 'assets', label: 'Assets', icon: <FolderOpen className="w-4 h-4" /> },
  { id: 'settings', label: 'Settings', icon: <Settings className="w-4 h-4" /> },
];

export function StudioShell() {
  const route = useStudioStore((s) => s.route);
  const setRoute = useStudioStore((s) => s.setRoute);
  const engine = useStudioStore((s) => s.engine);
  const hydrateFromIndexedDB = useStudioStore((s) => s.hydrateFromIndexedDB);

  useEffect(() => {
    hydrateFromIndexedDB();
  }, [hydrateFromIndexedDB]);

  // Trigger Babylon canvas resize whenever returning to Workspace
  useEffect(() => {
    if (route === 'workspace' && engine) {
      const id = requestAnimationFrame(() => engine.handleResize());
      return () => cancelAnimationFrame(id);
    }
  }, [route, engine]);

  return (
    <div className="h-[100dvh] w-full flex flex-col bg-[#0F1115] text-[#F0F2F5] overflow-hidden">
      {/* Desktop Top Navigation Bar (Clean 3-zone contract) */}
      <header className="hidden md:flex h-12 items-center justify-between gap-8 px-5 border-b border-[#2A2F3A] bg-[#0F1115] shrink-0 z-30">
        <button
          type="button"
          onClick={() => setRoute('home')}
          className="text-sm font-semibold tracking-tight text-[#F0F2F5] whitespace-nowrap shrink-0 cursor-pointer"
        >
          MOTIVE 3D Studio
        </button>

        <nav className="flex items-center gap-6 text-xs font-medium">
          {NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setRoute(item.id)}
              className={`py-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer border-b-2 ${
                route === item.id
                  ? 'border-[#3B82F6] text-[#F0F2F5]'
                  : 'border-transparent text-[#9BA3B0] hover:text-[#F0F2F5]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <button
          type="button"
          onClick={() => setRoute('workspace')}
          className="px-3.5 py-1.5 rounded-md bg-[#3B82F6] text-xs font-medium text-white hover:bg-[#2563EB] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          Open Viewport
        </button>
      </header>

      {/* Main Content Area — Keep Workspace mounted so the single Babylon.js scene persists */}
      <div className="flex-1 min-h-0 relative overflow-hidden">
        <div className={route === 'workspace' ? 'w-full h-full' : 'hidden'}>
          <WorkspaceView />
        </div>
        {route === 'home' && <HomeView />}
        {route === 'ai-studio' && <AIStudioView />}
        {route === 'assets' && <AssetsView />}
        {route === 'settings' && <SettingsView />}
      </div>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Primary navigation"
        className="md:hidden grid grid-cols-5 h-14 border-t border-[#2A2F3A] bg-[#0F1115] shrink-0 z-40"
      >
        {NAV_ITEMS.map((item) => {
          const active = route === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setRoute(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium cursor-pointer transition-colors ${
                active ? 'text-[#60A5FA]' : 'text-[#9BA3B0]'
              }`}
            >
              {item.icon}
              <span className="truncate max-w-full px-1">{item.label}</span>
            </button>
          );
        })}
      </nav>

      <OfflineBanner />
      <ToastStack />
    </div>
  );
}
