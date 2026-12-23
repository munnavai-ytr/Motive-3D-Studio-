import { create } from 'zustand';
import type {
  AIMessage,
  AIMode,
  AnimationClipRecord,
  AppRoute,
  EditSelectionMode,
  GraphicsSettings,
  HistoryEntry,
  MaterialRecord,
  ProjectRecord,
  SceneData,
  SceneObjectRecord,
  SculptSettings,
  StoredAssetRecord,
  TransformTool,
  ViewportShading,
  WorkspaceMode,
} from '@/lib/types/studio';
import { dbService, defaultSettings } from '@/lib/storage/indexedDb';
import type { SceneEngine } from '@/lib/engine/sceneEngine';

export interface StudioToast {
  id: string;
  message: string;
  tone: 'info' | 'success' | 'error' | 'warning';
}

interface StudioState {
  route: AppRoute;
  projects: ProjectRecord[];
  activeProject: ProjectRecord | null;
  pendingSceneData: SceneData | null;
  assets: StoredAssetRecord[];
  objects: SceneObjectRecord[];
  materials: MaterialRecord[];
  selectedIds: string[];
  workspaceMode: WorkspaceMode;
  transformTool: TransformTool;
  shading: ViewportShading;
  editSelectionMode: EditSelectionMode;
  selectedEditIndices: number[];
  sculptSettings: SculptSettings;
  activeClip: AnimationClipRecord | null;
  currentFrame: number;
  isPlaying: boolean;
  historyEntries: HistoryEntry[];
  canUndo: boolean;
  canRedo: boolean;
  aiMessages: AIMessage[];
  aiMode: AIMode;
  settings: GraphicsSettings;
  backend: 'WebGL2' | 'WebGPU' | 'WebGL';
  contextLost: boolean;
  stats: { fps: number; vertices: number; triangles: number; drawCalls: number };
  storageInfo: { usage: number; quota: number; persisted: boolean };
  isDirty: boolean;
  isSaving: boolean;
  lastSavedAt: number | null;
  toasts: StudioToast[];
  engine: SceneEngine | null;

  // Actions
  setRoute: (route: AppRoute) => void;
  setEngine: (engine: SceneEngine | null) => void;
  setPendingSceneData: (data: SceneData | null) => void;
  setProjects: (projects: ProjectRecord[]) => void;
  setActiveProject: (project: ProjectRecord | null) => void;
  setAssets: (assets: StoredAssetRecord[]) => void;
  setObjects: (objects: SceneObjectRecord[]) => void;
  setMaterials: (materials: MaterialRecord[]) => void;
  setSelectedIds: (ids: string[]) => void;
  setWorkspaceMode: (mode: WorkspaceMode) => void;
  setTransformTool: (tool: TransformTool) => void;
  setShading: (shading: ViewportShading) => void;
  setEditSelection: (mode: EditSelectionMode, indices: number[]) => void;
  updateSculptSettings: (partial: Partial<SculptSettings>) => void;
  setActiveClip: (clip: AnimationClipRecord | null) => void;
  setCurrentFrame: (frame: number) => void;
  setIsPlaying: (playing: boolean) => void;
  syncHistory: (entries: HistoryEntry[], canUndo: boolean, canRedo: boolean) => void;
  setAIMessages: (messages: AIMessage[]) => void;
  addAIMessage: (msg: AIMessage) => void;
  setAIMode: (mode: AIMode) => void;
  setSettings: (settings: GraphicsSettings) => void;
  setBackend: (backend: 'WebGL2' | 'WebGPU' | 'WebGL') => void;
  setContextLost: (lost: boolean) => void;
  setStats: (stats: { fps: number; vertices: number; triangles: number; drawCalls: number }) => void;
  setStorageInfo: (info: { usage: number; quota: number; persisted: boolean }) => void;
  markDirty: () => void;
  setSavingState: (saving: boolean, savedAt?: number) => void;
  pushToast: (message: string, tone?: StudioToast['tone']) => void;
  dismissToast: (id: string) => void;
  hydrateFromIndexedDB: () => Promise<void>;
  saveActiveProject: (captureThumb?: boolean) => Promise<void>;
}

export const useStudioStore = create<StudioState>((set, get) => ({
  route: 'home',
  projects: [],
  activeProject: null,
  pendingSceneData: null,
  assets: [],
  objects: [],
  materials: [],
  selectedIds: [],
  workspaceMode: 'object',
  transformTool: 'move',
  shading: 'material',
  editSelectionMode: 'face',
  selectedEditIndices: [],
  sculptSettings: {
    brush: 'draw',
    radius: 0.45,
    strength: 0.65,
    falloff: 'smooth',
    symmetry: 'none',
    invert: false,
    smoothIntensity: 0.6,
    showMask: false,
  },
  activeClip: null,
  currentFrame: 0,
  isPlaying: false,
  historyEntries: [],
  canUndo: false,
  canRedo: false,
  aiMessages: [],
  aiMode: 'scene-builder',
  settings: defaultSettings,
  backend: 'WebGL2',
  contextLost: false,
  stats: { fps: 0, vertices: 0, triangles: 0, drawCalls: 0 },
  storageInfo: { usage: 0, quota: 0, persisted: false },
  isDirty: false,
  isSaving: false,
  lastSavedAt: null,
  toasts: [],
  engine: null,

  setRoute: (route) => set({ route }),
  setEngine: (engine) => set({ engine }),
  setPendingSceneData: (pendingSceneData) => set({ pendingSceneData }),
  setProjects: (projects) => set({ projects }),
  setActiveProject: (activeProject) => set({ activeProject }),
  setAssets: (assets) => set({ assets }),
  setObjects: (objects) => set({ objects }),
  setMaterials: (materials) => set({ materials }),
  setSelectedIds: (selectedIds) => set({ selectedIds }),
  setWorkspaceMode: (workspaceMode) => {
    const engine = get().engine;
    engine?.setWorkspaceMode(workspaceMode);
    set({ workspaceMode });
  },
  setTransformTool: (transformTool) => {
    const engine = get().engine;
    engine?.setTransformTool(transformTool);
    set({ transformTool });
  },
  setShading: (shading) => {
    const engine = get().engine;
    engine?.setViewportShading(shading);
    set({ shading });
  },
  setEditSelection: (editSelectionMode, selectedEditIndices) =>
    set({ editSelectionMode, selectedEditIndices }),
  updateSculptSettings: (partial) => {
    const next = { ...get().sculptSettings, ...partial };
    get().engine?.updateSculptSettings(next);
    set({ sculptSettings: next });
  },
  setActiveClip: (activeClip) => {
    get().engine?.animationEngine.setClip(activeClip);
    set({ activeClip });
  },
  setCurrentFrame: (currentFrame) => set({ currentFrame }),
  setIsPlaying: (isPlaying) => set({ isPlaying }),
  syncHistory: (historyEntries, canUndo, canRedo) =>
    set({ historyEntries, canUndo, canRedo }),
  setAIMessages: (aiMessages) => set({ aiMessages }),
  addAIMessage: (msg) => {
    set((s) => ({ aiMessages: [...s.aiMessages, msg] }));
    dbService.saveAIMessage(msg).catch(() => undefined);
  },
  setAIMode: (aiMode) => set({ aiMode }),
  setSettings: (settings) => {
    set({ settings });
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle('dark', settings.theme === 'dark');
      document.documentElement.classList.toggle('light', settings.theme === 'light');
    }
    dbService.saveSettings(settings).catch(() => undefined);
  },
  setBackend: (backend) => set({ backend }),
  setContextLost: (contextLost) => set({ contextLost }),
  setStats: (stats) => set({ stats }),
  setStorageInfo: (storageInfo) => set({ storageInfo }),
  markDirty: () => set({ isDirty: true }),
  setSavingState: (isSaving, savedAt) =>
    set((s) => ({
      isSaving,
      isDirty: isSaving ? s.isDirty : false,
      lastSavedAt: savedAt ?? s.lastSavedAt,
    })),
  pushToast: (message, tone = 'info') => {
    const id = `t_${Math.random().toString(36).slice(2, 8)}`;
    set((s) => ({ toasts: [...s.toasts.slice(-3), { id, message, tone }] }));
    setTimeout(() => {
      get().dismissToast(id);
    }, 3600);
  },
  dismissToast: (id) =>
    set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),

  hydrateFromIndexedDB: async () => {
    try {
      const [projects, assets, settings, aiMessages, storageInfo] = await Promise.all([
        dbService.listProjects(),
        dbService.listAssets(),
        dbService.getSettings(),
        dbService.listAIMessages(),
        dbService.getStorageInfo(),
      ]);
      if (typeof document !== 'undefined') {
        document.documentElement.classList.toggle('dark', settings.theme === 'dark');
        document.documentElement.classList.toggle('light', settings.theme === 'light');
      }
      set({ projects, assets, settings, aiMessages, storageInfo });
    } catch {
      get().pushToast('Local storage unavailable — changes will remain in memory.', 'warning');
    }
  },

  saveActiveProject: async (captureThumb = true) => {
    const { activeProject, engine } = get();
    if (!activeProject || !engine) return;
    set({ isSaving: true });
    try {
      const sceneData = engine.exportSceneData();
      await dbService.saveScene(sceneData);
      let thumbnail = activeProject.thumbnail;
      if (captureThumb) {
        const snap = await engine.getThumbnail();
        if (snap) thumbnail = snap;
      }
      const stats = get().stats;
      const updatedProject: ProjectRecord = {
        ...activeProject,
        updatedAt: Date.now(),
        thumbnail,
        stats: {
          objectCount: sceneData.objects.filter((o) => o.type !== 'light' && o.type !== 'camera').length,
          triangleCount: stats.triangles,
          materialCount: sceneData.materials.length,
        },
      };
      await dbService.saveProject(updatedProject);
      const projects = await dbService.listProjects();
      const storageInfo = await dbService.getStorageInfo();
      set({
        activeProject: updatedProject,
        projects,
        storageInfo,
        isSaving: false,
        isDirty: false,
        lastSavedAt: Date.now(),
      });
    } catch (err) {
      set({ isSaving: false });
      get().pushToast(
        err instanceof Error ? `Save failed: ${err.message}` : 'Failed saving project locally.',
        'error'
      );
    }
  },
}));
