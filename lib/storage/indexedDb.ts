import type {
  AIMessage,
  GraphicsSettings,
  MaterialRecord,
  ProjectRecord,
  SceneData,
  StoredAssetRecord,
} from '@/lib/types/studio';

const DB_NAME = 'motive-3d-studio-db';
const DB_VERSION = 1;

const STORES = {
  PROJECTS: 'projects',
  SCENES: 'scenes',
  ASSETS: 'assets',
  MATERIALS: 'materials',
  SETTINGS: 'settings',
  AI_HISTORY: 'aiHistory',
} as const;

let dbPromise: Promise<IDBDatabase> | null = null;

function openDatabase(): Promise<IDBDatabase> {
  if (typeof window === 'undefined' || typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('IndexedDB is unavailable in this environment.'));
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORES.PROJECTS)) {
        const store = db.createObjectStore(STORES.PROJECTS, { keyPath: 'id' });
        store.createIndex('updatedAt', 'updatedAt', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORES.SCENES)) {
        db.createObjectStore(STORES.SCENES, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.ASSETS)) {
        const store = db.createObjectStore(STORES.ASSETS, { keyPath: 'id' });
        store.createIndex('category', 'category', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORES.MATERIALS)) {
        db.createObjectStore(STORES.MATERIALS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.SETTINGS)) {
        db.createObjectStore(STORES.SETTINGS, { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains(STORES.AI_HISTORY)) {
        const store = db.createObjectStore(STORES.AI_HISTORY, { keyPath: 'id' });
        store.createIndex('timestamp', 'timestamp', { unique: false });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      dbPromise = null;
      reject(request.error || new Error('Failed to open IndexedDB.'));
    };
  });

  return dbPromise;
}

function idbPut<T>(storeName: string, value: T): Promise<void> {
  return openDatabase().then(
    (db) =>
      new Promise<void>((resolve, reject) => {
        const tx = db.transaction(storeName, 'readwrite');
        tx.objectStore(storeName).put(value);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error || new Error(`Failed writing to ${storeName}`));
      })
  );
}

function idbGet<T>(storeName: string, key: string): Promise<T | undefined> {
  return openDatabase().then(
    (db) =>
      new Promise<T | undefined>((resolve, reject) => {
        const tx = db.transaction(storeName, 'readonly');
        const req = tx.objectStore(storeName).get(key);
        req.onsuccess = () => resolve(req.result as T | undefined);
        req.onerror = () => reject(req.error || new Error(`Failed reading from ${storeName}`));
      })
  );
}

function idbGetAll<T>(storeName: string): Promise<T[]> {
  return openDatabase().then(
    (db) =>
      new Promise<T[]>((resolve, reject) => {
        const tx = db.transaction(storeName, 'readonly');
        const req = tx.objectStore(storeName).getAll();
        req.onsuccess = () => resolve((req.result as T[]) || []);
        req.onerror = () => reject(req.error || new Error(`Failed listing ${storeName}`));
      })
  );
}

function idbDelete(storeName: string, key: string): Promise<void> {
  return openDatabase().then(
    (db) =>
      new Promise<void>((resolve, reject) => {
        const tx = db.transaction(storeName, 'readwrite');
        tx.objectStore(storeName).delete(key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error || new Error(`Failed deleting from ${storeName}`));
      })
  );
}

export const defaultSettings: GraphicsSettings = {
  quality: 'medium',
  performanceMode: false,
  pixelRatio: 1.5,
  preferWebGPU: false,
  shadowsEnabled: true,
  antiAliasing: true,
  theme: 'dark',
  touchSensitivity: 1.0,
  invertPan: false,
  autosaveEnabled: true,
  autosaveIntervalSec: 15,
  defaultExportFormat: 'glb',
  renderResolution: '1080p',
  renderAspect: '16:9',
  aiProvider: 'gemini',
  aiModel: 'gemini-helium',
  aiMeshProvider: 'none',
  aiMeshEndpoint: '',
};

export const dbService = {
  // Projects
  async listProjects(): Promise<ProjectRecord[]> {
    const all = await idbGetAll<ProjectRecord>(STORES.PROJECTS);
    return all.sort((a, b) => b.updatedAt - a.updatedAt);
  },

  async getProject(id: string): Promise<ProjectRecord | undefined> {
    return idbGet<ProjectRecord>(STORES.PROJECTS, id);
  },

  async saveProject(project: ProjectRecord): Promise<void> {
    await idbPut(STORES.PROJECTS, project);
  },

  async deleteProject(id: string): Promise<void> {
    const proj = await idbGet<ProjectRecord>(STORES.PROJECTS, id);
    await idbDelete(STORES.PROJECTS, id);
    if (proj?.sceneId) {
      await idbDelete(STORES.SCENES, proj.sceneId);
    }
  },

  // Scenes
  async getScene(sceneId: string): Promise<SceneData | undefined> {
    return idbGet<SceneData>(STORES.SCENES, sceneId);
  },

  async saveScene(scene: SceneData): Promise<void> {
    await idbPut(STORES.SCENES, scene);
  },

  // Assets (Blobs & metadata)
  async listAssets(): Promise<StoredAssetRecord[]> {
    const all = await idbGetAll<StoredAssetRecord>(STORES.ASSETS);
    return all.sort((a, b) => b.createdAt - a.createdAt);
  },

  async getAsset(id: string): Promise<StoredAssetRecord | undefined> {
    return idbGet<StoredAssetRecord>(STORES.ASSETS, id);
  },

  async saveAsset(asset: StoredAssetRecord): Promise<void> {
    await idbPut(STORES.ASSETS, asset);
  },

  async deleteAsset(id: string): Promise<void> {
    await idbDelete(STORES.ASSETS, id);
  },

  // Reusable Materials Library
  async listMaterials(): Promise<MaterialRecord[]> {
    return idbGetAll<MaterialRecord>(STORES.MATERIALS);
  },

  async saveMaterial(material: MaterialRecord): Promise<void> {
    await idbPut(STORES.MATERIALS, material);
  },

  async deleteMaterial(id: string): Promise<void> {
    await idbDelete(STORES.MATERIALS, id);
  },

  // Settings
  async getSettings(): Promise<GraphicsSettings> {
    const row = await idbGet<{ key: string; value: GraphicsSettings }>(STORES.SETTINGS, 'graphics');
    return row?.value ? { ...defaultSettings, ...row.value } : { ...defaultSettings };
  },

  async saveSettings(settings: GraphicsSettings): Promise<void> {
    await idbPut(STORES.SETTINGS, { key: 'graphics', value: settings });
  },

  // AI history
  async listAIMessages(): Promise<AIMessage[]> {
    const all = await idbGetAll<AIMessage>(STORES.AI_HISTORY);
    return all.sort((a, b) => a.timestamp - b.timestamp);
  },

  async saveAIMessage(msg: AIMessage): Promise<void> {
    await idbPut(STORES.AI_HISTORY, msg);
  },

  async clearAIMessages(): Promise<void> {
    const all = await idbGetAll<AIMessage>(STORES.AI_HISTORY);
    for (const msg of all) {
      await idbDelete(STORES.AI_HISTORY, msg.id);
    }
  },

  // Full backup export / restore
  async exportProjectBundle(projectId: string): Promise<string> {
    const project = await this.getProject(projectId);
    if (!project) throw new Error('Project not found.');
    const scene = await this.getScene(project.sceneId);
    if (!scene) throw new Error('Scene data missing.');
    return JSON.stringify(
      {
        format: 'motive-3d-project',
        version: 1,
        exportedAt: Date.now(),
        project,
        scene,
      },
      null,
      2
    );
  },

  async importProjectBundle(jsonText: string): Promise<{ project: ProjectRecord; scene: SceneData }> {
    const parsed = JSON.parse(jsonText);
    if (parsed?.format !== 'motive-3d-project' || !parsed?.project || !parsed?.scene) {
      throw new Error('Invalid MOTIVE 3D project archive format.');
    }
    const newProjId = `proj_${crypto.randomUUID().slice(0, 8)}`;
    const newSceneId = `scene_${crypto.randomUUID().slice(0, 8)}`;
    const project: ProjectRecord = {
      ...parsed.project,
      id: newProjId,
      sceneId: newSceneId,
      name: `${parsed.project.name || 'Imported Project'}`,
      updatedAt: Date.now(),
    };
    const scene: SceneData = {
      ...parsed.scene,
      id: newSceneId,
      projectId: newProjId,
    };
    await this.saveProject(project);
    await this.saveScene(scene);
    return { project, scene };
  },

  // Storage quota and persistence
  async getStorageInfo(): Promise<{ usage: number; quota: number; persisted: boolean }> {
    if (typeof navigator === 'undefined') {
      return { usage: 0, quota: 0, persisted: false };
    }
    let usage = 0;
    let quota = 0;
    let persisted = false;
    try {
      if (navigator.storage?.estimate) {
        const est = await navigator.storage.estimate();
        usage = est.usage ?? 0;
        quota = est.quota ?? 0;
      }
      if (navigator.storage?.persisted) {
        persisted = await navigator.storage.persisted();
      }
    } catch {
      // Ignore unsupported storage query
    }
    return { usage, quota, persisted };
  },

  async requestPersistentStorage(): Promise<boolean> {
    try {
      if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
        return await navigator.storage.persist();
      }
    } catch {
      return false;
    }
    return false;
  },
};
