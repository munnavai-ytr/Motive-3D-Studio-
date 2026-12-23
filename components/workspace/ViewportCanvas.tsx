'use client';

import { useEffect, useRef } from 'react';
import { SceneEngine } from '@/lib/engine/sceneEngine';
import { useStudioStore } from '@/lib/store/useStudioStore';
import { createProjectFromTemplate } from '@/lib/engine/templates';
import { dbService } from '@/lib/storage/indexedDb';

export function ViewportCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<SceneEngine | null>(null);

  const pendingSceneData = useStudioStore((s) => s.pendingSceneData);
  const activeProject = useStudioStore((s) => s.activeProject);
  const contextLost = useStudioStore((s) => s.contextLost);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || engineRef.current) return;

    const store = useStudioStore.getState();
    const eng = new SceneEngine(
      canvas,
      {
        onObjectsChanged: (objects) => useStudioStore.getState().setObjects(objects),
        onMaterialsChanged: (materials) => useStudioStore.getState().setMaterials(materials),
        onSelectionChanged: (ids) => useStudioStore.getState().setSelectedIds(ids),
        onEditSelectionChanged: (mode, indices) =>
          useStudioStore.getState().setEditSelection(mode, indices),
        onFrameChanged: (frame) => useStudioStore.getState().setCurrentFrame(frame),
        onBonesChanged: () => {
          // Force light UI refresh for bone list updates
          useStudioStore.setState((s) => ({ isDirty: s.isDirty }));
        },
        onContextLost: (lost) => useStudioStore.getState().setContextLost(lost),
        onBackendDetected: (b) => useStudioStore.getState().setBackend(b),
        onStatsUpdated: (stats) => useStudioStore.getState().setStats(stats),
        onDirty: () => useStudioStore.getState().markDirty(),
      },
      store.settings
    );

    const unsubHistory = eng.history.subscribe(() => {
      useStudioStore
        .getState()
        .syncHistory(eng.history.getEntries(), eng.history.canUndo(), eng.history.canRedo());
    });

    engineRef.current = eng;
    store.setEngine(eng);

    // Load pending scene or auto-initialize starter Default Studio scene
    if (store.pendingSceneData) {
      eng.loadSceneData(store.pendingSceneData);
      useStudioStore.getState().setActiveClip(eng.animationEngine.getClip());
      store.setPendingSceneData(null);
    } else if (!store.activeProject) {
      const { project, scene } = createProjectFromTemplate('studio-blank', 'Default Studio');
      dbService.saveProject(project).catch(() => undefined);
      dbService.saveScene(scene).catch(() => undefined);
      store.setActiveProject(project);
      eng.loadSceneData(scene);
      useStudioStore.getState().setActiveClip(eng.animationEngine.getClip());
      dbService.listProjects().then((list) => useStudioStore.getState().setProjects(list)).catch(() => undefined);
    }

    // Autosave interval
    const autosaveTimer = setInterval(() => {
      const s = useStudioStore.getState();
      if (s.settings.autosaveEnabled && s.isDirty && !s.isSaving && s.activeProject) {
        s.saveActiveProject(false);
      }
    }, Math.max(5, store.settings.autosaveIntervalSec) * 1000);

    return () => {
      clearInterval(autosaveTimer);
      unsubHistory();
      eng.dispose();
      engineRef.current = null;
      useStudioStore.getState().setEngine(null);
    };
  }, []);

  // Load new scene data whenever user opens/creates another project
  useEffect(() => {
    if (pendingSceneData && engineRef.current) {
      engineRef.current.loadSceneData(pendingSceneData);
      useStudioStore.getState().setActiveClip(engineRef.current.animationEngine.getClip());
      useStudioStore.getState().setPendingSceneData(null);
      useStudioStore.getState().setWorkspaceMode('object');
      useStudioStore.getState().setTransformTool('move');
    }
  }, [pendingSceneData, activeProject?.id]);

  return (
    <div className="relative w-full h-full bg-[#12151C] overflow-hidden">
      <canvas
        ref={canvasRef}
        className="motive-viewport w-full h-full block"
      />
      {contextLost && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#0F1115]/90 p-6 text-center">
          <div className="max-w-sm rounded-lg border border-[#2A2F3A] bg-[#161920] p-5">
            <h3 className="text-base font-semibold text-[#F0F2F5]">WebGL Context Paused</h3>
            <p className="mt-1.5 text-xs text-[#9BA3B0]">
              The device GPU reclaimed the rendering context. Waiting for automatic restoration…
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
