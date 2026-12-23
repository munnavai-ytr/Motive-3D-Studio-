import { useRef, useState } from 'react';
import {
  Box,
  Brush,
  Clock,
  Download,
  Layers,
  MousePointer2,
  Move,
  PanelLeft,
  PanelRight,
  Plus,
  Redo2,
  RotateCw,
  Save,
  Maximize2,
  Undo2,
  Upload,
  Wrench,
  X,
} from 'lucide-react';
import { useStudioStore } from '@/src/lib/store/useStudioStore';
import type { PrimitiveType, TransformTool, ViewportShading } from '@/src/lib/types/studio';
import { ViewportCanvas } from './ViewportCanvas';
import { SceneOutliner } from './SceneOutliner';
import { InspectorPanel } from './InspectorPanel';
import { TimelinePanel } from './TimelinePanel';

const PRIMITIVES: Array<{ id: PrimitiveType; label: string }> = [
  { id: 'cube', label: 'Cube' },
  { id: 'sphere', label: 'Sphere' },
  { id: 'uvsphere', label: 'UV Sphere' },
  { id: 'cylinder', label: 'Cylinder' },
  { id: 'cone', label: 'Cone' },
  { id: 'plane', label: 'Plane' },
  { id: 'torus', label: 'Torus' },
  { id: 'capsule', label: 'Capsule' },
];

export function WorkspaceView() {
  const engine = useStudioStore((s) => s.engine);
  const activeProject = useStudioStore((s) => s.activeProject);
  const canUndo = useStudioStore((s) => s.canUndo);
  const canRedo = useStudioStore((s) => s.canRedo);
  const isDirty = useStudioStore((s) => s.isDirty);
  const isSaving = useStudioStore((s) => s.isSaving);
  const saveActiveProject = useStudioStore((s) => s.saveActiveProject);
  const workspaceMode = useStudioStore((s) => s.workspaceMode);
  const setWorkspaceMode = useStudioStore((s) => s.setWorkspaceMode);
  const transformTool = useStudioStore((s) => s.transformTool);
  const setTransformTool = useStudioStore((s) => s.setTransformTool);
  const shading = useStudioStore((s) => s.shading);
  const setShading = useStudioStore((s) => s.setShading);
  const defaultExportFormat = useStudioStore((s) => s.settings.defaultExportFormat);
  const pushToast = useStudioStore((s) => s.pushToast);

  const [showOutlinerDesktop, setShowOutlinerDesktop] = useState(true);
  const [showInspectorDesktop, setShowInspectorDesktop] = useState(true);
  const [mobileDrawer, setMobileDrawer] = useState<'none' | 'outliner' | 'inspector'>('none');
  const [showTimeline, setShowTimeline] = useState(false);
  const [showAddMenu, setShowAddMenu] = useState(false);
  const [showExportMenu, setShowExportMenu] = useState(false);
  const [bonesVersion, setBonesVersion] = useState(0);
  const importRef = useRef<HTMLInputElement>(null);

  const handleImportModel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !engine) return;
    try {
      const res = await engine.importFile(file);
      pushToast(`Imported ${res.objects.length} mesh${res.objects.length !== 1 ? 'es' : ''} from "${file.name}".`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Model import failed.', 'error');
    }
  };

  const handleExport = async (format: 'glb' | 'gltf' | 'obj' | 'stl') => {
    setShowExportMenu(false);
    if (!engine) return;
    try {
      const name = (activeProject?.name || 'motive_scene').replace(/[^a-zA-Z0-9_-]/g, '_');
      const res = await engine.exportModel(format, name, false);
      pushToast(`Exported ${res.filename}.`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Export failed.', 'error');
    }
  };

  const handleAddPrimitive = (p: PrimitiveType) => {
    engine?.addPrimitive(p);
    setShowAddMenu(false);
    pushToast(`Added ${p}.`, 'success');
  };

  const tools: Array<{ id: TransformTool; icon: typeof MousePointer2; label: string }> = [
    { id: 'select', icon: MousePointer2, label: 'Select' },
    { id: 'move', icon: Move, label: 'Move' },
    { id: 'rotate', icon: RotateCw, label: 'Rotate' },
    { id: 'scale', icon: Maximize2, label: 'Scale' },
  ];

  return (
    <div className="flex h-full flex-col bg-[#0F1115] text-[#F0F2F5]">
      <div className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-[#2A2F3A] bg-[#161920] px-2 sm:px-3">
        <div className="flex min-w-0 items-center gap-1">
          <button
            type="button"
            onClick={() => {
              if (window.innerWidth < 1024) setMobileDrawer((d) => (d === 'outliner' ? 'none' : 'outliner'));
              else setShowOutlinerDesktop((v) => !v);
            }}
            className="flex h-8 w-8 items-center justify-center rounded text-[#9BA3B0] hover:bg-[#1E222B] hover:text-[#F0F2F5]"
            aria-label="Toggle Scene Outliner"
          >
            <PanelLeft className="h-4 w-4" />
          </button>
          <span className="truncate px-1 text-xs font-semibold text-[#F0F2F5]">
            {activeProject?.name ?? 'Untitled Studio'}
          </span>
          {isDirty && <span className="text-[10px] text-amber-400">•</span>}
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={!canUndo}
            onClick={() => engine?.history.undo()}
            className="flex h-8 w-8 items-center justify-center rounded text-[#F0F2F5] hover:bg-[#1E222B] disabled:opacity-35"
            aria-label="Undo"
            title="Undo"
          >
            <Undo2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            disabled={!canRedo}
            onClick={() => engine?.history.redo()}
            className="flex h-8 w-8 items-center justify-center rounded text-[#F0F2F5] hover:bg-[#1E222B] disabled:opacity-35"
            aria-label="Redo"
            title="Redo"
          >
            <Redo2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            disabled={isSaving}
            onClick={() => saveActiveProject(true).then(() => pushToast('Project saved locally.', 'success'))}
            className="flex h-8 items-center gap-1 rounded px-2 text-xs text-[#F0F2F5] hover:bg-[#1E222B] disabled:opacity-50"
            title="Save Project"
          >
            <Save className="h-3.5 w-3.5 text-[#3B82F6]" />
            <span className="hidden sm:inline">{isSaving ? 'Saving' : 'Save'}</span>
          </button>

          <select
            value={shading}
            onChange={(e) => setShading(e.target.value as ViewportShading)}
            aria-label="Viewport Shading"
            className="hidden h-8 rounded border border-[#2A2F3A] bg-[#0F1115] px-2 text-[11px] text-[#F0F2F5] sm:block"
          >
            <option value="solid">Solid</option>
            <option value="wireframe">Wireframe</option>
            <option value="material">Material</option>
            <option value="lighting">Lighting</option>
          </select>

          <button
            type="button"
            onClick={() => importRef.current?.click()}
            className="flex h-8 items-center gap-1 rounded px-2 text-xs text-[#F0F2F5] hover:bg-[#1E222B]"
            title="Import GLB / GLTF / OBJ / STL"
          >
            <Upload className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Import</span>
          </button>
          <input
            ref={importRef}
            type="file"
            accept=".glb,.gltf,.obj,.stl"
            onChange={handleImportModel}
            className="hidden"
          />

          <div className="relative">
            <button
              type="button"
              onClick={() => setShowExportMenu((v) => !v)}
              className="flex h-8 items-center gap-1 rounded bg-[#3B82F6] px-2.5 text-xs font-medium text-white hover:bg-[#2563EB]"
            >
              <Download className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Export</span>
            </button>
            {showExportMenu && (
              <div className="absolute right-0 top-10 z-40 w-40 rounded-md border border-[#2A2F3A] bg-[#161920] p-1 shadow-xl">
                {(['glb', 'gltf', 'obj', 'stl'] as const).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => handleExport(fmt)}
                    className="flex w-full items-center justify-between rounded px-2.5 py-2 text-left text-xs uppercase text-[#F0F2F5] hover:bg-[#1E222B]"
                  >
                    <span>{fmt}</span>
                    {fmt === defaultExportFormat && (
                      <span className="text-[10px] text-[#3B82F6]">default</span>
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              if (window.innerWidth < 1024) setMobileDrawer((d) => (d === 'inspector' ? 'none' : 'inspector'));
              else setShowInspectorDesktop((v) => !v);
            }}
            className="flex h-8 w-8 items-center justify-center rounded text-[#9BA3B0] hover:bg-[#1E222B] hover:text-[#F0F2F5]"
            aria-label="Toggle Inspector"
          >
            <PanelRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {showOutlinerDesktop && (
          <div className="hidden w-56 shrink-0 lg:block">
            <SceneOutliner />
          </div>
        )}

        <div className="relative flex min-w-0 flex-1 flex-col">
          <div className="min-h-0 flex-1">
            <ViewportCanvas onBonesChanged={() => setBonesVersion((v) => v + 1)} />
          </div>
          {showTimeline && <TimelinePanel />}
        </div>

        {showInspectorDesktop && (
          <div className="hidden w-64 shrink-0 lg:block">
            <InspectorPanel bonesVersion={bonesVersion} />
          </div>
        )}

        {mobileDrawer !== 'none' && (
          <div className="absolute inset-0 z-30 flex lg:hidden">
            {mobileDrawer === 'outliner' && (
              <>
                <div className="h-full w-72 max-w-[82vw] shadow-2xl">
                  <div className="flex items-center justify-between border-b border-[#2A2F3A] bg-[#161920] px-3 py-2">
                    <span className="text-xs font-semibold">Scene Outliner</span>
                    <button
                      type="button"
                      onClick={() => setMobileDrawer('none')}
                      className="flex h-7 w-7 items-center justify-center rounded hover:bg-[#1E222B]"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="h-[calc(100%-37px)]">
                    <SceneOutliner onCloseMobile={() => setMobileDrawer('none')} />
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="Close drawer"
                  onClick={() => setMobileDrawer('none')}
                  className="flex-1 bg-black/50"
                />
              </>
            )}
            {mobileDrawer === 'inspector' && (
              <>
                <button
                  type="button"
                  aria-label="Close drawer"
                  onClick={() => setMobileDrawer('none')}
                  className="flex-1 bg-black/50"
                />
                <div className="h-full w-72 max-w-[85vw] shadow-2xl">
                  <div className="flex items-center justify-between border-b border-[#2A2F3A] bg-[#161920] px-3 py-2">
                    <span className="text-xs font-semibold">Inspector</span>
                    <button
                      type="button"
                      onClick={() => setMobileDrawer('none')}
                      className="flex h-7 w-7 items-center justify-center rounded hover:bg-[#1E222B]"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="h-[calc(100%-37px)]">
                    <InspectorPanel bonesVersion={bonesVersion} />
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        {showAddMenu && (
          <div className="absolute bottom-3 left-1/2 z-40 w-[min(92vw,340px)] -translate-x-1/2 rounded-lg border border-[#2A2F3A] bg-[#161920] p-2.5 shadow-2xl">
            <div className="mb-2 flex items-center justify-between px-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#9BA3B0]">
                Add Primitive
              </span>
              <button
                type="button"
                onClick={() => setShowAddMenu(false)}
                className="text-[#9BA3B0] hover:text-[#F0F2F5]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {PRIMITIVES.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => handleAddPrimitive(p.id)}
                  className="flex h-12 flex-col items-center justify-center gap-1 rounded border border-[#2A2F3A] bg-[#0F1115] text-[10px] text-[#F0F2F5] hover:border-[#3B82F6]"
                >
                  <Box className="h-3.5 w-3.5 text-[#3B82F6]" />
                  <span>{p.label}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="flex shrink-0 items-center justify-center gap-1 overflow-x-auto border-t border-[#2A2F3A] bg-[#161920] px-2 py-1.5 pb-[calc(env(safe-area-inset-bottom)+60px)] md:pb-1.5">
        {tools.map((t) => {
          const Icon = t.icon;
          const active = workspaceMode === 'object' && transformTool === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setWorkspaceMode('object');
                setTransformTool(t.id);
              }}
              className={`flex h-9 shrink-0 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors ${
                active
                  ? 'bg-[#3B82F6] text-white'
                  : 'text-[#9BA3B0] hover:bg-[#1E222B] hover:text-[#F0F2F5]'
              }`}
              title={t.label}
            >
              <Icon className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{t.label}</span>
            </button>
          );
        })}

        <div className="mx-1 h-5 w-px bg-[#2A2F3A]" />

        <button
          type="button"
          onClick={() => setShowAddMenu((v) => !v)}
          className="flex h-9 shrink-0 items-center gap-1.5 rounded-md border border-[#2A2F3A] bg-[#1E222B] px-2.5 text-xs font-medium text-[#F0F2F5] hover:border-[#3B82F6]"
        >
          <Plus className="h-3.5 w-3.5 text-[#3B82F6]" />
          <span>Add</span>
        </button>

        <button
          type="button"
          onClick={() => setWorkspaceMode(workspaceMode === 'edit' ? 'object' : 'edit')}
          className={`flex h-9 shrink-0 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium ${
            workspaceMode === 'edit'
              ? 'bg-[#3B82F6] text-white'
              : 'text-[#9BA3B0] hover:bg-[#1E222B] hover:text-[#F0F2F5]'
          }`}
        >
          <Wrench className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Edit</span>
        </button>

        <button
          type="button"
          onClick={() => setWorkspaceMode(workspaceMode === 'sculpt' ? 'object' : 'sculpt')}
          className={`flex h-9 shrink-0 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium ${
            workspaceMode === 'sculpt'
              ? 'bg-[#3B82F6] text-white'
              : 'text-[#9BA3B0] hover:bg-[#1E222B] hover:text-[#F0F2F5]'
          }`}
        >
          <Brush className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Sculpt</span>
        </button>

        <button
          type="button"
          onClick={() => setShowTimeline((v) => !v)}
          className={`flex h-9 shrink-0 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium ${
            showTimeline
              ? 'bg-[#3B82F6]/20 text-[#3B82F6] ring-1 ring-[#3B82F6]/40'
              : 'text-[#9BA3B0] hover:bg-[#1E222B] hover:text-[#F0F2F5]'
          }`}
        >
          <Clock className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Timeline</span>
        </button>

        <button
          type="button"
          onClick={() => setMobileDrawer('outliner')}
          className="flex h-9 shrink-0 items-center gap-1 rounded-md px-2 text-xs text-[#9BA3B0] hover:bg-[#1E222B] lg:hidden"
          aria-label="Open Scene List"
        >
          <Layers className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
