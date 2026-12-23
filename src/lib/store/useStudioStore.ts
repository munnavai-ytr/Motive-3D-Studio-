import { create } from 'zustand';
import type {
  AIMessage, AIMode, AnimationClipRecord, AppRoute, EditSelectionMode, GraphicsSettings, HistoryEntry,
  MaterialRecord, ProjectRecord, SceneData, SceneObjectRecord, SculptSettings, StoredAssetRecord,
  TransformTool, ViewportShading, WorkspaceMode,
} from '@/src/lib/types/studio';
import { dbService, defaultSettings } from '@/src/lib/storage/indexedDb';
import type { SceneEngine } from '@/src/lib/engine/sceneEngine';

export interface StudioToast { id: string; message: string; tone: 'info' | 'success' | 'error' | 'warning'; }

interface StudioState {
  route: AppRoute; projects: ProjectRecord[]; activeProject: ProjectRecord | null; pendingSceneData: SceneData | null;
  assets: StoredAssetRecord[]; objects: SceneObjectRecord[]; materials: MaterialRecord[]; selectedIds: string[];
  workspaceMode: WorkspaceMode; transformTool: TransformTool; shading: ViewportShading;
  editSelectionMode: EditSelectionMode; selectedEditIndices: number[]; sculptSettings: SculptSettings;
  activeClip: AnimationClipRecord | null; currentFrame: number; isPlaying: boolean;
  historyEntries: HistoryEntry[]; canUndo: boolean; canRedo: boolean;
  aiMessages: AIMessage[]; aiMode: AIMode; settings: GraphicsSettings;
  backend: 'WebGL2' | 'WebGPU' | 'WebGL'; contextLost: boolean;
  stats: { fps: number; vertices: number; triangles: number; drawCalls: number };
  storageInfo: { usage: number; quota: number; persisted: boolean };
  isDirty: boolean; isSaving: boolean; lastSavedAt: number | null; toasts: StudioToast[]; engine: SceneEngine | null;

  setRoute: (r: AppRoute) => void; setEngine: (e: SceneEngine | null) => void; setPendingSceneData: (d: SceneData | null) => void;
  setProjects: (p: ProjectRecord[]) => void; setActiveProject: (p: ProjectRecord | null) => void; setAssets: (a: StoredAssetRecord[]) => void;
  setObjects: (o: SceneObjectRecord[]) => void; setMaterials: (m: MaterialRecord[]) => void; setSelectedIds: (ids: string[]) => void;
  setWorkspaceMode: (m: WorkspaceMode) => void; setTransformTool: (t: TransformTool) => void; setShading: (s: ViewportShading) => void;
  setEditSelection: (m: EditSelectionMode, i: number[]) => void; updateSculptSettings: (p: Partial<SculptSettings>) => void;
  setActiveClip: (c: AnimationClipRecord | null) => void; setCurrentFrame: (f: number) => void; setIsPlaying: (p: boolean) => void;
  syncHistory: (entries: HistoryEntry[], canUndo: boolean, canRedo: boolean) => void;
  setAIMessages: (m: AIMessage[]) => void; addAIMessage: (m: AIMessage) => void; setAIMode: (m: AIMode) => void;
  setSettings: (s: GraphicsSettings) => void; setBackend: (b: 'WebGL2' | 'WebGPU' | 'WebGL') => void;
  setContextLost: (l: boolean) => void; setStats: (s: { fps: number; vertices: number; triangles: number; drawCalls: number }) => void;
  setStorageInfo: (i: { usage: number; quota: number; persisted: boolean }) => void; markDirty: () => void;
  pushToast: (msg: string, tone?: StudioToast['tone']) => void; dismissToast: (id: string) => void;
  hydrateFromIndexedDB: () => Promise<void>; saveActiveProject: (thumb?: boolean) => Promise<void>;
}

export const useStudioStore = create<StudioState>((set, get) => ({
  route: 'home', projects: [], activeProject: null, pendingSceneData: null, assets: [], objects: [], materials: [], selectedIds: [],
  workspaceMode: 'object', transformTool: 'move', shading: 'material', editSelectionMode: 'face', selectedEditIndices: [],
  sculptSettings: { brush: 'draw', radius: 0.45, strength: 0.65, falloff: 'smooth', symmetry: 'none', invert: false, smoothIntensity: 0.6, showMask: false },
  activeClip: null, currentFrame: 0, isPlaying: false, historyEntries: [], canUndo: false, canRedo: false,
  aiMessages: [], aiMode: 'scene-builder', settings: defaultSettings, backend: 'WebGL2', contextLost: false,
  stats: { fps: 0, vertices: 0, triangles: 0, drawCalls: 0 }, storageInfo: { usage: 0, quota: 0, persisted: false },
  isDirty: false, isSaving: false, lastSavedAt: null, toasts: [], engine: null,

  setRoute: (route) => set({ route }), setEngine: (engine) => set({ engine }), setPendingSceneData: (pendingSceneData) => set({ pendingSceneData }),
  setProjects: (projects) => set({ projects }), setActiveProject: (activeProject) => set({ activeProject }), setAssets: (assets) => set({ assets }),
  setObjects: (objects) => set({ objects }), setMaterials: (materials) => set({ materials }), setSelectedIds: (selectedIds) => set({ selectedIds }),
  setWorkspaceMode: (workspaceMode) => { get().engine?.setWorkspaceMode(workspaceMode); set({ workspaceMode }); },
  setTransformTool: (transformTool) => { get().engine?.setTransformTool(transformTool); set({ transformTool }); },
  setShading: (shading) => { get().engine?.setViewportShading(shading); set({ shading }); },
  setEditSelection: (editSelectionMode, selectedEditIndices) => set({ editSelectionMode, selectedEditIndices }),
  updateSculptSettings: (p) => { const next = { ...get().sculptSettings, ...p }; get().engine?.updateSculptSettings(next); set({ sculptSettings: next }); },
  setActiveClip: (activeClip) => { get().engine?.animationEngine.setClip(activeClip); set({ activeClip }); },
  setCurrentFrame: (currentFrame) => set({ currentFrame }), setIsPlaying: (isPlaying) => set({ isPlaying }),
  syncHistory: (historyEntries, canUndo, canRedo) => set({ historyEntries, canUndo, canRedo }),
  setAIMessages: (aiMessages) => set({ aiMessages }),
  addAIMessage: (msg) => { set((s) => ({ aiMessages: [...s.aiMessages, msg] })); dbService.saveAIMessage(msg).catch(() => undefined); },
  setAIMode: (aiMode) => set({ aiMode }),
  setSettings: (settings) => {
    set({ settings });
    if (typeof document !== 'undefined') { document.documentElement.classList.toggle('dark', settings.theme === 'dark'); document.documentElement.classList.toggle('light', settings.theme === 'light'); }
    dbService.saveSettings(settings).catch(() => undefined);
  },
  setBackend: (backend) => set({ backend }), setContextLost: (contextLost) => set({ contextLost }),
  setStats: (stats) => set({ stats }), setStorageInfo: (storageInfo) => set({ storageInfo }), markDirty: () => set({ isDirty: true }),
  pushToast: (message, tone = 'info') => {
    const id = `t_${Math.random().toString(36).slice(2, 8)}`;
    set((s) => ({ toasts: [...s.toasts.slice(-3), { id, message, tone }] }));
    setTimeout(() => get().dismissToast(id), 3600);
  },
  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
  hydrateFromIndexedDB: async () => {
    try {
      const [projects, assets, settings, aiMessages, storageInfo] = await Promise.all([dbService.listProjects(), dbService.listAssets(), dbService.getSettings(), dbService.listAIMessages(), dbService.getStorageInfo()]);
      if (typeof document !== 'undefined') { document.documentElement.classList.toggle('dark', settings.theme === 'dark'); document.documentElement.classList.toggle('light', settings.theme === 'light'); }
      set({ projects, assets, settings, aiMessages, storageInfo });
    } catch { get().pushToast('Local storage unavailable.', 'warning'); }
  },
  saveActiveProject: async (captureThumb = true) => {
    const { activeProject, engine, stats } = get(); if (!activeProject || !engine) return;
    set({ isSaving: true });
    try {
      const sceneData = engine.exportSceneData(); await dbService.saveScene(sceneData);
      let thumbnail = activeProject.thumbnail;
      if (captureThumb) { const snap = await engine.getThumbnail(); if (snap) thumbnail = snap; }
      const updatedProject: ProjectRecord = { ...activeProject, updatedAt: Date.now(), thumbnail, stats: { objectCount: sceneData.objects.filter((o) => o.type !== 'light' && o.type !== 'camera').length, triangleCount: stats.triangles, materialCount: sceneData.materials.length } };
      await dbService.saveProject(updatedProject);
      const [projects, storageInfo] = await Promise.all([dbService.listProjects(), dbService.getStorageInfo()]);
      set({ activeProject: updatedProject, projects, storageInfo, isSaving: false, isDirty: false, lastSavedAt: Date.now() });
    } catch (err) { set({ isSaving: false }); get().pushToast(err instanceof Error ? `Save failed: ${err.message}` : 'Save failed.', 'error'); }
  },
}));
