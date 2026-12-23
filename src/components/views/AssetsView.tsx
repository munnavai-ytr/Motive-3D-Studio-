import { useRef, useState } from 'react';
import { Box, Image as ImageIcon, Layers, Plus, Trash2, Upload, User } from 'lucide-react';
import { useStudioStore } from '@/src/lib/store/useStudioStore';
import { dbService } from '@/src/lib/storage/indexedDb';
import { DEFAULT_MATERIALS } from '@/src/lib/engine/templates';
import type { MaterialRecord, StoredAssetRecord } from '@/src/lib/types/studio';

type AssetTab = 'all' | 'model' | 'texture' | 'material' | 'character' | 'animation';

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function AssetsView() {
  const assets = useStudioStore((s) => s.assets);
  const setAssets = useStudioStore((s) => s.setAssets);
  const engine = useStudioStore((s) => s.engine);
  const selectedIds = useStudioStore((s) => s.selectedIds);
  const setRoute = useStudioStore((s) => s.setRoute);
  const pushToast = useStudioStore((s) => s.pushToast);

  const [tab, setTab] = useState<AssetTab>('all');
  const fileRef = useRef<HTMLInputElement>(null);

  const refreshAssets = async () => {
    const list = await dbService.listAssets();
    setAssets(list);
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (files.length === 0) return;

    let added = 0;
    for (const file of files) {
      const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
      const isModel = ['glb', 'gltf', 'obj', 'stl'].includes(ext);
      const isTexture = ['png', 'jpg', 'jpeg', 'webp'].includes(ext);
      if (!isModel && !isTexture) {
        pushToast(`Unsupported asset format: .${ext}`, 'warning');
        continue;
      }

      let previewDataUrl: string | undefined;
      if (isTexture) {
        previewDataUrl = await new Promise<string | undefined>((resolve) => {
          const reader = new FileReader();
          reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : undefined);
          reader.onerror = () => resolve(undefined);
          reader.readAsDataURL(file);
        });
      }

      const rec: StoredAssetRecord = {
        id: `ast_${Math.random().toString(36).slice(2, 10)}`,
        name: file.name,
        category: isModel ? 'model' : 'texture',
        mimeType: file.type || (isModel ? 'model/gltf-binary' : 'image/png'),
        size: file.size,
        createdAt: Date.now(),
        source: 'imported',
        previewDataUrl,
        blob: file,
      };
      await dbService.saveAsset(rec);
      added++;
    }

    if (added > 0) {
      await refreshAssets();
      pushToast(`Imported ${added} asset${added > 1 ? 's' : ''} to library.`, 'success');
    }
  };

  const handleInsertAsset = async (asset: StoredAssetRecord) => {
    if (!engine) {
      pushToast('Open a project workspace first to insert assets.', 'warning');
      return;
    }
    if (!asset.blob) {
      pushToast('Asset file data unavailable.', 'error');
      return;
    }
    try {
      const file = new File([asset.blob], asset.name, { type: asset.mimeType });
      if (asset.category === 'model' || asset.category === 'character') {
        await engine.importFile(file);
        setRoute('workspace');
        pushToast(`Inserted "${asset.name}" into scene.`, 'success');
      } else if (asset.category === 'texture') {
        const targetId = selectedIds[0];
        if (!targetId) {
          pushToast('Select a mesh in Workspace before applying a texture.', 'warning');
          return;
        }
        const url = asset.previewDataUrl || URL.createObjectURL(asset.blob);
        const obj = engine.getObject(targetId);
        const matId = obj?.materialId || `mat_tex_${Math.random().toString(36).slice(2, 7)}`;
        const existing = engine.materialEngine.getRecord(matId);
        const nextMat: MaterialRecord = existing
          ? { ...existing, albedoTextureId: url }
          : {
              id: matId,
              name: asset.name.replace(/\.[^.]+$/, ''),
              type: 'pbr',
              baseColor: '#FFFFFF',
              metallic: 0.05,
              roughness: 0.65,
              alpha: 1,
              emissiveColor: '#000000',
              emissiveIntensity: 0,
              uScale: 1,
              vScale: 1,
              uOffset: 0,
              vOffset: 0,
              albedoTextureId: url,
            };
        engine.upsertMaterial(nextMat, true);
        setRoute('workspace');
        pushToast(`Applied "${asset.name}" texture.`, 'success');
      }
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to use asset.', 'error');
    }
  };

  const handleApplyPresetMaterial = (mat: MaterialRecord) => {
    if (!engine) {
      pushToast('Open a project workspace first.', 'warning');
      return;
    }
    engine.upsertMaterial(structuredClone(mat), true);
    setRoute('workspace');
    pushToast(`Applied "${mat.name}" material to selection.`, 'success');
  };

  const handleDeleteAsset = async (id: string) => {
    await dbService.deleteAsset(id);
    await refreshAssets();
    pushToast('Asset removed from library.', 'info');
  };

  const tabs: Array<{ id: AssetTab; label: string }> = [
    { id: 'all', label: 'All' },
    { id: 'model', label: 'Models' },
    { id: 'material', label: 'Materials' },
    { id: 'texture', label: 'Textures' },
    { id: 'character', label: 'Characters' },
    { id: 'animation', label: 'Animations' },
  ];

  const filteredAssets = tab === 'all' ? assets : assets.filter((a) => a.category === tab);
  const showMaterials = tab === 'all' || tab === 'material';

  return (
    <div className="h-full overflow-y-auto bg-[#0F1115] px-4 py-6 text-[#F0F2F5] sm:px-6 lg:px-8">
      <div className="mx-auto max-w-6xl space-y-6 pb-20 md:pb-8">
        <header className="flex flex-col justify-between gap-4 border-b border-[#2A2F3A] pb-5 sm:flex-row sm:items-end">
          <div>
            <h1 className="text-xl font-semibold sm:text-2xl">Asset Library</h1>
            <p className="mt-1 text-xs text-[#9BA3B0]">
              Local IndexedDB models, textures, and built-in PBR materials ready to insert into the active scene.
            </p>
          </div>
          <div>
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-md bg-[#3B82F6] px-4 text-xs font-medium text-white hover:bg-[#2563EB]"
            >
              <Upload className="h-4 w-4" />
              <span>Import GLB / GLTF / OBJ / STL / Image</span>
            </button>
            <input
              ref={fileRef}
              type="file"
              multiple
              accept=".glb,.gltf,.obj,.stl,.png,.jpg,.jpeg,.webp"
              onChange={handleImport}
              className="hidden"
            />
          </div>
        </header>

        <div className="flex flex-wrap gap-1 border-b border-[#2A2F3A]">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`border-b-2 px-3 py-2 text-xs font-medium transition-colors ${
                tab === t.id
                  ? 'border-[#3B82F6] text-[#F0F2F5]'
                  : 'border-transparent text-[#9BA3B0] hover:text-[#F0F2F5]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {showMaterials && (
          <section className="space-y-3">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#9BA3B0]">
              Built-in PBR Materials
            </h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
              {DEFAULT_MATERIALS.map((mat) => (
                <button
                  key={mat.id}
                  type="button"
                  onClick={() => handleApplyPresetMaterial(mat)}
                  className="group flex flex-col overflow-hidden rounded-lg border border-[#2A2F3A] bg-[#161920] text-left transition-colors hover:border-[#3B82F6]"
                >
                  <div
                    className="h-14 w-full border-b border-[#2A2F3A]"
                    style={{
                      backgroundColor: mat.baseColor,
                      opacity: Math.max(0.4, mat.alpha),
                    }}
                  />
                  <div className="p-2">
                    <div className="truncate text-[11px] font-medium text-[#F0F2F5]">{mat.name}</div>
                    <div className="text-[10px] text-[#9BA3B0] tabular-nums">
                      M {mat.metallic.toFixed(1)} · R {mat.roughness.toFixed(1)}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}

        {tab !== 'material' && (
          <section className="space-y-3">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#9BA3B0]">
              Imported Assets ({filteredAssets.length})
            </h2>
            {filteredAssets.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-[#2A2F3A] bg-[#161920]/60 px-6 py-12 text-center">
                <Layers className="mb-2.5 h-6 w-6 text-[#6B7280]" />
                <p className="text-sm font-medium text-[#F0F2F5]">No assets in this category</p>
                <p className="mt-1 text-xs text-[#9BA3B0]">
                  Import GLB, GLTF, OBJ, STL models or PNG/JPG/WebP textures to store them locally.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {filteredAssets.map((asset) => {
                  const Icon =
                    asset.category === 'texture'
                      ? ImageIcon
                      : asset.category === 'character'
                        ? User
                        : Box;
                  return (
                    <div
                      key={asset.id}
                      className="flex flex-col overflow-hidden rounded-lg border border-[#2A2F3A] bg-[#161920]"
                    >
                      <div className="flex h-28 items-center justify-center border-b border-[#2A2F3A] bg-[#0F1115]">
                        {asset.previewDataUrl ? (
                          <img
                            src={asset.previewDataUrl}
                            alt={asset.name}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <Icon className="h-8 w-8 text-[#6B7280]" />
                        )}
                      </div>
                      <div className="flex flex-1 flex-col justify-between p-3">
                        <div>
                          <div className="truncate text-xs font-medium text-[#F0F2F5]">
                            {asset.name}
                          </div>
                          <div className="mt-0.5 text-[11px] text-[#9BA3B0] tabular-nums">
                            {asset.category} · {formatSize(asset.size)}
                          </div>
                        </div>
                        <div className="mt-3 flex items-center justify-between border-t border-[#2A2F3A] pt-2">
                          <button
                            type="button"
                            onClick={() => handleInsertAsset(asset)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-[#3B82F6] hover:underline"
                          >
                            <Plus className="h-3.5 w-3.5" />
                            <span>{asset.category === 'texture' ? 'Apply Texture' : 'Insert'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteAsset(asset.id)}
                            className="flex h-7 w-7 items-center justify-center rounded text-[#9BA3B0] hover:bg-red-500/15 hover:text-red-400"
                            aria-label={`Delete ${asset.name}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
