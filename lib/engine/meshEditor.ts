import { CSG, Mesh, VertexBuffer, VertexData, Vector3 } from '@babylonjs/core';
import type { SerializedGeometry, Vec3 } from '@/lib/types/studio';

export function serializeMeshGeometry(mesh: Mesh): SerializedGeometry {
  const positions = Array.from(mesh.getVerticesData(VertexBuffer.PositionKind) ?? []);
  const indices = Array.from(mesh.getIndices() ?? []);
  let normals = Array.from(mesh.getVerticesData(VertexBuffer.NormalKind) ?? []);
  if (normals.length !== positions.length) {
    VertexData.ComputeNormals(positions, indices, normals);
  }
  const uvs = Array.from(mesh.getVerticesData(VertexBuffer.UVKind) ?? []);
  return { positions, indices, normals, uvs };
}

export function applySerializedGeometry(mesh: Mesh, geom: SerializedGeometry) {
  const vd = new VertexData();
  vd.positions = new Float32Array(geom.positions);
  vd.indices = new Uint32Array(geom.indices);
  if (geom.normals && geom.normals.length === geom.positions.length) {
    vd.normals = new Float32Array(geom.normals);
  } else {
    const norms: number[] = [];
    VertexData.ComputeNormals(geom.positions, geom.indices, norms);
    vd.normals = new Float32Array(norms);
  }
  if (geom.uvs && geom.uvs.length > 0) {
    vd.uvs = new Float32Array(geom.uvs);
  }
  vd.applyToMesh(mesh, true);
  mesh.refreshBoundingInfo(true);
}

/**
 * Ensures the mesh has updatable vertex buffers and non-shared/fresh geometry ready for editing.
 */
export function ensureEditableMesh(mesh: Mesh) {
  const geom = serializeMeshGeometry(mesh);
  applySerializedGeometry(mesh, geom);
}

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
  for (let i = 0; i < indices.length; i += 3) {
    next[i] = indices[i];
    next[i + 1] = indices[i + 2];
    next[i + 2] = indices[i + 1];
  }
  mesh.setIndices(next);
  recalculateNormals(mesh);
}

/**
 * Subdivides every triangle into 4 smaller triangles (real midpoint subdivision).
 */
export function subdivideMesh(mesh: Mesh): { vertices: number; triangles: number } {
  const srcPos = Array.from(mesh.getVerticesData(VertexBuffer.PositionKind) ?? []);
  const srcUv = Array.from(mesh.getVerticesData(VertexBuffer.UVKind) ?? []);
  const srcIdx = Array.from(mesh.getIndices() ?? []);
  if (srcIdx.length === 0) return { vertices: srcPos.length / 3, triangles: 0 };

  const positions = [...srcPos];
  const uvs = srcUv.length === (srcPos.length / 3) * 2 ? [...srcUv] : new Array((srcPos.length / 3) * 2).fill(0);
  const midpointCache = new Map<string, number>();

  const getMidpoint = (a: number, b: number): number => {
    const key = a < b ? `${a}_${b}` : `${b}_${a}`;
    const existing = midpointCache.get(key);
    if (existing !== undefined) return existing;

    const idx = positions.length / 3;
    positions.push(
      (positions[a * 3] + positions[b * 3]) * 0.5,
      (positions[a * 3 + 1] + positions[b * 3 + 1]) * 0.5,
      (positions[a * 3 + 2] + positions[b * 3 + 2]) * 0.5
    );
    uvs.push(
      (uvs[a * 2] + uvs[b * 2]) * 0.5,
      (uvs[a * 2 + 1] + uvs[b * 2 + 1]) * 0.5
    );
    midpointCache.set(key, idx);
    return idx;
  };

  const nextIdx: number[] = [];
  for (let i = 0; i < srcIdx.length; i += 3) {
    const a = srcIdx[i];
    const b = srcIdx[i + 1];
    const c = srcIdx[i + 2];
    const ab = getMidpoint(a, b);
    const bc = getMidpoint(b, c);
    const ca = getMidpoint(c, a);
    nextIdx.push(a, ab, ca);
    nextIdx.push(ab, b, bc);
    nextIdx.push(ca, bc, c);
    nextIdx.push(ab, bc, ca);
  }

  const normals: number[] = [];
  VertexData.ComputeNormals(positions, nextIdx, normals);
  applySerializedGeometry(mesh, { positions, indices: nextIdx, normals, uvs });
  return { vertices: positions.length / 3, triangles: nextIdx.length / 3 };
}

/**
 * Extrudes the given face (triangle) indices outward along their average normal,
 * building side quad bridges so the mesh remains solid and watertight.
 */
export function extrudeFaces(mesh: Mesh, faceIndices: number[], distance = 0.45): number[] {
  const positions = Array.from(mesh.getVerticesData(VertexBuffer.PositionKind) ?? []);
  const indices = Array.from(mesh.getIndices() ?? []);
  const srcUv = Array.from(mesh.getVerticesData(VertexBuffer.UVKind) ?? []);
  const uvs = srcUv.length === (positions.length / 3) * 2 ? [...srcUv] : new Array((positions.length / 3) * 2).fill(0);

  if (indices.length === 0) return [];
  const validFaces = faceIndices.filter((f) => f >= 0 && f * 3 + 2 < indices.length);
  const targets = validFaces.length > 0 ? validFaces : [0];

  const faceSet = new Set(targets);
  // Compute average normal across selected faces
  const avgNormal = new Vector3(0, 0, 0);
  const edgeCounts = new Map<string, { a: number; b: number; count: number }>();

  for (const f of targets) {
    const i0 = indices[f * 3];
    const i1 = indices[f * 3 + 1];
    const i2 = indices[f * 3 + 2];
    const p0 = new Vector3(positions[i0 * 3], positions[i0 * 3 + 1], positions[i0 * 3 + 2]);
    const p1 = new Vector3(positions[i1 * 3], positions[i1 * 3 + 1], positions[i1 * 3 + 2]);
    const p2 = new Vector3(positions[i2 * 3], positions[i2 * 3 + 1], positions[i2 * 3 + 2]);
    const n = Vector3.Cross(p1.subtract(p0), p2.subtract(p0));
    if (n.lengthSquared() > 1e-10) {
      n.normalize();
      avgNormal.addInPlace(n);
    }
    const edges: [number, number][] = [
      [i0, i1],
      [i1, i2],
      [i2, i0],
    ];
    for (const [a, b] of edges) {
      const k = a < b ? `${a}_${b}` : `${b}_${a}`;
      const existing = edgeCounts.get(k);
      if (existing) existing.count += 1;
      else edgeCounts.set(k, { a, b, count: 1 });
    }
  }

  if (avgNormal.lengthSquared() < 1e-10) avgNormal.set(0, 1, 0);
  else avgNormal.normalize();

  // Duplicate vertices used in selected faces
  const vertexMap = new Map<number, number>();
  const getExtrudedVert = (origIdx: number): number => {
    const mapped = vertexMap.get(origIdx);
    if (mapped !== undefined) return mapped;
    const newIdx = positions.length / 3;
    positions.push(
      positions[origIdx * 3] + avgNormal.x * distance,
      positions[origIdx * 3 + 1] + avgNormal.y * distance,
      positions[origIdx * 3 + 2] + avgNormal.z * distance
    );
    uvs.push(uvs[origIdx * 2], uvs[origIdx * 2 + 1]);
    vertexMap.set(origIdx, newIdx);
    return newIdx;
  };

  // Remap selected faces to new extruded vertices
  for (const f of faceSet) {
    indices[f * 3] = getExtrudedVert(indices[f * 3]);
    indices[f * 3 + 1] = getExtrudedVert(indices[f * 3 + 1]);
    indices[f * 3 + 2] = getExtrudedVert(indices[f * 3 + 2]);
  }

  // Create side walls for boundary edges
  for (const edge of edgeCounts.values()) {
    if (edge.count === 1) {
      const a0 = edge.a;
      const b0 = edge.b;
      const a1 = vertexMap.get(a0)!;
      const b1 = vertexMap.get(b0)!;
      indices.push(a0, b0, b1);
      indices.push(a0, b1, a1);
    }
  }

  const normals: number[] = [];
  VertexData.ComputeNormals(positions, indices, normals);
  applySerializedGeometry(mesh, { positions, indices, normals, uvs });
  return Array.from(faceSet);
}

/**
 * Insets selected face(s) by scaling vertices toward the face centroid and bridging with rim quads.
 */
export function insetFaces(mesh: Mesh, faceIndices: number[], factor = 0.25): number[] {
  const positions = Array.from(mesh.getVerticesData(VertexBuffer.PositionKind) ?? []);
  const indices = Array.from(mesh.getIndices() ?? []);
  const srcUv = Array.from(mesh.getVerticesData(VertexBuffer.UVKind) ?? []);
  const uvs = srcUv.length === (positions.length / 3) * 2 ? [...srcUv] : new Array((positions.length / 3) * 2).fill(0);

  const targets = faceIndices.filter((f) => f >= 0 && f * 3 + 2 < indices.length);
  if (targets.length === 0) return [];
  const t = Math.max(0.05, Math.min(0.85, factor));

  const newFaceIndices: number[] = [];
  for (const f of targets) {
    const i0 = indices[f * 3];
    const i1 = indices[f * 3 + 1];
    const i2 = indices[f * 3 + 2];
    const cx = (positions[i0 * 3] + positions[i1 * 3] + positions[i2 * 3]) / 3;
    const cy = (positions[i0 * 3 + 1] + positions[i1 * 3 + 1] + positions[i2 * 3 + 1]) / 3;
    const cz = (positions[i0 * 3 + 2] + positions[i1 * 3 + 2] + positions[i2 * 3 + 2]) / 3;

    const createInset = (idx: number): number => {
      const ni = positions.length / 3;
      positions.push(
        positions[idx * 3] + (cx - positions[idx * 3]) * t,
        positions[idx * 3 + 1] + (cy - positions[idx * 3 + 1]) * t,
        positions[idx * 3 + 2] + (cz - positions[idx * 3 + 2]) * t
      );
      uvs.push(uvs[idx * 2], uvs[idx * 2 + 1]);
      return ni;
    };

    const n0 = createInset(i0);
    const n1 = createInset(i1);
    const n2 = createInset(i2);

    // Replace original face with inset center triangle
    indices[f * 3] = n0;
    indices[f * 3 + 1] = n1;
    indices[f * 3 + 2] = n2;
    newFaceIndices.push(f);

    // Bridge rim quads
    indices.push(i0, i1, n1, i0, n1, n0);
    indices.push(i1, i2, n2, i1, n2, n1);
    indices.push(i2, i0, n0, i2, n0, n2);
  }

  const normals: number[] = [];
  VertexData.ComputeNormals(positions, indices, normals);
  applySerializedGeometry(mesh, { positions, indices, normals, uvs });
  return newFaceIndices;
}

/**
 * Bevels vertices/edges slightly by chamfering selected faces outward + inset step.
 */
export function bevelFaces(mesh: Mesh, faceIndices: number[], amount = 0.14): number[] {
  const targets = faceIndices.length > 0 ? faceIndices : [0];
  const inset = insetFaces(mesh, targets, Math.min(0.45, Math.max(0.08, amount * 1.4)));
  return extrudeFaces(mesh, inset, amount * 0.65);
}

/**
 * Deletes specified triangle face indices and compacts unused vertices.
 */
export function deleteFaces(mesh: Mesh, faceIndices: number[]): boolean {
  const positions = Array.from(mesh.getVerticesData(VertexBuffer.PositionKind) ?? []);
  const indices = Array.from(mesh.getIndices() ?? []);
  const srcUv = Array.from(mesh.getVerticesData(VertexBuffer.UVKind) ?? []);
  const uvs = srcUv.length === (positions.length / 3) * 2 ? [...srcUv] : new Array((positions.length / 3) * 2).fill(0);

  const removeSet = new Set(faceIndices);
  const keptIdx: number[] = [];
  for (let f = 0; f < indices.length / 3; f++) {
    if (!removeSet.has(f)) {
      keptIdx.push(indices[f * 3], indices[f * 3 + 1], indices[f * 3 + 2]);
    }
  }
  if (keptIdx.length === 0) return false;

  // Compact vertices
  const remap = new Map<number, number>();
  const nextPos: number[] = [];
  const nextUv: number[] = [];
  const finalIdx: number[] = [];
  for (const oldIdx of keptIdx) {
    let mapped = remap.get(oldIdx);
    if (mapped === undefined) {
      mapped = nextPos.length / 3;
      remap.set(oldIdx, mapped);
      nextPos.push(positions[oldIdx * 3], positions[oldIdx * 3 + 1], positions[oldIdx * 3 + 2]);
      nextUv.push(uvs[oldIdx * 2], uvs[oldIdx * 2 + 1]);
    }
    finalIdx.push(mapped);
  }
  const normals: number[] = [];
  VertexData.ComputeNormals(nextPos, finalIdx, normals);
  applySerializedGeometry(mesh, { positions: nextPos, indices: finalIdx, normals, uvs: nextUv });
  return true;
}

/**
 * Welds duplicate vertices within a spatial threshold.
 */
export function mergeVertices(mesh: Mesh, threshold = 0.001): { before: number; after: number } {
  const positions = Array.from(mesh.getVerticesData(VertexBuffer.PositionKind) ?? []);
  const indices = Array.from(mesh.getIndices() ?? []);
  const srcUv = Array.from(mesh.getVerticesData(VertexBuffer.UVKind) ?? []);
  const uvs = srcUv.length === (positions.length / 3) * 2 ? [...srcUv] : new Array((positions.length / 3) * 2).fill(0);

  const before = positions.length / 3;
  const inv = 1 / Math.max(1e-5, threshold);
  const bucket = new Map<string, number>();
  const remap: number[] = new Array(before);
  const nextPos: number[] = [];
  const nextUv: number[] = [];

  for (let i = 0; i < before; i++) {
    const x = positions[i * 3];
    const y = positions[i * 3 + 1];
    const z = positions[i * 3 + 2];
    const key = `${Math.round(x * inv)}_${Math.round(y * inv)}_${Math.round(z * inv)}`;
    const existing = bucket.get(key);
    if (existing !== undefined) {
      remap[i] = existing;
    } else {
      const ni = nextPos.length / 3;
      bucket.set(key, ni);
      remap[i] = ni;
      nextPos.push(x, y, z);
      nextUv.push(uvs[i * 2], uvs[i * 2 + 1]);
    }
  }

  const nextIdx: number[] = [];
  for (let i = 0; i < indices.length; i += 3) {
    const a = remap[indices[i]];
    const b = remap[indices[i + 1]];
    const c = remap[indices[i + 2]];
    if (a !== b && b !== c && c !== a) {
      nextIdx.push(a, b, c);
    }
  }

  const normals: number[] = [];
  VertexData.ComputeNormals(nextPos, nextIdx, normals);
  applySerializedGeometry(mesh, { positions: nextPos, indices: nextIdx, normals, uvs: nextUv });
  return { before, after: nextPos.length / 3 };
}

/**
 * Laplacian smoothing across mesh vertices (useful for organic sculpting & mesh cleanup).
 */
export function smoothMesh(mesh: Mesh, iterations = 1, factor = 0.45) {
  const positions = Array.from(mesh.getVerticesData(VertexBuffer.PositionKind) ?? []);
  const indices = Array.from(mesh.getIndices() ?? []);
  const vCount = positions.length / 3;
  const neighbors: Set<number>[] = Array.from({ length: vCount }, () => new Set<number>());

  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i], b = indices[i + 1], c = indices[i + 2];
    neighbors[a].add(b); neighbors[a].add(c);
    neighbors[b].add(a); neighbors[b].add(c);
    neighbors[c].add(a); neighbors[c].add(b);
  }

  const next = [...positions];
  for (let it = 0; it < iterations; it++) {
    for (let v = 0; v < vCount; v++) {
      const nb = neighbors[v];
      if (nb.size === 0) continue;
      let sx = 0, sy = 0, sz = 0;
      for (const n of nb) {
        sx += positions[n * 3];
        sy += positions[n * 3 + 1];
        sz += positions[n * 3 + 2];
      }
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

/**
 * Translates specific vertex indices by a local delta vector.
 */
export function translateVertices(mesh: Mesh, vertexIndices: number[], delta: Vec3) {
  const positions = mesh.getVerticesData(VertexBuffer.PositionKind);
  if (!positions) return;
  const arr = new Float32Array(positions);
  for (const v of vertexIndices) {
    if (v * 3 + 2 < arr.length) {
      arr[v * 3] += delta.x;
      arr[v * 3 + 1] += delta.y;
      arr[v * 3 + 2] += delta.z;
    }
  }
  mesh.updateVerticesData(VertexBuffer.PositionKind, arr, true);
  recalculateNormals(mesh);
}

/**
 * Performs genuine Boolean CSG (Union / Subtract / Intersect) between two meshes.
 */
export function performBooleanCSG(
  meshA: Mesh,
  meshB: Mesh,
  operation: 'union' | 'subtract' | 'intersect',
  resultName: string
): Mesh {
  meshA.computeWorldMatrix(true);
  meshB.computeWorldMatrix(true);
  const csgA = CSG.FromMesh(meshA);
  const csgB = CSG.FromMesh(meshB);
  const result =
    operation === 'union'
      ? csgA.union(csgB)
      : operation === 'subtract'
        ? csgA.subtract(csgB)
        : csgA.intersect(csgB);

  const out = result.toMesh(resultName, meshA.material, meshA.getScene(), false);
  out.receiveShadows = true;
  ensureEditableMesh(out);
  return out;
}
