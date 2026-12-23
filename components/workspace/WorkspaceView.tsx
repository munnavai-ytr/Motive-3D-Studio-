'use client';

import { useRef, useState } from 'react';
import {
  Box,
  Brush,
  Camera,
  ChevronDown,
  ChevronUp,
  Download,
  Layers,
  Maximize2,
  MousePointer2,
  Move,
  PenTool,
  Plus,
  Redo2,
  Rotate3D,
  Save,
  Scale3D,
  SlidersHorizontal,
  Undo2,
  Upload,
} from 'lucide-react';
import { useStudioStore } from '@/lib/store/useStudioStore';
import type { ExportFormat } from '@/lib/engine/ioEngine';
import type { PrimitiveType, ViewportShading } from '@/lib/types/studio';
import { ViewportCanvas } from './ViewportCanvas';
import { SceneOutliner } from './SceneOutliner';
import { InspectorPanel } from './InspectorPanel';
import { TimelinePanel } from './TimelinePanel';

const PRIMITIVES: Array<{ type: PrimitiveType; label: string }> = [
  { type: 'cube', label: 'Cube' },
  { type: 'sphere', label: 'Sphere' },
  { type: 'uvsphere', label: 'UV Sphere' },
  { type: 'cylinder', label: 'Cylinder' },
  { type: 'cone', label: 'Cone' },
  { type: 'plane', label: 'Plane' },
  { type: 'torus', label: 'Torus' },
  { type: 'capsule', label: 'Capsule' },
];

export function WorkspaceView() {
  const engine = useStudioStore((s) => s.engine);
  const activeProject = useStudioStore((s) => s.activeProject);
  const workspaceMode = useStudioStore((s) => s.workspaceMode);
  const transformTool = useStudioStore((s) => s.transformTool);
  const shading = useStudioStore((s) => s.shading);
  const selectedIds = useStudioStore((s) => s.selectedIds);
  const objects = useStudioStore((s) => s.objects);
  const canUndo = useStudioStore((s) => s.canUndo);
  const canRedo = useStudioStore((s) => s.canRedo);
  const isDirty = useStudioStore((s) => s.isDirty);
  const isSaving = useStudioStore((s) => s.isSaving);
  const stats = useStudioStore((s) => s.stats);
  const settings = useStudioStore((s) => s.settings);

  const setWorkspaceMode = useStudioStore((s) => s.setWorkspaceMode);
  const setTransformTool = useStudioStore((s) => s.setTransformTool);
  const setShading = useStudioStore((s) => s.setShading);
  const saveActiveProject = useStudioStore((s) => s.saveActiveProject);
  const pushToast = useStudioStore((s) => s.pushToast);

  const [showLeftPanel, setShowLeftPanel] = useState(false);
  const [showRightPanel, setShowRightPanel] = useState(false);
  const [showTimeline, setShowTimeline] = useState(false);
  const [showAddMenu, setShowAddMenu] = useState(false);
  const [showViewMenu, setShowViewMenu] = useState(false);
  const [showExportMenu, setShowExportMenu] = useState(false);
  const importRef = useRef<HTMLInputElement>(null);

  const selectedName = objects.find((o) => o.id === selectedIds[0])?.name;

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !engine) return;
    try {
      const res = await engine.importFile(file);
      pushToast(
        `Imported "${file.name}" (${res.objects.length} mesh${res.objects.length === 1 ? '' : 'es'}, ${res.skeletonCount} rig${res.skeletonCount === 1 ? '' : 's'})`,
        'success'
      );
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Import failed.', 'error');
    } finally {
      e.target.value = '';
    }
  };

  const handleExport = async (format: ExportFormat, selectedOnly = false) => {
    if (!engine) return;
    setShowExportMenu(false);
    try {
      const name = activeProject?.name || 'motive_scene';
      const res = await engine.exportModel(format, name, selectedOnly);
      pushToast(`Exported ${res.filename} (${Math.round(res.byteSize / 1024)} KB)`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Export failed.', 'error');
    }
  };

  const handleAddPrimitive = (type: PrimitiveType) => {
    if (!engine) return;
    engine.addPrimitive(type);
    setShowAddMenu(false);
    pushToast(`Added ${type}`, 'info');
  };

  return (
    <div className="h-full w-full flex flex-col bg-[#0F1115] overflow-hidden select-none">
      {/* Top Workspace Toolbar */}
      <div className="h-12 border-b border-[#2A2F3A] bg-[#161920] px-2 sm:px-3 flex items-center justify-between gap-2 shrink-0 z-20">
        {/* Left: Project name + Undo/Redo + Save */}
        <div className="flex items-center gap-1 min-w-0">
          <button
            type="button"
            onClick={() => setShowLeftPanel((v) => !v)}
            title="Toggle hierarchy"
            aria-label="Toggle scene hierarchy"
            className={`lg:hidden p-2 rounded min-w-[36px] min-h-[36px] flex items-center justify-center cursor-pointer ${
              showLeftPanel ? 'bg-[#3B82F6] text-white' : 'text-[#9BA3B0] hover:text-white'
            }`}
          >
            <Layers className="w-4 h-4" />
          </button>
          <span className="text-xs sm:text-sm font-medium text-[#F0F2F5] truncate max-w-[110px] sm:max-w-[180px] px-1">
            {activeProject?.name ?? 'Default Studio'}
          </span>
          <button
            type="button"
            disabled={!canUndo}
            onClick={() => engine?.history.undo()}
            title="Undo"
            aria-label="Undo"
            className="p-2 rounded text-[#CBD5E1] hover:bg-[#1E222B] disabled:opacity-30 cursor-pointer min-w-[34px] min-h-[34px] flex items-center justify-center"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            disabled={!canRedo}
            onClick={() => engine?.history.redo()}
            title="Redo"
            aria-label="Redo"
            className="p-2 rounded text-[#CBD5E1] hover:bg-[#1E222B] disabled:opacity-30 cursor-pointer min-w-[34px] min-h-[34px] flex items-center justify-center"
          >
            <Redo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => saveActiveProject(true).then(() => pushToast('Project saved locally', 'success'))}
            disabled={isSaving}
            title="Save project to IndexedDB"
            aria-label="Save project"
            className={`px-2.5 py-1.5 rounded text-xs font-medium flex items-center gap-1.5 cursor-pointer min-h-[34px] ${
              isDirty ? 'bg-[#3B82F6] text-white' : 'bg-[#1E222B] text-[#CBD5E1] border border-[#2A2F3A]'
            }`}
          >
            <Save className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{isSaving ? 'Saving' : 'Save'}</span>
          </button>
        </div>

        {/* Right: View, Import, Export, Inspector */}
        <div className="flex items-center gap-1 relative shrink-0">
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setShowViewMenu((v) => !v);
                setShowExportMenu(false);
              }}
              className="px-2.5 py-1.5 rounded border border-[#2A2F3A] bg-[#1E222B] text-xs text-[#CBD5E1] hover:text-white cursor-pointer min-h-[34px] whitespace-nowrap capitalize"
            >
              {shading}
            </button>
            {showViewMenu && (
              <div className="absolute right-0 top-10 w-40 rounded-md border border-[#2A2F3A] bg-[#161920] py-1 z-50">
                {(['solid', 'wireframe', 'material', 'lighting'] as ViewportShading[]).map((sh) => (
                  <button
                    key={sh}
                    type="button"
                    onClick={() => {
                      setShading(sh);
                      setShowViewMenu(false);
                    }}
                    className={`w-full text-left px-3 py-2 text-xs capitalize cursor-pointer ${
                      shading === sh ? 'text-[#60A5FA] bg-[#1E222B]' : 'text-[#CBD5E1] hover:bg-[#1E222B]'
                    }`}
                  >
                    {sh} Mode
                  </button>
                ))}
                <div className="border-t border-[#2A2F3A] my-1" />
                <button
                  type="button"
                  onClick={() => {
                    engine?.frameAll();
                    setShowViewMenu(false);
                  }}
                  className="w-full text-left px-3 py-2 text-xs text-[#CBD5E1] hover:bg-[#1E222B] cursor-pointer flex items-center gap-2"
                >
                  <Maximize2 className="w-3.5 h-3.5" /> Frame All
                </button>
              </div>
            )}
          </div>

          <input
            ref={importRef}
            type="file"
            accept=".glb,.gltf,.obj,.stl"
            onChange={handleImport}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => importRef.current?.click()}
            title="Import GLB / GLTF / OBJ / STL"
            aria-label="Import 3D file"
            className="p-2 rounded border border-[#2A2F3A] bg-[#1E222B] text-[#CBD5E1] hover:text-white cursor-pointer min-w-[34px] min-h-[34px] flex items-center justify-center"
          >
            <Upload className="w-3.5 h-3.5" />
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setShowExportMenu((v) => !v);
                setShowViewMenu(false);
              }}
              title="Export 3D scene"
              aria-label="Export 3D scene"
              className="px-2.5 py-1.5 rounded border border-[#2A2F3A] bg-[#1E222B] text-xs text-[#CBD5E1] hover:text-white cursor-pointer min-h-[34px] flex items-center gap-1"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline uppercase">{settings.defaultExportFormat}</span>
            </button>
            {showExportMenu && (
              <div className="absolute right-0 top-10 w-44 rounded-md border border-[#2A2F3A] bg-[#161920] py-1 z-50">
                <button
                  type="button"
                  onClick={() => handleExport('glb', false)}
                  className="w-full text-left px-3 py-2 text-xs text-[#CBD5E1] hover:bg-[#1E222B] cursor-pointer"
                >
                  Export Scene (.GLB)
                </button>
                <button
                  type="button"
                  onClick={() => handleExport('gltf', false)}
                  className="w-full text-left px-3 py-2 text-xs text-[#CBD5E1] hover:bg-[#1E222B] cursor-pointer"
                >
                  Export Scene (.GLTF)
                </button>
                <button
                  type="button"
                  onClick={() => handleExport('obj', false)}
                  className="w-full text-left px-3 py-2 text-xs text-[#CBD5E1] hover:bg-[#1E222B] cursor-pointer"
                >
                  Export Scene (.OBJ)
                </button>
                <button
                  type="button"
                  onClick={() => handleExport('stl', false)}
                  className="w-full text-left px-3 py-2 text-xs text-[#CBD5E1] hover:bg-[#1E222B] cursor-pointer"
                >
                  Export Scene (.STL)
                </button>
                {selectedIds.length > 0 && (
                  <>
                    <div className="border-t border-[#2A2F3A] my-1" />
                    <button
                      type="button"
                      onClick={() => handleExport('glb', true)}
                      className="w-full text-left px-3 py-2 text-xs text-[#60A5FA] hover:bg-[#1E222B] cursor-pointer"
                    >
                      Export Selected (.GLB)
                    </button>
                  </>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setShowRightPanel((v) => !v)}
            title="Toggle inspector"
            aria-label="Toggle inspector"
            className={`lg:hidden p-2 rounded min-w-[36px] min-h-[36px] flex items-center justify-center cursor-pointer ${
              showRightPanel ? 'bg-[#3B82F6] text-white' : 'text-[#9BA3B0] hover:text-white'
            }`}
          >
            <SlidersHorizontal className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Main Docked Area */}
      <div className="flex-1 flex min-h-0 relative overflow-hidden">
        {/* Left Panel (Desktop docked, Mobile drawer) */}
        <aside className="hidden lg:block w-60 border-r border-[#2A2F3A] shrink-0 overflow-hidden">
          <SceneOutliner />
        </aside>
        {showLeftPanel && (
          <div className="lg:hidden absolute inset-y-0 left-0 w-72 max-w-[85vw] border-r border-[#2A2F3A] z-30 shadow-2xl">
            <SceneOutliner onClose={() => setShowLeftPanel(false)} />
          </div>
        )}

        {/* Center 3D Viewport */}
        <main className="flex-1 relative min-w-0 min-h-0 overflow-hidden">
          <ViewportCanvas />

          {/* Subtle viewport HUD readout (top-left) */}
          <div className="pointer-events-none absolute top-2.5 left-2.5 z-10 flex flex-col gap-0.5 rounded bg-[#0F1115]/70 border border-[#2A2F3A]/80 px-2.5 py-1.5 text-[10px] font-mono text-[#9BA3B0] tabular-nums">
            <div>
              {workspaceMode.toUpperCase()} · {stats.fps} FPS · {stats.triangles.toLocaleString()} tris
            </div>
            {selectedName && <div className="text-[#CBD5E1]">{selectedName}</div>}
          </div>

          {/* Add Primitive Popover */}
          {showAddMenu && (
            <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-30 w-[300px] max-w-[92vw] rounded-lg border border-[#2A2F3A] bg-[#161920] p-3">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold text-[#F0F2F5]">Add Primitive Mesh</span>
                <button
                  type="button"
                  onClick={() => setShowAddMenu(false)}
                  className="text-xs text-[#9BA3B0] hover:text-white cursor-pointer"
                >
                  Close
                </button>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {PRIMITIVES.map((p) => (
                  <button
                    key={p.type}
                    type="button"
                    onClick={() => handleAddPrimitive(p.type)}
                    className="flex items-center gap-2 rounded border border-[#2A2F3A] bg-[#0F1115] px-2.5 py-2 text-xs text-[#F0F2F5] hover:border-[#3B82F6] cursor-pointer min-h-[38px]"
                  >
                    <Box className="w-3.5 h-3.5 text-[#60A5FA]" />
                    {p.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </main>

        {/* Right Panel (Desktop docked, Mobile drawer) */}
        <aside className="hidden lg:block w-72 border-l border-[#2A2F3A] shrink-0 overflow-hidden">
          <InspectorPanel />
        </aside>
        {showRightPanel && (
          <div className="lg:hidden absolute inset-y-0 right-0 w-80 max-w-[88vw] border-l border-[#2A2F3A] z-30 shadow-2xl">
            <InspectorPanel />
          </div>
        )}
      </div>

      {/* Collapsible Timeline */}
      {showTimeline && <TimelinePanel />}

      {/* Bottom Workspace Contextual Toolbar */}
      <div className="border-t border-[#2A2F3A] bg-[#161920] px-1.5 py-1.5 flex items-center justify-between gap-1 overflow-x-auto shrink-0 z-20">
        <div className="flex items-center gap-1">
          <ToolBtn
            active={workspaceMode === 'object' && transformTool === 'select'}
            icon={<MousePointer2 className="w-4 h-4" />}
            label="Select"
            onClick={() => {
              setWorkspaceMode('object');
              setTransformTool('select');
            }}
          />
          <ToolBtn
            active={workspaceMode === 'object' && transformTool === 'move'}
            icon={<Move className="w-4 h-4" />}
            label="Move"
            onClick={() => {
              setWorkspaceMode('object');
              setTransformTool('move');
            }}
          />
          <ToolBtn
            active={workspaceMode === 'object' && transformTool === 'rotate'}
            icon={<Rotate3D className="w-4 h-4" />}
            label="Rotate"
            onClick={() => {
              setWorkspaceMode('object');
              setTransformTool('rotate');
            }}
          />
          <ToolBtn
            active={workspaceMode === 'object' && transformTool === 'scale'}
            icon={<Scale3D className="w-4 h-4" />}
            label="Scale"
            onClick={() => {
              setWorkspaceMode('object');
              setTransformTool('scale');
            }}
          />
          <ToolBtn
            active={showAddMenu}
            icon={<Plus className="w-4 h-4" />}
            label="Add"
            onClick={() => setShowAddMenu((v) => !v)}
          />
          <ToolBtn
            active={workspaceMode === 'edit'}
            icon={<PenTool className="w-4 h-4" />}
            label="Edit"
            onClick={() => {
              setWorkspaceMode('edit');
              setShowRightPanel(true);
            }}
          />
          <ToolBtn
            active={workspaceMode === 'sculpt'}
            icon={<Brush className="w-4 h-4" />}
            label="Sculpt"
            onClick={() => {
              setWorkspaceMode('sculpt');
              setShowRightPanel(true);
            }}
          />
          <ToolBtn
            active={workspaceMode === 'character'}
            icon={<Camera className="w-4 h-4" />}
            label="Rig"
            onClick={() => {
              setWorkspaceMode('character');
              setShowRightPanel(true);
            }}
          />
        </div>
        <button
          type="button"
          onClick={() => setShowTimeline((v) => !v)}
          className={`flex items-center gap-1 px-2.5 py-2 rounded text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer min-h-[40px] ${
            showTimeline ? 'bg-[#3B82F6]/20 text-[#60A5FA]' : 'text-[#9BA3B0] hover:text-white'
          }`}
        >
          {showTimeline ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
          <span className="hidden sm:inline">Timeline</span>
        </button>
      </div>
    </div>
  );
}

function ToolBtn({
  active,
  icon,
  label,
  onClick,
}: {
  active: boolean;
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex flex-col items-center justify-center rounded px-2.5 py-1.5 min-w-[46px] min-h-[42px] text-[10px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
        active
          ? 'bg-[#3B82F6] text-white'
          : 'text-[#9BA3B0] hover:text-[#F0F2F5] hover:bg-[#1E222B]'
      }`}
    >
      {icon}
      <span className="mt-0.5 leading-none">{label}</span>
    </button>
  );
}
