import { Color3, CreateTorus, Mesh, Quaternion, type Scene, StandardMaterial, Vector3, VertexBuffer } from '@babylonjs/core';
import type { SculptFalloff, SculptSettings } from '@/src/lib/types/studio';
import { ensureEditableMesh, recalculateNormals } from './meshEditor';

export class SculptEngine {
  private scene: Scene;
  private cursor: Mesh | null = null;
  private maskMap = new WeakMap<Mesh, Float32Array>();
  private grabStartHit: Vector3 | null = null;
  private grabWeights: Array<{ idx: number; w: number }> = [];
  private grabBasePositions: Float32Array | null = null;
  private activeStrokeMesh: Mesh | null = null;
  private strokeInitialPositions: Float32Array | null = null;

  constructor(scene: Scene) { this.scene = scene; }

  private ensureCursor(): Mesh {
    if (!this.cursor || this.cursor.isDisposed()) {
      const ring = CreateTorus('__motive_sculpt_cursor__', { diameter: 1, thickness: 0.035, tessellation: 40 }, this.scene);
      const mat = new StandardMaterial('__motive_sculpt_cursor_mat__', this.scene);
      mat.emissiveColor = new Color3(0.24, 0.52, 0.96); mat.disableLighting = true; mat.alpha = 0.85;
      ring.material = mat; ring.isPickable = false; ring.renderingGroupId = 2; ring.setEnabled(false);
      this.cursor = ring;
    }
    return this.cursor;
  }

  updateCursor(hitPoint: Vector3 | null, hitNormal: Vector3 | null, radius: number, visible: boolean) {
    const cursor = this.ensureCursor();
    if (!visible || !hitPoint || !hitNormal) { cursor.setEnabled(false); return; }
    cursor.setEnabled(true); cursor.position.copyFrom(hitPoint);
    const scale = Math.max(0.05, radius * 2); cursor.scaling.set(scale, scale, scale);
    const up = new Vector3(0, 1, 0), n = hitNormal.clone().normalize();
    const dot = Vector3.Dot(up, n);
    if (Math.abs(dot) < 0.9999) {
      const axis = Vector3.Cross(up, n).normalize();
      cursor.rotationQuaternion = Quaternion.RotationAxis(axis, Math.acos(Math.max(-1, Math.min(1, dot))));
    }
  }

  hideCursor() { this.cursor?.setEnabled(false); }

  private falloff(dist: number, radius: number, mode: SculptFalloff): number {
    const t = Math.max(0, Math.min(1, dist / radius));
    if (mode === 'linear') return 1 - t;
    if (mode === 'sharp') return Math.pow(1 - t, 3);
    return 0.5 * (1 + Math.cos(Math.PI * t));
  }

  private getMask(mesh: Mesh, vCount: number): Float32Array {
    let m = this.maskMap.get(mesh);
    if (!m || m.length !== vCount) { m = new Float32Array(vCount); this.maskMap.set(mesh, m); }
    return m;
  }

  clearMask(mesh: Mesh) {
    const pos = mesh.getVerticesData(VertexBuffer.PositionKind);
    if (pos) this.getMask(mesh, pos.length / 3).fill(0);
  }

  beginStroke(mesh: Mesh, worldHit: Vector3, settings: SculptSettings) {
    ensureEditableMesh(mesh);
    const pos = mesh.getVerticesData(VertexBuffer.PositionKind);
    if (!pos) return;
    this.activeStrokeMesh = mesh; this.strokeInitialPositions = new Float32Array(pos);
    if (settings.brush === 'grab') {
      const invWorld = mesh.getWorldMatrix().clone().invert();
      const localHit = Vector3.TransformCoordinates(worldHit, invWorld);
      this.grabStartHit = localHit; this.grabBasePositions = new Float32Array(pos); this.grabWeights = [];
      const r2Max = settings.radius * settings.radius, vCount = pos.length / 3, mask = this.getMask(mesh, vCount);
      for (let i = 0; i < vCount; i++) {
        const d2 = (pos[i * 3] - localHit.x) ** 2 + (pos[i * 3 + 1] - localHit.y) ** 2 + (pos[i * 3 + 2] - localHit.z) ** 2;
        if (d2 <= r2Max) { const w = this.falloff(Math.sqrt(d2), settings.radius, settings.falloff) * (1 - mask[i]); if (w > 0.001) this.grabWeights.push({ idx: i, w }); }
      }
    }
  }

  applyDab(mesh: Mesh, worldHit: Vector3, worldNormal: Vector3, settings: SculptSettings) {
    const posRaw = mesh.getVerticesData(VertexBuffer.PositionKind);
    if (!posRaw) return;
    const positions = new Float32Array(posRaw), vCount = positions.length / 3, mask = this.getMask(mesh, vCount);
    const invWorld = mesh.getWorldMatrix().clone().invert();
    const localHit = Vector3.TransformCoordinates(worldHit, invWorld);
    const localNormal = Vector3.TransformNormal(worldNormal, invWorld).normalize();
    const sign = settings.invert ? -1 : 1;

    if (settings.brush === 'grab' && this.grabStartHit && this.grabBasePositions) {
      const delta = localHit.subtract(this.grabStartHit).scale(settings.strength * 1.4);
      for (const { idx, w } of this.grabWeights) {
        positions[idx * 3] = this.grabBasePositions[idx * 3] + delta.x * w;
        positions[idx * 3 + 1] = this.grabBasePositions[idx * 3 + 1] + delta.y * w;
        positions[idx * 3 + 2] = this.grabBasePositions[idx * 3 + 2] + delta.z * w;
      }
      mesh.updateVerticesData(VertexBuffer.PositionKind, positions, true); recalculateNormals(mesh); return;
    }

    const centers = [{ hit: localHit, normal: localNormal }];
    if (settings.symmetry === 'x') centers.push({ hit: new Vector3(-localHit.x, localHit.y, localHit.z), normal: new Vector3(-localNormal.x, localNormal.y, localNormal.z) });
    if (settings.symmetry === 'y') centers.push({ hit: new Vector3(localHit.x, -localHit.y, localHit.z), normal: new Vector3(localNormal.x, -localNormal.y, localNormal.z) });
    if (settings.symmetry === 'z') centers.push({ hit: new Vector3(localHit.x, localHit.y, -localHit.z), normal: new Vector3(localNormal.x, localNormal.y, -localNormal.z) });

    const radius = Math.max(0.05, settings.radius), r2Max = radius * radius, str = settings.strength * 0.14;
    let avgX = 0, avgY = 0, avgZ = 0, cnt = 0;
    if (settings.brush === 'smooth' || settings.brush === 'flatten' || settings.brush === 'scrape') {
      for (let i = 0; i < vCount; i++) {
        if ((positions[i * 3] - localHit.x) ** 2 + (positions[i * 3 + 1] - localHit.y) ** 2 + (positions[i * 3 + 2] - localHit.z) ** 2 <= r2Max) {
          avgX += positions[i * 3]; avgY += positions[i * 3 + 1]; avgZ += positions[i * 3 + 2]; cnt++;
        }
      }
      if (cnt > 0) { avgX /= cnt; avgY /= cnt; avgZ /= cnt; }
    }

    for (const c of centers) {
      for (let i = 0; i < vCount; i++) {
        const vx = positions[i * 3], vy = positions[i * 3 + 1], vz = positions[i * 3 + 2];
        const d2 = (vx - c.hit.x) ** 2 + (vy - c.hit.y) ** 2 + (vz - c.hit.z) ** 2;
        if (d2 > r2Max) continue;
        const f = this.falloff(Math.sqrt(d2), radius, settings.falloff);
        if (settings.brush === 'mask') { mask[i] = Math.max(0, Math.min(1, mask[i] + sign * f * settings.strength * 0.4)); continue; }
        const w = f * (1 - mask[i]); if (w <= 0.0005) continue;

        if (settings.brush === 'draw' || settings.brush === 'clay' || settings.brush === 'clayStrips') {
          const factor = settings.brush === 'clayStrips' ? Math.min(1, f * 1.45) * (1 - mask[i]) * 0.9 : w * (settings.brush === 'clay' ? 0.85 : 1.0);
          positions[i * 3] += c.normal.x * str * factor * sign;
          positions[i * 3 + 1] += c.normal.y * str * factor * sign;
          positions[i * 3 + 2] += c.normal.z * str * factor * sign;
        } else if (settings.brush === 'inflate') {
          const rad = new Vector3(vx, vy, vz); if (rad.lengthSquared() > 1e-6) rad.normalize(); else rad.copyFrom(c.normal);
          positions[i * 3] += rad.x * str * w * sign; positions[i * 3 + 1] += rad.y * str * w * sign; positions[i * 3 + 2] += rad.z * str * w * sign;
        } else if (settings.brush === 'smooth' && cnt > 0) {
          const k = Math.min(0.85, w * settings.smoothIntensity * 0.45);
          positions[i * 3] += (avgX - vx) * k; positions[i * 3 + 1] += (avgY - vy) * k; positions[i * 3 + 2] += (avgZ - vz) * k;
        } else if (settings.brush === 'flatten' || settings.brush === 'scrape') {
          const pd = (vx - c.hit.x) * c.normal.x + (vy - c.hit.y) * c.normal.y + (vz - c.hit.z) * c.normal.z;
          if (settings.brush === 'scrape' && pd * sign <= 0) continue;
          const k = w * settings.strength * 0.35;
          positions[i * 3] -= c.normal.x * pd * k; positions[i * 3 + 1] -= c.normal.y * pd * k; positions[i * 3 + 2] -= c.normal.z * pd * k;
        } else if (settings.brush === 'crease') {
          positions[i * 3] += ((c.hit.x - vx) * 0.16 - c.normal.x * str * 0.9 * sign) * w;
          positions[i * 3 + 1] += ((c.hit.y - vy) * 0.16 - c.normal.y * str * 0.9 * sign) * w;
          positions[i * 3 + 2] += ((c.hit.z - vz) * 0.16 - c.normal.z * str * 0.9 * sign) * w;
        } else if (settings.brush === 'pinch') {
          const pull = sign * w * settings.strength * 0.16;
          positions[i * 3] += (c.hit.x - vx) * pull; positions[i * 3 + 1] += (c.hit.y - vy) * pull; positions[i * 3 + 2] += (c.hit.z - vz) * pull;
        }
      }
    }
    mesh.updateVerticesData(VertexBuffer.PositionKind, positions, true);
    recalculateNormals(mesh);
  }

  endStroke(): { mesh: Mesh; before: Float32Array; after: Float32Array } | null {
    const mesh = this.activeStrokeMesh, before = this.strokeInitialPositions;
    this.activeStrokeMesh = null; this.strokeInitialPositions = null;
    this.grabStartHit = null; this.grabBasePositions = null; this.grabWeights = [];
    if (!mesh || !before) return null;
    const cur = mesh.getVerticesData(VertexBuffer.PositionKind);
    return cur ? { mesh, before, after: new Float32Array(cur) } : null;
  }

  dispose() { this.cursor?.dispose(); this.cursor = null; }
}
