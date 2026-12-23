import { Bone, Color3, CreateLines, CreateSphere, Mesh, type Scene, Skeleton, StandardMaterial, Vector3, VertexBuffer } from '@babylonjs/core';
import type { BoneInfo, Vec3 } from '@/src/lib/types/studio';

export class CharacterEngine {
  private scene: Scene;
  private jointVisuals: Array<{ bone: Bone; sphere: Mesh }> = [];
  private boneLines: Mesh[] = [];
  private rigVisible = false;
  private selectedBoneName: string | null = null;
  private jointMat: StandardMaterial | null = null;
  private selectedJointMat: StandardMaterial | null = null;

  constructor(scene: Scene) { this.scene = scene; }

  private ensureMats() {
    if (!this.jointMat || this.jointMat.isFrozen) {
      this.jointMat = new StandardMaterial('__motive_joint_mat__', this.scene);
      this.jointMat.emissiveColor = new Color3(0.45, 0.72, 0.98); this.jointMat.disableLighting = true;
    }
    if (!this.selectedJointMat || this.selectedJointMat.isFrozen) {
      this.selectedJointMat = new StandardMaterial('__motive_joint_sel_mat__', this.scene);
      this.selectedJointMat.emissiveColor = new Color3(0.98, 0.72, 0.25); this.selectedJointMat.disableLighting = true;
    }
  }

  syncImportedSkeletons() { if (this.rigVisible) this.rebuildRigVisuals(); }

  createBipedSkeleton(name = 'HumanoidRig', origin: Vec3 = { x: 0, y: 0, z: 0 }): Skeleton {
    const skel = new Skeleton(name, `skel_${Math.random().toString(36).slice(2, 8)}`, this.scene);
    const mk = (bn: string, parent: Bone | null, p: [number, number, number]) => { const b = new Bone(bn, skel, parent); b.setPosition(new Vector3(p[0], p[1], p[2])); return b; };
    const root = mk('Root', null, [origin.x, origin.y + 1.0, origin.z]);
    const spine = mk('Spine', root, [0, 0.25, 0]);
    const chest = mk('Chest', spine, [0, 0.35, 0]);
    mk('Head', mk('Neck', chest, [0, 0.25, 0]), [0, 0.2, 0]);
    mk('LeftHand', mk('LeftElbow', mk('LeftShoulder', chest, [-0.22, 0.16, 0]), [-0.32, -0.05, 0]), [-0.28, -0.04, 0]);
    mk('RightHand', mk('RightElbow', mk('RightShoulder', chest, [0.22, 0.16, 0]), [0.32, -0.05, 0]), [0.28, -0.04, 0]);
    mk('LeftFoot', mk('LeftKnee', mk('LeftHip', root, [-0.14, -0.06, 0]), [0, -0.45, 0]), [0, -0.45, 0.08]);
    mk('RightFoot', mk('RightKnee', mk('RightHip', root, [0.14, -0.06, 0]), [0, -0.45, 0]), [0, -0.45, 0.08]);
    this.rigVisible = true; this.rebuildRigVisuals(); return skel;
  }

  autoBindMeshToSkeleton(mesh: Mesh, skeleton: Skeleton): number {
    const pos = mesh.getVerticesData(VertexBuffer.PositionKind);
    if (!pos || skeleton.bones.length === 0) return 0;
    const vCount = pos.length / 3;
    const idxs = new Float32Array(vCount * 4), wts = new Float32Array(vCount * 4);
    const bPos = skeleton.bones.map((b) => b.getAbsolutePosition());
    mesh.computeWorldMatrix(true); const wm = mesh.getWorldMatrix();
    for (let i = 0; i < vCount; i++) {
      const wp = Vector3.TransformCoordinates(new Vector3(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]), wm);
      const ranked = bPos.map((bp, idx) => ({ idx, d: Math.max(0.01, Vector3.Distance(wp, bp)) })).sort((a, b) => a.d - b.d).slice(0, 2);
      const i0 = 1 / (ranked[0].d ** 2), i1 = ranked[1] ? 1 / (ranked[1].d ** 2) : 0, sum = i0 + i1;
      idxs[i * 4] = ranked[0].idx; idxs[i * 4 + 1] = ranked[1]?.idx ?? 0;
      wts[i * 4] = i0 / sum; wts[i * 4 + 1] = i1 / sum;
    }
    mesh.setVerticesData(VertexBuffer.MatricesIndicesKind, idxs, true);
    mesh.setVerticesData(VertexBuffer.MatricesWeightsKind, wts, true);
    mesh.skeleton = skeleton; return vCount;
  }

  listBones(): BoneInfo[] {
    const out: BoneInfo[] = [];
    for (const skel of this.scene.skeletons) {
      skel.bones.forEach((b, idx) => {
        const p = b.getPosition(), r = b.getRotation();
        out.push({ id: `${skel.id}::${b.name}`, name: b.name, skeletonName: skel.name, parentName: b.getParent()?.name ?? null, position: { x: p.x, y: p.y, z: p.z }, rotation: { x: r.x, y: r.y, z: r.z }, index: idx });
      });
    }
    return out;
  }

  findBone(name: string): Bone | null {
    for (const s of this.scene.skeletons) { const b = s.bones.find((x) => x.name === name); if (b) return b; }
    return null;
  }

  setBoneTransform(name: string, rotation?: Partial<Vec3>, position?: Partial<Vec3>): boolean {
    const b = this.findBone(name); if (!b) return false;
    if (rotation) { const r = b.getRotation(); b.setRotation(new Vector3(rotation.x ?? r.x, rotation.y ?? r.y, rotation.z ?? r.z)); }
    if (position) { const p = b.getPosition(); b.setPosition(new Vector3(position.x ?? p.x, position.y ?? p.y, position.z ?? p.z)); }
    this.updateRigVisualPositions(); return true;
  }

  resetAllPoses() { for (const s of this.scene.skeletons) s.returnToRest(); this.updateRigVisualPositions(); }
  setRigVisible(v: boolean) { this.rigVisible = v; if (v) this.rebuildRigVisuals(); else this.clearVisuals(); }
  setSelectedBone(name: string | null) {
    this.selectedBoneName = name; this.ensureMats();
    for (const jv of this.jointVisuals) jv.sphere.material = jv.bone.name === name ? this.selectedJointMat! : this.jointMat!;
  }

  rebuildRigVisuals() {
    this.clearVisuals(); if (!this.rigVisible) return; this.ensureMats();
    for (const skel of this.scene.skeletons) {
      for (const bone of skel.bones) {
        const s = CreateSphere(`__bone_${bone.name}`, { diameter: 0.09, segments: 8 }, this.scene);
        s.material = bone.name === this.selectedBoneName ? this.selectedJointMat! : this.jointMat!;
        s.position.copyFrom(bone.getAbsolutePosition()); s.isPickable = true; s.renderingGroupId = 2;
        s.metadata = { isBoneMarker: true, boneName: bone.name }; this.jointVisuals.push({ bone, sphere: s });
        const parent = bone.getParent();
        if (parent) {
          const line = CreateLines(`__boneline_${bone.name}`, { points: [parent.getAbsolutePosition(), bone.getAbsolutePosition()], updatable: true }, this.scene);
          line.color = new Color3(0.42, 0.68, 0.98); line.isPickable = false; line.renderingGroupId = 2; line.metadata = { bone, parent };
          this.boneLines.push(line);
        }
      }
    }
  }

  updateRigVisualPositions() {
    if (!this.rigVisible) return;
    for (const jv of this.jointVisuals) if (!jv.sphere.isDisposed()) jv.sphere.position.copyFrom(jv.bone.getAbsolutePosition());
    for (const line of this.boneLines) if (!line.isDisposed() && line.metadata?.bone && line.metadata?.parent) {
      CreateLines(line.name, { points: [line.metadata.parent.getAbsolutePosition(), line.metadata.bone.getAbsolutePosition()], instance: line as never }, this.scene);
    }
  }

  clearVisuals() { for (const jv of this.jointVisuals) jv.sphere.dispose(); for (const l of this.boneLines) l.dispose(); this.jointVisuals = []; this.boneLines = []; }
  dispose() { this.clearVisuals(); this.jointMat?.dispose(); this.selectedJointMat?.dispose(); }
}
