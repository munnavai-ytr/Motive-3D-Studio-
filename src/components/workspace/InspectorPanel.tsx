import { useRef, useState } from 'react';
import {
  Camera,
  Download,
  Palette,
  RotateCcw,
  SlidersHorizontal,
  Sun,
  Upload,
  User,
  Wrench,
} from 'lucide-react';
import { useStudioStore } from '@/src/lib/store/useStudioStore';
import type {
  CameraPreset,
  EditSelectionMode,
  MaterialRecord,
  SculptBrush,
  SculptFalloff,
  SculptSymmetry,
  TexturePreset,
  Vec3,
} from '@/src/lib/types/studio';

type InspectorTab = 'object' | 'mesh' | 'material' | 'rig' | 'scene';

const SCULPT_BRUSHES: Array<{ id: SculptBrush; label: string }> = [
  { id: 'draw', label: 'Draw' },
  { id: 'clay', label: 'Clay' },
  { id: 'clayStrips', label: 'Strips' },
  { id: 'grab', label: 'Grab' },
  { id: 'smooth', label: 'Smooth' },
  { id: 'inflate', label: 'Inflate' },
  { id: 'flatten', label: 'Flatten' },
  { id: 'crease', label: 'Crease' },
  { id: 'pinch', label: 'Pinch' },
  { id: 'scrape', label: 'Scrape' },
  { id: 'mask', label: 'Mask' },
];

const TEXTURE_PRESETS: TexturePreset[] = [
  'none',
  'concrete',
  'brushed-metal',
  'wood',
  'marble',
  'fabric',
  'grid',
  'checker',
];

const CAMERA_PRESETS: CameraPreset[] = [
  'perspective',
  'front',
  'back',
  'left',
  'right',
  'top',
  'bottom',
];

interface InspectorPanelProps {
  bonesVersion?: number;
}

export function InspectorPanel({ bonesVersion = 0 }: InspectorPanelProps) {
  const engine = useStudioStore((s) => s.engine);
  const objects = useStudioStore((s) => s.objects);
  const materials = useStudioStore((s) => s.materials);
  const selectedIds = useStudioStore((s) => s.selectedIds);
  const workspaceMode = useStudioStore((s) => s.workspaceMode);
  const setWorkspaceMode = useStudioStore((s) => s.setWorkspaceMode);
  const editSelectionMode = useStudioStore((s) => s.editSelectionMode);
  const selectedEditIndices = useStudioStore((s) => s.selectedEditIndices);
  const sculptSettings = useStudioStore((s) => s.sculptSettings);
  const updateSculptSettings = useStudioStore((s) => s.updateSculptSettings);
  const settings = useStudioStore((s) => s.settings);
  const pushToast = useStudioStore((s) => s.pushToast);

  const [tab, setTab] = useState<InspectorTab>('object');
  const [selectedBoneName, setSelectedBoneName] = useState<string>('');
  const [rendering, setRendering] = useState(false);
  const [renderPreview, setRenderPreview] = useState<string | null>(null);
  const texInputRef = useRef<HTMLInputElement>(null);

  // Reference bonesVersion so bone list updates when skeletons change
  void bonesVersion;
  const bones = engine?.characterEngine.listBones() ?? [];
  const activeBone = bones.find((b) => b.name === selectedBoneName) ?? bones[0] ?? null;

  const selectedObj = objects.find((o) => o.id === selectedIds[0]) ?? null;
  const selectedMat: MaterialRecord | null =
    (selectedObj?.materialId
      ? materials.find((m) => m.id === selectedObj.materialId)
      : materials[0]) ?? null;

  const updateVec = (field: 'position' | 'rotation' | 'scaling', axis: 'x' | 'y' | 'z', val: number) => {
    if (!engine || !selectedObj || Number.isNaN(val)) return;
    const next: Vec3 = { ...selectedObj.transform[field], [axis]: val };
    engine.setObjectTransform(selectedObj.id, { [field]: next }, true, 'manual');
  };

  const updateMat = (patch: Partial<MaterialRecord>) => {
    if (!engine || !selectedMat) return;
    engine.upsertMaterial({ ...selectedMat, ...patch }, false);
  };

  const handleUploadTexture = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !engine || !selectedMat) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        engine.upsertMaterial({ ...selectedMat, albedoTextureId: reader.result }, false);
        pushToast(`Applied texture "${file.name}".`, 'success');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleRenderPNG = async () => {
    if (!engine || rendering) return;
    setRendering(true);
    try {
      const baseW =
        settings.renderResolution === '720p' ? 1280 : settings.renderResolution === '1440p' ? 2560 : 1920;
      const [rw, rh] = settings.renderAspect.split(':').map(Number);
      const height = Math.round((baseW * rh) / rw);
      const dataUrl = await engine.renderImage(baseW, height);
      setRenderPreview(dataUrl);
      pushToast(`Rendered ${baseW}×${height} real-time snapshot.`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Render failed.', 'error');
    } finally {
      setRendering(false);
    }
  };

  const downloadRender = () => {
    if (!renderPreview) return;
    const a = document.createElement('a');
    a.href = renderPreview;
    a.download = `motive_render_${Date.now()}.png`;
    a.click();
  };

  const env = engine?.getEnvironment();

  const tabs: Array<{ id: InspectorTab; icon: typeof SlidersHorizontal; label: string }> = [
    { id: 'object', icon: SlidersHorizontal, label: 'Obj' },
    { id: 'mesh', icon: Wrench, label: 'Edit' },
    { id: 'material', icon: Palette, label: 'Mat' },
    { id: 'rig', icon: User, label: 'Rig' },
    { id: 'scene', icon: Camera, label: 'Scene' },
  ];

  return (
    <aside className="flex h-full flex-col border-l border-[#2A2F3A] bg-[#161920] text-[#F0F2F5]">
      <div className="grid grid-cols-5 border-b border-[#2A2F3A]">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`flex flex-col items-center justify-center gap-0.5 py-2 text-[10px] font-medium transition-colors ${
                active
                  ? 'border-b-2 border-[#3B82F6] text-[#F0F2F5]'
                  : 'text-[#9BA3B0] hover:text-[#F0F2F5]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      <div className="flex-1 overflow-y-auto p-3 text-xs">
        {tab === 'object' && (
          <div className="space-y-4">
            {!selectedObj ? (
              <p className="py-6 text-center text-[#6B7280]">Select an object in the viewport or scene tree.</p>
            ) : (
              <>
                <div>
                  <label className="mb-1 block text-[11px] text-[#9BA3B0]">Name</label>
                  <input
                    type="text"
                    value={selectedObj.name}
                    onChange={(e) => engine?.renameObject(selectedObj.id, e.target.value)}
                    className="h-8 w-full rounded border border-[#2A2F3A] bg-[#0F1115] px-2.5 text-xs text-[#F0F2F5] focus:border-[#3B82F6] focus:outline-none"
                  />
                  <div className="mt-1 flex gap-3 text-[10px] text-[#9BA3B0] tabular-nums">
                    <span className="capitalize">{selectedObj.primitiveType ?? selectedObj.type}</span>
                    {selectedObj.vertexCount !== undefined && <span>{selectedObj.vertexCount} verts</span>}
                    {selectedObj.triangleCount !== undefined && <span>{selectedObj.triangleCount} tris</span>}
                  </div>
                </div>

                {(['position', 'rotation', 'scaling'] as const).map((field) => (
                  <div key={field}>
                    <div className="mb-1 text-[11px] font-medium capitalize text-[#9BA3B0]">
                      {field === 'rotation' ? 'Rotation (rad)' : field}
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(['x', 'y', 'z'] as const).map((axis) => (
                        <label key={axis} className="flex items-center gap-1 rounded border border-[#2A2F3A] bg-[#0F1115] px-1.5">
                          <span className="text-[10px] uppercase text-[#6B7280]">{axis}</span>
                          <input
                            type="number"
                            step={field === 'scaling' ? 0.1 : 0.1}
                            value={Number(selectedObj.transform[field][axis].toFixed(2))}
                            onChange={(e) => updateVec(field, axis, parseFloat(e.target.value))}
                            className="h-7 w-full bg-transparent text-right font-mono text-[11px] text-[#F0F2F5] tabular-nums focus:outline-none"
                          />
                        </label>
                      ))}
                    </div>
                  </div>
                ))}

                {selectedObj.type === 'light' && (
                  <div className="space-y-3 border-t border-[#2A2F3A] pt-3">
                    <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#9BA3B0]">
                      <Sun className="h-3.5 w-3.5 text-[#3B82F6]" />
                      <span>Light Settings</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-[#9BA3B0]">Color</span>
                      <input
                        type="color"
                        value={selectedObj.lightColor ?? '#FFFFFF'}
                        onChange={(e) =>
                          engine?.updateLightProperties(selectedObj.id, { color: e.target.value })
                        }
                        className="h-7 w-12 cursor-pointer rounded border border-[#2A2F3A] bg-transparent"
                      />
                    </div>
                    <div>
                      <div className="mb-1 flex justify-between text-[#9BA3B0]">
                        <span>Intensity</span>
                        <span className="tabular-nums text-[#F0F2F5]">
                          {(selectedObj.lightIntensity ?? 1).toFixed(2)}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={5}
                        step={0.05}
                        value={selectedObj.lightIntensity ?? 1}
                        onChange={(e) =>
                          engine?.updateLightProperties(selectedObj.id, {
                            intensity: parseFloat(e.target.value),
                          })
                        }
                        className="studio-slider"
                      />
                    </div>
                  </div>
                )}

                {selectedObj.type !== 'light' && (
                  <div className="space-y-2 border-t border-[#2A2F3A] pt-3">
                    <div className="text-[11px] font-medium text-[#9BA3B0]">Quick Actions</div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => engine?.alignObjectToGround(selectedObj.id)}
                        className="h-8 rounded border border-[#2A2F3A] bg-[#1E222B] text-[11px] hover:border-[#3B82F6]"
                      >
                        Drop to Ground
                      </button>
                      <button
                        type="button"
                        onClick={() => engine?.duplicateObject(selectedObj.id)}
                        className="h-8 rounded border border-[#2A2F3A] bg-[#1E222B] text-[11px] hover:border-[#3B82F6]"
                      >
                        Duplicate
                      </button>
                      {(['x', 'y', 'z'] as const).map((ax) => (
                        <button
                          key={ax}
                          type="button"
                          onClick={() => engine?.mirrorObject(selectedObj.id, ax)}
                          className="h-7 rounded border border-[#2A2F3A] bg-[#0F1115] text-[10px] uppercase hover:border-[#3B82F6]"
                        >
                          Mirror {ax}
                        </button>
                      ))}
                      {selectedIds.length >= 2 && (
                        <button
                          type="button"
                          onClick={() => {
                            const r = engine?.joinSelectedMeshes();
                            if (r) pushToast(`Joined into "${r.name}".`, 'success');
                          }}
                          className="col-span-2 h-8 rounded bg-[#3B82F6] text-[11px] font-medium text-white hover:bg-[#2563EB]"
                        >
                          Join Selected ({selectedIds.length})
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {tab === 'mesh' && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => setWorkspaceMode('edit')}
                className={`h-8 rounded border text-[11px] font-medium ${
                  workspaceMode === 'edit'
                    ? 'border-[#3B82F6] bg-[#3B82F6]/20 text-[#3B82F6]'
                    : 'border-[#2A2F3A] bg-[#1E222B] text-[#9BA3B0]'
                }`}
              >
                Edit Mode
              </button>
              <button
                type="button"
                onClick={() => setWorkspaceMode('sculpt')}
                className={`h-8 rounded border text-[11px] font-medium ${
                  workspaceMode === 'sculpt'
                    ? 'border-[#3B82F6] bg-[#3B82F6]/20 text-[#3B82F6]'
                    : 'border-[#2A2F3A] bg-[#1E222B] text-[#9BA3B0]'
                }`}
              >
                Sculpt Mode
              </button>
            </div>

            {workspaceMode !== 'sculpt' ? (
              <div className="space-y-3">
                <div>
                  <div className="mb-1 text-[11px] text-[#9BA3B0]">Selection Component</div>
                  <div className="grid grid-cols-3 gap-1">
                    {(['vertex', 'edge', 'face'] as EditSelectionMode[]).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => engine?.setEditSelectionMode(m)}
                        className={`h-7 rounded border text-[11px] capitalize ${
                          editSelectionMode === m
                            ? 'border-[#3B82F6] bg-[#3B82F6]/20 text-[#F0F2F5]'
                            : 'border-[#2A2F3A] bg-[#0F1115] text-[#9BA3B0]'
                        }`}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                  <p className="mt-1 text-[10px] text-[#6B7280] tabular-nums">
                    {selectedEditIndices.length} selected
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  <button type="button" onClick={() => engine?.editExtrude(0.45)} className="h-8 rounded border border-[#2A2F3A] bg-[#1E222B] text-[11px] hover:border-[#3B82F6]">
                    Extrude
                  </button>
                  <button type="button" onClick={() => engine?.editInset(0.25)} className="h-8 rounded border border-[#2A2F3A] bg-[#1E222B] text-[11px] hover:border-[#3B82F6]">
                    Inset
                  </button>
                  <button type="button" onClick={() => engine?.editBevel(0.14)} className="h-8 rounded border border-[#2A2F3A] bg-[#1E222B] text-[11px] hover:border-[#3B82F6]">
                    Bevel
                  </button>
                  <button type="button" onClick={() => engine?.editSubdivide()} className="h-8 rounded border border-[#2A2F3A] bg-[#1E222B] text-[11px] hover:border-[#3B82F6]">
                    Subdivide
                  </button>
                  <button type="button" onClick={() => engine?.editSmooth()} className="h-8 rounded border border-[#2A2F3A] bg-[#1E222B] text-[11px] hover:border-[#3B82F6]">
                    Smooth
                  </button>
                  <button type="button" onClick={() => engine?.editMergeVertices()} className="h-8 rounded border border-[#2A2F3A] bg-[#1E222B] text-[11px] hover:border-[#3B82F6]">
                    Merge Verts
                  </button>
                  <button type="button" onClick={() => engine?.editRecalculateNormals()} className="h-8 rounded border border-[#2A2F3A] bg-[#1E222B] text-[11px] hover:border-[#3B82F6]">
                    Recalc Normals
                  </button>
                  <button type="button" onClick={() => engine?.editFlipNormals()} className="h-8 rounded border border-[#2A2F3A] bg-[#1E222B] text-[11px] hover:border-[#3B82F6]">
                    Flip Normals
                  </button>
                  <button type="button" onClick={() => engine?.editDeleteSelectedFaces()} className="col-span-2 h-8 rounded border border-red-500/35 bg-red-950/30 text-[11px] text-red-300 hover:bg-red-900/40">
                    Delete Selected Faces
                  </button>
                </div>

                <div className="space-y-1.5 border-t border-[#2A2F3A] pt-3">
                  <div className="text-[11px] font-medium text-[#9BA3B0]">CSG Boolean (Select 2 meshes)</div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(['union', 'subtract', 'intersect'] as const).map((op) => (
                      <button
                        key={op}
                        type="button"
                        disabled={selectedIds.length < 2}
                        onClick={() => {
                          const r = engine?.booleanOperation(op);
                          if (r) pushToast(`Boolean ${op} created "${r.name}".`, 'success');
                          else pushToast('Select 2 meshes to run boolean.', 'warning');
                        }}
                        className="h-8 rounded border border-[#2A2F3A] bg-[#1E222B] text-[11px] capitalize hover:border-[#3B82F6] disabled:opacity-40"
                      >
                        {op}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                {selectedObj && (selectedObj.vertexCount ?? 0) < 250 && (
                  <div className="rounded border border-amber-500/35 bg-amber-950/25 p-2 text-[10px] text-amber-200">
                    Low vertex density ({selectedObj.vertexCount ?? 0} verts). Subdivide the mesh for smoother sculpting.
                    <button
                      type="button"
                      onClick={() => engine?.editSubdivide()}
                      className="mt-1.5 block w-full rounded bg-amber-500/20 py-1 font-medium text-amber-100 hover:bg-amber-500/30"
                    >
                      Subdivide Now
                    </button>
                  </div>
                )}

                <div>
                  <div className="mb-1 text-[11px] text-[#9BA3B0]">Sculpt Brushes (11)</div>
                  <div className="grid grid-cols-3 gap-1">
                    {SCULPT_BRUSHES.map((b) => (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => updateSculptSettings({ brush: b.id })}
                        className={`h-7 rounded border text-[11px] ${
                          sculptSettings.brush === b.id
                            ? 'border-[#3B82F6] bg-[#3B82F6]/20 text-[#F0F2F5]'
                            : 'border-[#2A2F3A] bg-[#0F1115] text-[#9BA3B0]'
                        }`}
                      >
                        {b.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="mb-1 flex justify-between text-[11px] text-[#9BA3B0]">
                    <span>Radius</span>
                    <span className="tabular-nums text-[#F0F2F5]">{sculptSettings.radius.toFixed(2)}</span>
                  </div>
                  <input
                    type="range"
                    min={0.08}
                    max={1.8}
                    step={0.02}
                    value={sculptSettings.radius}
                    onChange={(e) => updateSculptSettings({ radius: parseFloat(e.target.value) })}
                    className="studio-slider"
                  />
                </div>
                <div>
                  <div className="mb-1 flex justify-between text-[11px] text-[#9BA3B0]">
                    <span>Strength</span>
                    <span className="tabular-nums text-[#F0F2F5]">{sculptSettings.strength.toFixed(2)}</span>
                  </div>
                  <input
                    type="range"
                    min={0.05}
                    max={1.5}
                    step={0.05}
                    value={sculptSettings.strength}
                    onChange={(e) => updateSculptSettings({ strength: parseFloat(e.target.value) })}
                    className="studio-slider"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block text-[10px] text-[#9BA3B0]">Symmetry</label>
                    <select
                      value={sculptSettings.symmetry}
                      onChange={(e) => updateSculptSettings({ symmetry: e.target.value as SculptSymmetry })}
                      className="h-8 w-full rounded border border-[#2A2F3A] bg-[#0F1115] px-2 text-[11px]"
                    >
                      <option value="none">None</option>
                      <option value="x">X Axis</option>
                      <option value="y">Y Axis</option>
                      <option value="z">Z Axis</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-[10px] text-[#9BA3B0]">Falloff</label>
                    <select
                      value={sculptSettings.falloff}
                      onChange={(e) => updateSculptSettings({ falloff: e.target.value as SculptFalloff })}
                      className="h-8 w-full rounded border border-[#2A2F3A] bg-[#0F1115] px-2 text-[11px]"
                    >
                      <option value="smooth">Smooth</option>
                      <option value="linear">Linear</option>
                      <option value="sharp">Sharp</option>
                    </select>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <label className="flex items-center gap-2 text-[11px]">
                    <input
                      type="checkbox"
                      checked={sculptSettings.invert}
                      onChange={(e) => updateSculptSettings({ invert: e.target.checked })}
                      className="accent-[#3B82F6]"
                    />
                    <span>Invert</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => engine?.clearSculptMask()}
                    className="h-7 rounded border border-[#2A2F3A] bg-[#1E222B] px-2.5 text-[11px] hover:border-[#3B82F6]"
                  >
                    Clear Mask
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {tab === 'material' && (
          <div className="space-y-4">
            <div>
              <label className="mb-1 block text-[11px] text-[#9BA3B0]">Assigned Material</label>
              <select
                value={selectedMat?.id ?? ''}
                onChange={(e) => {
                  if (selectedObj) engine?.assignMaterial(selectedObj.id, e.target.value);
                }}
                className="h-8 w-full rounded border border-[#2A2F3A] bg-[#0F1115] px-2 text-xs"
              >
                {materials.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>

            {selectedMat && (
              <>
                <div className="flex items-center justify-between">
                  <span className="text-[#9BA3B0]">Base Color</span>
                  <input
                    type="color"
                    value={selectedMat.baseColor}
                    onChange={(e) => updateMat({ baseColor: e.target.value })}
                    className="h-7 w-12 cursor-pointer rounded border border-[#2A2F3A] bg-transparent"
                  />
                </div>
                {(
                  [
                    { key: 'metallic', label: 'Metallic', min: 0, max: 1 },
                    { key: 'roughness', label: 'Roughness', min: 0.04, max: 1 },
                    { key: 'alpha', label: 'Opacity', min: 0.1, max: 1 },
                    { key: 'emissiveIntensity', label: 'Emissive', min: 0, max: 2 },
                  ] as const
                ).map((s) => (
                  <div key={s.key}>
                    <div className="mb-1 flex justify-between text-[11px] text-[#9BA3B0]">
                      <span>{s.label}</span>
                      <span className="tabular-nums text-[#F0F2F5]">
                        {selectedMat[s.key].toFixed(2)}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={s.min}
                      max={s.max}
                      step={0.02}
                      value={selectedMat[s.key]}
                      onChange={(e) => updateMat({ [s.key]: parseFloat(e.target.value) })}
                      className="studio-slider"
                    />
                  </div>
                ))}

                <div>
                  <label className="mb-1 block text-[11px] text-[#9BA3B0]">Procedural Texture</label>
                  <select
                    value={selectedMat.albedoPreset ?? 'none'}
                    onChange={(e) => updateMat({ albedoPreset: e.target.value as TexturePreset })}
                    className="h-8 w-full rounded border border-[#2A2F3A] bg-[#0F1115] px-2 text-xs capitalize"
                  >
                    {TEXTURE_PRESETS.map((tp) => (
                      <option key={tp} value={tp}>
                        {tp}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <button
                    type="button"
                    onClick={() => texInputRef.current?.click()}
                    className="flex h-8 w-full items-center justify-center gap-1.5 rounded border border-[#2A2F3A] bg-[#1E222B] text-[11px] hover:border-[#3B82F6]"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    <span>Upload Image Texture</span>
                  </button>
                  <input
                    ref={texInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleUploadTexture}
                    className="hidden"
                  />
                </div>
              </>
            )}
          </div>
        )}

        {tab === 'rig' && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => {
                  if (!engine) return;
                  engine.characterEngine.createBipedSkeleton('HumanoidRig');
                  setWorkspaceMode('character');
                  pushToast('Created biped skeleton rig.', 'success');
                }}
                className="h-8 rounded bg-[#3B82F6] text-[11px] font-medium text-white hover:bg-[#2563EB]"
              >
                Create Biped Rig
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!engine) return;
                  engine.characterEngine.resetAllPoses();
                  pushToast('Reset skeleton pose.', 'info');
                }}
                className="inline-flex h-8 items-center justify-center gap-1 rounded border border-[#2A2F3A] bg-[#1E222B] text-[11px] hover:border-[#3B82F6]"
              >
                <RotateCcw className="h-3 w-3" />
                <span>Reset Pose</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                if (!engine) return;
                const mesh = engine.getSelectedMesh();
                const skel = engine.scene.skeletons[0];
                if (!mesh || !skel) {
                  pushToast('Select a mesh and ensure a skeleton exists.', 'warning');
                  return;
                }
                const bound = engine.characterEngine.autoBindMeshToSkeleton(mesh, skel);
                pushToast(`Starter auto-skin bound ${bound} vertices.`, 'success');
              }}
              className="h-8 w-full rounded border border-[#2A2F3A] bg-[#1E222B] text-[11px] hover:border-[#3B82F6]"
            >
              Auto-Bind Selected Mesh (Starter Weights)
            </button>

            {bones.length === 0 ? (
              <p className="py-4 text-center text-[11px] text-[#6B7280]">
                No skeletons in scene. Create a biped rig or import a rigged GLB model.
              </p>
            ) : (
              <div className="space-y-3">
                <div>
                  <label className="mb-1 block text-[11px] text-[#9BA3B0]">
                    Active Bone ({bones.length})
                  </label>
                  <select
                    value={activeBone?.name ?? ''}
                    onChange={(e) => {
                      setSelectedBoneName(e.target.value);
                      engine?.characterEngine.setSelectedBone(e.target.value);
                    }}
                    className="h-8 w-full rounded border border-[#2A2F3A] bg-[#0F1115] px-2 text-xs"
                  >
                    {bones.map((b) => (
                      <option key={b.id} value={b.name}>
                        {b.name} {b.parentName ? `← ${b.parentName}` : '(root)'}
                      </option>
                    ))}
                  </select>
                </div>

                {activeBone && (
                  <div className="space-y-2">
                    {(['x', 'y', 'z'] as const).map((ax) => (
                      <div key={ax}>
                        <div className="mb-0.5 flex justify-between text-[10px] uppercase text-[#9BA3B0]">
                          <span>Rotate {ax}</span>
                          <span className="tabular-nums text-[#F0F2F5]">
                            {activeBone.rotation[ax].toFixed(2)} rad
                          </span>
                        </div>
                        <input
                          type="range"
                          min={-Math.PI}
                          max={Math.PI}
                          step={0.05}
                          value={activeBone.rotation[ax]}
                          onChange={(e) =>
                            engine?.characterEngine.setBoneTransform(activeBone.name, {
                              [ax]: parseFloat(e.target.value),
                            })
                          }
                          className="studio-slider"
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {tab === 'scene' && (
          <div className="space-y-4">
            <div>
              <div className="mb-1 text-[11px] text-[#9BA3B0]">Camera Views</div>
              <div className="grid grid-cols-3 gap-1">
                {CAMERA_PRESETS.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => engine?.setCameraPreset(p)}
                    className="h-7 rounded border border-[#2A2F3A] bg-[#0F1115] text-[10px] capitalize hover:border-[#3B82F6]"
                  >
                    {p}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => engine?.focusSelected()}
                  className="h-7 rounded border border-[#2A2F3A] bg-[#1E222B] text-[10px] hover:border-[#3B82F6]"
                >
                  Focus
                </button>
                <button
                  type="button"
                  onClick={() => engine?.frameAll()}
                  className="h-7 rounded border border-[#2A2F3A] bg-[#1E222B] text-[10px] hover:border-[#3B82F6]"
                >
                  Frame All
                </button>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => engine?.setCameraProjection('perspective')}
                  className="h-7 rounded border border-[#2A2F3A] bg-[#0F1115] text-[10px] hover:border-[#3B82F6]"
                >
                  Perspective
                </button>
                <button
                  type="button"
                  onClick={() => engine?.setCameraProjection('orthographic')}
                  className="h-7 rounded border border-[#2A2F3A] bg-[#0F1115] text-[10px] hover:border-[#3B82F6]"
                >
                  Orthographic
                </button>
              </div>
            </div>

            {env && (
              <div className="space-y-2.5 border-t border-[#2A2F3A] pt-3">
                <div className="flex items-center justify-between">
                  <span className="text-[#9BA3B0]">Background</span>
                  <input
                    type="color"
                    value={env.backgroundColor}
                    onChange={(e) => engine?.applyEnvironment({ backgroundColor: e.target.value })}
                    className="h-7 w-12 cursor-pointer rounded border border-[#2A2F3A] bg-transparent"
                  />
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => engine?.applyEnvironment({ showGrid: !env.showGrid })}
                    className="h-7 rounded border border-[#2A2F3A] bg-[#1E222B] text-[10px]"
                  >
                    Grid: {env.showGrid ? 'On' : 'Off'}
                  </button>
                  <button
                    type="button"
                    onClick={() => engine?.applyEnvironment({ showAxes: !env.showAxes })}
                    className="h-7 rounded border border-[#2A2F3A] bg-[#1E222B] text-[10px]"
                  >
                    Axes: {env.showAxes ? 'On' : 'Off'}
                  </button>
                </div>
                <div>
                  <div className="mb-1 flex justify-between text-[11px] text-[#9BA3B0]">
                    <span>Exposure</span>
                    <span className="tabular-nums text-[#F0F2F5]">{env.exposure.toFixed(2)}</span>
                  </div>
                  <input
                    type="range"
                    min={0.5}
                    max={2.2}
                    step={0.05}
                    value={env.exposure}
                    onChange={(e) => engine?.applyEnvironment({ exposure: parseFloat(e.target.value) })}
                    className="studio-slider"
                  />
                </div>
              </div>
            )}

            <div className="space-y-2 border-t border-[#2A2F3A] pt-3">
              <div className="text-[11px] text-[#9BA3B0]">Add Light</div>
              <div className="grid grid-cols-2 gap-1.5">
                {(['directional', 'point', 'spot', 'hemispheric'] as const).map((lt) => (
                  <button
                    key={lt}
                    type="button"
                    onClick={() => engine?.addLight(lt)}
                    className="h-7 rounded border border-[#2A2F3A] bg-[#0F1115] text-[10px] capitalize hover:border-[#3B82F6]"
                  >
                    + {lt}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2 border-t border-[#2A2F3A] pt-3">
              <button
                type="button"
                disabled={rendering}
                onClick={handleRenderPNG}
                className="h-9 w-full rounded bg-[#3B82F6] text-xs font-medium text-white hover:bg-[#2563EB] disabled:opacity-50"
              >
                {rendering ? 'Rendering Snapshot...' : `Render PNG (${settings.renderResolution})`}
              </button>
              {renderPreview && (
                <div className="space-y-1.5 rounded border border-[#2A2F3A] bg-[#0F1115] p-2">
                  <img src={renderPreview} alt="Render snapshot" className="w-full rounded" />
                  <button
                    type="button"
                    onClick={downloadRender}
                    className="inline-flex h-7 w-full items-center justify-center gap-1 rounded border border-[#2A2F3A] bg-[#1E222B] text-[11px] hover:border-[#3B82F6]"
                  >
                    <Download className="h-3 w-3" />
                    <span>Download PNG</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
