import type { AIMessage, GraphicsSettings, MaterialRecord, ProjectRecord, SceneData, StoredAssetRecord } from '@/src/lib/types/studio';

const DB_NAME = 'motive-3d-studio-db';
const DB_VERSION = 1;
const STORES = { PROJECTS: 'projects', SCENES: 'scenes', ASSETS: 'assets', MATERIALS: 'materials', SETTINGS: 'settings', AI_HISTORY: 'aiHistory' } as const;

let dbPromise: Promise<IDBDatabase> | null = null;

function openDatabase(): Promise<IDBDatabase> {
  if (typeof window === 'undefined' || typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('IndexedDB unavailable.'));
  }
  if (dbPromise) return dbPromise;
  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORES.PROJECTS)) db.createObjectStore(STORES.PROJECTS, { keyPath: 'id' }).createIndex('updatedAt', 'updatedAt', { unique: false });
      if (!db.objectStoreNames.contains(STORES.SCENES)) db.createObjectStore(STORES.SCENES, { keyPath: 'id' });
      if (!db.objectStoreNames.contains(STORES.ASSETS)) db.createObjectStore(STORES.ASSETS, { keyPath: 'id' }).createIndex('category', 'category', { unique: false });
      if (!db.objectStoreNames.contains(STORES.MATERIALS)) db.createObjectStore(STORES.MATERIALS, { keyPath: 'id' });
      if (!db.objectStoreNames.contains(STORES.SETTINGS)) db.createObjectStore(STORES.SETTINGS, { keyPath: 'key' });
      if (!db.objectStoreNames.contains(STORES.AI_HISTORY)) db.createObjectStore(STORES.AI_HISTORY, { keyPath: 'id' }).createIndex('timestamp', 'timestamp', { unique: false });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => { dbPromise = null; reject(req.error || new Error('Failed opening IndexedDB.')); };
  });
  return dbPromise;
}

const idbPut = <T,>(store: string, value: T) => openDatabase().then((db) => new Promise<void>((res, rej) => { const tx = db.transaction(store, 'readwrite'); tx.objectStore(store).put(value); tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); }));
const idbGet = <T,>(store: string, key: string) => openDatabase().then((db) => new Promise<T | undefined>((res, rej) => { const tx = db.transaction(store, 'readonly'); const r = tx.objectStore(store).get(key); r.onsuccess = () => res(r.result as T | undefined); r.onerror = () => rej(r.error); }));
const idbGetAll = <T,>(store: string) => openDatabase().then((db) => new Promise<T[]>((res, rej) => { const tx = db.transaction(store, 'readonly'); const r = tx.objectStore(store).getAll(); r.onsuccess = () => res((r.result as T[]) || []); r.onerror = () => rej(r.error); }));
const idbDelete = (store: string, key: string) => openDatabase().then((db) => new Promise<void>((res, rej) => { const tx = db.transaction(store, 'readwrite'); tx.objectStore(store).delete(key); tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); }));

export const defaultSettings: GraphicsSettings = {
  quality: 'medium', performanceMode: false, pixelRatio: 1.5, preferWebGPU: false,
  shadowsEnabled: true, antiAliasing: true, theme: 'dark', touchSensitivity: 1.0,
  invertPan: false, autosaveEnabled: true, autosaveIntervalSec: 15,
  defaultExportFormat: 'glb', renderResolution: '1080p', renderAspect: '16:9',
  aiProvider: 'gemini', aiModel: 'gemini-helium', aiMeshProvider: 'none', aiMeshEndpoint: '',
};

export const dbService = {
  listProjects: async () => (await idbGetAll<ProjectRecord>(STORES.PROJECTS)).sort((a, b) => b.updatedAt - a.updatedAt),
  getProject: (id: string) => idbGet<ProjectRecord>(STORES.PROJECTS, id),
  saveProject: (p: ProjectRecord) => idbPut(STORES.PROJECTS, p),
  async deleteProject(id: string) {
    const p = await idbGet<ProjectRecord>(STORES.PROJECTS, id);
    await idbDelete(STORES.PROJECTS, id);
    if (p?.sceneId) await idbDelete(STORES.SCENES, p.sceneId);
  },
  getScene: (id: string) => idbGet<SceneData>(STORES.SCENES, id),
  saveScene: (s: SceneData) => idbPut(STORES.SCENES, s),
  listAssets: async () => (await idbGetAll<StoredAssetRecord>(STORES.ASSETS)).sort((a, b) => b.createdAt - a.createdAt),
  getAsset: (id: string) => idbGet<StoredAssetRecord>(STORES.ASSETS, id),
  saveAsset: (a: StoredAssetRecord) => idbPut(STORES.ASSETS, a),
  deleteAsset: (id: string) => idbDelete(STORES.ASSETS, id),
  listMaterials: () => idbGetAll<MaterialRecord>(STORES.MATERIALS),
  saveMaterial: (m: MaterialRecord) => idbPut(STORES.MATERIALS, m),
  deleteMaterial: (id: string) => idbDelete(STORES.MATERIALS, id),
  async getSettings(): Promise<GraphicsSettings> {
    const row = await idbGet<{ key: string; value: GraphicsSettings }>(STORES.SETTINGS, 'graphics');
    return row?.value ? { ...defaultSettings, ...row.value } : { ...defaultSettings };
  },
  saveSettings: (value: GraphicsSettings) => idbPut(STORES.SETTINGS, { key: 'graphics', value }),
  listAIMessages: async () => (await idbGetAll<AIMessage>(STORES.AI_HISTORY)).sort((a, b) => a.timestamp - b.timestamp),
  saveAIMessage: (m: AIMessage) => idbPut(STORES.AI_HISTORY, m),
  async clearAIMessages() {
    for (const m of await idbGetAll<AIMessage>(STORES.AI_HISTORY)) await idbDelete(STORES.AI_HISTORY, m.id);
  },
  async exportProjectBundle(projectId: string): Promise<string> {
    const project = await this.getProject(projectId);
    if (!project) throw new Error('Project not found.');
    const scene = await this.getScene(project.sceneId);
    if (!scene) throw new Error('Scene data missing.');
    return JSON.stringify({ format: 'motive-3d-project', version: 1, exportedAt: Date.now(), project, scene }, null, 2);
  },
  async importProjectBundle(jsonText: string): Promise<{ project: ProjectRecord; scene: SceneData }> {
    const parsed = JSON.parse(jsonText);
    if (parsed?.format !== 'motive-3d-project' || !parsed?.project || !parsed?.scene) {
      throw new Error('Invalid MOTIVE 3D project archive.');
    }
    const newProjId = `proj_${Math.random().toString(36).slice(2, 10)}`;
    const newSceneId = `scene_${Math.random().toString(36).slice(2, 10)}`;
    const project: ProjectRecord = { ...parsed.project, id: newProjId, sceneId: newSceneId, updatedAt: Date.now() };
    const scene: SceneData = { ...parsed.scene, id: newSceneId, projectId: newProjId };
    await this.saveProject(project);
    await this.saveScene(scene);
    return { project, scene };
  },
  async getStorageInfo(): Promise<{ usage: number; quota: number; persisted: boolean }> {
    let usage = 0, quota = 0, persisted = false;
    try {
      if (navigator.storage?.estimate) { const est = await navigator.storage.estimate(); usage = est.usage ?? 0; quota = est.quota ?? 0; }
      if (navigator.storage?.persisted) persisted = await navigator.storage.persisted();
    } catch { /* unsupported */ }
    return { usage, quota, persisted };
  },
  async requestPersistentStorage(): Promise<boolean> {
    try { return (await navigator.storage?.persist?.()) ?? false; } catch { return false; }
  },
};
