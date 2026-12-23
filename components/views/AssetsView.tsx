'use client';

import { useMemo, useRef, useState } from 'react';
import {
  Box,
  Image as ImageIcon,
  Layers,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import { dbService } from '@/lib/storage/indexedDb';
import { useStudioStore } from '@/lib/store/useStudioStore';
import { DEFAULT_MATERIALS } from '@/lib/engine/templates';
import type { StoredAssetRecord } from '@/lib/types/studio';

type AssetFilter = 'all' | 'model' | 'material' | 'texture' | 'character' | 'animation';

function formatBytes(b: number): string {
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / (1024 * 1024)).toFixed(2)} MB`;
}

export function AssetsView() {
  const assets = useStudioStore((s) => s.assets);
  const materials = useStudioStore((s) => s.materials);
  const engine = useStudioStore((s) => s.engine);
  const setAssets = useStudioStore((s) => s.setAssets);
  const setRoute = useStudioStore((s) => s.setRoute);
  const pushToast = useStudioStore((s) => s.pushToast);

  const [filter, setFilter] = useState<AssetFilter>('all');
  const fileRef = useRef<HTMLInputElement>(null);

  const materialList = materials.length > 0 ? materials : DEFAULT_MATERIALS;

  const filteredAssets = useMemo(() => {
    if (filter === 'all') return assets;
    return assets.filter((a) => a.category === filter);
  }, [assets, filter]);

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
      let category: StoredAssetRecord['category'] = 'model';
      let previewDataUrl: string | undefined;

      if (['png', 'jpg', 'jpeg', 'webp'].includes(ext)) {
        category = 'texture';
        previewDataUrl = await new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.readAsDataURL(file);
        });
      } else if (['glb', 'gltf', 'obj', 'stl'].includes(ext)) {
        category = file.name.toLowerCase().includes('char') || file.name.toLowerCase().includes('rig') ? 'character' : 'model';
      } else {
        throw new Error('Supported asset formats: GLB, GLTF, OBJ, STL, PNG, JPG, WEBP.');
      }

      const record: StoredAssetRecord = {
        id: `asset_${Math.random().toString(36).slice(2, 10)}`,
        name: file.name,
        category,
        mimeType: file.type || 'application/octet-stream',
        size: file.size,
        createdAt: Date.now(),
        source: 'imported',
        previewDataUrl,
        blob: file,
      };
      await dbService.saveAsset(record);
      setAssets(await dbService.listAssets());
      pushToast(`Saved "${file.name}" to Assets`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Asset import failed.', 'error');
    } finally {
      e.target.value = '';
    }
  };

  const handleInsertIntoScene = async (asset: StoredAssetRecord) => {
    if (!engine) {
      pushToast('Open a project in Workspace first to insert assets.', 'warning');
      setRoute('home');
      return;
    }
    try {
      if (asset.category === 'texture' && asset.previewDataUrl) {
        engine.materialEngine.registerTextureData(asset.id, asset.previewDataUrl);
        const selId = useStudioStore.getState().selectedIds[0];
        const selObj = selId ? engine.getObject(selId) : undefined;
        const matId = selObj?.materialId ?? engine.materialEngine.listRecords()[0]?.id;
        const matRec = matId ? engine.materialEngine.getRecord(matId) : undefined;
        if (matRec) {
          engine.upsertMaterial({ ...matRec, albedoTextureId: asset.id }, !!selObj);
          pushToast(`Applied texture "${asset.name}" to ${matRec.name}`, 'success');
          setRoute('workspace');
          return;
        }
      }
      if (asset.blob && (asset.category === 'model' || asset.category === 'character')) {
        const file = new File([asset.blob], asset.name, { type: asset.mimeType });
        await engine.importFile(file);
        pushToast(`Inserted "${asset.name}" into scene`, 'success');
        setRoute('workspace');
      }
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Could not insert asset.', 'error');
    }
  };

  const handleDeleteAsset = async (asset: StoredAssetRecord) => {
    await dbService.deleteAsset(asset.id);
    setAssets(await dbService.listAssets());
    pushToast(`Removed "${asset.name}"`, 'info');
  };

  const handleApplyMaterial = (matId: string, matName: string) => {
    if (!engine) {
      pushToast('Open a project first to assign materials.', 'warning');
      return;
    }
    const selId = useStudioStore.getState().selectedIds[0];
    if (!selId) {
      pushToast('Select an object in Workspace to apply this material.', 'warning');
      return;
    }
    const mat = materialList.find((m) => m.id === matId);
    if (mat && !engine.materialEngine.getRecord(matId)) {
      engine.upsertMaterial(mat, false);
    }
    engine.assignMaterial(selId, matId);
    pushToast(`Applied "${matName}"`, 'success');
    setRoute('workspace');
  };

  const tabs: Array<{ id: AssetFilter; label: string }> = [
    { id: 'all', label: 'All' },
    { id: 'model', label: 'Models' },
    { id: 'material', label: 'Materials' },
    { id: 'texture', label: 'Textures' },
    { id: 'character', label: 'Characters' },
    { id: 'animation', label: 'Animations' },
  ];

  return (
    <div className="h-full overflow-y-auto px-4 py-6 sm:px-6 lg:px-10 max-w-7xl mx-auto pb-24">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#2A2F3A] pb-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#F0F2F5]">
            Asset Library
          </h1>
          <p className="mt-1.5 text-sm text-[#9BA3B0]">
            Reusable PBR materials, imported GLB/GLTF/OBJ/STL models, textures, and rigged characters stored locally.
          </p>
        </div>
        <div>
          <input
            ref={fileRef}
            type="file"
            accept=".glb,.gltf,.obj,.stl,.png,.jpg,.jpeg,.webp"
            onChange={handleImport}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="flex items-center gap-2 rounded-md bg-[#3B82F6] px-4 py-2 text-sm font-medium text-white hover:bg-[#2563EB] cursor-pointer min-h-[44px] whitespace-nowrap"
          >
            <Upload className="w-4 h-4 shrink-0" />
            Import Asset
          </button>
        </div>
      </div>

      {/* Interactive Filter Tabs */}
      <div className="mt-6 flex items-center gap-1 overflow-x-auto pb-1">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setFilter(t.id)}
            className={`px-3.5 py-2 rounded-md text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer min-h-[38px] transition-colors ${
              filter === t.id
                ? 'bg-[#3B82F6] text-white'
                : 'bg-[#161920] text-[#9BA3B0] border border-[#2A2F3A] hover:text-[#F0F2F5]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Built-in PBR Materials section */}
      {(filter === 'all' || filter === 'material') && (
        <section className="mt-8">
          <h2 className="text-sm font-semibold text-[#F0F2F5] mb-3">PBR Material Presets</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5">
            {materialList.map((mat) => (
              <div
                key={mat.id}
                className="rounded-lg border border-[#2A2F3A] bg-[#161920] p-3.5 flex flex-col justify-between gap-3"
              >
                <div className="flex items-center gap-3">
                  <div
                    className="w-11 h-11 rounded-full border border-[#2A2F3A] shrink-0"
                    style={{
                      backgroundColor: mat.baseColor,
                      boxShadow: `inset -6px -8px 14px rgba(0,0,0,0.45), inset 4px 4px 10px rgba(255,255,255,${Math.max(0.08, (1 - mat.roughness) * 0.45)})`,
                    }}
                  />
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-[#F0F2F5] truncate">{mat.name}</div>
                    <div className="text-xs text-[#9BA3B0] tabular-nums">
                      M {mat.metallic.toFixed(1)} · R {mat.roughness.toFixed(1)}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleApplyMaterial(mat.id, mat.name)}
                  className="w-full rounded-md border border-[#2A2F3A] bg-[#1E222B] py-2 text-xs font-medium text-[#F0F2F5] hover:border-[#3B82F6] hover:text-white cursor-pointer min-h-[38px]"
                >
                  Apply to Selected
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* User Imported Assets */}
      {filter !== 'material' && (
        <section className="mt-8">
          <h2 className="text-sm font-semibold text-[#F0F2F5] mb-3">
            Local Library <span className="text-[#9BA3B0] font-normal tabular-nums">({filteredAssets.length})</span>
          </h2>
          {filteredAssets.length === 0 ? (
            <div className="rounded-lg border border-dashed border-[#2A2F3A] bg-[#161920]/60 py-12 px-4 text-center">
              <Layers className="w-7 h-7 text-[#4B5563] mx-auto" />
              <p className="mt-2.5 text-sm text-[#9BA3B0]">
                No imported {filter === 'all' ? 'assets' : `${filter}s`} stored yet.
              </p>
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="mt-4 inline-flex items-center gap-2 rounded-md border border-[#2A2F3A] bg-[#1E222B] px-4 py-2 text-xs font-medium text-[#F0F2F5] hover:bg-[#262B36] cursor-pointer min-h-[40px]"
              >
                <Plus className="w-3.5 h-3.5" />
                Upload GLB, OBJ, STL, or Texture
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {filteredAssets.map((asset) => (
                <div
                  key={asset.id}
                  className="rounded-lg border border-[#2A2F3A] bg-[#161920] p-4 flex flex-col justify-between gap-3"
                >
                  <div className="flex items-start gap-3">
                    {asset.previewDataUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={asset.previewDataUrl}
                        alt={asset.name}
                        className="w-12 h-12 rounded-md object-cover border border-[#2A2F3A] shrink-0"
                      />
                    ) : (
                      <div className="w-12 h-12 rounded-md bg-[#1E222B] border border-[#2A2F3A] flex items-center justify-center shrink-0 text-[#60A5FA]">
                        {asset.category === 'texture' ? <ImageIcon className="w-5 h-5" /> : <Box className="w-5 h-5" />}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium text-[#F0F2F5] truncate">{asset.name}</div>
                      <div className="text-xs text-[#9BA3B0] tabular-nums mt-0.5">
                        {asset.category} · {formatBytes(asset.size)}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleInsertIntoScene(asset)}
                      className="flex-1 rounded-md bg-[#1E222B] border border-[#2A2F3A] py-2 text-xs font-medium text-[#F0F2F5] hover:border-[#3B82F6] cursor-pointer min-h-[38px]"
                    >
                      {asset.category === 'texture' ? 'Apply Texture' : 'Insert in Scene'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteAsset(asset)}
                      aria-label="Delete asset"
                      className="p-2 rounded-md border border-[#2A2F3A] text-[#9BA3B0] hover:text-red-400 cursor-pointer min-w-[38px] min-h-[38px] flex items-center justify-center"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
