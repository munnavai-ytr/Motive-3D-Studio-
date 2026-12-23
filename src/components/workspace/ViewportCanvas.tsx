import { useEffect, useRef } from 'react';
import { AlertTriangle } from 'lucide-react';
import { SceneEngine } from '@/src/lib/engine/sceneEngine';
import { useStudioStore } from '@/src/lib/store/useStudioStore';
import { createProjectFromTemplate } from '@/src/lib/engine/templates';
import { dbService } from '@/src/lib/storage/indexedDb';

interface ViewportCanvasProps {
  onBonesChanged?: () => void;
}

export function ViewportCanvas({ onBonesChanged }: ViewportCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<SceneEngine | null>(null);
  const bonesCallbackRef = useRef(onBonesChanged);
  bonesCallbackRef.current = onBonesChanged;

  const contextLost = useStudioStore((s) => s.contextLost);
  const stats = useStudioStore((s) => s.stats);
  const backend = useStudioStore((s) => s.backend);
  const pendingSceneData = useStudioStore((s) => s.pendingSceneData);
  const workspaceMode = useStudioStore((s) => s.workspaceMode);
  const autosaveEnabled = useStudioStore((s) => s.settings.autosaveEnabled);
  const autosaveIntervalSec = useStudioStore((s) => s.settings.autosaveIntervalSec);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || engineRef.current) return;

    const store = useStudioStore.getState();
    const engine = new SceneEngine(
      canvas,
      {
        onObjectsChanged: (objects) => useStudioStore.getState().setObjects(objects),
        onMaterialsChanged: (materials) => useStudioStore.getState().setMaterials(materials),
        onSelectionChanged: (ids) => useStudioStore.getState().setSelectedIds(ids),
        onEditSelectionChanged: (mode, indices) =>
          useStudioStore.getState().setEditSelection(mode, indices),
        onFrameChanged: (frame) => useStudioStore.getState().setCurrentFrame(frame),
        onBonesChanged: () => bonesCallbackRef.current?.(),
        onContextLost: (lost) => useStudioStore.getState().setContextLost(lost),
        onBackendDetected: (b) => useStudioStore.getState().setBackend(b),
        onStatsUpdated: (s) => useStudioStore.getState().setStats(s),
        onDirty: () => useStudioStore.getState().markDirty(),
      },
      store.settings,
    );

    const unsubscribeHistory = engine.history.subscribe(() => {
      useStudioStore
        .getState()
        .syncHistory(engine.history.getEntries(), engine.history.canUndo(), engine.history.canRedo());
    });

    engineRef.current = engine;
    store.setEngine(engine);

    const pending = useStudioStore.getState().pendingSceneData;
    if (pending) {
      engine.loadSceneData(pending);
      useStudioStore.getState().setActiveClip(engine.animationEngine.getClip());
      useStudioStore.getState().setPendingSceneData(null);
    } else {
      const starter = createProjectFromTemplate('studio-blank', 'Untitled Studio');
      engine.loadSceneData(starter.scene);
      useStudioStore.getState().setActiveProject(starter.project);
      useStudioStore.getState().setActiveClip(engine.animationEngine.getClip());
      dbService
        .saveScene(starter.scene)
        .then(() => dbService.saveProject(starter.project))
        .then(() => dbService.listProjects())
        .then((projects) => useStudioStore.getState().setProjects(projects))
        .catch(() => undefined);
    }

    const observer = new ResizeObserver(() => {
      engine.handleResize();
    });
    if (canvas.parentElement) observer.observe(canvas.parentElement);

    return () => {
      unsubscribeHistory();
      observer.disconnect();
      engine.dispose();
      engineRef.current = null;
      useStudioStore.getState().setEngine(null);
    };
  }, []);

  useEffect(() => {
    if (!pendingSceneData || !engineRef.current) return;
    engineRef.current.loadSceneData(pendingSceneData);
    useStudioStore.getState().setActiveClip(engineRef.current.animationEngine.getClip());
    useStudioStore.getState().setPendingSceneData(null);
    requestAnimationFrame(() => engineRef.current?.handleResize());
  }, [pendingSceneData]);

  useEffect(() => {
    if (!autosaveEnabled) return;
    const ms = Math.max(8, autosaveIntervalSec) * 1000;
    const timer = window.setInterval(() => {
      const st = useStudioStore.getState();
      if (st.isDirty && !st.isSaving && st.activeProject && st.engine) {
        st.saveActiveProject(false);
      }
    }, ms);
    return () => window.clearInterval(timer);
  }, [autosaveEnabled, autosaveIntervalSec]);

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#12151C]">
      <canvas
        ref={canvasRef}
        className="motive-viewport block h-full w-full outline-none"
        tabIndex={0}
        aria-label="Interactive 3D Viewport"
      />

      <div className="pointer-events-none absolute left-2.5 top-2.5 flex items-center gap-2 rounded bg-[#0F1115]/75 px-2 py-1 text-[10px] font-mono text-[#9BA3B0] tabular-nums">
        <span className="uppercase text-[#F0F2F5]">{workspaceMode}</span>
        <span>·</span>
        <span>{stats.fps} FPS</span>
        <span>·</span>
        <span>{stats.triangles.toLocaleString()} tris</span>
        <span className="hidden sm:inline">·</span>
        <span className="hidden sm:inline">{backend}</span>
      </div>

      {contextLost && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#0F1115]/90 p-6 text-center">
          <AlertTriangle className="mb-2 h-8 w-8 text-amber-400" />
          <p className="text-sm font-semibold text-[#F0F2F5]">WebGL Context Lost</p>
          <p className="mt-1 max-w-xs text-xs text-[#9BA3B0]">
            The mobile GPU reclaimed the graphics context. Waiting for automatic restoration, or reload the workspace.
          </p>
        </div>
      )}
    </div>
  );
}
