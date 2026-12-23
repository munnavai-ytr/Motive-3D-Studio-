import {
  Color3,
  CreateTorus,
  Mesh,
  Quaternion,
  StandardMaterial,
  Vector3,
  VertexBuffer,
} from '@babylonjs/core';
import type { Scene } from '@babylonjs/core';
import type { SculptFalloff, SculptSettings } from '@/lib/types/studio';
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

  constructor(scene: Scene) {
    this.scene = scene;
  }

  private ensureCursor(): Mesh {
    if (!this.cursor || this.cursor.isDisposed()) {
      const ring = CreateTorus(
        '__motive_sculpt_cursor__',
        { diameter: 1, thickness: 0.035, tessellation: 40 },
        this.scene
      );
      const mat = new StandardMaterial('__motive_sculpt_cursor_mat__', this.scene);
      mat.emissiveColor = new Color3(0.24, 0.52, 0.96);
      mat.disableLighting = true;
      mat.alpha = 0.85;
      ring.material = mat;
      ring.isPickable = false;
      ring.renderingGroupId = 2;
      ring.setEnabled(false);
      this.cursor = ring;
    }
    return this.cursor;
  }

  updateCursor(hitPoint: Vector3 | null, hitNormal: Vector3 | null, radius: number, visible: boolean) {
    const cursor = this.ensureCursor();
    if (!visible || !hitPoint || !hitNormal) {
      cursor.setEnabled(false);
      return;
    }
    cursor.setEnabled(true);
    cursor.position.copyFrom(hitPoint);
    const scale = Math.max(0.05, radius * 2);
    cursor.scaling.set(scale, scale, scale);
    // Align torus Y-axis with hit normal
    const up = new Vector3(0, 1, 0);
    const n = hitNormal.clone().normalize();
    const dot = Vector3.Dot(up, n);
    if (Math.abs(dot) < 0.9999) {
      const axis = Vector3.Cross(up, n).normalize();
      const angle = Math.acos(Math.max(-1, Math.min(1, dot)));
      cursor.rotationQuaternion = Quaternion.RotationAxis(axis, angle);
    }
  }

  hideCursor() {
    this.cursor?.setEnabled(false);
  }

  private computeFalloff(dist: number, radius: number, falloff: SculptFalloff): number {
    const t = Math.max(0, Math.min(1, dist / radius));
    if (falloff === 'linear') return 1 - t;
    if (falloff === 'sharp') return Math.pow(1 - t, 3);
    // smooth cosine bell
    return 0.5 * (1 + Math.cos(Math.PI * t));
  }

  private getOrCreateMask(mesh: Mesh, vertexCount: number): Float32Array {
    let m = this.maskMap.get(mesh);
    if (!m || m.length !== vertexCount) {
      m = new Float32Array(vertexCount);
      this.maskMap.set(mesh, m);
    }
    return m;
  }

  clearMask(mesh: Mesh) {
    const pos = mesh.getVerticesData(VertexBuffer.PositionKind);
    if (!pos) return;
    const m = this.getOrCreateMask(mesh, pos.length / 3);
    m.fill(0);
  }

  beginStroke(mesh: Mesh, worldHit: Vector3, settings: SculptSettings) {
    ensureEditableMesh(mesh);
    const pos = mesh.getVerticesData(VertexBuffer.PositionKind);
    if (!pos) return;
    this.activeStrokeMesh = mesh;
    this.strokeInitialPositions = new Float32Array(pos);

    if (settings.brush === 'grab') {
      const invWorld = mesh.getWorldMatrix().clone().invert();
      const localHit = Vector3.TransformCoordinates(worldHit, invWorld);
      this.grabStartHit = localHit;
      this.grabBasePositions = new Float32Array(pos);
      this.grabWeights = [];
      const radiusSq = settings.radius * settings.radius;
      const vCount = pos.length / 3;
      const mask = this.getOrCreateMask(mesh, vCount);

      for (let i = 0; i < vCount; i++) {
        const dx = pos[i * 3] - localHit.x;
        const dy = pos[i * 3 + 1] - localHit.y;
        const dz = pos[i * 3 + 2] - localHit.z;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 <= radiusSq) {
          const w = this.computeFalloff(Math.sqrt(d2), settings.radius, settings.falloff) * (1 - mask[i]);
          if (w > 0.001) this.grabWeights.push({ idx: i, w });
        }
      }
    }
  }

  applyDab(mesh: Mesh, worldHit: Vector3, worldNormal: Vector3, settings: SculptSettings) {
    const posRaw = mesh.getVerticesData(VertexBuffer.PositionKind);
    const indices = mesh.getIndices();
    if (!posRaw || !indices) return;

    const positions = new Float32Array(posRaw);
    const vCount = positions.length / 3;
    const mask = this.getOrCreateMask(mesh, vCount);

    const invWorld = mesh.getWorldMatrix().clone().invert();
    const localHit = Vector3.TransformCoordinates(worldHit, invWorld);
    const localNormal = Vector3.TransformNormal(worldNormal, invWorld).normalize();
    const sign = settings.invert ? -1 : 1;

    // Grab brush uses delta from initial stroke start
    if (settings.brush === 'grab' && this.grabStartHit && this.grabBasePositions) {
      const delta = localHit.subtract(this.grabStartHit).scale(settings.strength * 1.4);
      for (const { idx, w } of this.grabWeights) {
        positions[idx * 3] = this.grabBasePositions[idx * 3] + delta.x * w;
        positions[idx * 3 + 1] = this.grabBasePositions[idx * 3 + 1] + delta.y * w;
        positions[idx * 3 + 2] = this.grabBasePositions[idx * 3 + 2] + delta.z * w;
        if (settings.symmetry !== 'none') {
          this.applySymmetryGrab(positions, this.grabBasePositions, idx, delta, w, settings.symmetry);
        }
      }
      mesh.updateVerticesData(VertexBuffer.PositionKind, positions, true);
      recalculateNormals(mesh);
      return;
    }

    const centers: Array<{ hit: Vector3; normal: Vector3 }> = [{ hit: localHit, normal: localNormal }];
    if (settings.symmetry === 'x') {
      centers.push({
        hit: new Vector3(-localHit.x, localHit.y, localHit.z),
        normal: new Vector3(-localNormal.x, localNormal.y, localNormal.z),
      });
    } else if (settings.symmetry === 'y') {
      centers.push({
        hit: new Vector3(localHit.x, -localHit.y, localHit.z),
        normal: new Vector3(localNormal.x, -localNormal.y, localNormal.z),
      });
    } else if (settings.symmetry === 'z') {
      centers.push({
        hit: new Vector3(localHit.x, localHit.y, -localHit.z),
        normal: new Vector3(localNormal.x, localNormal.y, -localNormal.z),
      });
    }

    const radius = Math.max(0.05, settings.radius);
    const radiusSq = radius * radius;
    const str = settings.strength * 0.14;

    // Precompute average point for smooth/flatten
    let avgX = 0, avgY = 0, avgZ = 0, hitVertsCount = 0;
    if (settings.brush === 'smooth' || settings.brush === 'flatten' || settings.brush === 'scrape') {
      for (let i = 0; i < vCount; i++) {
        const dx = positions[i * 3] - localHit.x;
        const dy = positions[i * 3 + 1] - localHit.y;
        const dz = positions[i * 3 + 2] - localHit.z;
        if (dx * dx + dy * dy + dz * dz <= radiusSq) {
          avgX += positions[i * 3];
          avgY += positions[i * 3 + 1];
          avgZ += positions[i * 3 + 2];
          hitVertsCount++;
        }
      }
      if (hitVertsCount > 0) {
        avgX /= hitVertsCount;
        avgY /= hitVertsCount;
        avgZ /= hitVertsCount;
      }
    }

    for (const c of centers) {
      for (let i = 0; i < vCount; i++) {
        const vx = positions[i * 3];
        const vy = positions[i * 3 + 1];
        const vz = positions[i * 3 + 2];
        const dx = vx - c.hit.x;
        const dy = vy - c.hit.y;
        const dz = vz - c.hit.z;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > radiusSq) continue;

        const d = Math.sqrt(d2);
        const f = this.computeFalloff(d, radius, settings.falloff);

        if (settings.brush === 'mask') {
          mask[i] = Math.max(0, Math.min(1, mask[i] + sign * f * settings.strength * 0.4));
          continue;
        }

        const weight = f * (1 - mask[i]);
        if (weight <= 0.0005) continue;

        if (settings.brush === 'draw' || settings.brush === 'clay') {
          const factor = settings.brush === 'clay' ? 0.85 : 1.0;
          positions[i * 3] += c.normal.x * str * weight * sign * factor;
          positions[i * 3 + 1] += c.normal.y * str * weight * sign * factor;
          positions[i * 3 + 2] += c.normal.z * str * weight * sign * factor;
        } else if (settings.brush === 'clayStrips') {
          const plateau = Math.min(1, f * 1.45);
          positions[i * 3] += c.normal.x * str * plateau * (1 - mask[i]) * sign * 0.9;
          positions[i * 3 + 1] += c.normal.y * str * plateau * (1 - mask[i]) * sign * 0.9;
          positions[i * 3 + 2] += c.normal.z * str * plateau * (1 - mask[i]) * sign * 0.9;
        } else if (settings.brush === 'inflate') {
          const radial = new Vector3(vx, vy, vz);
          if (radial.lengthSquared() > 1e-6) radial.normalize();
          else radial.copyFrom(c.normal);
          positions[i * 3] += radial.x * str * weight * sign;
          positions[i * 3 + 1] += radial.y * str * weight * sign;
          positions[i * 3 + 2] += radial.z * str * weight * sign;
        } else if (settings.brush === 'smooth' && hitVertsCount > 0) {
          const k = Math.min(0.85, weight * settings.smoothIntensity * 0.45);
          positions[i * 3] += (avgX - vx) * k;
          positions[i * 3 + 1] += (avgY - vy) * k;
          positions[i * 3 + 2] += (avgZ - vz) * k;
        } else if (settings.brush === 'flatten' || settings.brush === 'scrape') {
          const planeDist =
            (vx - c.hit.x) * c.normal.x +
            (vy - c.hit.y) * c.normal.y +
            (vz - c.hit.z) * c.normal.z;
          if (settings.brush === 'scrape' && planeDist * sign <= 0) continue;
          const k = weight * settings.strength * 0.35;
          positions[i * 3] -= c.normal.x * planeDist * k;
          positions[i * 3 + 1] -= c.normal.y * planeDist * k;
          positions[i * 3 + 2] -= c.normal.z * planeDist * k;
        } else if (settings.brush === 'crease') {
          const pinchDir = new Vector3(c.hit.x - vx, c.hit.y - vy, c.hit.z - vz);
          positions[i * 3] += (pinchDir.x * 0.16 - c.normal.x * str * 0.9 * sign) * weight;
          positions[i * 3 + 1] += (pinchDir.y * 0.16 - c.normal.y * str * 0.9 * sign) * weight;
          positions[i * 3 + 2] += (pinchDir.z * 0.16 - c.normal.z * str * 0.9 * sign) * weight;
        } else if (settings.brush === 'pinch') {
          const pull = sign * weight * settings.strength * 0.16;
          positions[i * 3] += (c.hit.x - vx) * pull;
          positions[i * 3 + 1] += (c.hit.y - vy) * pull;
          positions[i * 3 + 2] += (c.hit.z - vz) * pull;
        }
      }
    }

    mesh.updateVerticesData(VertexBuffer.PositionKind, positions, true);
    recalculateNormals(mesh);
  }

  private applySymmetryGrab(
    positions: Float32Array,
    base: Float32Array,
    idx: number,
    delta: Vector3,
    weight: number,
    axis: 'x' | 'y' | 'z'
  ) {
    const mx = axis === 'x' ? -base[idx * 3] : base[idx * 3];
    const my = axis === 'y' ? -base[idx * 3 + 1] : base[idx * 3 + 1];
    const mz = axis === 'z' ? -base[idx * 3 + 2] : base[idx * 3 + 2];
    const vCount = base.length / 3;
    let bestIdx = -1;
    let bestD = 0.04;
    for (let j = 0; j < vCount; j++) {
      const d = Math.hypot(base[j * 3] - mx, base[j * 3 + 1] - my, base[j * 3 + 2] - mz);
      if (d < bestD) {
        bestD = d;
        bestIdx = j;
      }
    }
    if (bestIdx >= 0 && bestIdx !== idx) {
      positions[bestIdx * 3] = base[bestIdx * 3] + (axis === 'x' ? -delta.x : delta.x) * weight;
      positions[bestIdx * 3 + 1] = base[bestIdx * 3 + 1] + (axis === 'y' ? -delta.y : delta.y) * weight;
      positions[bestIdx * 3 + 2] = base[bestIdx * 3 + 2] + (axis === 'z' ? -delta.z : delta.z) * weight;
    }
  }

  endStroke(): { mesh: Mesh; before: Float32Array; after: Float32Array } | null {
    const mesh = this.activeStrokeMesh;
    const before = this.strokeInitialPositions;
    this.activeStrokeMesh = null;
    this.strokeInitialPositions = null;
    this.grabStartHit = null;
    this.grabBasePositions = null;
    this.grabWeights = [];

    if (!mesh || !before) return null;
    const cur = mesh.getVerticesData(VertexBuffer.PositionKind);
    if (!cur) return null;
    return { mesh, before, after: new Float32Array(cur) };
  }

  dispose() {
    this.cursor?.dispose();
    this.cursor = null;
  }
}
