import { type AbstractMesh, Mesh, type Scene, SceneLoader, Tools } from '@babylonjs/core';
import '@babylonjs/loaders/glTF';
import '@babylonjs/loaders/OBJ';
import '@babylonjs/loaders/STL';
import { GLTF2Export, OBJExport, STLExport } from '@babylonjs/serializers';

export type ExportFormat = 'glb' | 'gltf' | 'obj' | 'stl';

const SUPPORTED = new Set(['glb', 'gltf', 'obj', 'stl']);
const isHelper = (m: AbstractMesh) => m.name.startsWith('__motive_') || m.name.startsWith('__edit_') || m.name.startsWith('__bone_') || m.name.startsWith('__boneline_');

export async function importModelFile(file: File, scene: Scene) {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (!SUPPORTED.has(ext)) throw new Error(`Unsupported format "${ext}". Supported: GLB, GLTF, OBJ, STL.`);
  const url = URL.createObjectURL(file);
  try {
    const res = await SceneLoader.ImportMeshAsync('', '', url, scene, undefined, `.${ext}`);
    return { meshes: res.meshes, skeletonCount: res.skeletons.length, animationGroupNames: res.animationGroups.map((a) => a.name), format: ext };
  } finally { URL.revokeObjectURL(url); }
}

export async function exportSceneAs(scene: Scene, format: ExportFormat, filename: string, selectedOnly?: AbstractMesh[]) {
  const baseName = filename.replace(/[^a-zA-Z0-9_-]/g, '_') || 'motive_scene';
  const targets = selectedOnly && selectedOnly.length > 0 ? selectedOnly.filter((m) => !isHelper(m)) : scene.meshes.filter((m) => !isHelper(m));
  if (targets.length === 0) throw new Error('No exportable meshes in selection or scene.');

  if (format === 'glb') {
    const set = new Set(targets);
    const glb = await GLTF2Export.GLBAsync(scene, baseName, {
      shouldExportNode: (node) => !node.name.startsWith('__') && (!selectedOnly?.length || set.has(node as AbstractMesh)),
    });
    const key = Object.keys(glb.glTFFiles).find((k) => k.endsWith('.glb')) ?? Object.keys(glb.glTFFiles)[0];
    const raw = glb.glTFFiles[key];
    const blob = raw instanceof Blob ? raw : new Blob([raw], { type: 'model/gltf-binary' });
    triggerDownload(blob, `${baseName}.glb`);
    return { blob, filename: `${baseName}.glb`, byteSize: blob.size };
  }
  if (format === 'gltf') {
    const set = new Set(targets);
    const gltf = await GLTF2Export.GLTFAsync(scene, baseName, {
      shouldExportNode: (node) => !node.name.startsWith('__') && (!selectedOnly?.length || set.has(node as AbstractMesh)),
    });
    const key = Object.keys(gltf.glTFFiles).find((k) => k.endsWith('.gltf')) ?? Object.keys(gltf.glTFFiles)[0];
    const raw = gltf.glTFFiles[key];
    const blob = raw instanceof Blob ? raw : new Blob([raw], { type: 'model/gltf+json' });
    triggerDownload(blob, `${baseName}.gltf`);
    return { blob, filename: `${baseName}.gltf`, byteSize: blob.size };
  }
  if (format === 'obj') {
    const blob = new Blob([OBJExport.OBJ(targets.filter((m): m is Mesh => m instanceof Mesh), false)], { type: 'text/plain;charset=utf-8' });
    triggerDownload(blob, `${baseName}.obj`); return { blob, filename: `${baseName}.obj`, byteSize: blob.size };
  }
  const stl = STLExport.CreateSTL(targets.filter((m): m is Mesh => m instanceof Mesh), false, baseName, true, false);
  const blob = new Blob([stl as BlobPart], { type: 'application/octet-stream' });
  triggerDownload(blob, `${baseName}.stl`); return { blob, filename: `${baseName}.stl`, byteSize: blob.size };
}

export function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export async function renderSnapshotPNG(scene: Scene, width: number, height: number): Promise<string> {
  if (!scene.activeCamera) throw new Error('No active camera.');
  return new Promise<string>((resolve) => {
    Tools.CreateScreenshotUsingRenderTarget(scene.getEngine(), scene.activeCamera!, { width, height }, (d) => resolve(d), 'image/png', 1, false);
  });
}

export async function captureThumbnail(scene: Scene): Promise<string | undefined> {
  try { return await renderSnapshotPNG(scene, 320, 180); } catch { return undefined; }
}
