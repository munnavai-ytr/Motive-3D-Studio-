import {
  type AbstractMesh,
  Mesh,
  type Scene,
  SceneLoader,
  Tools,
} from '@babylonjs/core';
import '@babylonjs/loaders/glTF';
import '@babylonjs/loaders/OBJ';
import '@babylonjs/loaders/STL';
import { GLTF2Export, OBJExport, STLExport } from '@babylonjs/serializers';

export type ExportFormat = 'glb' | 'gltf' | 'obj' | 'stl';

export interface ImportResult {
  meshes: AbstractMesh[];
  skeletonCount: number;
  animationGroupNames: string[];
  format: string;
}

const SUPPORTED_EXT = new Set(['glb', 'gltf', 'obj', 'stl']);

export function detectModelFormat(filename: string): string | null {
  const ext = filename.split('.').pop()?.toLowerCase() ?? '';
  return SUPPORTED_EXT.has(ext) ? ext : null;
}

function isInternalHelper(mesh: AbstractMesh): boolean {
  return (
    mesh.name.startsWith('__motive_') ||
    mesh.name.startsWith('__edit_') ||
    mesh.name.startsWith('__bone_') ||
    mesh.name.startsWith('__boneline_') ||
    mesh.name.startsWith('__axis_')
  );
}

export async function importModelFile(file: File, scene: Scene): Promise<ImportResult> {
  const ext = detectModelFormat(file.name);
  if (!ext) {
    throw new Error(`Unsupported format for "${file.name}". Supported: GLB, GLTF, OBJ, STL.`);
  }
  const url = URL.createObjectURL(file);
  try {
    const result = await SceneLoader.ImportMeshAsync('', '', url, scene, undefined, `.${ext}`);
    return {
      meshes: result.meshes,
      skeletonCount: result.skeletons.length,
      animationGroupNames: result.animationGroups.map((ag) => ag.name),
      format: ext,
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function exportSceneAs(
  scene: Scene,
  format: ExportFormat,
  filename: string,
  selectedOnly?: AbstractMesh[]
): Promise<{ blob: Blob; filename: string; byteSize: number }> {
  const baseName = filename.replace(/[^a-zA-Z0-9_-]/g, '_') || 'motive_scene';
  const targetMeshes =
    selectedOnly && selectedOnly.length > 0
      ? selectedOnly.filter((m) => !isInternalHelper(m))
      : scene.meshes.filter((m) => !isInternalHelper(m));

  if (targetMeshes.length === 0) {
    throw new Error('No exportable geometry in the current selection or scene.');
  }

  if (format === 'glb') {
    const meshSet = new Set(targetMeshes);
    const glb = await GLTF2Export.GLBAsync(scene, baseName, {
      shouldExportNode: (node) => {
        if (node.name.startsWith('__')) return false;
        if (selectedOnly && selectedOnly.length > 0) {
          return meshSet.has(node as AbstractMesh);
        }
        return true;
      },
    });
    const key = Object.keys(glb.glTFFiles).find((k) => k.endsWith('.glb')) ?? Object.keys(glb.glTFFiles)[0];
    const blob = glb.glTFFiles[key];
    triggerDownload(blob, `${baseName}.glb`);
    return { blob, filename: `${baseName}.glb`, byteSize: blob.size };
  }

  if (format === 'gltf') {
    const meshSet = new Set(targetMeshes);
    const gltf = await GLTF2Export.GLTFAsync(scene, baseName, {
      shouldExportNode: (node) => {
        if (node.name.startsWith('__')) return false;
        if (selectedOnly && selectedOnly.length > 0) {
          return meshSet.has(node as AbstractMesh);
        }
        return true;
      },
    });
    const jsonKey = Object.keys(gltf.glTFFiles).find((k) => k.endsWith('.gltf')) ?? Object.keys(gltf.glTFFiles)[0];
    const blob = gltf.glTFFiles[jsonKey];
    triggerDownload(blob, `${baseName}.gltf`);
    return { blob, filename: `${baseName}.gltf`, byteSize: blob.size };
  }

  if (format === 'obj') {
    const meshes = targetMeshes.filter((m): m is Mesh => m instanceof Mesh);
    const objStr = OBJExport.OBJ(meshes, false);
    const blob = new Blob([objStr], { type: 'text/plain;charset=utf-8' });
    triggerDownload(blob, `${baseName}.obj`);
    return { blob, filename: `${baseName}.obj`, byteSize: blob.size };
  }

  // STL
  const meshes = targetMeshes.filter((m): m is Mesh => m instanceof Mesh);
  const stlData = STLExport.CreateSTL(meshes, false, baseName, true, false);
  const blob = new Blob([stlData as BlobPart], { type: 'application/octet-stream' });
  triggerDownload(blob, `${baseName}.stl`);
  return { blob, filename: `${baseName}.stl`, byteSize: blob.size };
}

export function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export async function renderSnapshotPNG(
  scene: Scene,
  width: number,
  height: number
): Promise<string> {
  const camera = scene.activeCamera;
  const engine = scene.getEngine();
  if (!camera) throw new Error('No active camera found.');
  return new Promise<string>((resolve) => {
    Tools.CreateScreenshotUsingRenderTarget(
      engine,
      camera,
      { width, height },
      (data) => resolve(data),
      'image/png',
      1,
      false
    );
  });
}

export async function captureThumbnail(scene: Scene): Promise<string | undefined> {
  try {
    return await renderSnapshotPNG(scene, 320, 180);
  } catch {
    return undefined;
  }
}
