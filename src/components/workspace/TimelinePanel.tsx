import { Pause, Play, Plus, Repeat, Square, Trash2 } from 'lucide-react';
import { useStudioStore } from '@/src/lib/store/useStudioStore';
import type { AnimationClipRecord, AnimationTrackRecord } from '@/src/lib/types/studio';

export function TimelinePanel() {
  const engine = useStudioStore((s) => s.engine);
  const activeClip = useStudioStore((s) => s.activeClip);
  const setActiveClip = useStudioStore((s) => s.setActiveClip);
  const currentFrame = useStudioStore((s) => s.currentFrame);
  const setCurrentFrame = useStudioStore((s) => s.setCurrentFrame);
  const isPlaying = useStudioStore((s) => s.isPlaying);
  const setIsPlaying = useStudioStore((s) => s.setIsPlaying);
  const selectedIds = useStudioStore((s) => s.selectedIds);
  const pushToast = useStudioStore((s) => s.pushToast);

  const clip: AnimationClipRecord = activeClip ?? {
    id: 'anim_default',
    name: 'Scene Timeline',
    frameRate: 30,
    startFrame: 0,
    endFrame: 120,
    loop: true,
    tracks: [],
  };

  const importedGroups = engine?.animationEngine.listImportedAnimationGroups() ?? [];

  const handleTogglePlay = () => {
    if (!engine) return;
    if (!activeClip) setActiveClip(clip);
    if (isPlaying) {
      engine.animationEngine.pause();
      setIsPlaying(false);
    } else {
      engine.animationEngine.play();
      setIsPlaying(true);
    }
  };

  const handleStop = () => {
    if (!engine) return;
    engine.animationEngine.stop();
    setIsPlaying(false);
    setCurrentFrame(clip.startFrame);
  };

  const handleScrub = (frame: number) => {
    setCurrentFrame(frame);
    engine?.animationEngine.setFrame(frame);
  };

  const handleToggleLoop = () => {
    setActiveClip({ ...clip, loop: !clip.loop });
  };

  const handleRecordKeyframe = (property: 'position' | 'rotation' | 'scaling') => {
    if (!engine) return;
    const id = selectedIds[0];
    if (!id) {
      pushToast('Select an object before recording a keyframe.', 'warning');
      return;
    }
    const obj = engine.getObject(id);
    if (!obj) return;

    const frame = Math.round(currentFrame);
    const value =
      property === 'position'
        ? { ...obj.transform.position }
        : property === 'rotation'
          ? { ...obj.transform.rotation }
          : { ...obj.transform.scaling };

    const tracks = [...clip.tracks];
    let track = tracks.find((t) => t.targetId === id && t.property === property);
    if (!track) {
      track = {
        id: `trk_${Math.random().toString(36).slice(2, 8)}`,
        targetId: id,
        targetName: obj.name,
        property,
        keyframes: [],
      };
      tracks.push(track);
    } else {
      track = { ...track, keyframes: track.keyframes.filter((k) => k.frame !== frame) };
      const idx = tracks.findIndex((t) => t.id === track!.id);
      tracks[idx] = track;
    }

    track.keyframes.push({
      id: `kf_${Math.random().toString(36).slice(2, 8)}`,
      frame,
      value,
      interpolation: 'linear',
    });

    setActiveClip({ ...clip, tracks });
    useStudioStore.getState().markDirty();
    pushToast(`Recorded ${property} keyframe on ${obj.name} at frame ${frame}.`, 'success');
  };

  const handleDeleteTrack = (trackId: string) => {
    setActiveClip({ ...clip, tracks: clip.tracks.filter((t) => t.id !== trackId) });
    useStudioStore.getState().markDirty();
  };

  const totalFrames = Math.max(1, clip.endFrame - clip.startFrame);

  return (
    <div className="flex flex-col border-t border-[#2A2F3A] bg-[#161920] text-[#F0F2F5]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2A2F3A] px-3 py-1.5">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleTogglePlay}
            className="flex h-8 w-8 items-center justify-center rounded bg-[#3B82F6] text-white hover:bg-[#2563EB]"
            aria-label={isPlaying ? 'Pause' : 'Play'}
          >
            {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            onClick={handleStop}
            className="flex h-8 w-8 items-center justify-center rounded border border-[#2A2F3A] bg-[#1E222B] text-[#F0F2F5] hover:bg-[#252A36]"
            aria-label="Stop"
          >
            <Square className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={handleToggleLoop}
            className={`flex h-8 w-8 items-center justify-center rounded border ${
              clip.loop
                ? 'border-[#3B82F6] bg-[#3B82F6]/20 text-[#3B82F6]'
                : 'border-[#2A2F3A] bg-[#1E222B] text-[#9BA3B0]'
            }`}
            aria-label="Toggle Loop"
            title="Toggle Loop"
          >
            <Repeat className="h-3.5 w-3.5" />
          </button>
          <span className="ml-2 font-mono text-xs text-[#F0F2F5] tabular-nums">
            F {Math.round(currentFrame)} / {clip.endFrame}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(['position', 'rotation', 'scaling'] as const).map((prop) => (
            <button
              key={prop}
              type="button"
              onClick={() => handleRecordKeyframe(prop)}
              className="inline-flex h-7 items-center gap-1 rounded border border-[#2A2F3A] bg-[#1E222B] px-2 text-[11px] capitalize text-[#F0F2F5] hover:border-[#3B82F6]"
            >
              <Plus className="h-3 w-3 text-[#3B82F6]" />
              <span>{prop === 'scaling' ? 'Scale' : prop === 'position' ? 'Pos' : 'Rot'}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="px-3 py-2">
        <input
          type="range"
          min={clip.startFrame}
          max={clip.endFrame}
          step={1}
          value={currentFrame}
          onChange={(e) => handleScrub(Number(e.target.value))}
          className="studio-slider"
          aria-label="Animation timeline scrubber"
        />

        {clip.tracks.length > 0 && (
          <div className="mt-2 max-h-24 space-y-1 overflow-y-auto">
            {clip.tracks.map((track: AnimationTrackRecord) => (
              <div
                key={track.id}
                className="flex items-center gap-2 rounded bg-[#0F1115] px-2 py-1 text-[11px]"
              >
                <span className="w-32 shrink-0 truncate font-medium text-[#F0F2F5]">
                  {track.targetName}
                </span>
                <span className="w-16 shrink-0 text-[10px] text-[#9BA3B0]">{track.property}</span>
                <div className="relative h-3 flex-1 rounded bg-[#1E222B]">
                  {track.keyframes.map((kf) => {
                    const pct = ((kf.frame - clip.startFrame) / totalFrames) * 100;
                    return (
                      <button
                        key={kf.id}
                        type="button"
                        onClick={() => handleScrub(kf.frame)}
                        title={`Frame ${kf.frame}`}
                        className="absolute top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rotate-45 bg-[#3B82F6] hover:bg-amber-400"
                        style={{ left: `${Math.max(0, Math.min(100, pct))}%` }}
                      />
                    );
                  })}
                </div>
                <button
                  type="button"
                  onClick={() => handleDeleteTrack(track.id)}
                  className="text-[#9BA3B0] hover:text-red-400"
                  aria-label="Delete track"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>
        )}

        {importedGroups.length > 0 && (
          <div className="mt-1.5 text-[10px] text-[#9BA3B0]">
            Imported GLB clips: {importedGroups.join(', ')}
          </div>
        )}
      </div>
    </div>
  );
}
