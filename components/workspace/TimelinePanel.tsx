'use client';

import { Diamond, Pause, Play, Repeat, Square, Trash2 } from 'lucide-react';
import { useStudioStore } from '@/lib/store/useStudioStore';
import type { AnimationClipRecord } from '@/lib/types/studio';

export function TimelinePanel() {
  const engine = useStudioStore((s) => s.engine);
  const activeClip = useStudioStore((s) => s.activeClip);
  const currentFrame = useStudioStore((s) => s.currentFrame);
  const isPlaying = useStudioStore((s) => s.isPlaying);
  const selectedIds = useStudioStore((s) => s.selectedIds);
  const setActiveClip = useStudioStore((s) => s.setActiveClip);
  const setIsPlaying = useStudioStore((s) => s.setIsPlaying);
  const setCurrentFrame = useStudioStore((s) => s.setCurrentFrame);
  const pushToast = useStudioStore((s) => s.pushToast);

  const ensureClip = (): AnimationClipRecord => {
    if (activeClip) return activeClip;
    return {
      id: 'anim_default',
      name: 'Scene Timeline',
      frameRate: 30,
      startFrame: 0,
      endFrame: 120,
      loop: true,
      tracks: [],
    };
  };

  const handleTogglePlay = () => {
    if (!engine) return;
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
    setCurrentFrame(activeClip?.startFrame ?? 0);
  };

  const handleAddKeyframe = (property: 'position' | 'rotation' | 'scaling') => {
    if (!engine) return;
    const selId = selectedIds[0];
    const obj = selId ? engine.getObject(selId) : undefined;
    if (!obj) {
      pushToast('Select an object before adding a keyframe.', 'warning');
      return;
    }

    const clip = structuredClone(ensureClip());
    const frame = Math.round(currentFrame);
    let track = clip.tracks.find((t) => t.targetId === obj.id && t.property === property);
    if (!track) {
      track = {
        id: `trk_${Math.random().toString(36).slice(2, 8)}`,
        targetId: obj.id,
        targetName: obj.name,
        property,
        keyframes: [],
      };
      clip.tracks.push(track);
    }
    track.keyframes = track.keyframes.filter((k) => k.frame !== frame);
    track.keyframes.push({
      id: `kf_${Math.random().toString(36).slice(2, 8)}`,
      frame,
      value: { ...obj.transform[property] },
      interpolation: 'linear',
    });
    setActiveClip(clip);
    pushToast(`Added ${property} keyframe at frame ${frame}`, 'success');
  };

  const handleDeleteTrack = (trackId: string) => {
    if (!activeClip) return;
    const next = { ...activeClip, tracks: activeClip.tracks.filter((t) => t.id !== trackId) };
    setActiveClip(next);
  };

  const handleToggleLoop = () => {
    const clip = { ...ensureClip(), loop: !ensureClip().loop };
    setActiveClip(clip);
  };

  const start = activeClip?.startFrame ?? 0;
  const end = activeClip?.endFrame ?? 120;
  const importedGroups = engine?.animationEngine.listImportedAnimationGroups() ?? [];

  return (
    <div className="bg-[#161920] border-t border-[#2A2F3A] px-3 py-2 flex flex-col gap-2 max-h-48 overflow-hidden">
      {/* Transport Row */}
      <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleTogglePlay}
            aria-label={isPlaying ? 'Pause' : 'Play'}
            className="w-8 h-8 rounded bg-[#3B82F6] text-white flex items-center justify-center hover:bg-[#2563EB] cursor-pointer"
          >
            {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={handleStop}
            aria-label="Stop"
            className="w-8 h-8 rounded border border-[#2A2F3A] bg-[#0F1115] text-[#CBD5E1] flex items-center justify-center cursor-pointer"
          >
            <Square className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleToggleLoop}
            aria-label="Toggle loop"
            className={`w-8 h-8 rounded border flex items-center justify-center cursor-pointer ${
              activeClip?.loop !== false
                ? 'border-[#3B82F6] text-[#60A5FA] bg-[#3B82F6]/15'
                : 'border-[#2A2F3A] text-[#6B7280] bg-[#0F1115]'
            }`}
          >
            <Repeat className="w-3.5 h-3.5" />
          </button>
          <span className="ml-2 text-xs font-mono tabular-nums text-[#E5E7EB]">
            {Math.round(currentFrame)} / {end}f
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {(['position', 'rotation', 'scaling'] as const).map((prop) => (
            <button
              key={prop}
              type="button"
              onClick={() => handleAddKeyframe(prop)}
              className="inline-flex items-center gap-1 rounded border border-[#2A2F3A] bg-[#1E222B] px-2.5 py-1.5 text-[11px] text-[#E5E7EB] hover:border-[#3B82F6] cursor-pointer whitespace-nowrap"
            >
              <Diamond className="w-3 h-3 text-[#60A5FA]" />
              {prop === 'position' ? 'Pos' : prop === 'rotation' ? 'Rot' : 'Scale'}
            </button>
          ))}
        </div>
      </div>

      {/* Scrubber */}
      <div className="flex items-center gap-2 shrink-0">
        <span className="text-[10px] font-mono text-[#6B7280] w-6">{start}</span>
        <input
          type="range"
          className="studio-slider flex-1"
          min={start}
          max={end}
          step={1}
          value={Math.round(currentFrame)}
          onChange={(e) => {
            const f = parseFloat(e.target.value);
            engine?.animationEngine.setFrame(f);
            setCurrentFrame(f);
          }}
        />
        <span className="text-[10px] font-mono text-[#6B7280] w-8 text-right">{end}</span>
      </div>

      {/* Keyframe tracks */}
      <div className="overflow-y-auto space-y-1 flex-1 min-h-0">
        {importedGroups.length > 0 && (
          <div className="text-[11px] text-[#93C5FD] px-1">
            Imported GLB animations: {importedGroups.join(', ')}
          </div>
        )}
        {!activeClip || activeClip.tracks.length === 0 ? (
          <div className="text-[11px] text-[#6B7280] px-1">
            Select an object and tap Pos / Rot / Scale to record keyframes at the playhead.
          </div>
        ) : (
          activeClip.tracks.map((track) => (
            <div
              key={track.id}
              className="flex items-center gap-2 rounded bg-[#0F1115] border border-[#2A2F3A]/60 px-2 py-1"
            >
              <span className="text-[11px] text-[#CBD5E1] w-32 truncate shrink-0">
                {track.targetName} · {track.property}
              </span>
              <div className="relative flex-1 h-4 bg-[#161920] rounded overflow-hidden">
                {track.keyframes.map((kf) => (
                  <button
                    key={kf.id}
                    type="button"
                    title={`Frame ${kf.frame}`}
                    onClick={() => {
                      engine?.animationEngine.setFrame(kf.frame);
                      setCurrentFrame(kf.frame);
                    }}
                    className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2.5 h-2.5 rotate-45 bg-[#3B82F6] hover:bg-white cursor-pointer"
                    style={{ left: `${((kf.frame - start) / Math.max(1, end - start)) * 100}%` }}
                  />
                ))}
              </div>
              <button
                type="button"
                onClick={() => handleDeleteTrack(track.id)}
                aria-label="Delete track"
                className="text-[#6B7280] hover:text-red-400 cursor-pointer shrink-0"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
