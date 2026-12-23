import { useEffect, useState } from 'react';
import { HardDrive, RefreshCw, ShieldCheck, Smartphone, Sliders } from 'lucide-react';
import { useStudioStore } from '@/src/lib/store/useStudioStore';
import { dbService } from '@/src/lib/storage/indexedDb';
import { fetchProviderHealth, type AIProviderInfo } from '@/src/lib/ai/providers';
import { PWAInstallButton } from '@/src/components/pwa/PWAInstallButton';

export function SettingsView() {
  const settings = useStudioStore((s) => s.settings);
  const setSettings = useStudioStore((s) => s.setSettings);
  const backend = useStudioStore((s) => s.backend);
  const storageInfo = useStudioStore((s) => s.storageInfo);
  const setStorageInfo = useStudioStore((s) => s.setStorageInfo);
  const pushToast = useStudioStore((s) => s.pushToast);

  const [providers, setProviders] = useState<AIProviderInfo[]>([]);
  const [checkingHealth, setCheckingHealth] = useState(false);

  const checkHealth = async () => {
    setCheckingHealth(true);
    try {
      const list = await fetchProviderHealth();
      setProviders(list);
    } finally {
      setCheckingHealth(false);
    }
  };

  useEffect(() => {
    checkHealth();
  }, []);

  const update = (patch: Partial<typeof settings>) => setSettings({ ...settings, ...patch });

  const handleRequestPersist = async () => {
    const ok = await dbService.requestPersistentStorage();
    const info = await dbService.getStorageInfo();
    setStorageInfo(info);
    pushToast(
      ok ? 'Persistent local storage granted.' : 'Browser kept storage as best-effort.',
      ok ? 'success' : 'info',
    );
  };

  const handleClearAIChat = async () => {
    await dbService.clearAIMessages();
    useStudioStore.getState().setAIMessages([]);
    pushToast('Cleared local AI conversation history.', 'info');
  };

  const activeProvider = providers.find((p) => p.id === settings.aiProvider);
  const formatMB = (b: number) => `${(b / (1024 * 1024)).toFixed(1)} MB`;

  return (
    <div className="h-full overflow-y-auto bg-[#0F1115] px-4 py-6 text-[#F0F2F5] sm:px-6 lg:px-8">
      <div className="mx-auto max-w-4xl space-y-6 pb-20 md:pb-8">
        <header className="border-b border-[#2A2F3A] pb-4">
          <h1 className="text-xl font-semibold sm:text-2xl">Settings</h1>
          <p className="mt-1 text-xs text-[#9BA3B0]">
            Configure graphics performance, touch input, export defaults, server-side AI provider adapters, and local storage.
          </p>
        </header>

        <section className="space-y-4 rounded-lg border border-[#2A2F3A] bg-[#161920] p-5">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Sliders className="h-4 w-4 text-[#3B82F6]" />
            <span>Graphics & Viewport</span>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs text-[#9BA3B0]" htmlFor="set-quality">
                Graphics Quality
              </label>
              <select
                id="set-quality"
                value={settings.quality}
                onChange={(e) => update({ quality: e.target.value as 'low' | 'medium' | 'high' })}
                className="h-10 w-full rounded-md border border-[#2A2F3A] bg-[#0F1115] px-3 text-xs text-[#F0F2F5] focus:border-[#3B82F6] focus:outline-none"
              >
                <option value="low">Low (Mobile Battery Saver)</option>
                <option value="medium">Medium (Balanced)</option>
                <option value="high">High (Desktop / Flagship)</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs text-[#9BA3B0]" htmlFor="set-theme">
                Interface Theme
              </label>
              <select
                id="set-theme"
                value={settings.theme}
                onChange={(e) => update({ theme: e.target.value as 'dark' | 'light' })}
                className="h-10 w-full rounded-md border border-[#2A2F3A] bg-[#0F1115] px-3 text-xs text-[#F0F2F5] focus:border-[#3B82F6] focus:outline-none"
              >
                <option value="dark">Dark Charcoal</option>
                <option value="light">Light Neutral</option>
              </select>
            </div>
            <label className="flex items-center justify-between rounded-md border border-[#2A2F3A] bg-[#0F1115] px-3 py-2.5 text-xs">
              <span>Performance Mode</span>
              <input
                type="checkbox"
                checked={settings.performanceMode}
                onChange={(e) => update({ performanceMode: e.target.checked })}
                className="h-4 w-4 accent-[#3B82F6]"
              />
            </label>
            <label className="flex items-center justify-between rounded-md border border-[#2A2F3A] bg-[#0F1115] px-3 py-2.5 text-xs">
              <span>Shadows Enabled</span>
              <input
                type="checkbox"
                checked={settings.shadowsEnabled}
                onChange={(e) => update({ shadowsEnabled: e.target.checked })}
                className="h-4 w-4 accent-[#3B82F6]"
              />
            </label>
            <label className="flex items-center justify-between rounded-md border border-[#2A2F3A] bg-[#0F1115] px-3 py-2.5 text-xs">
              <span>Prefer WebGPU (Experimental)</span>
              <input
                type="checkbox"
                checked={settings.preferWebGPU}
                onChange={(e) => update({ preferWebGPU: e.target.checked })}
                className="h-4 w-4 accent-[#3B82F6]"
              />
            </label>
            <label className="flex items-center justify-between rounded-md border border-[#2A2F3A] bg-[#0F1115] px-3 py-2.5 text-xs">
              <span>Autosave Enabled</span>
              <input
                type="checkbox"
                checked={settings.autosaveEnabled}
                onChange={(e) => update({ autosaveEnabled: e.target.checked })}
                className="h-4 w-4 accent-[#3B82F6]"
              />
            </label>
          </div>
          <p className="text-[11px] text-[#9BA3B0]">
            Active render backend: <span className="font-medium text-[#F0F2F5]">{backend}</span>. WebGL 2 is used as the universal baseline across Android and desktop browsers.
          </p>
        </section>

        <section className="space-y-4 rounded-lg border border-[#2A2F3A] bg-[#161920] p-5">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Smartphone className="h-4 w-4 text-[#3B82F6]" />
            <span>Touch Controls & Export Preferences</span>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <div className="mb-1 flex justify-between text-xs text-[#9BA3B0]">
                <span>Touch Sensitivity</span>
                <span className="tabular-nums text-[#F0F2F5]">
                  {settings.touchSensitivity.toFixed(1)}×
                </span>
              </div>
              <input
                type="range"
                min={0.5}
                max={2.0}
                step={0.1}
                value={settings.touchSensitivity}
                onChange={(e) => update({ touchSensitivity: parseFloat(e.target.value) })}
                className="studio-slider"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-[#9BA3B0]" htmlFor="set-export-fmt">
                Default Export Format
              </label>
              <select
                id="set-export-fmt"
                value={settings.defaultExportFormat}
                onChange={(e) =>
                  update({ defaultExportFormat: e.target.value as 'glb' | 'gltf' | 'obj' | 'stl' })
                }
                className="h-10 w-full rounded-md border border-[#2A2F3A] bg-[#0F1115] px-3 text-xs text-[#F0F2F5]"
              >
                <option value="glb">GLB (Binary glTF — Recommended)</option>
                <option value="gltf">GLTF (JSON)</option>
                <option value="obj">OBJ (Geometry)</option>
                <option value="stl">STL (3D Printing)</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs text-[#9BA3B0]" htmlFor="set-res">
                Render Resolution
              </label>
              <select
                id="set-res"
                value={settings.renderResolution}
                onChange={(e) =>
                  update({ renderResolution: e.target.value as '720p' | '1080p' | '1440p' })
                }
                className="h-10 w-full rounded-md border border-[#2A2F3A] bg-[#0F1115] px-3 text-xs text-[#F0F2F5]"
              >
                <option value="720p">720p (1280px wide)</option>
                <option value="1080p">1080p (1920px wide)</option>
                <option value="1440p">1440p (2560px wide)</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs text-[#9BA3B0]" htmlFor="set-aspect">
                Render Aspect Ratio
              </label>
              <select
                id="set-aspect"
                value={settings.renderAspect}
                onChange={(e) =>
                  update({ renderAspect: e.target.value as '16:9' | '1:1' | '9:16' | '4:3' })
                }
                className="h-10 w-full rounded-md border border-[#2A2F3A] bg-[#0F1115] px-3 text-xs text-[#F0F2F5]"
              >
                <option value="16:9">16:9 Widescreen</option>
                <option value="1:1">1:1 Square</option>
                <option value="9:16">9:16 Vertical Mobile</option>
                <option value="4:3">4:3 Standard</option>
              </select>
            </div>
          </div>
        </section>

        <section className="space-y-4 rounded-lg border border-[#2A2F3A] bg-[#161920] p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <ShieldCheck className="h-4 w-4 text-[#3B82F6]" />
              <span>AI Orchestrator Adapters (Server-Managed)</span>
            </div>
            <button
              type="button"
              onClick={checkHealth}
              disabled={checkingHealth}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#2A2F3A] bg-[#1E222B] px-3 text-xs hover:border-[#3B82F6] disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${checkingHealth ? 'animate-spin' : ''}`} />
              <span>Check Status</span>
            </button>
          </div>
          <p className="text-xs leading-relaxed text-[#9BA3B0]">
            AI provider credentials are managed exclusively through server environment variables and never entered or stored in the browser. Manual 3D editing works fully without AI connectivity.
          </p>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs text-[#9BA3B0]" htmlFor="set-ai-provider">
                Active Provider
              </label>
              <select
                id="set-ai-provider"
                value={settings.aiProvider}
                onChange={(e) => {
                  const nextProv = e.target.value as 'gemini' | 'openai-compatible' | 'openrouter';
                  const info = providers.find((p) => p.id === nextProv);
                  update({
                    aiProvider: nextProv,
                    aiModel: info?.models[0] ?? settings.aiModel,
                  });
                }}
                className="h-10 w-full rounded-md border border-[#2A2F3A] bg-[#0F1115] px-3 text-xs text-[#F0F2F5]"
              >
                <option value="gemini">Google Gemini (Server)</option>
                <option value="openai-compatible">OpenAI-Compatible (Server)</option>
                <option value="openrouter">OpenRouter (Server)</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs text-[#9BA3B0]" htmlFor="set-ai-model">
                Model
              </label>
              <select
                id="set-ai-model"
                value={settings.aiModel}
                onChange={(e) => update({ aiModel: e.target.value })}
                className="h-10 w-full rounded-md border border-[#2A2F3A] bg-[#0F1115] px-3 text-xs text-[#F0F2F5]"
              >
                {(activeProvider?.models ?? [settings.aiModel]).map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="divide-y divide-[#2A2F3A] rounded-md border border-[#2A2F3A] bg-[#0F1115]">
            {providers.map((p) => (
              <div key={p.id} className="flex items-center justify-between px-3 py-2.5 text-xs">
                <div>
                  <div className="font-medium text-[#F0F2F5]">{p.label}</div>
                  <div className="text-[11px] text-[#9BA3B0]">{p.description}</div>
                </div>
                <span
                  className={`text-[11px] font-medium ${
                    p.configured ? 'text-emerald-400' : 'text-amber-400'
                  }`}
                >
                  {p.configured ? 'Configured' : 'Missing Secret'}
                </span>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              onClick={handleClearAIChat}
              className="h-9 rounded-md border border-[#2A2F3A] bg-[#1E222B] px-3.5 text-xs text-[#F0F2F5] hover:border-red-500/50 hover:text-red-300"
            >
              Clear AI Chat History
            </button>
          </div>
        </section>

        <section className="space-y-3 rounded-lg border border-[#2A2F3A] bg-[#161920] p-5">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <HardDrive className="h-4 w-4 text-[#3B82F6]" />
            <span>Storage & App Install</span>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-[#9BA3B0]">
            <span className="tabular-nums">
              Usage: {formatMB(storageInfo.usage)} / {formatMB(storageInfo.quota)} ·{' '}
              {storageInfo.persisted ? 'Persistent' : 'Standard browser quota'}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleRequestPersist}
                className="h-9 rounded-md border border-[#2A2F3A] bg-[#1E222B] px-3.5 text-xs font-medium text-[#F0F2F5] hover:border-[#3B82F6]"
              >
                Request Persistent Storage
              </button>
              <PWAInstallButton compact />
            </div>
          </div>
          <p className="border-t border-[#2A2F3A] pt-3 text-[11px] text-[#6B7280]">
            MOTIVE 3D Studio · Babylon.js WebGL 2 Engine · IndexedDB Local Database · GLB/GLTF/OBJ/STL Interchange
          </p>
        </section>
      </div>
    </div>
  );
}
