import { Animation, AnimationGroup, Color3, type Mesh, type Scene, Vector3 } from '@babylonjs/core';
import type { AnimationClipRecord, AnimationTrackRecord, Vec3 } from '@/src/lib/types/studio';

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const easeSmooth = (t: number) => t * t * (3 - 2 * t);

export class AnimationEngine {
  private scene: Scene;
  private isPlaying = false;
  private playbackSpeed = 1.0;
  private currentFrame = 0;
  private lastTimeMs = 0;
  private activeClip: AnimationClipRecord | null = null;
  private frameListener: ((frame: number) => void) | null = null;

  constructor(scene: Scene) { this.scene = scene; }
  setFrameListener(cb: (f: number) => void) { this.frameListener = cb; }
  setClip(clip: AnimationClipRecord | null) { this.activeClip = clip; this.applyFrame(this.currentFrame); }
  getClip() { return this.activeClip; }
  getCurrentFrame() { return this.currentFrame; }

  play() {
    if (this.isPlaying) return;
    this.isPlaying = true; this.lastTimeMs = performance.now();
    for (const ag of this.scene.animationGroups) if (!ag.name.startsWith('__motive_')) { ag.speedRatio = this.playbackSpeed; ag.start(this.activeClip?.loop ?? true); }
  }
  pause() { this.isPlaying = false; for (const ag of this.scene.animationGroups) if (!ag.name.startsWith('__motive_')) ag.pause(); }
  stop() {
    this.isPlaying = false; this.currentFrame = this.activeClip?.startFrame ?? 0;
    this.applyFrame(this.currentFrame);
    for (const ag of this.scene.animationGroups) if (!ag.name.startsWith('__motive_')) ag.stop();
    this.frameListener?.(this.currentFrame);
  }
  setFrame(f: number) {
    this.currentFrame = Math.max(this.activeClip?.startFrame ?? 0, Math.min(this.activeClip?.endFrame ?? 120, f));
    this.applyFrame(this.currentFrame); this.frameListener?.(this.currentFrame);
  }
  tick(nowMs: number) {
    if (!this.isPlaying || !this.activeClip) return;
    const dt = Math.min(0.1, Math.max(0, (nowMs - this.lastTimeMs) / 1000)); this.lastTimeMs = nowMs;
    const next = this.currentFrame + dt * this.activeClip.frameRate * this.playbackSpeed;
    if (next > this.activeClip.endFrame) { if (this.activeClip.loop) this.currentFrame = this.activeClip.startFrame; else { this.currentFrame = this.activeClip.endFrame; this.isPlaying = false; } }
    else this.currentFrame = next;
    this.applyFrame(this.currentFrame); this.frameListener?.(this.currentFrame);
  }

  applyFrame(frame: number) {
    if (!this.activeClip) return;
    for (const track of this.activeClip.tracks) {
      if (track.keyframes.length === 0) continue;
      const val = this.evalTrack(track, frame); if (val === null) continue;
      if (track.property === 'bone.rotation' && typeof val === 'object') {
        for (const skel of this.scene.skeletons) { const b = skel.bones.find((x) => x.name === track.targetName); if (b) b.setRotation(new Vector3(val.x, val.y, val.z)); }
        continue;
      }
      const node = this.scene.getNodeById(track.targetId) ?? this.scene.getMeshByName(track.targetName);
      if (!node) continue;
      if (track.property === 'position' && typeof val === 'object' && 'position' in node) (node as Mesh).position.set(val.x, val.y, val.z);
      else if (track.property === 'rotation' && typeof val === 'object' && 'rotation' in node) { (node as Mesh).rotationQuaternion = null; (node as Mesh).rotation.set(val.x, val.y, val.z); }
      else if (track.property === 'scaling' && typeof val === 'object' && 'scaling' in node) (node as Mesh).scaling.set(val.x, val.y, val.z);
      else if (track.property === 'material.baseColor' && typeof val === 'string') {
        const mat = (node as Mesh).material as { albedoColor?: Color3 } | null;
        if (mat?.albedoColor && /^#[0-9a-fA-F]{6}$/.test(val)) mat.albedoColor = Color3.FromHexString(val);
      }
    }
  }

  private evalTrack(track: AnimationTrackRecord, frame: number): Vec3 | number | string | null {
    const kfs = [...track.keyframes].sort((a, b) => a.frame - b.frame);
    if (kfs.length === 0) return null;
    if (frame <= kfs[0].frame) return kfs[0].value;
    if (frame >= kfs[kfs.length - 1].frame) return kfs[kfs.length - 1].value;
    let k0 = kfs[0], k1 = kfs[kfs.length - 1];
    for (let i = 0; i < kfs.length - 1; i++) if (frame >= kfs[i].frame && frame <= kfs[i + 1].frame) { k0 = kfs[i]; k1 = kfs[i + 1]; break; }
    let t = (frame - k0.frame) / Math.max(0.0001, k1.frame - k0.frame);
    if (k0.interpolation === 'step') return k0.value;
    if (k0.interpolation === 'bezier') t = easeSmooth(t);
    if (typeof k0.value === 'number' && typeof k1.value === 'number') return lerp(k0.value, k1.value, t);
    if (typeof k0.value === 'object' && typeof k1.value === 'object') return { x: lerp(k0.value.x, k1.value.x, t), y: lerp(k0.value.y, k1.value.y, t), z: lerp(k0.value.z, k1.value.z, t) };
    return k0.value;
  }

  bakeClipToBabylonGroup(clip: AnimationClipRecord): AnimationGroup | null {
    const ex = this.scene.animationGroups.find((ag) => ag.name === `__motive_${clip.name}`);
    if (ex) ex.dispose();
    const group = new AnimationGroup(`__motive_${clip.name}`, this.scene);
    let count = 0;
    for (const track of clip.tracks) {
      if (track.property !== 'position' && track.property !== 'rotation' && track.property !== 'scaling') continue;
      const node = this.scene.getNodeById(track.targetId) ?? this.scene.getMeshByName(track.targetName);
      if (!node) continue;
      const anim = new Animation(`${track.targetName}_${track.property}`, track.property, clip.frameRate, Animation.ANIMATIONTYPE_VECTOR3, clip.loop ? Animation.ANIMATIONLOOPMODE_CYCLE : Animation.ANIMATIONLOOPMODE_CONSTANT);
      const keys = [...track.keyframes].sort((a, b) => a.frame - b.frame).filter((k) => typeof k.value === 'object').map((k) => { const v = k.value as Vec3; return { frame: k.frame, value: new Vector3(v.x, v.y, v.z) }; });
      if (keys.length > 0) { anim.setKeys(keys); group.addTargetedAnimation(anim, node); count++; }
    }
    if (count === 0) { group.dispose(); return null; }
    return group;
  }

  listImportedAnimationGroups(): string[] { return this.scene.animationGroups.filter((ag) => !ag.name.startsWith('__motive_')).map((ag) => ag.name); }
}
