'use client';

import { useRef, useState } from 'react';
import {
  Camera,
  Copy,
  FlipHorizontal2,
  Layers,
  Palette,
  Plus,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { useStudioStore } from '@/lib/store/useStudioStore';
import type {
  EditSelectionMode,
  MaterialRecord,
  SculptBrush,
  SculptFalloff,
  SculptSymmetry,
  TexturePreset,
} from '@/lib/types/studio';

type InspectorTab = 'object' | 'geometry' | 'material' | 'rig' | 'render';

const SCULPT_BRUSHES: Array<{ id: SculptBrush; label: string }> = [
  { id: 'draw', label: 'Draw' },
  { id: 'clay', label: 'Clay' },
  { id: 'clayStrips', label: 'Clay Strips' },
  { id: 'grab', label: 'Grab' },
  { id: 'smooth', label: 'Smooth' },
  { id: 'inflate', label: 'Inflate' },
  { id: 'flatten', label: 'Flatten' },
  { id: 'crease', label: 'Crease' },
  { id: 'pinch', label: 'Pinch' },
  { id: 'scrape', label: 'Scrape' },
  { id: 'mask', label: 'Mask' },
];

const TEXTURE_PRESETS: Array<{ id: TexturePreset; label: string }> = [
  { id: 'none', label: 'Solid Color' },
  { id: 'concrete', label: 'Concrete' },
  { id: 'brushed-metal', label: 'Brushed Metal' },
  { id: 'wood', label: 'Walnut Wood' },
  { id: 'marble', label: 'Marble' },
  { id: 'fabric', label: 'Fabric' },
  { id: 'checker', label: 'Checkerboard' },
  { id: 'grid', label: 'UV Grid' },
];

export function InspectorPanel() {
  const engine = useStudioStore((s) => s.engine);
  const objects = useStudioStore((s) => s.objects);
  const materials = useStudioStore((s) => s.materials);
  const selectedIds = useStudioStore((s) => s.selectedIds);
  const workspaceMode = useStudioStore((s) => s.workspaceMode);
  const editSelectionMode = useStudioStore((s) => s.editSelectionMode);
  const selectedEditIndices = useStudioStore((s) => s.selectedEditIndices);
  const sculptSettings = useStudioStore((s) => s.sculptSettings);
  const settings = useStudioStore((s) => s.settings);
  const updateSculptSettings = useStudioStore((s) => s.updateSculptSettings);
  const pushToast = useStudioStore((s) => s.pushToast);

  const [tab, setTab] = useState<InspectorTab>('object');
  const [selectedBone, setSelectedBone] = useState<string>('');
  const [isRendering, setIsRendering] = useState(false);
  const [renderedPng, setRenderedPng] = useState<string | null>(null);
  const textureFileRef = useRef<HTMLInputElement>(null);

  const selectedObj = objects.find((o) => o.id === selectedIds[0]);
  const selectedMat = selectedObj?.materialId
    ? materials.find((m) => m.id === selectedObj.materialId)
    : materials[0];

  const effectiveTab: InspectorTab =
    workspaceMode === 'sculpt' || workspaceMode === 'edit'
      ? tab === 'object'
        ? 'geometry'
        : tab
      : workspaceMode === 'character'
        ? tab === 'object'
          ? 'rig'
          : tab
        : tab;

  const bones = engine?.characterEngine.listBones() ?? [];

  const handleUpdateVec = (
    group: 'position' | 'rotation' | 'scaling',
    axis: 'x' | 'y' | 'z',
    val: number
  ) => {
    if (!engine || !selectedObj || Number.isNaN(val)) return;
    const rad = group === 'rotation' ? (val * Math.PI) / 180 : val;
    const next = { ...selectedObj.transform[group], [axis]: rad };
    engine.setObjectTransform(selectedObj.id, { [group]: next }, false);
  };

  const handleCreateMaterial = () => {
    if (!engine) return;
    const id = `mat_${Math.random().toString(36).slice(2, 8)}`;
    const mat: MaterialRecord = {
      id,
      name: `Material ${materials.length + 1}`,
      type: 'pbr',
      baseColor: '#7C8BA1',
      metallic: 0.1,
      roughness: 0.55,
      alpha: 1,
      emissiveColor: '#000000',
      emissiveIntensity: 0,
      uScale: 1,
      vScale: 1,
      uOffset: 0,
      vOffset: 0,
      albedoPreset: 'none',
    };
    engine.upsertMaterial(mat, !!selectedObj);
    pushToast(`Created "${mat.name}"`, 'success');
  };

  const handleTextureUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !engine || !selectedMat) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result);
      const texId = `tex_${Math.random().toString(36).slice(2, 8)}`;
      engine.materialEngine.registerTextureData(texId, dataUrl);
      engine.upsertMaterial({ ...selectedMat, albedoTextureId: texId, albedoPreset: 'none' }, false);
      pushToast(`Applied texture "${file.name}"`, 'success');
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleRenderPNG = async () => {
    if (!engine) return;
    setIsRendering(true);
    try {
      const baseH = settings.renderResolution === '720p' ? 720 : settings.renderResolution === '1440p' ? 1440 : 1080;
      const ratio =
        settings.renderAspect === '1:1'
          ? 1
          : settings.renderAspect === '9:16'
            ? 9 / 16
            : settings.renderAspect === '4:3'
              ? 4 / 3
              : 16 / 9;
      const w = Math.round(baseH * ratio);
      const dataUrl = await engine.renderImage(w, baseH);
      setRenderedPng(dataUrl);
      pushToast(`Rendered real-time snapshot (${w}×${baseH})`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Render failed.', 'error');
    } finally {
      setIsRendering(false);
    }
  };

  const tabs: Array<{ id: InspectorTab; label: string; icon: React.ReactNode }> = [
    { id: 'object', label: 'Obj', icon: <Layers className="w-3.5 h-3.5" /> },
    { id: 'geometry', label: 'Mesh', icon: <FlipHorizontal2 className="w-3.5 h-3.5" /> },
    { id: 'material', label: 'Mat', icon: <Palette className="w-3.5 h-3.5" /> },
    { id: 'rig', label: 'Rig', icon: <UserCheck className="w-3.5 h-3.5" /> },
    { id: 'render', label: 'Cam', icon: <Camera className="w-3.5 h-3.5" /> },
  ];

  return (
    <div className="h-full flex flex-col bg-[#161920] text-[#F0F2F5]">
      {/* Tab strip */}
      <div className="grid grid-cols-5 border-b border-[#2A2F3A] shrink-0">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`flex flex-col items-center justify-center gap-0.5 py-2 text-[10px] font-medium cursor-pointer border-b-2 transition-colors min-h-[46px] ${
              effectiveTab === t.id
                ? 'border-[#3B82F6] text-[#60A5FA] bg-[#1E222B]/50'
                : 'border-transparent text-[#9BA3B0] hover:text-[#F0F2F5]'
            }`}
          >
            {t.icon}
            <span>{t.label}</span>
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
        {/* OBJECT / TRANSFORM TAB */}
        {effectiveTab === 'object' && (
          <>
            {!selectedObj ? (
              <div className="py-8 text-center text-xs text-[#6B7280]">
                Select an object in the viewport or hierarchy to inspect its properties.
              </div>
            ) : (
              <>
                <div>
                  <label className="block text-[11px] text-[#9BA3B0] mb-1">Object Name</label>
                  <input
                    type="text"
                    value={selectedObj.name}
                    onChange={(e) => engine?.renameObject(selectedObj.id, e.target.value)}
                    className="w-full rounded border border-[#2A2F3A] bg-[#0F1115] px-2.5 py-2 text-xs text-[#F0F2F5] min-h-[38px]"
                  />
                  {selectedObj.vertexCount !== undefined && (
                    <div className="mt-1.5 text-[11px] text-[#6B7280] tabular-nums">
                      {selectedObj.vertexCount.toLocaleString()} verts · {(selectedObj.triangleCount ?? 0).toLocaleString()} tris
                    </div>
                  )}
                </div>

                {selectedObj.type === 'light' ? (
                  <div className="space-y-3 border-t border-[#2A2F3A] pt-3">
                    <div className="text-xs font-medium text-[#E5E7EB]">Light Settings</div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs text-[#9BA3B0]">Color</span>
                      <input
                        type="color"
                        value={selectedObj.lightColor ?? '#FFFFFF'}
                        onChange={(e) => engine?.updateLightProperties(selectedObj.id, { color: e.target.value })}
                        className="w-10 h-7 bg-transparent border border-[#2A2F3A] rounded cursor-pointer"
                      />
                    </div>
                    <SliderField
                      label="Intensity"
                      value={selectedObj.lightIntensity ?? 1}
                      min={0}
                      max={6}
                      step={0.05}
                      onChange={(v) => engine?.updateLightProperties(selectedObj.id, { intensity: v })}
                    />
                  </div>
                ) : (
                  <>
                    <Vec3Editor
                      title="Position (m)"
                      value={selectedObj.transform.position}
                      step={0.1}
                      onChange={(a, v) => handleUpdateVec('position', a, v)}
                    />
                    <Vec3Editor
                      title="Rotation (deg)"
                      value={{
                        x: Math.round((selectedObj.transform.rotation.x * 180) / Math.PI),
                        y: Math.round((selectedObj.transform.rotation.y * 180) / Math.PI),
                        z: Math.round((selectedObj.transform.rotation.z * 180) / Math.PI),
                      }}
                      step={5}
                      onChange={(a, v) => handleUpdateVec('rotation', a, v)}
                    />
                    <Vec3Editor
                      title="Scale"
                      value={selectedObj.transform.scaling}
                      step={0.1}
                      onChange={(a, v) => handleUpdateVec('scaling', a, v)}
                    />

                    <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[#2A2F3A]">
                      <button
                        type="button"
                        onClick={() => engine?.alignObjectToGround(selectedObj.id)}
                        className="rounded border border-[#2A2F3A] bg-[#1E222B] py-2 text-xs hover:border-[#3B82F6] cursor-pointer min-h-[38px]"
                      >
                        Drop to Ground
                      </button>
                      <button
                        type="button"
                        onClick={() => engine?.mirrorObject(selectedObj.id, 'x')}
                        className="rounded border border-[#2A2F3A] bg-[#1E222B] py-2 text-xs hover:border-[#3B82F6] cursor-pointer min-h-[38px]"
                      >
                        Mirror X
                      </button>
                      <button
                        type="button"
                        onClick={() => engine?.duplicateObject(selectedObj.id)}
                        className="rounded border border-[#2A2F3A] bg-[#1E222B] py-2 text-xs hover:border-[#3B82F6] cursor-pointer min-h-[38px] flex items-center justify-center gap-1"
                      >
                        <Copy className="w-3 h-3" /> Duplicate
                      </button>
                      <button
                        type="button"
                        onClick={() => engine?.deleteObject(selectedObj.id)}
                        className="rounded border border-[#2A2F3A] bg-[#1E222B] py-2 text-xs text-red-300 hover:border-red-500 cursor-pointer min-h-[38px] flex items-center justify-center gap-1"
                      >
                        <Trash2 className="w-3 h-3" /> Delete
                      </button>
                    </div>
                  </>
                )}
              </>
            )}
          </>
        )}

        {/* GEOMETRY / EDIT / SCULPT TAB */}
        {effectiveTab === 'geometry' && (
          <div className="space-y-4">
            {workspaceMode === 'sculpt' ? (
              <>
                <div className="text-xs font-semibold text-[#E5E7EB]">Sculpting Brushes</div>
                {selectedObj && (selectedObj.vertexCount ?? 0) > 25000 && (
                  <div className="rounded border border-amber-500/40 bg-[#231C12] p-2.5 text-[11px] text-amber-200">
                    High mesh density ({selectedObj.vertexCount?.toLocaleString()} verts). Sculpting may slow down low-end Android devices.
                  </div>
                )}
                <div className="grid grid-cols-3 gap-1.5">
                  {SCULPT_BRUSHES.map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => updateSculptSettings({ brush: b.id })}
                      className={`py-2 px-1 rounded text-[11px] font-medium cursor-pointer min-h-[36px] ${
                        sculptSettings.brush === b.id
                          ? 'bg-[#3B82F6] text-white'
                          : 'bg-[#0F1115] border border-[#2A2F3A] text-[#9BA3B0]'
                      }`}
                    >
                      {b.label}
                    </button>
                  ))}
                </div>
                <div className="space-y-3 pt-2 border-t border-[#2A2F3A]">
                  <SliderField
                    label="Brush Radius"
                    value={sculptSettings.radius}
                    min={0.08}
                    max={2.0}
                    step={0.02}
                    onChange={(v) => updateSculptSettings({ radius: v })}
                  />
                  <SliderField
                    label="Strength"
                    value={sculptSettings.strength}
                    min={0.05}
                    max={1.5}
                    step={0.05}
                    onChange={(v) => updateSculptSettings({ strength: v })}
                  />
                  <SliderField
                    label="Smooth Intensity"
                    value={sculptSettings.smoothIntensity}
                    min={0.1}
                    max={1.0}
                    step={0.05}
                    onChange={(v) => updateSculptSettings({ smoothIntensity: v })}
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] text-[#9BA3B0] mb-1">Falloff</label>
                      <select
                        value={sculptSettings.falloff}
                        onChange={(e) => updateSculptSettings({ falloff: e.target.value as SculptFalloff })}
                        className="w-full rounded border border-[#2A2F3A] bg-[#0F1115] px-2 py-1.5 text-xs"
                      >
                        <option value="smooth">Smooth</option>
                        <option value="linear">Linear</option>
                        <option value="sharp">Sharp</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#9BA3B0] mb-1">Symmetry</label>
                      <select
                        value={sculptSettings.symmetry}
                        onChange={(e) => updateSculptSettings({ symmetry: e.target.value as SculptSymmetry })}
                        className="w-full rounded border border-[#2A2F3A] bg-[#0F1115] px-2 py-1.5 text-xs"
                      >
                        <option value="none">None</option>
                        <option value="x">X Mirror</option>
                        <option value="y">Y Mirror</option>
                        <option value="z">Z Mirror</option>
                      </select>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => updateSculptSettings({ invert: !sculptSettings.invert })}
                      className={`flex-1 rounded py-2 text-xs font-medium cursor-pointer min-h-[38px] ${
                        sculptSettings.invert
                          ? 'bg-[#3B82F6] text-white'
                          : 'border border-[#2A2F3A] bg-[#0F1115] text-[#CBD5E1]'
                      }`}
                    >
                      {sculptSettings.invert ? 'Subtract (Inverted)' : 'Add Mode'}
                    </button>
                    <button
                      type="button"
                      onClick={() => engine?.clearSculptMask()}
                      className="rounded border border-[#2A2F3A] bg-[#0F1115] px-3 py-2 text-xs text-[#CBD5E1] cursor-pointer min-h-[38px]"
                    >
                      Clear Mask
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const ok = engine?.editSubdivide();
                      if (ok) pushToast('Subdivided mesh for higher sculpting density', 'success');
                    }}
                    className="w-full rounded border border-[#2A2F3A] bg-[#1E222B] py-2 text-xs font-medium hover:border-[#3B82F6] cursor-pointer min-h-[38px]"
                  >
                    Increase Mesh Density (Subdivide)
                  </button>
                </div>
              </>
            ) : (
              <>
                <div>
                  <div className="text-xs font-semibold text-[#E5E7EB] mb-2">Component Selection</div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(['vertex', 'edge', 'face'] as EditSelectionMode[]).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => engine?.setEditSelectionMode(m)}
                        className={`py-2 rounded text-xs font-medium capitalize cursor-pointer min-h-[36px] ${
                          editSelectionMode === m
                            ? 'bg-[#3B82F6] text-white'
                            : 'bg-[#0F1115] border border-[#2A2F3A] text-[#9BA3B0]'
                        }`}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                  <div className="mt-1.5 text-[11px] text-[#6B7280] tabular-nums">
                    {selectedEditIndices.length} {editSelectionMode}(s) selected
                  </div>
                </div>

                <div className="space-y-2 border-t border-[#2A2F3A] pt-3">
                  <div className="text-xs font-semibold text-[#E5E7EB]">Mesh Modeling Operations</div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => engine?.editExtrude(0.45) && pushToast('Extruded selected face(s)', 'success')}
                      className="rounded border border-[#2A2F3A] bg-[#1E222B] py-2 text-xs hover:border-[#3B82F6] cursor-pointer min-h-[38px]"
                    >
                      Extrude Faces
                    </button>
                    <button
                      type="button"
                      onClick={() => engine?.editInset(0.28) && pushToast('Inset selected face(s)', 'success')}
                      className="rounded border border-[#2A2F3A] bg-[#1E222B] py-2 text-xs hover:border-[#3B82F6] cursor-pointer min-h-[38px]"
                    >
                      Inset Faces
                    </button>
                    <button
                      type="button"
                      onClick={() => engine?.editBevel(0.14) && pushToast('Beveled selected geometry', 'success')}
                      className="rounded border border-[#2A2F3A] bg-[#1E222B] py-2 text-xs hover:border-[#3B82F6] cursor-pointer min-h-[38px]"
                    >
                      Bevel
                    </button>
                    <button
                      type="button"
                      onClick={() => engine?.editSubdivide() && pushToast('Subdivided mesh', 'success')}
                      className="rounded border border-[#2A2F3A] bg-[#1E222B] py-2 text-xs hover:border-[#3B82F6] cursor-pointer min-h-[38px]"
                    >
                      Subdivide
                    </button>
                    <button
                      type="button"
                      onClick={() => engine?.editSmooth() && pushToast('Smoothed vertices', 'success')}
                      className="rounded border border-[#2A2F3A] bg-[#1E222B] py-2 text-xs hover:border-[#3B82F6] cursor-pointer min-h-[38px]"
                    >
                      Smooth
                    </button>
                    <button
                      type="button"
                      onClick={() => engine?.editMergeVertices() && pushToast('Merged overlapping vertices', 'success')}
                      className="rounded border border-[#2A2F3A] bg-[#1E222B] py-2 text-xs hover:border-[#3B82F6] cursor-pointer min-h-[38px]"
                    >
                      Merge Verts
                    </button>
                    <button
                      type="button"
                      onClick={() => engine?.editRecalculateNormals() && pushToast('Recalculated normals', 'success')}
                      className="rounded border border-[#2A2F3A] bg-[#1E222B] py-2 text-xs hover:border-[#3B82F6] cursor-pointer min-h-[38px]"
                    >
                      Recalc Normals
                    </button>
                    <button
                      type="button"
                      onClick={() => engine?.editFlipNormals() && pushToast('Flipped normals', 'success')}
                      className="rounded border border-[#2A2F3A] bg-[#1E222B] py-2 text-xs hover:border-[#3B82F6] cursor-pointer min-h-[38px]"
                    >
                      Flip Normals
                    </button>
                  </div>
                  {editSelectionMode === 'face' && selectedEditIndices.length > 0 && (
                    <button
                      type="button"
                      onClick={() => engine?.editDeleteSelectedFaces() && pushToast('Deleted selected faces', 'info')}
                      className="w-full rounded border border-red-500/40 bg-[#231416] py-2 text-xs text-red-200 cursor-pointer min-h-[38px]"
                    >
                      Delete Selected Faces
                    </button>
                  )}
                </div>

                <div className="space-y-2 border-t border-[#2A2F3A] pt-3">
                  <div className="text-xs font-semibold text-[#E5E7EB]">
                    Boolean CSG & Join <span className="text-[#6B7280] font-normal">(select 2 meshes)</span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(['union', 'subtract', 'intersect'] as const).map((op) => (
                      <button
                        key={op}
                        type="button"
                        disabled={selectedIds.length < 2}
                        onClick={() => {
                          const res = engine?.booleanOperation(op);
                          if (res) pushToast(`Boolean ${op} created "${res.name}"`, 'success');
                          else pushToast('Select two meshes (Shift+Tap) first.', 'warning');
                        }}
                        className="rounded border border-[#2A2F3A] bg-[#1E222B] py-2 text-xs capitalize disabled:opacity-40 cursor-pointer min-h-[38px]"
                      >
                        {op}
                      </button>
                    ))}
                    <button
                      type="button"
                      disabled={selectedIds.length < 2}
                      onClick={() => {
                        const res = engine?.joinSelectedMeshes();
                        if (res) pushToast(`Joined into "${res.name}"`, 'success');
                      }}
                      className="rounded border border-[#2A2F3A] bg-[#1E222B] py-2 text-xs disabled:opacity-40 cursor-pointer min-h-[38px]"
                    >
                      Join Meshes
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        {/* MATERIAL TAB */}
        {effectiveTab === 'material' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#E5E7EB]">PBR Materials</span>
              <button
                type="button"
                onClick={handleCreateMaterial}
                className="inline-flex items-center gap-1 rounded bg-[#3B82F6] px-2.5 py-1.5 text-[11px] font-medium text-white cursor-pointer"
              >
                <Plus className="w-3 h-3" /> New
              </button>
            </div>
            <div className="grid grid-cols-2 gap-1.5 max-h-36 overflow-y-auto">
              {materials.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    if (selectedObj && engine) {
                      engine.assignMaterial(selectedObj.id, m.id);
                    }
                  }}
                  className={`flex items-center gap-2 rounded border px-2 py-1.5 text-[11px] cursor-pointer ${
                    selectedMat?.id === m.id
                      ? 'border-[#3B82F6] bg-[#3B82F6]/15 text-white'
                      : 'border-[#2A2F3A] bg-[#0F1115] text-[#CBD5E1]'
                  }`}
                >
                  <span
                    className="w-3.5 h-3.5 rounded-full border border-white/20 shrink-0"
                    style={{ backgroundColor: m.baseColor }}
                  />
                  <span className="truncate">{m.name}</span>
                </button>
              ))}
            </div>

            {selectedMat && engine && (
              <div className="space-y-3 border-t border-[#2A2F3A] pt-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-[#9BA3B0]">Base Color</span>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[11px] text-[#9BA3B0]">{selectedMat.baseColor}</span>
                    <input
                      type="color"
                      value={selectedMat.baseColor}
                      onChange={(e) =>
                        engine.upsertMaterial({ ...selectedMat, baseColor: e.target.value }, false)
                      }
                      className="w-9 h-7 rounded border border-[#2A2F3A] bg-transparent cursor-pointer"
                    />
                  </div>
                </div>
                <SliderField
                  label="Metallic"
                  value={selectedMat.metallic}
                  min={0}
                  max={1}
                  step={0.01}
                  onChange={(v) => engine.upsertMaterial({ ...selectedMat, metallic: v }, false)}
                />
                <SliderField
                  label="Roughness"
                  value={selectedMat.roughness}
                  min={0.04}
                  max={1}
                  step={0.01}
                  onChange={(v) => engine.upsertMaterial({ ...selectedMat, roughness: v }, false)}
                />
                <SliderField
                  label="Alpha (Opacity)"
                  value={selectedMat.alpha}
                  min={0}
                  max={1}
                  step={0.01}
                  onChange={(v) => engine.upsertMaterial({ ...selectedMat, alpha: v }, false)}
                />
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-[#9BA3B0]">Emissive</span>
                  <input
                    type="color"
                    value={selectedMat.emissiveColor}
                    onChange={(e) =>
                      engine.upsertMaterial({ ...selectedMat, emissiveColor: e.target.value }, false)
                    }
                    className="w-9 h-7 rounded border border-[#2A2F3A] bg-transparent cursor-pointer"
                  />
                </div>
                <SliderField
                  label="Emissive Intensity"
                  value={selectedMat.emissiveIntensity}
                  min={0}
                  max={4}
                  step={0.05}
                  onChange={(v) => engine.upsertMaterial({ ...selectedMat, emissiveIntensity: v }, false)}
                />
                <div>
                  <label className="block text-[11px] text-[#9BA3B0] mb-1">Procedural Surface Map</label>
                  <select
                    value={selectedMat.albedoPreset ?? 'none'}
                    onChange={(e) =>
                      engine.upsertMaterial(
                        { ...selectedMat, albedoPreset: e.target.value as TexturePreset, albedoTextureId: undefined },
                        false
                      )
                    }
                    className="w-full rounded border border-[#2A2F3A] bg-[#0F1115] px-2 py-2 text-xs min-h-[38px]"
                  >
                    {TEXTURE_PRESETS.map((tp) => (
                      <option key={tp.id} value={tp.id}>
                        {tp.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <SliderField
                    label="Tile U"
                    value={selectedMat.uScale}
                    min={0.5}
                    max={8}
                    step={0.5}
                    onChange={(v) => engine.upsertMaterial({ ...selectedMat, uScale: v }, false)}
                  />
                  <SliderField
                    label="Tile V"
                    value={selectedMat.vScale}
                    min={0.5}
                    max={8}
                    step={0.5}
                    onChange={(v) => engine.upsertMaterial({ ...selectedMat, vScale: v }, false)}
                  />
                </div>
                <input
                  ref={textureFileRef}
                  type="file"
                  accept="image/*"
                  onChange={handleTextureUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => textureFileRef.current?.click()}
                  className="w-full rounded border border-[#2A2F3A] bg-[#1E222B] py-2 text-xs hover:border-[#3B82F6] cursor-pointer min-h-[38px]"
                >
                  Import Texture Image
                </button>
              </div>
            )}
          </div>
        )}

        {/* RIG / CHARACTER TAB */}
        {effectiveTab === 'rig' && (
          <div className="space-y-4">
            <div className="text-xs font-semibold text-[#E5E7EB]">Character & Skeleton Rig</div>
            <p className="text-[11px] text-[#9BA3B0] leading-relaxed">
              Import rigged GLB/GLTF characters to preserve authored weights, or create a starter biped rig for posing.
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  if (!engine) return;
                  const skel = engine.characterEngine.createBipedSkeleton();
                  pushToast(`Created biped skeleton with ${skel.bones.length} bones`, 'success');
                }}
                className="rounded bg-[#3B82F6] py-2 text-xs font-medium text-white cursor-pointer min-h-[38px]"
              >
                Create Biped Rig
              </button>
              <button
                type="button"
                onClick={() => {
                  engine?.characterEngine.resetAllPoses();
                  pushToast('Reset skeleton pose to rest', 'info');
                }}
                className="rounded border border-[#2A2F3A] bg-[#1E222B] py-2 text-xs cursor-pointer min-h-[38px]"
              >
                Reset Pose
              </button>
            </div>
            {selectedObj && bones.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  const mesh = engine?.getSelectedMesh();
                  const skel = engine?.scene.skeletons[0];
                  if (mesh && skel && engine) {
                    const count = engine.characterEngine.autoBindMeshToSkeleton(mesh, skel);
                    pushToast(`Auto-bound ${count} vertices to ${skel.name} (starter weights)`, 'success');
                  }
                }}
                className="w-full rounded border border-[#2A2F3A] bg-[#1E222B] py-2 text-xs hover:border-[#3B82F6] cursor-pointer min-h-[38px]"
              >
                Auto-Bind Selected Mesh to Rig
              </button>
            )}
            <div className="space-y-1 max-h-44 overflow-y-auto border-t border-[#2A2F3A] pt-3">
              {bones.length === 0 ? (
                <div className="text-xs text-[#6B7280] text-center py-4">No skeletons in scene.</div>
              ) : (
                bones.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => {
                      setSelectedBone(b.name);
                      engine?.characterEngine.setSelectedBone(b.name);
                    }}
                    className={`w-full text-left px-2.5 py-1.5 rounded text-xs cursor-pointer ${
                      selectedBone === b.name
                        ? 'bg-[#3B82F6]/20 text-[#93C5FD]'
                        : 'text-[#CBD5E1] hover:bg-[#1E222B]'
                    }`}
                  >
                    {b.name} {b.parentName ? <span className="text-[#6B7280]">← {b.parentName}</span> : ''}
                  </button>
                ))
              )}
            </div>
            {selectedBone && engine && (
              <div className="space-y-2.5 border-t border-[#2A2F3A] pt-3">
                <div className="text-xs font-medium text-[#E5E7EB]">Rotate Bone: {selectedBone}</div>
                {(['x', 'y', 'z'] as const).map((axis) => (
                  <SliderField
                    key={axis}
                    label={`Axis ${axis.toUpperCase()} (rad)`}
                    value={engine.characterEngine.findBone(selectedBone)?.getRotation()[axis] ?? 0}
                    min={-Math.PI}
                    max={Math.PI}
                    step={0.05}
                    onChange={(v) => engine.characterEngine.setBoneTransform(selectedBone, { [axis]: v })}
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {/* CAMERA, ENVIRONMENT & RENDER TAB */}
        {effectiveTab === 'render' && (
          <div className="space-y-4">
            <div className="text-xs font-semibold text-[#E5E7EB]">Camera Presets</div>
            <div className="grid grid-cols-3 gap-1.5">
              {(['perspective', 'front', 'back', 'left', 'right', 'top'] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => engine?.setCameraPreset(p)}
                  className="rounded border border-[#2A2F3A] bg-[#0F1115] py-2 text-[11px] capitalize hover:border-[#3B82F6] cursor-pointer min-h-[36px]"
                >
                  {p}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => engine?.setCameraProjection('perspective')}
                className="rounded border border-[#2A2F3A] bg-[#1E222B] py-2 text-xs cursor-pointer"
              >
                Perspective
              </button>
              <button
                type="button"
                onClick={() => engine?.setCameraProjection('orthographic')}
                className="rounded border border-[#2A2F3A] bg-[#1E222B] py-2 text-xs cursor-pointer"
              >
                Orthographic
              </button>
              <button
                type="button"
                onClick={() => engine?.focusSelected()}
                className="rounded border border-[#2A2F3A] bg-[#1E222B] py-2 text-xs cursor-pointer"
              >
                Focus Selected
              </button>
              <button
                type="button"
                onClick={() => engine?.frameAll()}
                className="rounded border border-[#2A2F3A] bg-[#1E222B] py-2 text-xs cursor-pointer"
              >
                Frame All
              </button>
            </div>

            {engine && (
              <div className="space-y-2.5 border-t border-[#2A2F3A] pt-3">
                <div className="text-xs font-semibold text-[#E5E7EB]">Environment & Lights</div>
                <SliderField
                  label="Exposure"
                  value={engine.getEnvironment().exposure}
                  min={0.5}
                  max={2.4}
                  step={0.05}
                  onChange={(v) => engine.applyEnvironment({ exposure: v })}
                />
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => engine.addLight('point', { name: 'Point Light', intensity: 1.5, position: { x: 2, y: 3, z: 2 } })}
                    className="flex-1 rounded border border-[#2A2F3A] bg-[#1E222B] py-2 text-[11px] cursor-pointer"
                  >
                    + Point Light
                  </button>
                  <button
                    type="button"
                    onClick={() => engine.addLight('spot', { name: 'Spot Light', intensity: 2.0, position: { x: -3, y: 5, z: 3 } })}
                    className="flex-1 rounded border border-[#2A2F3A] bg-[#1E222B] py-2 text-[11px] cursor-pointer"
                  >
                    + Spot Light
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      const env = engine.getEnvironment();
                      engine.applyEnvironment({ showGrid: !env.showGrid });
                    }}
                    className="rounded border border-[#2A2F3A] bg-[#0F1115] py-2 text-[11px] cursor-pointer"
                  >
                    Toggle Grid
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const env = engine.getEnvironment();
                      engine.applyEnvironment({ showAxes: !env.showAxes });
                    }}
                    className="rounded border border-[#2A2F3A] bg-[#0F1115] py-2 text-[11px] cursor-pointer"
                  >
                    Toggle Axes
                  </button>
                </div>
              </div>
            )}

            <div className="space-y-2.5 border-t border-[#2A2F3A] pt-3">
              <div className="text-xs font-semibold text-[#E5E7EB]">Real-Time Render Snapshot</div>
              <p className="text-[11px] text-[#9BA3B0]">
                Captures real-time WebGL 2 viewport ({settings.renderResolution}, {settings.renderAspect}). Offline path tracing is not active.
              </p>
              <button
                type="button"
                disabled={isRendering}
                onClick={handleRenderPNG}
                className="w-full rounded bg-[#3B82F6] py-2.5 text-xs font-medium text-white hover:bg-[#2563EB] disabled:opacity-50 cursor-pointer min-h-[40px]"
              >
                {isRendering ? 'Rendering…' : 'Render PNG Snapshot'}
              </button>
              {renderedPng && (
                <div className="space-y-2 pt-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={renderedPng}
                    alt="Rendered PNG preview"
                    className="w-full rounded border border-[#2A2F3A]"
                  />
                  <a
                    href={renderedPng}
                    download="motive_render.png"
                    className="block text-center rounded border border-[#2A2F3A] bg-[#1E222B] py-2 text-xs text-[#60A5FA] hover:border-[#3B82F6]"
                  >
                    Download PNG
                  </a>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function SliderField({
  label,
  value,
  min,
  max,
  step,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (val: number) => void;
}) {
  return (
    <div>
      <div className="flex items-center justify-between text-[11px] mb-1">
        <span className="text-[#9BA3B0]">{label}</span>
        <span className="font-mono text-[#CBD5E1] tabular-nums">{value.toFixed(2)}</span>
      </div>
      <input
        type="range"
        className="studio-slider w-full"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
      />
    </div>
  );
}

function Vec3Editor({
  title,
  value,
  step,
  onChange,
}: {
  title: string;
  value: { x: number; y: number; z: number };
  step: number;
  onChange: (axis: 'x' | 'y' | 'z', val: number) => void;
}) {
  return (
    <div>
      <div className="text-[11px] text-[#9BA3B0] mb-1.5">{title}</div>
      <div className="grid grid-cols-3 gap-1.5">
        {(['x', 'y', 'z'] as const).map((axis) => (
          <label
            key={axis}
            className="flex items-center gap-1 rounded border border-[#2A2F3A] bg-[#0F1115] px-2 py-1.5"
          >
            <span
              className={`text-[10px] font-bold uppercase ${
                axis === 'x' ? 'text-red-400' : axis === 'y' ? 'text-emerald-400' : 'text-blue-400'
              }`}
            >
              {axis}
            </span>
            <input
              type="number"
              step={step}
              value={Number(value[axis].toFixed(2))}
              onChange={(e) => onChange(axis, parseFloat(e.target.value))}
              className="w-full bg-transparent text-xs font-mono tabular-nums text-[#F0F2F5] focus:outline-none"
            />
          </label>
        ))}
      </div>
    </div>
  );
}
