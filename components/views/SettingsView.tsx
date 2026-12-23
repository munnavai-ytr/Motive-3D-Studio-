'use client';

import { useEffect, useState } from 'react';
import { CheckCircle2, HardDrive, RefreshCw, ShieldAlert } from 'lucide-react';
import { dbService } from '@/lib/storage/indexedDb';
import { fetchProviderHealth, type AIProviderInfo } from '@/lib/ai/providers';
import { useStudioStore } from '@/lib/store/useStudioStore';
import { PWAInstallButton } from '@/components/pwa/PWAInstallButton';

export function SettingsView() {
  const settings = useStudioStore((s) => s.settings);
  const setSettings = useStudioStore((s) => s.setSettings);
  const storageInfo = useStudioStore((s) => s.storageInfo);
  const setStorageInfo = useStudioStore((s) => s.setStorageInfo);
  const backend = useStudioStore((s) => s.backend);
  const pushToast = useStudioStore((s) => s.pushToast);

  const [providers, setProviders] = useState<AIProviderInfo[]>([]);
  const [checkingAI, setCheckingAI] = useState(false);

  const checkHealth = async () => {
    setCheckingAI(true);
    const list = await fetchProviderHealth();
    setProviders(list);
    setCheckingAI(false);
  };

  useEffect(() => {
    checkHealth();
  }, []);

  const handleRequestPersist = async () => {
    const granted = await dbService.requestPersistentStorage();
    const info = await dbService.getStorageInfo();
    setStorageInfo(info);
    pushToast(
      granted ? 'Persistent browser storage granted.' : 'Browser declined persistent storage (standard storage remains active).',
      granted ? 'success' : 'warning'
    );
  };

  return (
    <div className="h-full overflow-y-auto px-4 py-6 sm:px-6 lg:px-10 max-w-4xl mx-auto pb-24">
      <div className="border-b border-[#2A2F3A] pb-6 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#F0F2F5]">
            Settings
          </h1>
          <p className="mt-1.5 text-sm text-[#9BA3B0]">
            Configure mobile rendering quality, touch controls, local storage, and AI provider adapters.
          </p>
        </div>
        <PWAInstallButton />
      </div>

      {/* Graphics & Performance */}
      <section className="mt-8 space-y-5 border-b border-[#2A2F3A] pb-8">
        <div>
          <h2 className="text-base font-semibold text-[#F0F2F5]">Graphics & Performance</h2>
          <p className="text-xs text-[#9BA3B0] mt-0.5">
            Active renderer: {backend} · WebGL 2 baseline ensures compatibility across Android smartphones.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="rounded-md border border-[#2A2F3A] bg-[#161920] p-4">
            <label className="block text-xs font-medium text-[#9BA3B0] mb-2">
              Graphics Quality
            </label>
            <div className="grid grid-cols-3 gap-1.5">
              {(['low', 'medium', 'high'] as const).map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() =>
                    setSettings({
                      ...settings,
                      quality: q,
                      pixelRatio: q === 'low' ? 1.0 : q === 'medium' ? 1.5 : 2.0,
                      shadowsEnabled: q !== 'low',
                    })
                  }
                  className={`py-2 rounded text-xs font-medium capitalize cursor-pointer min-h-[38px] ${
                    settings.quality === q
                      ? 'bg-[#3B82F6] text-white'
                      : 'bg-[#0F1115] text-[#9BA3B0] border border-[#2A2F3A]'
                  }`}
                >
                  {q}
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-md border border-[#2A2F3A] bg-[#161920] p-4">
            <label className="block text-xs font-medium text-[#9BA3B0] mb-2">
              Appearance Theme
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              {(['dark', 'light'] as const).map((th) => (
                <button
                  key={th}
                  type="button"
                  onClick={() => setSettings({ ...settings, theme: th })}
                  className={`py-2 rounded text-xs font-medium capitalize cursor-pointer min-h-[38px] ${
                    settings.theme === th
                      ? 'bg-[#3B82F6] text-white'
                      : 'bg-[#0F1115] text-[#9BA3B0] border border-[#2A2F3A]'
                  }`}
                >
                  {th}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <ToggleRow
            label="Mobile Battery / Performance Mode"
            description="Lowers GPU power preference for low-range Android hardware."
            checked={settings.performanceMode}
            onChange={(v) => setSettings({ ...settings, performanceMode: v })}
          />
          <ToggleRow
            label="Real-Time Shadows"
            description="Toggle blurred exponential directional shadows."
            checked={settings.shadowsEnabled}
            onChange={(v) => setSettings({ ...settings, shadowsEnabled: v })}
          />
          <ToggleRow
            label="Autosave to IndexedDB"
            description={`Saves scene edits automatically every ${settings.autosaveIntervalSec}s.`}
            checked={settings.autosaveEnabled}
            onChange={(v) => setSettings({ ...settings, autosaveEnabled: v })}
          />
          <ToggleRow
            label="Prefer WebGPU (Experimental)"
            description="Falls back cleanly to WebGL 2 if WebGPU is unavailable."
            checked={settings.preferWebGPU}
            onChange={(v) => setSettings({ ...settings, preferWebGPU: v })}
          />
        </div>
      </section>

      {/* Render & Export */}
      <section className="mt-8 space-y-4 border-b border-[#2A2F3A] pb-8">
        <h2 className="text-base font-semibold text-[#F0F2F5]">Import / Export & Render Preferences</h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="rounded-md border border-[#2A2F3A] bg-[#161920] p-4">
            <label className="block text-xs text-[#9BA3B0] mb-1.5">Default Export Format</label>
            <select
              value={settings.defaultExportFormat}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  defaultExportFormat: e.target.value as 'glb' | 'gltf' | 'obj' | 'stl',
                })
              }
              className="w-full rounded border border-[#2A2F3A] bg-[#0F1115] px-2.5 py-2 text-sm text-[#F0F2F5] min-h-[40px]"
            >
              <option value="glb">GLB (Single File)</option>
              <option value="gltf">GLTF</option>
              <option value="obj">OBJ</option>
              <option value="stl">STL</option>
            </select>
          </div>
          <div className="rounded-md border border-[#2A2F3A] bg-[#161920] p-4">
            <label className="block text-xs text-[#9BA3B0] mb-1.5">Render Resolution</label>
            <select
              value={settings.renderResolution}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  renderResolution: e.target.value as '720p' | '1080p' | '1440p',
                })
              }
              className="w-full rounded border border-[#2A2F3A] bg-[#0F1115] px-2.5 py-2 text-sm text-[#F0F2F5] min-h-[40px]"
            >
              <option value="720p">720p (Fast Mobile)</option>
              <option value="1080p">1080p HD</option>
              <option value="1440p">1440p QHD</option>
            </select>
          </div>
          <div className="rounded-md border border-[#2A2F3A] bg-[#161920] p-4">
            <label className="block text-xs text-[#9BA3B0] mb-1.5">Aspect Ratio</label>
            <select
              value={settings.renderAspect}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  renderAspect: e.target.value as '16:9' | '1:1' | '9:16' | '4:3',
                })
              }
              className="w-full rounded border border-[#2A2F3A] bg-[#0F1115] px-2.5 py-2 text-sm text-[#F0F2F5] min-h-[40px]"
            >
              <option value="16:9">16:9 Landscape</option>
              <option value="1:1">1:1 Square</option>
              <option value="9:16">9:16 Portrait</option>
              <option value="4:3">4:3 Standard</option>
            </select>
          </div>
        </div>
      </section>

      {/* AI Provider Configuration (Server-managed secrets) */}
      <section className="mt-8 space-y-4 border-b border-[#2A2F3A] pb-8">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[#F0F2F5]">AI Provider Adapters</h2>
            <p className="text-xs text-[#9BA3B0] mt-0.5">
              Credentials are managed securely on the server via environment secrets (never stored in the browser).
            </p>
          </div>
          <button
            type="button"
            onClick={checkHealth}
            disabled={checkingAI}
            className="flex items-center gap-1.5 rounded-md border border-[#2A2F3A] bg-[#161920] px-3 py-2 text-xs text-[#F0F2F5] hover:bg-[#1E222B] cursor-pointer min-h-[38px]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${checkingAI ? 'animate-spin' : ''}`} />
            Check Status
          </button>
        </div>

        <div className="space-y-2.5">
          {providers.map((p) => {
            const active = settings.aiProvider === p.id;
            return (
              <div
                key={p.id}
                className={`rounded-md border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                  active ? 'border-[#3B82F6] bg-[#3B82F6]/8' : 'border-[#2A2F3A] bg-[#161920]'
                }`}
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-[#F0F2F5]">{p.label}</span>
                    {p.configured ? (
                      <span className="inline-flex items-center gap-1 text-xs text-emerald-400">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Configured
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs text-amber-400">
                        <ShieldAlert className="w-3.5 h-3.5" /> Missing secret
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#9BA3B0] mt-1">{p.description}</p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setSettings({
                        ...settings,
                        aiProvider: p.id,
                        aiModel: p.models[0],
                      })
                    }
                    className={`rounded px-3.5 py-1.5 text-xs font-medium cursor-pointer min-h-[36px] ${
                      active
                        ? 'bg-[#3B82F6] text-white'
                        : 'border border-[#2A2F3A] bg-[#0F1115] text-[#F0F2F5] hover:border-[#3B82F6]'
                    }`}
                  >
                    {active ? 'Active' : 'Select'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        <div className="rounded-md border border-[#2A2F3A] bg-[#161920] p-4">
          <label className="block text-xs font-medium text-[#9BA3B0] mb-1.5">Active AI Model</label>
          <select
            value={settings.aiModel}
            onChange={(e) => setSettings({ ...settings, aiModel: e.target.value })}
            className="w-full sm:w-72 rounded border border-[#2A2F3A] bg-[#0F1115] px-2.5 py-2 text-sm text-[#F0F2F5] min-h-[40px]"
          >
            {(providers.find((p) => p.id === settings.aiProvider)?.models ?? ['gemini-helium']).map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </div>
      </section>

      {/* Storage Management */}
      <section className="mt-8 space-y-4">
        <h2 className="text-base font-semibold text-[#F0F2F5]">Local Storage</h2>
        <div className="rounded-md border border-[#2A2F3A] bg-[#161920] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <HardDrive className="w-5 h-5 text-[#60A5FA] shrink-0 mt-0.5" />
            <div>
              <div className="text-sm font-medium text-[#F0F2F5] tabular-nums">
                {(storageInfo.usage / (1024 * 1024)).toFixed(2)} MB used
                {storageInfo.quota > 0 ? ` / ${(storageInfo.quota / (1024 * 1024)).toFixed(0)} MB available` : ''}
              </div>
              <p className="text-xs text-[#9BA3B0] mt-0.5">
                Persistent storage status: {storageInfo.persisted ? 'Granted' : 'Best effort (browser-managed)'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleRequestPersist}
            className="rounded-md border border-[#2A2F3A] bg-[#0F1115] px-4 py-2 text-xs font-medium text-[#F0F2F5] hover:border-[#3B82F6] cursor-pointer min-h-[40px] whitespace-nowrap"
          >
            Request Persistent Storage
          </button>
        </div>

        <div className="pt-4 text-xs text-[#6B7280]">
          MOTIVE 3D Studio · Babylon.js WebGL 2 Engine · IndexedDB Local Storage · GLB / GLTF / OBJ / STL Interchange
        </div>
      </section>
    </div>
  );
}

function ToggleRow({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <div className="rounded-md border border-[#2A2F3A] bg-[#161920] p-4 flex items-center justify-between gap-4">
      <div>
        <div className="text-sm font-medium text-[#F0F2F5]">{label}</div>
        <div className="text-xs text-[#9BA3B0] mt-0.5">{description}</div>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative w-11 h-6 rounded-full shrink-0 transition-colors cursor-pointer ${
          checked ? 'bg-[#3B82F6]' : 'bg-[#2A2F3A]'
        }`}
      >
        <span
          className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white transition-transform ${
            checked ? 'translate-x-5' : 'translate-x-0'
          }`}
        />
      </button>
    </div>
  );
}
