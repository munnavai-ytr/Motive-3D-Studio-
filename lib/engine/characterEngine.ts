import {
  Bone,
  Color3,
  CreateLines,
  CreateSphere,
  Mesh,
  type Scene,
  Skeleton,
  StandardMaterial,
  Vector3,
  VertexBuffer,
} from '@babylonjs/core';
import type { BoneInfo, Vec3 } from '@/lib/types/studio';

interface JointVisual {
  bone: Bone;
  sphere: Mesh;
}

export class CharacterEngine {
  private scene: Scene;
  private skeletons: Skeleton[] = [];
  private jointVisuals: JointVisual[] = [];
  private boneLines: Mesh[] = [];
  private rigVisible = false;
  private selectedBoneName: string | null = null;
  private jointMat: StandardMaterial | null = null;
  private selectedJointMat: StandardMaterial | null = null;

  constructor(scene: Scene) {
    this.scene = scene;
  }

  private ensureMaterials() {
    if (!this.jointMat || this.jointMat.isDisposed?.()) {
      this.jointMat = new StandardMaterial('__motive_joint_mat__', this.scene);
      this.jointMat.emissiveColor = new Color3(0.45, 0.72, 0.98);
      this.jointMat.disableLighting = true;
    }
    if (!this.selectedJointMat || this.selectedJointMat.isDisposed?.()) {
      this.selectedJointMat = new StandardMaterial('__motive_joint_sel_mat__', this.scene);
      this.selectedJointMat.emissiveColor = new Color3(0.98, 0.72, 0.25);
      this.selectedJointMat.disableLighting = true;
    }
  }

  syncImportedSkeletons() {
    this.skeletons = this.scene.skeletons.filter((s) => !s.name.startsWith('__'));
    if (this.rigVisible) this.rebuildRigVisuals();
  }

  createBipedSkeleton(name = 'HumanoidRig', origin: Vec3 = { x: 0, y: 0, z: 0 }): Skeleton {
    const id = `skel_${Math.random().toString(36).slice(2, 8)}`;
    const skel = new Skeleton(name, id, this.scene);

    const makeBone = (boneName: string, parent: Bone | null, pos: [number, number, number]) => {
      const b = new Bone(boneName, skel, parent);
      b.setPosition(new Vector3(pos[0], pos[1], pos[2]));
      return b;
    };

    const root = makeBone('Root', null, [origin.x, origin.y + 1.0, origin.z]);
    const spine = makeBone('Spine', root, [0, 0.25, 0]);
    const chest = makeBone('Chest', spine, [0, 0.35, 0]);
    const neck = makeBone('Neck', chest, [0, 0.25, 0]);
    makeBone('Head', neck, [0, 0.2, 0]);

    const lShoulder = makeBone('LeftShoulder', chest, [-0.22, 0.16, 0]);
    const lElbow = makeBone('LeftElbow', lShoulder, [-0.32, -0.05, 0]);
    makeBone('LeftHand', lElbow, [-0.28, -0.04, 0]);

    const rShoulder = makeBone('RightShoulder', chest, [0.22, 0.16, 0]);
    const rElbow = makeBone('RightElbow', rShoulder, [0.32, -0.05, 0]);
    makeBone('RightHand', rElbow, [0.28, -0.04, 0]);

    const lHip = makeBone('LeftHip', root, [-0.14, -0.06, 0]);
    const lKnee = makeBone('LeftKnee', lHip, [0, -0.45, 0]);
    makeBone('LeftFoot', lKnee, [0, -0.45, 0.08]);

    const rHip = makeBone('RightHip', root, [0.14, -0.06, 0]);
    const rKnee = makeBone('RightKnee', rHip, [0, -0.45, 0]);
    makeBone('RightFoot', rKnee, [0, -0.45, 0.08]);

    this.skeletons = this.scene.skeletons.slice();
    this.rigVisible = true;
    this.rebuildRigVisuals();
    return skel;
  }

  /**
   * Distance-based automatic skin binding (attaches skeleton & computes nearest-bone weights).
   * Explicitly labeled as starter auto-weights; imported rigged GLBs retain their authored skinning.
   */
  autoBindMeshToSkeleton(mesh: Mesh, skeleton: Skeleton): number {
    const pos = mesh.getVerticesData(VertexBuffer.PositionKind);
    if (!pos || skeleton.bones.length === 0) return 0;
    const vCount = pos.length / 3;
    const matricesIndices = new Float32Array(vCount * 4);
    const matricesWeights = new Float32Array(vCount * 4);
    const bonePositions = skeleton.bones.map((b) => b.getAbsolutePosition());

    mesh.computeWorldMatrix(true);
    const worldMat = mesh.getWorldMatrix();

    for (let i = 0; i < vCount; i++) {
      const wp = Vector3.TransformCoordinates(
        new Vector3(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]),
        worldMat
      );
      const ranked = bonePositions
        .map((bp, idx) => ({ idx, dist: Math.max(0.01, Vector3.Distance(wp, bp)) }))
        .sort((a, b) => a.dist - b.dist)
        .slice(0, 2);

      const inv0 = 1 / (ranked[0].dist * ranked[0].dist);
      const inv1 = ranked[1] ? 1 / (ranked[1].dist * ranked[1].dist) : 0;
      const total = inv0 + inv1;

      matricesIndices[i * 4] = ranked[0].idx;
      matricesIndices[i * 4 + 1] = ranked[1]?.idx ?? 0;
      matricesIndices[i * 4 + 2] = 0;
      matricesIndices[i * 4 + 3] = 0;

      matricesWeights[i * 4] = inv0 / total;
      matricesWeights[i * 4 + 1] = inv1 / total;
      matricesWeights[i * 4 + 2] = 0;
      matricesWeights[i * 4 + 3] = 0;
    }

    mesh.setVerticesData(VertexBuffer.MatricesIndicesKind, matricesIndices, true);
    mesh.setVerticesData(VertexBuffer.MatricesWeightsKind, matricesWeights, true);
    mesh.skeleton = skeleton;
    return vCount;
  }

  listBones(): BoneInfo[] {
    const out: BoneInfo[] = [];
    for (const skel of this.scene.skeletons) {
      skel.bones.forEach((b, idx) => {
        const pos = b.getPosition();
        const rot = b.getRotation();
        out.push({
          id: `${skel.id}::${b.name}`,
          name: b.name,
          skeletonName: skel.name,
          parentName: b.getParent()?.name ?? null,
          position: { x: pos.x, y: pos.y, z: pos.z },
          rotation: { x: rot.x, y: rot.y, z: rot.z },
          index: idx,
        });
      });
    }
    return out;
  }

  findBone(name: string): Bone | null {
    for (const skel of this.scene.skeletons) {
      const b = skel.bones.find((bone) => bone.name === name);
      if (b) return b;
    }
    return null;
  }

  setBoneTransform(name: string, rotation?: Partial<Vec3>, position?: Partial<Vec3>): boolean {
    const bone = this.findBone(name);
    if (!bone) return false;
    if (rotation) {
      const r = bone.getRotation();
      bone.setRotation(new Vector3(rotation.x ?? r.x, rotation.y ?? r.y, rotation.z ?? r.z));
    }
    if (position) {
      const p = bone.getPosition();
      bone.setPosition(new Vector3(position.x ?? p.x, position.y ?? p.y, position.z ?? p.z));
    }
    this.updateRigVisualPositions();
    return true;
  }

  resetAllPoses() {
    for (const skel of this.scene.skeletons) {
      skel.returnToRest();
    }
    this.updateRigVisualPositions();
  }

  setRigVisible(visible: boolean) {
    this.rigVisible = visible;
    if (visible) this.rebuildRigVisuals();
    else this.clearVisuals();
  }

  setSelectedBone(boneName: string | null) {
    this.selectedBoneName = boneName;
    this.ensureMaterials();
    for (const jv of this.jointVisuals) {
      jv.sphere.material =
        jv.bone.name === boneName ? this.selectedJointMat! : this.jointMat!;
    }
  }

  rebuildRigVisuals() {
    this.clearVisuals();
    if (!this.rigVisible) return;
    this.ensureMaterials();

    for (const skel of this.scene.skeletons) {
      for (const bone of skel.bones) {
        const s = CreateSphere(`__bone_${bone.name}`, { diameter: 0.09, segments: 8 }, this.scene);
        s.material = bone.name === this.selectedBoneName ? this.selectedJointMat! : this.jointMat!;
        s.position.copyFrom(bone.getAbsolutePosition());
        s.isPickable = true;
        s.renderingGroupId = 2;
        s.metadata = { isBoneMarker: true, boneName: bone.name };
        this.jointVisuals.push({ bone, sphere: s });

        const parent = bone.getParent();
        if (parent) {
          const line = CreateLines(
            `__boneline_${bone.name}`,
            { points: [parent.getAbsolutePosition(), bone.getAbsolutePosition()], updatable: true },
            this.scene
          );
          line.color = new Color3(0.42, 0.68, 0.98);
          line.isPickable = false;
          line.renderingGroupId = 2;
          line.metadata = { bone, parent };
          this.boneLines.push(line);
        }
      }
    }
  }

  updateRigVisualPositions() {
    if (!this.rigVisible) return;
    for (const jv of this.jointVisuals) {
      if (!jv.sphere.isDisposed()) {
        jv.sphere.position.copyFrom(jv.bone.getAbsolutePosition());
      }
    }
    for (const line of this.boneLines) {
      if (!line.isDisposed() && line.metadata?.bone && line.metadata?.parent) {
        CreateLines(
          line.name,
          {
            points: [line.metadata.parent.getAbsolutePosition(), line.metadata.bone.getAbsolutePosition()],
            instance: line as never,
          },
          this.scene
        );
      }
    }
  }

  clearVisuals() {
    for (const jv of this.jointVisuals) jv.sphere.dispose();
    for (const l of this.boneLines) l.dispose();
    this.jointVisuals = [];
    this.boneLines = [];
  }

  dispose() {
    this.clearVisuals();
    this.jointMat?.dispose();
    this.selectedJointMat?.dispose();
  }
}
