import {
  Animation,
  AnimationGroup,
  Color3,
  type Mesh,
  type Scene,
  Vector3,
} from '@babylonjs/core';
import type {
  AnimationClipRecord,
  AnimationTrackRecord,
  KeyframeRecord,
  Vec3,
} from '@/lib/types/studio';

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function easeSmooth(t: number): number {
  return t * t * (3 - 2 * t);
}

export class AnimationEngine {
  private scene: Scene;
  private isPlaying = false;
  private playbackSpeed = 1.0;
  private currentFrame = 0;
  private lastTimeMs = 0;
  private activeClip: AnimationClipRecord | null = null;
  private frameListener: ((frame: number) => void) | null = null;

  constructor(scene: Scene) {
    this.scene = scene;
  }

  setFrameListener(cb: (frame: number) => void) {
    this.frameListener = cb;
  }

  setClip(clip: AnimationClipRecord | null) {
    this.activeClip = clip;
    this.applyFrame(this.currentFrame);
  }

  getClip(): AnimationClipRecord | null {
    return this.activeClip;
  }

  getCurrentFrame(): number {
    return this.currentFrame;
  }

  setPlaybackSpeed(speed: number) {
    this.playbackSpeed = Math.max(0.1, Math.min(4, speed));
  }

  play() {
    if (this.isPlaying) return;
    this.isPlaying = true;
    this.lastTimeMs = performance.now();
    // Also play any imported GLB AnimationGroups in sync
    for (const ag of this.scene.animationGroups) {
      if (!ag.name.startsWith('__motive_')) {
        ag.speedRatio = this.playbackSpeed;
        ag.start(this.activeClip?.loop ?? true);
      }
    }
  }

  pause() {
    this.isPlaying = false;
    for (const ag of this.scene.animationGroups) {
      if (!ag.name.startsWith('__motive_')) ag.pause();
    }
  }

  stop() {
    this.isPlaying = false;
    this.currentFrame = this.activeClip?.startFrame ?? 0;
    this.applyFrame(this.currentFrame);
    for (const ag of this.scene.animationGroups) {
      if (!ag.name.startsWith('__motive_')) ag.stop();
    }
    this.frameListener?.(this.currentFrame);
  }

  setFrame(frame: number) {
    const start = this.activeClip?.startFrame ?? 0;
    const end = this.activeClip?.endFrame ?? 120;
    this.currentFrame = Math.max(start, Math.min(end, frame));
    this.applyFrame(this.currentFrame);
    this.frameListener?.(this.currentFrame);
  }

  tick(nowMs: number) {
    if (!this.isPlaying || !this.activeClip) return;
    const dt = Math.min(0.1, Math.max(0, (nowMs - this.lastTimeMs) / 1000));
    this.lastTimeMs = nowMs;
    const next = this.currentFrame + dt * this.activeClip.frameRate * this.playbackSpeed;
    if (next > this.activeClip.endFrame) {
      if (this.activeClip.loop) {
        this.currentFrame = this.activeClip.startFrame;
      } else {
        this.currentFrame = this.activeClip.endFrame;
        this.isPlaying = false;
      }
    } else {
      this.currentFrame = next;
    }
    this.applyFrame(this.currentFrame);
    this.frameListener?.(this.currentFrame);
  }

  applyFrame(frame: number) {
    if (!this.activeClip) return;
    for (const track of this.activeClip.tracks) {
      if (track.keyframes.length === 0) continue;
      const val = this.evaluateTrack(track, frame);
      if (val === null) continue;

      if (track.property === 'bone.rotation') {
        for (const skel of this.scene.skeletons) {
          const bone = skel.bones.find((b) => b.name === track.targetId || b.name === track.targetName);
          if (bone && typeof val === 'object') {
            bone.setRotation(new Vector3(val.x, val.y, val.z));
          }
        }
        continue;
      }

      const node = this.scene.getNodeById(track.targetId) ?? this.scene.getMeshByName(track.targetName);
      if (!node) continue;

      if (track.property === 'position' && typeof val === 'object' && 'position' in node) {
        (node as Mesh).position.set(val.x, val.y, val.z);
      } else if (track.property === 'rotation' && typeof val === 'object' && 'rotation' in node) {
        (node as Mesh).rotationQuaternion = null;
        (node as Mesh).rotation.set(val.x, val.y, val.z);
      } else if (track.property === 'scaling' && typeof val === 'object' && 'scaling' in node) {
        (node as Mesh).scaling.set(val.x, val.y, val.z);
      } else if (track.property === 'material.baseColor' && typeof val === 'string') {
        const mesh = node as Mesh;
        const mat = mesh.material as { albedoColor?: Color3 } | null;
        if (mat?.albedoColor && /^#[0-9a-fA-F]{6}$/.test(val)) {
          mat.albedoColor = Color3.FromHexString(val);
        }
      } else if (track.property === 'material.metallic' && typeof val === 'number') {
        const mesh = node as Mesh;
        const mat = mesh.material as { metallic?: number } | null;
        if (mat && 'metallic' in mat) mat.metallic = val;
      }
    }
  }

  private evaluateTrack(track: AnimationTrackRecord, frame: number): Vec3 | number | string | null {
    const kfs = [...track.keyframes].sort((a, b) => a.frame - b.frame);
    if (kfs.length === 0) return null;
    if (frame <= kfs[0].frame) return kfs[0].value;
    if (frame >= kfs[kfs.length - 1].frame) return kfs[kfs.length - 1].value;

    let k0: KeyframeRecord = kfs[0];
    let k1: KeyframeRecord = kfs[kfs.length - 1];
    for (let i = 0; i < kfs.length - 1; i++) {
      if (frame >= kfs[i].frame && frame <= kfs[i + 1].frame) {
        k0 = kfs[i];
        k1 = kfs[i + 1];
        break;
      }
    }
    const span = Math.max(0.0001, k1.frame - k0.frame);
    let t = (frame - k0.frame) / span;
    if (k0.interpolation === 'step') return k0.value;
    if (k0.interpolation === 'bezier') t = easeSmooth(t);

    if (typeof k0.value === 'number' && typeof k1.value === 'number') {
      return lerp(k0.value, k1.value, t);
    }
    if (typeof k0.value === 'object' && typeof k1.value === 'object') {
      return {
        x: lerp(k0.value.x, k1.value.x, t),
        y: lerp(k0.value.y, k1.value.y, t),
        z: lerp(k0.value.z, k1.value.z, t),
      };
    }
    return k0.value;
  }

  /**
   * Compiles the active AnimationClipRecord into a native Babylon.js AnimationGroup
   * so GLB/GLTF export embeds real playable keyframe animations!
   */
  bakeClipToBabylonGroup(clip: AnimationClipRecord): AnimationGroup | null {
    // Remove previous baked group with same prefix
    const existing = this.scene.animationGroups.find((ag) => ag.name === `__motive_${clip.name}`);
    if (existing) existing.dispose();

    const group = new AnimationGroup(`__motive_${clip.name}`, this.scene);
    let count = 0;

    for (const track of clip.tracks) {
      if (track.keyframes.length === 0) continue;
      if (track.property === 'position' || track.property === 'rotation' || track.property === 'scaling') {
        const node = this.scene.getNodeById(track.targetId) ?? this.scene.getMeshByName(track.targetName);
        if (!node) continue;
        const prop = track.property;
        const anim = new Animation(
          `${track.targetName}_${prop}`,
          prop,
          clip.frameRate,
          Animation.ANIMATIONTYPE_VECTOR3,
          clip.loop ? Animation.ANIMATIONLOOPMODE_CYCLE : Animation.ANIMATIONLOOPMODE_CONSTANT
        );
        const keys = [...track.keyframes]
          .sort((a, b) => a.frame - b.frame)
          .filter((k) => typeof k.value === 'object')
          .map((k) => {
            const v = k.value as Vec3;
            return { frame: k.frame, value: new Vector3(v.x, v.y, v.z) };
          });
        if (keys.length > 0) {
          anim.setKeys(keys);
          group.addTargetedAnimation(anim, node);
          count++;
        }
      }
    }

    if (count === 0) {
      group.dispose();
      return null;
    }
    return group;
  }

  listImportedAnimationGroups(): string[] {
    return this.scene.animationGroups
      .filter((ag) => !ag.name.startsWith('__motive_'))
      .map((ag) => ag.name);
  }
}
