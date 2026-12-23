import { CSG, Mesh, VertexBuffer, VertexData, Vector3 } from '@babylonjs/core';
import type { SerializedGeometry, Vec3 } from '@/src/lib/types/studio';

export function serializeMeshGeometry(mesh: Mesh): SerializedGeometry {
  const positions = Array.from(mesh.getVerticesData(VertexBuffer.PositionKind) ?? []);
  const indices = Array.from(mesh.getIndices() ?? []);
  const normals = Array.from(mesh.getVerticesData(VertexBuffer.NormalKind) ?? []);
  if (normals.length !== positions.length) VertexData.ComputeNormals(positions, indices, normals);
  const uvs = Array.from(mesh.getVerticesData(VertexBuffer.UVKind) ?? []);
  return { positions, indices, normals, uvs };
}

export function applySerializedGeometry(mesh: Mesh, geom: SerializedGeometry) {
  const vd = new VertexData();
  vd.positions = new Float32Array(geom.positions);
  vd.indices = new Uint32Array(geom.indices);
  if (geom.normals && geom.normals.length === geom.positions.length) vd.normals = new Float32Array(geom.normals);
  else { const norms: number[] = []; VertexData.ComputeNormals(geom.positions, geom.indices, norms); vd.normals = new Float32Array(norms); }
  if (geom.uvs && geom.uvs.length > 0) vd.uvs = new Float32Array(geom.uvs);
  vd.applyToMesh(mesh, true);
  mesh.refreshBoundingInfo(true);
}

export function ensureEditableMesh(mesh: Mesh) { applySerializedGeometry(mesh, serializeMeshGeometry(mesh)); }

export function recalculateNormals(mesh: Mesh) {
  const positions = mesh.getVerticesData(VertexBuffer.PositionKind);
  const indices = mesh.getIndices();
  if (!positions || !indices) return;
  const normals = new Float32Array(positions.length);
  VertexData.ComputeNormals(positions, indices, normals);
  mesh.updateVerticesData(VertexBuffer.NormalKind, normals, true);
  mesh.refreshBoundingInfo(true);
}

export function flipNormals(mesh: Mesh) {
  const indices = mesh.getIndices();
  if (!indices) return;
  const next = new Uint32Array(indices.length);
  for (let i = 0; i < indices.length; i += 3) { next[i] = indices[i]; next[i + 1] = indices[i + 2]; next[i + 2] = indices[i + 1]; }
  mesh.setIndices(next);
  recalculateNormals(mesh);
}

export function subdivideMesh(mesh: Mesh): { vertices: number; triangles: number } {
  const srcPos = Array.from(mesh.getVerticesData(VertexBuffer.PositionKind) ?? []);
  const srcUv = Array.from(mesh.getVerticesData(VertexBuffer.UVKind) ?? []);
  const srcIdx = Array.from(mesh.getIndices() ?? []);
  if (srcIdx.length === 0) return { vertices: srcPos.length / 3, triangles: 0 };

  const positions = [...srcPos];
  const uvs = srcUv.length === (srcPos.length / 3) * 2 ? [...srcUv] : new Array((srcPos.length / 3) * 2).fill(0);
  const cache = new Map<string, number>();
  const mid = (a: number, b: number) => {
    const k = a < b ? `${a}_${b}` : `${b}_${a}`;
    const ex = cache.get(k); if (ex !== undefined) return ex;
    const idx = positions.length / 3;
    positions.push((positions[a * 3] + positions[b * 3]) * 0.5, (positions[a * 3 + 1] + positions[b * 3 + 1]) * 0.5, (positions[a * 3 + 2] + positions[b * 3 + 2]) * 0.5);
    uvs.push((uvs[a * 2] + uvs[b * 2]) * 0.5, (uvs[a * 2 + 1] + uvs[b * 2 + 1]) * 0.5);
    cache.set(k, idx); return idx;
  };
  const nextIdx: number[] = [];
  for (let i = 0; i < srcIdx.length; i += 3) {
    const a = srcIdx[i], b = srcIdx[i + 1], c = srcIdx[i + 2];
    const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a);
    nextIdx.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca);
  }
  const normals: number[] = []; VertexData.ComputeNormals(positions, nextIdx, normals);
  applySerializedGeometry(mesh, { positions, indices: nextIdx, normals, uvs });
  return { vertices: positions.length / 3, triangles: nextIdx.length / 3 };
}

export function extrudeFaces(mesh: Mesh, faceIndices: number[], distance = 0.45): number[] {
  const positions = Array.from(mesh.getVerticesData(VertexBuffer.PositionKind) ?? []);
  const indices = Array.from(mesh.getIndices() ?? []);
  const srcUv = Array.from(mesh.getVerticesData(VertexBuffer.UVKind) ?? []);
  const uvs = srcUv.length === (positions.length / 3) * 2 ? [...srcUv] : new Array((positions.length / 3) * 2).fill(0);
  if (indices.length === 0) return [];
  const valid = faceIndices.filter((f) => f >= 0 && f * 3 + 2 < indices.length);
  const targets = valid.length > 0 ? valid : [0];
  const avgNormal = new Vector3(0, 0, 0);
  const edgeCounts = new Map<string, { a: number; b: number; count: number }>();

  for (const f of targets) {
    const i0 = indices[f * 3], i1 = indices[f * 3 + 1], i2 = indices[f * 3 + 2];
    const p0 = new Vector3(positions[i0 * 3], positions[i0 * 3 + 1], positions[i0 * 3 + 2]);
    const p1 = new Vector3(positions[i1 * 3], positions[i1 * 3 + 1], positions[i1 * 3 + 2]);
    const p2 = new Vector3(positions[i2 * 3], positions[i2 * 3 + 1], positions[i2 * 3 + 2]);
    const n = Vector3.Cross(p1.subtract(p0), p2.subtract(p0));
    if (n.lengthSquared() > 1e-10) { n.normalize(); avgNormal.addInPlace(n); }
    for (const [a, b] of [[i0, i1], [i1, i2], [i2, i0]] as [number, number][]) {
      const k = a < b ? `${a}_${b}` : `${b}_${a}`;
      const ex = edgeCounts.get(k); if (ex) ex.count += 1; else edgeCounts.set(k, { a, b, count: 1 });
    }
  }
  if (avgNormal.lengthSquared() < 1e-10) avgNormal.set(0, 1, 0); else avgNormal.normalize();

  const vmap = new Map<number, number>();
  const getV = (orig: number) => {
    const m = vmap.get(orig); if (m !== undefined) return m;
    const ni = positions.length / 3;
    positions.push(positions[orig * 3] + avgNormal.x * distance, positions[orig * 3 + 1] + avgNormal.y * distance, positions[orig * 3 + 2] + avgNormal.z * distance);
    uvs.push(uvs[orig * 2], uvs[orig * 2 + 1]);
    vmap.set(orig, ni); return ni;
  };
  for (const f of targets) { indices[f * 3] = getV(indices[f * 3]); indices[f * 3 + 1] = getV(indices[f * 3 + 1]); indices[f * 3 + 2] = getV(indices[f * 3 + 2]); }
  for (const e of edgeCounts.values()) if (e.count === 1) { const a1 = vmap.get(e.a)!, b1 = vmap.get(e.b)!; indices.push(e.a, e.b, b1, e.a, b1, a1); }
  const normals: number[] = []; VertexData.ComputeNormals(positions, indices, normals);
  applySerializedGeometry(mesh, { positions, indices, normals, uvs });
  return targets;
}

export function insetFaces(mesh: Mesh, faceIndices: number[], factor = 0.25): number[] {
  const positions = Array.from(mesh.getVerticesData(VertexBuffer.PositionKind) ?? []);
  const indices = Array.from(mesh.getIndices() ?? []);
  const srcUv = Array.from(mesh.getVerticesData(VertexBuffer.UVKind) ?? []);
  const uvs = srcUv.length === (positions.length / 3) * 2 ? [...srcUv] : new Array((positions.length / 3) * 2).fill(0);
  const targets = faceIndices.filter((f) => f >= 0 && f * 3 + 2 < indices.length);
  if (targets.length === 0) return [];
  const t = Math.max(0.05, Math.min(0.85, factor));

  for (const f of targets) {
    const i0 = indices[f * 3], i1 = indices[f * 3 + 1], i2 = indices[f * 3 + 2];
    const cx = (positions[i0 * 3] + positions[i1 * 3] + positions[i2 * 3]) / 3;
    const cy = (positions[i0 * 3 + 1] + positions[i1 * 3 + 1] + positions[i2 * 3 + 1]) / 3;
    const cz = (positions[i0 * 3 + 2] + positions[i1 * 3 + 2] + positions[i2 * 3 + 2]) / 3;
    const mk = (idx: number) => {
      const ni = positions.length / 3;
      positions.push(positions[idx * 3] + (cx - positions[idx * 3]) * t, positions[idx * 3 + 1] + (cy - positions[idx * 3 + 1]) * t, positions[idx * 3 + 2] + (cz - positions[idx * 3 + 2]) * t);
      uvs.push(uvs[idx * 2], uvs[idx * 2 + 1]); return ni;
    };
    const n0 = mk(i0), n1 = mk(i1), n2 = mk(i2);
    indices[f * 3] = n0; indices[f * 3 + 1] = n1; indices[f * 3 + 2] = n2;
    indices.push(i0, i1, n1, i0, n1, n0, i1, i2, n2, i1, n2, n1, i2, i0, n0, i2, n0, n2);
  }
  const normals: number[] = []; VertexData.ComputeNormals(positions, indices, normals);
  applySerializedGeometry(mesh, { positions, indices, normals, uvs });
  return targets;
}

export function bevelFaces(mesh: Mesh, faceIndices: number[], amount = 0.14): number[] {
  const inset = insetFaces(mesh, faceIndices.length > 0 ? faceIndices : [0], Math.min(0.45, Math.max(0.08, amount * 1.4)));
  return extrudeFaces(mesh, inset, amount * 0.65);
}

export function deleteFaces(mesh: Mesh, faceIndices: number[]): boolean {
  const positions = Array.from(mesh.getVerticesData(VertexBuffer.PositionKind) ?? []);
  const indices = Array.from(mesh.getIndices() ?? []);
  const srcUv = Array.from(mesh.getVerticesData(VertexBuffer.UVKind) ?? []);
  const uvs = srcUv.length === (positions.length / 3) * 2 ? [...srcUv] : new Array((positions.length / 3) * 2).fill(0);
  const removeSet = new Set(faceIndices);
  const kept: number[] = [];
  for (let f = 0; f < indices.length / 3; f++) if (!removeSet.has(f)) kept.push(indices[f * 3], indices[f * 3 + 1], indices[f * 3 + 2]);
  if (kept.length === 0) return false;
  const remap = new Map<number, number>();
  const nextPos: number[] = [], nextUv: number[] = [], finalIdx: number[] = [];
  for (const old of kept) {
    let m = remap.get(old);
    if (m === undefined) { m = nextPos.length / 3; remap.set(old, m); nextPos.push(positions[old * 3], positions[old * 3 + 1], positions[old * 3 + 2]); nextUv.push(uvs[old * 2], uvs[old * 2 + 1]); }
    finalIdx.push(m);
  }
  const normals: number[] = []; VertexData.ComputeNormals(nextPos, finalIdx, normals);
  applySerializedGeometry(mesh, { positions: nextPos, indices: finalIdx, normals, uvs: nextUv });
  return true;
}

export function mergeVertices(mesh: Mesh, threshold = 0.001) {
  const positions = Array.from(mesh.getVerticesData(VertexBuffer.PositionKind) ?? []);
  const indices = Array.from(mesh.getIndices() ?? []);
  const srcUv = Array.from(mesh.getVerticesData(VertexBuffer.UVKind) ?? []);
  const uvs = srcUv.length === (positions.length / 3) * 2 ? [...srcUv] : new Array((positions.length / 3) * 2).fill(0);
  const before = positions.length / 3, inv = 1 / Math.max(1e-5, threshold);
  const bucket = new Map<string, number>();
  const remap: number[] = new Array(before);
  const nextPos: number[] = [], nextUv: number[] = [];
  for (let i = 0; i < before; i++) {
    const x = positions[i * 3], y = positions[i * 3 + 1], z = positions[i * 3 + 2];
    const k = `${Math.round(x * inv)}_${Math.round(y * inv)}_${Math.round(z * inv)}`;
    const ex = bucket.get(k);
    if (ex !== undefined) remap[i] = ex;
    else { const ni = nextPos.length / 3; bucket.set(k, ni); remap[i] = ni; nextPos.push(x, y, z); nextUv.push(uvs[i * 2], uvs[i * 2 + 1]); }
  }
  const nextIdx: number[] = [];
  for (let i = 0; i < indices.length; i += 3) {
    const a = remap[indices[i]], b = remap[indices[i + 1]], c = remap[indices[i + 2]];
    if (a !== b && b !== c && c !== a) nextIdx.push(a, b, c);
  }
  const normals: number[] = []; VertexData.ComputeNormals(nextPos, nextIdx, normals);
  applySerializedGeometry(mesh, { positions: nextPos, indices: nextIdx, normals, uvs: nextUv });
  return { before, after: nextPos.length / 3 };
}

export function smoothMesh(mesh: Mesh, iterations = 1, factor = 0.45) {
  const positions = Array.from(mesh.getVerticesData(VertexBuffer.PositionKind) ?? []);
  const indices = Array.from(mesh.getIndices() ?? []);
  const vCount = positions.length / 3;
  const neighbors: Set<number>[] = Array.from({ length: vCount }, () => new Set<number>());
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i], b = indices[i + 1], c = indices[i + 2];
    neighbors[a].add(b); neighbors[a].add(c); neighbors[b].add(a); neighbors[b].add(c); neighbors[c].add(a); neighbors[c].add(b);
  }
  const next = [...positions];
  for (let it = 0; it < iterations; it++) {
    for (let v = 0; v < vCount; v++) {
      const nb = neighbors[v]; if (nb.size === 0) continue;
      let sx = 0, sy = 0, sz = 0;
      for (const n of nb) { sx += positions[n * 3]; sy += positions[n * 3 + 1]; sz += positions[n * 3 + 2]; }
      const inv = 1 / nb.size;
      next[v * 3] = positions[v * 3] + (sx * inv - positions[v * 3]) * factor;
      next[v * 3 + 1] = positions[v * 3 + 1] + (sy * inv - positions[v * 3 + 1]) * factor;
      next[v * 3 + 2] = positions[v * 3 + 2] + (sz * inv - positions[v * 3 + 2]) * factor;
    }
    for (let i = 0; i < positions.length; i++) positions[i] = next[i];
  }
  mesh.updateVerticesData(VertexBuffer.PositionKind, new Float32Array(positions), true);
  recalculateNormals(mesh);
}

export function translateVertices(mesh: Mesh, vertexIndices: number[], delta: Vec3) {
  const raw = mesh.getVerticesData(VertexBuffer.PositionKind);
  if (!raw) return;
  const arr = new Float32Array(raw);
  for (const v of vertexIndices) if (v * 3 + 2 < arr.length) { arr[v * 3] += delta.x; arr[v * 3 + 1] += delta.y; arr[v * 3 + 2] += delta.z; }
  mesh.updateVerticesData(VertexBuffer.PositionKind, arr, true);
  recalculateNormals(mesh);
}

export function performBooleanCSG(meshA: Mesh, meshB: Mesh, op: 'union' | 'subtract' | 'intersect', resultName: string): Mesh {
  meshA.computeWorldMatrix(true); meshB.computeWorldMatrix(true);
  const csgA = CSG.FromMesh(meshA), csgB = CSG.FromMesh(meshB);
  const res = op === 'union' ? csgA.union(csgB) : op === 'subtract' ? csgA.subtract(csgB) : csgA.intersect(csgB);
  const out = res.toMesh(resultName, meshA.material, meshA.getScene(), false);
  out.receiveShadows = true; ensureEditableMesh(out);
  return out;
}
