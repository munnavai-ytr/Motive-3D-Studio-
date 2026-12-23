import {
  AbstractMesh, ArcRotateCamera, Color3, Color4, CreateBox, CreateCapsule, CreateCylinder,
  CreateGround, CreateLines, CreatePlane, CreateSphere, CreateTorus, DirectionalLight, Engine,
  GizmoManager, HemisphericLight, HighlightLayer, type Light, Mesh, PointLight, PointerEventTypes,
  Scene, ShadowGenerator, SpotLight, StandardMaterial, TransformNode, Vector3, VertexBuffer,
} from '@babylonjs/core';
import type {
  CameraPreset, EditSelectionMode, EnvironmentSettings, GraphicsSettings, LightType, MaterialRecord,
  PrimitiveParams, PrimitiveType, SceneData, SceneObjectRecord, SculptSettings, TransformData,
  TransformTool, Vec3, ViewportShading, WorkspaceMode,
} from '@/src/lib/types/studio';
import { AnimationEngine } from './animationEngine';
import { CharacterEngine } from './characterEngine';
import { HistoryManager } from './historyManager';
import {
  applySerializedGeometry, bevelFaces, deleteFaces, ensureEditableMesh, extrudeFaces, flipNormals,
  insetFaces, mergeVertices, performBooleanCSG, recalculateNormals, serializeMeshGeometry,
  smoothMesh, subdivideMesh, translateVertices,
} from './meshEditor';
import { MaterialEngine } from './materialEngine';
import { SculptEngine } from './sculptEngine';
import { captureThumbnail, exportSceneAs, type ExportFormat, importModelFile, renderSnapshotPNG } from './ioEngine';

export interface SceneSnapshotCallback {
  onObjectsChanged: (objects: SceneObjectRecord[]) => void;
  onMaterialsChanged: (materials: MaterialRecord[]) => void;
  onSelectionChanged: (ids: string[]) => void;
  onEditSelectionChanged: (mode: EditSelectionMode, indices: number[]) => void;
  onFrameChanged: (frame: number) => void;
  onBonesChanged: () => void;
  onContextLost: (lost: boolean) => void;
  onBackendDetected: (backend: 'WebGL2' | 'WebGPU' | 'WebGL') => void;
  onStatsUpdated: (stats: { fps: number; vertices: number; triangles: number; drawCalls: number }) => void;
  onDirty: () => void;
}

const isInternalNode = (name: string) =>
  name.startsWith('__motive_') || name.startsWith('__edit_') || name.startsWith('__bone_') || name.startsWith('__boneline_');
const round3 = (n: number) => Math.round(n * 1000) / 1000;

export class SceneEngine {
  readonly canvas: HTMLCanvasElement;
  readonly engine: Engine;
  readonly scene: Scene;
  readonly camera: ArcRotateCamera;
  readonly gizmoManager: GizmoManager;
  readonly highlightLayer: HighlightLayer;
  readonly materialEngine: MaterialEngine;
  readonly sculptEngine: SculptEngine;
  readonly characterEngine: CharacterEngine;
  readonly animationEngine: AnimationEngine;
  readonly history: HistoryManager;

  private callbacks: SceneSnapshotCallback;
  private gridMesh: Mesh | null = null;
  private axesLines: Mesh[] = [];
  private shadowGenerator: ShadowGenerator | null = null;
  private hemiLight: HemisphericLight | null = null;
  private objectRecords = new Map<string, SceneObjectRecord>();
  private sceneNodes = new Map<string, TransformNode | AbstractMesh | Light>();
  private selectedIds: string[] = [];
  private workspaceMode: WorkspaceMode = 'object';
  private transformTool: TransformTool = 'move';
  private shading: ViewportShading = 'material';
  private editMode: EditSelectionMode = 'face';
  private selectedEditIndices: number[] = [];
  private editVertexMarkers: Mesh[] = [];
  private sculptSettings: SculptSettings = { brush: 'draw', radius: 0.45, strength: 0.65, falloff: 'smooth', symmetry: 'none', invert: false, smoothIntensity: 0.6, showMask: false };
  private isSculpting = false;
  private dragStartTransform: { id: string; transform: TransformData } | null = null;
  private gizmosHooked = false;
  private environment: EnvironmentSettings = { backgroundColor: '#12151C', showGrid: true, showAxes: true, ambientIntensity: 0.65, fogEnabled: false, fogDensity: 0.02, exposure: 1.15, toneMapping: true, shadowsEnabled: true };
  private activeProjectId = '';
  private activeSceneId = '';
  private disposed = false;
  private statsTimer = 0;

  constructor(canvas: HTMLCanvasElement, callbacks: SceneSnapshotCallback, settings?: GraphicsSettings) {
    this.canvas = canvas;
    this.callbacks = callbacks;
    this.engine = new Engine(canvas, settings?.antiAliasing ?? true, {
      preserveDrawingBuffer: true, stencil: true, adaptToDeviceRatio: true,
      powerPreference: settings?.performanceMode ? 'low-power' : 'high-performance',
    });
    if (settings?.pixelRatio) this.engine.setHardwareScalingLevel(1 / Math.max(0.75, Math.min(2, settings.pixelRatio)));
    callbacks.onBackendDetected(this.engine.webGLVersion >= 2 ? 'WebGL2' : 'WebGL');

    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.callbacks.onContextLost(true); });
    canvas.addEventListener('webglcontextrestored', () => this.callbacks.onContextLost(false));

    this.scene = new Scene(this.engine);
    this.scene.clearColor = Color4.FromHexString('#12151CFF');
    this.scene.imageProcessingConfiguration.exposure = 1.15;
    this.scene.imageProcessingConfiguration.toneMappingEnabled = true;

    this.camera = new ArcRotateCamera('__motive_camera__', -Math.PI / 3.2, Math.PI / 2.7, 7.5, new Vector3(0, 0.8, 0), this.scene);
    this.camera.attachControl(canvas, true);
    this.camera.wheelPrecision = 30; this.camera.pinchPrecision = 40; this.camera.panningSensibility = 450;
    this.camera.minZ = 0.05; this.camera.maxZ = 400; this.camera.lowerRadiusLimit = 0.5; this.camera.upperRadiusLimit = 120;
    this.camera.useNaturalPinchZoom = true;

    this.highlightLayer = new HighlightLayer('__motive_highlight__', this.scene);
    this.highlightLayer.blurHorizontalSize = 0.45; this.highlightLayer.blurVerticalSize = 0.45;

    this.gizmoManager = new GizmoManager(this.scene);
    this.gizmoManager.usePointerToAttachGizmos = false;

    this.materialEngine = new MaterialEngine(this.scene);
    this.sculptEngine = new SculptEngine(this.scene);
    this.characterEngine = new CharacterEngine(this.scene);
    this.animationEngine = new AnimationEngine(this.scene);
    this.animationEngine.setFrameListener((f) => this.callbacks.onFrameChanged(f));
    this.history = new HistoryManager();

    this.buildGridAndAxes();
    this.setupPointerInteractions();

    this.engine.runRenderLoop(() => {
      if (this.disposed) return;
      const now = performance.now();
      this.animationEngine.tick(now);
      if (this.workspaceMode === 'character') this.characterEngine.updateRigVisualPositions();
      this.scene.render();
      if (now - this.statsTimer > 800) { this.statsTimer = now; this.emitStats(); }
    });

    this.handleResize = this.handleResize.bind(this);
    window.addEventListener('resize', this.handleResize);
  }

  handleResize() {
    if (!this.disposed && this.canvas.clientWidth > 0 && this.canvas.clientHeight > 0) this.engine.resize();
  }

  private emitStats() {
    let vertices = 0, triangles = 0;
    for (const m of this.scene.meshes) {
      if (isInternalNode(m.name) || !m.isVisible) continue;
      vertices += m.getTotalVertices(); triangles += Math.floor(m.getTotalIndices() / 3);
    }
    this.callbacks.onStatsUpdated({ fps: Math.round(this.engine.getFps()), vertices, triangles, drawCalls: this.scene.getActiveMeshes().length });
  }

  private buildGridAndAxes() {
    const size = 20, step = 1;
    const gridParent = CreateGround('__motive_grid_base__', { width: size, height: size }, this.scene);
    gridParent.visibility = 0; gridParent.isPickable = false; this.gridMesh = gridParent;
    let idx = 0;
    for (let i = -size / 2; i <= size / 2; i += step) {
      for (const pts of [[new Vector3(i, 0, -size / 2), new Vector3(i, 0, size / 2)], [new Vector3(-size / 2, 0, i), new Vector3(size / 2, 0, i)]]) {
        const l = CreateLines(`__motive_grid_${idx++}`, { points: pts }, this.scene);
        const center = (pts[0].x === 0 && pts[1].x === 0) || (pts[0].z === 0 && pts[1].z === 0);
        l.color = center ? new Color3(0.28, 0.34, 0.44) : new Color3(0.18, 0.21, 0.26);
        l.isPickable = false; l.parent = gridParent;
      }
    }
    const ax = CreateLines('__motive_axis_x', { points: [new Vector3(-10, 0.005, 0), new Vector3(10, 0.005, 0)] }, this.scene); ax.color = new Color3(0.86, 0.28, 0.28); ax.isPickable = false;
    const ay = CreateLines('__motive_axis_y', { points: [new Vector3(0, 0, 0), new Vector3(0, 4, 0)] }, this.scene); ay.color = new Color3(0.32, 0.78, 0.44); ay.isPickable = false;
    const az = CreateLines('__motive_axis_z', { points: [new Vector3(0, 0.005, -10), new Vector3(0, 0.005, 10)] }, this.scene); az.color = new Color3(0.26, 0.56, 0.96); az.isPickable = false;
    this.axesLines = [ax, ay, az];
  }

  private setupPointerInteractions() {
    this.scene.onPointerObservable.add((pi) => {
      const evt = pi.event as PointerEvent;
      if (this.workspaceMode === 'sculpt') {
        const primary = this.getSelectedMesh(); if (!primary) return;
        if (pi.type === PointerEventTypes.POINTERDOWN && evt.button === 0) {
          const pick = this.scene.pick(this.scene.pointerX, this.scene.pointerY, (m) => m === primary);
          if (pick?.hit && pick.pickedPoint && pick.getNormal(true)) {
            this.isSculpting = true; this.camera.detachControl();
            this.sculptEngine.beginStroke(primary, pick.pickedPoint, this.sculptSettings);
            this.sculptEngine.applyDab(primary, pick.pickedPoint, pick.getNormal(true)!, this.sculptSettings);
            this.sculptEngine.updateCursor(pick.pickedPoint, pick.getNormal(true)!, this.sculptSettings.radius, true);
          }
        } else if (pi.type === PointerEventTypes.POINTERMOVE) {
          const pick = this.scene.pick(this.scene.pointerX, this.scene.pointerY, (m) => m === primary);
          if (pick?.hit && pick.pickedPoint && pick.getNormal(true)) {
            this.sculptEngine.updateCursor(pick.pickedPoint, pick.getNormal(true)!, this.sculptSettings.radius, true);
            if (this.isSculpting) this.sculptEngine.applyDab(primary, pick.pickedPoint, pick.getNormal(true)!, this.sculptSettings);
          } else if (!this.isSculpting) this.sculptEngine.hideCursor();
        } else if (pi.type === PointerEventTypes.POINTERUP && this.isSculpting) {
          this.isSculpting = false; this.camera.attachControl(this.canvas, true);
          const stroke = this.sculptEngine.endStroke();
          if (stroke) {
            const { mesh, before, after } = stroke; const id = mesh.id;
            this.syncMeshRecordStats(id, mesh);
            this.history.push({
              label: `Sculpt (${this.sculptSettings.brush}) on ${mesh.name}`, source: 'sculpt',
              undo: () => { mesh.updateVerticesData(VertexBuffer.PositionKind, new Float32Array(before), true); recalculateNormals(mesh); this.syncMeshRecordStats(id, mesh); },
              redo: () => { mesh.updateVerticesData(VertexBuffer.PositionKind, new Float32Array(after), true); recalculateNormals(mesh); this.syncMeshRecordStats(id, mesh); },
            });
            this.callbacks.onDirty();
          }
        }
        return;
      }

      if (pi.type === PointerEventTypes.POINTERTAP) {
        const pick = this.scene.pick(this.scene.pointerX, this.scene.pointerY, (m) => {
          if (m.metadata?.isBoneMarker && this.workspaceMode === 'character') return true;
          if (m.metadata?.isEditMarker && this.workspaceMode === 'edit') return true;
          return !isInternalNode(m.name) && m.isPickable;
        });
        if (this.workspaceMode === 'character' && pick?.pickedMesh?.metadata?.isBoneMarker) {
          this.characterEngine.setSelectedBone(pick.pickedMesh.metadata.boneName as string); this.callbacks.onBonesChanged(); return;
        }
        if (this.workspaceMode === 'edit') {
          if (pick?.pickedMesh?.metadata?.isEditMarker) { this.toggleEditIndex(pick.pickedMesh.metadata.vertexIndex as number, evt.shiftKey); return; }
          if (pick?.hit && pick.pickedMesh === this.getSelectedMesh() && pick.faceId !== undefined && this.editMode === 'face') { this.toggleEditIndex(pick.faceId, evt.shiftKey); return; }
        }
        if (pick?.hit && pick.pickedMesh && !isInternalNode(pick.pickedMesh.name)) {
          const rec = this.objectRecords.get(pick.pickedMesh.id);
          if (rec && !rec.locked) this.selectObject(pick.pickedMesh.id, evt.shiftKey);
        }
      }
    });
  }

  private hookGizmoUndo(gizmo: { onDragStartObservable: { add: (cb: () => void) => unknown }; onDragEndObservable: { add: (cb: () => void) => unknown } } | null | undefined, label: string) {
    if (!gizmo) return;
    gizmo.onDragStartObservable.add(() => {
      const id = this.selectedIds[0], rec = id ? this.objectRecords.get(id) : undefined;
      if (id && rec) this.dragStartTransform = { id, transform: structuredClone(rec.transform) };
    });
    gizmo.onDragEndObservable.add(() => {
      if (!this.dragStartTransform) return;
      const { id, transform: before } = this.dragStartTransform; this.dragStartTransform = null;
      const node = this.sceneNodes.get(id), rec = this.objectRecords.get(id);
      if (!node || !rec || !(node instanceof TransformNode)) return;
      const after = this.readNodeTransform(node); rec.transform = structuredClone(after); this.emitObjects();
      this.history.push({ label: `${label} ${rec.name}`, source: 'manual', undo: () => this.applyTransformInternal(id, before), redo: () => this.applyTransformInternal(id, after) });
      this.callbacks.onDirty();
    });
  }

  clearSceneObjects() {
    this.gizmoManager.attachToNode(null); this.highlightLayer.removeAllMeshes();
    this.clearEditMarkers(); this.characterEngine.clearVisuals();
    for (const node of this.sceneNodes.values()) node.dispose();
    this.sceneNodes.clear(); this.objectRecords.clear(); this.selectedIds = []; this.selectedEditIndices = [];
    for (const l of [...this.scene.lights]) l.dispose();
    for (const s of [...this.scene.skeletons]) s.dispose();
    this.shadowGenerator?.dispose(); this.shadowGenerator = null; this.hemiLight = null;
  }

  loadSceneData(data: SceneData) {
    this.activeProjectId = data.projectId; this.activeSceneId = data.id;
    this.clearSceneObjects(); this.history.clear();
    this.applyEnvironment(data.environment);
    this.camera.alpha = data.camera.alpha; this.camera.beta = data.camera.beta; this.camera.radius = data.camera.radius;
    this.camera.fov = data.camera.fov; this.camera.setTarget(new Vector3(data.camera.target.x, data.camera.target.y, data.camera.target.z));
    this.setCameraProjection(data.camera.mode);
    for (const mat of data.materials) this.materialEngine.applyRecord(mat);
    this.callbacks.onMaterialsChanged(this.materialEngine.listRecords());
    for (const obj of data.objects) this.instantiateRecord(obj);
    for (const obj of data.objects) if (obj.parentId) { const c = this.sceneNodes.get(obj.id), p = this.sceneNodes.get(obj.parentId); if (c && p && c !== p) c.parent = p as TransformNode; }
    const clip = data.animations.find((a) => a.id === data.activeAnimationId) ?? data.animations[0] ?? null;
    this.animationEngine.setClip(clip);
    this.applyShading(this.shading); this.emitObjects(); this.emitStats();
    const first = data.objects.find((o) => o.type === 'mesh');
    if (first) this.selectObject(first.id, false);
  }

  exportSceneData(): SceneData {
    const objects: SceneObjectRecord[] = [];
    for (const [id, rec] of this.objectRecords.entries()) {
      const node = this.sceneNodes.get(id), copy = structuredClone(rec);
      if (node instanceof TransformNode) copy.transform = this.readNodeTransform(node);
      if (node instanceof Mesh && !node.isDisposed()) {
        copy.vertexCount = node.getTotalVertices(); copy.triangleCount = Math.floor(node.getTotalIndices() / 3);
        if (copy.metadata?.geometryDirty) copy.geometry = serializeMeshGeometry(node);
      }
      objects.push(copy);
    }
    const activeClip = this.animationEngine.getClip();
    return {
      id: this.activeSceneId, projectId: this.activeProjectId, objects, materials: this.materialEngine.listRecords(),
      animations: activeClip ? [activeClip] : [], activeAnimationId: activeClip?.id ?? null,
      camera: { mode: this.camera.mode === ArcRotateCamera.ORTHOGRAPHIC_CAMERA ? 'orthographic' : 'perspective', fov: this.camera.fov, alpha: this.camera.alpha, beta: this.camera.beta, radius: this.camera.radius, target: { x: this.camera.target.x, y: this.camera.target.y, z: this.camera.target.z }, preset: 'perspective' },
      environment: structuredClone(this.environment),
    };
  }

  private instantiateRecord(rec: SceneObjectRecord) {
    this.objectRecords.set(rec.id, structuredClone(rec));
    if (rec.type === 'light') { const l = this.createLightInstance(rec); this.sceneNodes.set(rec.id, l); return l; }
    if (rec.type === 'group') { const g = new TransformNode(rec.name, this.scene); g.id = rec.id; this.applyNodeTransform(g, rec.transform); g.setEnabled(rec.visible); this.sceneNodes.set(rec.id, g); return g; }
    const mesh = this.createPrimitiveMesh(rec.id, rec.name, rec.primitiveType ?? 'cube', rec.primitiveParams);
    if (rec.geometry) applySerializedGeometry(mesh, rec.geometry);
    this.applyNodeTransform(mesh, rec.transform); mesh.isVisible = rec.visible; mesh.receiveShadows = true;
    if (rec.materialId) { const mat = this.materialEngine.getMaterial(rec.materialId); if (mat) mesh.material = mat; }
    if (this.shadowGenerator) this.shadowGenerator.addShadowCaster(mesh);
    rec.vertexCount = mesh.getTotalVertices(); rec.triangleCount = Math.floor(mesh.getTotalIndices() / 3);
    this.objectRecords.set(rec.id, { ...rec }); this.sceneNodes.set(rec.id, mesh); return mesh;
  }

  private createPrimitiveMesh(id: string, name: string, primitive: PrimitiveType, p?: PrimitiveParams): Mesh {
    const s = p?.size ?? 1.4;
    let m: Mesh;
    switch (primitive) {
      case 'cube': m = CreateBox(name, { width: p?.width ?? s, height: p?.height ?? s, depth: p?.depth ?? s }, this.scene); break;
      case 'sphere': m = CreateSphere(name, { diameter: p?.diameter ?? s, segments: p?.segments ?? 16 }, this.scene); break;
      case 'uvsphere': m = CreateSphere(name, { diameter: p?.diameter ?? s, segments: p?.segments ?? 24 }, this.scene); break;
      case 'cylinder': m = CreateCylinder(name, { height: p?.height ?? s * 1.2, diameterTop: p?.diameterTop ?? p?.diameter ?? s * 0.85, diameterBottom: p?.diameterBottom ?? p?.diameter ?? s * 0.85, tessellation: p?.tessellation ?? 28 }, this.scene); break;
      case 'cone': m = CreateCylinder(name, { height: p?.height ?? s * 1.3, diameterTop: 0, diameterBottom: p?.diameterBottom ?? p?.diameter ?? s, tessellation: p?.tessellation ?? 28 }, this.scene); break;
      case 'plane': m = CreatePlane(name, { width: p?.width ?? s * 2, height: p?.height ?? s * 2 }, this.scene); m.rotation.x = Math.PI / 2; break;
      case 'torus': m = CreateTorus(name, { diameter: p?.diameter ?? s * 1.1, thickness: p?.thickness ?? s * 0.32, tessellation: p?.tessellation ?? 32 }, this.scene); break;
      case 'capsule': m = CreateCapsule(name, { height: p?.height ?? s * 1.4, radius: p?.radius ?? s * 0.35, tessellation: p?.tessellation ?? 20, subdivisions: p?.subdivisions ?? 10 }, this.scene); break;
      default: m = CreateBox(name, { size: s }, this.scene);
    }
    m.id = id; ensureEditableMesh(m); return m;
  }

  private createLightInstance(rec: SceneObjectRecord): Light {
    const color = Color3.FromHexString(rec.lightColor && /^#[0-9a-fA-F]{6}$/.test(rec.lightColor) ? rec.lightColor : '#FFFFFF');
    const intensity = rec.lightIntensity ?? 1.2;
    const pos = new Vector3(rec.transform.position.x, rec.transform.position.y, rec.transform.position.z);
    if (rec.lightType === 'hemispheric') { const l = new HemisphericLight(rec.name, new Vector3(0, 1, 0), this.scene); l.id = rec.id; l.diffuse = color; l.groundColor = new Color3(0.14, 0.16, 0.2); l.intensity = intensity; l.setEnabled(rec.visible); this.hemiLight = l; return l; }
    if (rec.lightType === 'point') { const l = new PointLight(rec.name, pos, this.scene); l.id = rec.id; l.diffuse = color; l.intensity = intensity; l.setEnabled(rec.visible); return l; }
    if (rec.lightType === 'spot') { const l = new SpotLight(rec.name, pos, new Vector3(-pos.x, -pos.y, -pos.z).normalize(), Math.PI / 3, 2, this.scene); l.id = rec.id; l.diffuse = color; l.intensity = intensity; l.setEnabled(rec.visible); return l; }
    const l = new DirectionalLight(rec.name, new Vector3(-pos.x, -pos.y, -pos.z).normalize(), this.scene); l.id = rec.id; l.position = pos; l.diffuse = color; l.intensity = intensity; l.setEnabled(rec.visible);
    if (rec.castShadows && this.environment.shadowsEnabled) {
      this.shadowGenerator?.dispose();
      const sg = new ShadowGenerator(1024, l); sg.useBlurExponentialShadowMap = true; sg.blurKernel = 16; this.shadowGenerator = sg;
      for (const m of this.scene.meshes) if (!isInternalNode(m.name)) sg.addShadowCaster(m);
    }
    return l;
  }

  private applyNodeTransform(n: TransformNode | AbstractMesh, t: TransformData) {
    n.position.set(t.position.x, t.position.y, t.position.z); n.rotationQuaternion = null;
    n.rotation.set(t.rotation.x, t.rotation.y, t.rotation.z); n.scaling.set(t.scaling.x, t.scaling.y, t.scaling.z);
  }
  private readNodeTransform(n: TransformNode | AbstractMesh): TransformData {
    const r = n.rotationQuaternion ? n.rotationQuaternion.toEulerAngles() : n.rotation;
    return { position: { x: round3(n.position.x), y: round3(n.position.y), z: round3(n.position.z) }, rotation: { x: round3(r.x), y: round3(r.y), z: round3(r.z) }, scaling: { x: round3(n.scaling.x), y: round3(n.scaling.y), z: round3(n.scaling.z) } };
  }
  private applyTransformInternal(id: string, t: TransformData) {
    const node = this.sceneNodes.get(id), rec = this.objectRecords.get(id); if (!node || !rec) return;
    if (node instanceof TransformNode) this.applyNodeTransform(node, t);
    else if (node instanceof PointLight || node instanceof DirectionalLight || node instanceof SpotLight) node.position.set(t.position.x, t.position.y, t.position.z);
    rec.transform = structuredClone(t); this.emitObjects();
  }

  addPrimitive(primitive: PrimitiveType, options?: { name?: string; position?: Vec3; rotation?: Vec3; scaling?: Vec3; params?: PrimitiveParams; materialId?: string; source?: 'manual' | 'ai' }): SceneObjectRecord {
    const id = `obj_${Math.random().toString(36).slice(2, 10)}`;
    const count = Array.from(this.objectRecords.values()).filter((o) => o.primitiveType === primitive).length + 1;
    const labelName = options?.name || `${primitive[0].toUpperCase() + primitive.slice(1)} ${count}`;
    const rec: SceneObjectRecord = {
      id, name: labelName, type: 'mesh', primitiveType: primitive, primitiveParams: options?.params,
      transform: { position: options?.position ?? { x: 0, y: primitive === 'plane' ? 0.01 : 0.7, z: 0 }, rotation: options?.rotation ?? { x: 0, y: 0, z: 0 }, scaling: options?.scaling ?? { x: 1, y: 1, z: 1 } },
      materialId: options?.materialId || this.materialEngine.listRecords()[0]?.id, visible: true, locked: false,
    };
    this.instantiateRecord(rec); this.applyShading(this.shading); this.selectObject(id, false); this.emitObjects(); this.emitStats();
    const saved = structuredClone(this.objectRecords.get(id)!);
    this.history.push({ label: `Add ${labelName}`, source: options?.source ?? 'manual', undo: () => this.deleteObjectInternal(id), redo: () => { this.instantiateRecord(saved); this.emitObjects(); this.emitStats(); } });
    this.callbacks.onDirty(); return saved;
  }

  addLight(lightType: LightType, options?: { name?: string; color?: string; intensity?: number; position?: Vec3; castShadows?: boolean }): SceneObjectRecord {
    const id = `light_${Math.random().toString(36).slice(2, 10)}`;
    const rec: SceneObjectRecord = {
      id, name: options?.name || `${lightType[0].toUpperCase() + lightType.slice(1)} Light`, type: 'light', lightType,
      lightColor: options?.color ?? '#FFFFFF', lightIntensity: options?.intensity ?? (lightType === 'directional' ? 1.8 : 1.0),
      castShadows: options?.castShadows ?? lightType === 'directional',
      transform: { position: options?.position ?? { x: 4, y: 6, z: 4 }, rotation: { x: 0, y: 0, z: 0 }, scaling: { x: 1, y: 1, z: 1 } }, visible: true, locked: false,
    };
    this.instantiateRecord(rec); this.emitObjects(); this.callbacks.onDirty(); return rec;
  }

  addGroup(name = 'New Group'): SceneObjectRecord {
    const id = `grp_${Math.random().toString(36).slice(2, 10)}`;
    const rec: SceneObjectRecord = { id, name, type: 'group', transform: { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, scaling: { x: 1, y: 1, z: 1 } }, visible: true, locked: false };
    this.instantiateRecord(rec); this.emitObjects(); this.callbacks.onDirty(); return rec;
  }

  private deleteObjectInternal(id: string) {
    const node = this.sceneNodes.get(id);
    if (node) { if (node instanceof Mesh) this.highlightLayer.removeMesh(node); if (this.gizmoManager.attachedNode === node) this.gizmoManager.attachToNode(null); node.dispose(); }
    this.sceneNodes.delete(id); this.objectRecords.delete(id);
    this.selectedIds = this.selectedIds.filter((x) => x !== id);
    this.callbacks.onSelectionChanged([...this.selectedIds]); this.emitObjects(); this.emitStats();
  }

  deleteObject(id: string, source: 'manual' | 'ai' = 'manual'): boolean {
    const rec = this.objectRecords.get(id); if (!rec) return false;
    const node = this.sceneNodes.get(id), snap = structuredClone(rec);
    if (node instanceof Mesh) snap.geometry = serializeMeshGeometry(node);
    this.deleteObjectInternal(id);
    this.history.push({ label: `Delete ${snap.name}`, source, undo: () => { this.instantiateRecord(snap); this.emitObjects(); this.emitStats(); }, redo: () => this.deleteObjectInternal(id) });
    this.callbacks.onDirty(); return true;
  }

  duplicateObject(id: string): SceneObjectRecord | null {
    const rec = this.objectRecords.get(id), node = this.sceneNodes.get(id); if (!rec || !node) return null;
    const copy = structuredClone(rec); copy.id = `obj_${Math.random().toString(36).slice(2, 10)}`; copy.name = `${rec.name} Copy`; copy.transform.position.x += 0.9;
    if (node instanceof Mesh) copy.geometry = serializeMeshGeometry(node);
    this.instantiateRecord(copy); this.selectObject(copy.id, false); this.emitObjects(); this.emitStats();
    this.history.push({ label: `Duplicate ${rec.name}`, source: 'manual', undo: () => this.deleteObjectInternal(copy.id), redo: () => { this.instantiateRecord(copy); this.emitObjects(); } });
    this.callbacks.onDirty(); return copy;
  }

  renameObject(id: string, name: string) {
    const rec = this.objectRecords.get(id), node = this.sceneNodes.get(id); if (!rec || !node || !name.trim()) return;
    rec.name = name.trim(); node.name = rec.name; this.emitObjects(); this.callbacks.onDirty();
  }

  setObjectTransform(id: string, transform: Partial<TransformData>, recordUndo = true, source: 'manual' | 'ai' = 'manual') {
    const rec = this.objectRecords.get(id); if (!rec) return;
    const before = structuredClone(rec.transform);
    const after: TransformData = { position: transform.position ? { ...transform.position } : { ...rec.transform.position }, rotation: transform.rotation ? { ...transform.rotation } : { ...rec.transform.rotation }, scaling: transform.scaling ? { ...transform.scaling } : { ...rec.transform.scaling } };
    this.applyTransformInternal(id, after);
    if (recordUndo) this.history.push({ label: `Transform ${rec.name}`, source, undo: () => this.applyTransformInternal(id, before), redo: () => this.applyTransformInternal(id, after) });
    this.callbacks.onDirty();
  }

  setObjectVisibility(id: string, visible: boolean) {
    const rec = this.objectRecords.get(id), node = this.sceneNodes.get(id); if (!rec || !node) return;
    rec.visible = visible; if (node instanceof AbstractMesh) node.isVisible = visible; else node.setEnabled(visible);
    this.emitObjects(); this.callbacks.onDirty();
  }

  setObjectLocked(id: string, locked: boolean) {
    const rec = this.objectRecords.get(id); if (!rec) return;
    rec.locked = locked;
    if (locked && this.selectedIds.includes(id)) { this.selectedIds = this.selectedIds.filter((x) => x !== id); this.updateSelectionVisuals(); }
    this.emitObjects();
  }

  setParent(childId: string, parentId: string | null) {
    const c = this.objectRecords.get(childId), cn = this.sceneNodes.get(childId); if (!c || !cn || childId === parentId) return;
    const pn = parentId ? this.sceneNodes.get(parentId) : null;
    if (cn instanceof TransformNode) cn.setParent(pn instanceof TransformNode ? pn : null);
    c.parentId = parentId; this.emitObjects(); this.callbacks.onDirty();
  }

  alignObjectToGround(id: string) {
    const node = this.sceneNodes.get(id), rec = this.objectRecords.get(id); if (!(node instanceof Mesh) || !rec) return;
    node.computeWorldMatrix(true); const minY = node.getBoundingInfo().boundingBox.minimumWorld.y;
    this.setObjectTransform(id, { position: { ...rec.transform.position, y: rec.transform.position.y - minY } });
  }

  mirrorObject(id: string, axis: 'x' | 'y' | 'z') {
    const rec = this.objectRecords.get(id); if (!rec) return;
    this.setObjectTransform(id, { scaling: { ...rec.transform.scaling, [axis]: rec.transform.scaling[axis] * -1 } });
  }

  updateLightProperties(id: string, props: { color?: string; intensity?: number }) {
    const rec = this.objectRecords.get(id), node = this.sceneNodes.get(id); if (!rec || rec.type !== 'light') return;
    if (props.color) rec.lightColor = props.color; if (props.intensity !== undefined) rec.lightIntensity = props.intensity;
    if (node instanceof HemisphericLight || node instanceof DirectionalLight || node instanceof PointLight || node instanceof SpotLight) {
      if (props.color && /^#[0-9a-fA-F]{6}$/.test(props.color)) node.diffuse = Color3.FromHexString(props.color);
      if (props.intensity !== undefined) node.intensity = props.intensity;
    }
    this.emitObjects(); this.callbacks.onDirty();
  }

  selectObject(id: string | null, additive = false) {
    if (!id) this.selectedIds = [];
    else if (additive) this.selectedIds = this.selectedIds.includes(id) ? this.selectedIds.filter((x) => x !== id) : [...this.selectedIds, id];
    else this.selectedIds = [id];
    this.selectedEditIndices = []; this.updateSelectionVisuals();
    this.callbacks.onSelectionChanged([...this.selectedIds]);
    if (this.workspaceMode === 'edit') this.rebuildEditMarkers();
  }

  private updateSelectionVisuals() {
    this.highlightLayer.removeAllMeshes();
    for (const id of this.selectedIds) { const n = this.sceneNodes.get(id); if (n instanceof Mesh && !n.isDisposed()) this.highlightLayer.addMesh(n, Color3.FromHexString('#3B82F6')); }
    const primary = this.selectedIds.length === 1 ? this.sceneNodes.get(this.selectedIds[0]) : null;
    if (this.workspaceMode === 'object' && this.transformTool !== 'select' && primary instanceof TransformNode) {
      this.gizmoManager.attachToNode(primary);
      this.gizmoManager.positionGizmoEnabled = this.transformTool === 'move';
      this.gizmoManager.rotationGizmoEnabled = this.transformTool === 'rotate';
      this.gizmoManager.scaleGizmoEnabled = this.transformTool === 'scale';
      if (!this.gizmosHooked) {
        this.hookGizmoUndo(this.gizmoManager.gizmos.positionGizmo, 'Move');
        this.hookGizmoUndo(this.gizmoManager.gizmos.rotationGizmo, 'Rotate');
        this.hookGizmoUndo(this.gizmoManager.gizmos.scaleGizmo, 'Scale');
        this.gizmosHooked = true;
      }
    } else {
      this.gizmoManager.attachToNode(null);
      this.gizmoManager.positionGizmoEnabled = false; this.gizmoManager.rotationGizmoEnabled = false; this.gizmoManager.scaleGizmoEnabled = false;
    }
  }

  getSelectedMesh(): Mesh | null { const id = this.selectedIds[0]; const n = id ? this.sceneNodes.get(id) : null; return n instanceof Mesh && !n.isDisposed() ? n : null; }
  getSelectedMeshes(): Mesh[] { return this.selectedIds.map((id) => this.sceneNodes.get(id)).filter((n): n is Mesh => n instanceof Mesh && !n.isDisposed()); }

  setWorkspaceMode(mode: WorkspaceMode) {
    this.workspaceMode = mode; this.sculptEngine.hideCursor(); this.clearEditMarkers();
    this.characterEngine.setRigVisible(mode === 'character');
    if (mode === 'edit') this.rebuildEditMarkers();
    this.updateSelectionVisuals();
  }
  setTransformTool(tool: TransformTool) { this.transformTool = tool; this.updateSelectionVisuals(); }
  setViewportShading(shading: ViewportShading) { this.shading = shading; this.applyShading(shading); }

  private applyShading(shading: ViewportShading) {
    for (const m of this.scene.meshes) {
      if (isInternalNode(m.name)) continue;
      const mat = m.material as { wireframe?: boolean; disableLighting?: boolean } | null;
      if (mat && 'wireframe' in mat) mat.wireframe = shading === 'wireframe';
      if (mat && 'disableLighting' in mat) mat.disableLighting = shading === 'solid';
    }
    if (this.hemiLight) this.hemiLight.intensity = shading === 'lighting' ? 0.35 : this.environment.ambientIntensity;
  }

  setCameraPreset(preset: CameraPreset) {
    const d = this.camera.radius;
    if (preset === 'front') { this.camera.alpha = -Math.PI / 2; this.camera.beta = Math.PI / 2; }
    else if (preset === 'back') { this.camera.alpha = Math.PI / 2; this.camera.beta = Math.PI / 2; }
    else if (preset === 'left') { this.camera.alpha = Math.PI; this.camera.beta = Math.PI / 2; }
    else if (preset === 'right') { this.camera.alpha = 0; this.camera.beta = Math.PI / 2; }
    else if (preset === 'top') { this.camera.alpha = -Math.PI / 2; this.camera.beta = 0.05; }
    else if (preset === 'bottom') { this.camera.alpha = -Math.PI / 2; this.camera.beta = Math.PI - 0.05; }
    else { this.camera.alpha = -Math.PI / 3.2; this.camera.beta = Math.PI / 2.7; }
    this.camera.radius = d;
  }
  setCameraProjection(mode: 'perspective' | 'orthographic') {
    if (mode === 'orthographic') {
      this.camera.mode = ArcRotateCamera.ORTHOGRAPHIC_CAMERA;
      const h = Math.max(1.5, this.camera.radius * 0.55), asp = this.canvas.clientWidth / Math.max(1, this.canvas.clientHeight);
      this.camera.orthoLeft = -h * asp; this.camera.orthoRight = h * asp; this.camera.orthoTop = h; this.camera.orthoBottom = -h;
    } else this.camera.mode = ArcRotateCamera.PERSPECTIVE_CAMERA;
  }
  setCameraFov(fov: number) { this.camera.fov = Math.max(0.25, Math.min(1.6, fov)); }
  focusSelected() { const m = this.getSelectedMesh(); if (!m) return; m.computeWorldMatrix(true); const bb = m.getBoundingInfo().boundingBox; this.camera.setTarget(bb.centerWorld); this.camera.radius = Math.max(2.2, bb.extendSizeWorld.length() * 2.4); }
  frameAll() {
    const meshes = this.scene.meshes.filter((m) => !isInternalNode(m.name) && m.isVisible); if (meshes.length === 0) return;
    let min = new Vector3(Infinity, Infinity, Infinity), max = new Vector3(-Infinity, -Infinity, -Infinity);
    for (const m of meshes) { m.computeWorldMatrix(true); const bb = m.getBoundingInfo().boundingBox; min = Vector3.Minimize(min, bb.minimumWorld); max = Vector3.Maximize(max, bb.maximumWorld); }
    this.camera.setTarget(min.add(max).scale(0.5)); this.camera.radius = Math.max(3.5, Vector3.Distance(min, max) * 1.45);
  }

  applyEnvironment(env: Partial<EnvironmentSettings>) {
    this.environment = { ...this.environment, ...env };
    if (/^#[0-9a-fA-F]{6}$/.test(this.environment.backgroundColor)) this.scene.clearColor = Color4.FromHexString(`${this.environment.backgroundColor}FF`);
    this.gridMesh?.setEnabled(this.environment.showGrid);
    for (const l of this.axesLines) l.setEnabled(this.environment.showAxes);
    this.scene.imageProcessingConfiguration.exposure = this.environment.exposure;
    this.scene.imageProcessingConfiguration.toneMappingEnabled = this.environment.toneMapping;
    this.scene.fogMode = this.environment.fogEnabled ? Scene.FOGMODE_EXP2 : Scene.FOGMODE_NONE;
    this.scene.fogDensity = this.environment.fogDensity;
  }
  getEnvironment() { return structuredClone(this.environment); }

  setEditSelectionMode(mode: EditSelectionMode) { this.editMode = mode; this.selectedEditIndices = []; this.rebuildEditMarkers(); this.callbacks.onEditSelectionChanged(mode, []); }
  private toggleEditIndex(idx: number, additive: boolean) {
    this.selectedEditIndices = additive ? (this.selectedEditIndices.includes(idx) ? this.selectedEditIndices.filter((i) => i !== idx) : [...this.selectedEditIndices, idx]) : [idx];
    for (const m of this.editVertexMarkers) { const mat = m.material as StandardMaterial | null; if (mat) mat.emissiveColor = this.selectedEditIndices.includes(m.metadata?.vertexIndex as number) ? new Color3(0.24, 0.56, 0.98) : new Color3(0.75, 0.82, 0.94); }
    this.callbacks.onEditSelectionChanged(this.editMode, [...this.selectedEditIndices]);
  }
  private clearEditMarkers() { for (const m of this.editVertexMarkers) m.dispose(); this.editVertexMarkers = []; }
  private rebuildEditMarkers() {
    this.clearEditMarkers(); if (this.workspaceMode !== 'edit') return;
    const mesh = this.getSelectedMesh(); if (!mesh) return;
    const pos = mesh.getVerticesData(VertexBuffer.PositionKind); if (!pos) return;
    const vCount = Math.min(pos.length / 3, 200);
    for (let i = 0; i < vCount; i++) {
      const s = CreateSphere(`__edit_v_${i}`, { diameter: 0.08, segments: 6 }, this.scene);
      const mat = new StandardMaterial(`__edit_vm_${i}`, this.scene); mat.emissiveColor = new Color3(0.75, 0.82, 0.94); mat.disableLighting = true;
      s.parent = mesh; s.position.set(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]); s.material = mat;
      s.isPickable = this.editMode === 'vertex' || this.editMode === 'edge'; s.renderingGroupId = 2; s.metadata = { isEditMarker: true, vertexIndex: i };
      this.editVertexMarkers.push(s);
    }
  }

  private syncMeshRecordStats(id: string, mesh: Mesh) {
    const rec = this.objectRecords.get(id); if (!rec) return;
    rec.vertexCount = mesh.getTotalVertices(); rec.triangleCount = Math.floor(mesh.getTotalIndices() / 3);
    rec.metadata = { ...(rec.metadata ?? {}), geometryDirty: true }; this.emitObjects(); this.emitStats();
  }
  private runMeshEdit(label: string, fn: (m: Mesh) => void, source: 'edit' | 'ai' = 'edit'): boolean {
    const mesh = this.getSelectedMesh(); if (!mesh) return false;
    const before = serializeMeshGeometry(mesh); fn(mesh); const after = serializeMeshGeometry(mesh); const id = mesh.id;
    this.syncMeshRecordStats(id, mesh); if (this.workspaceMode === 'edit') this.rebuildEditMarkers();
    this.history.push({ label: `${label} (${mesh.name})`, source, undo: () => { applySerializedGeometry(mesh, before); this.syncMeshRecordStats(id, mesh); }, redo: () => { applySerializedGeometry(mesh, after); this.syncMeshRecordStats(id, mesh); } });
    this.callbacks.onDirty(); return true;
  }

  editExtrude(distance = 0.45, faces?: number[], source: 'edit' | 'ai' = 'edit') { const t = faces?.length ? faces : this.editMode === 'face' && this.selectedEditIndices.length ? this.selectedEditIndices : [0, 1]; return this.runMeshEdit('Extrude Faces', (m) => { extrudeFaces(m, t, distance); }, source); }
  editInset(factor = 0.25) { const t = this.editMode === 'face' && this.selectedEditIndices.length ? this.selectedEditIndices : [0, 1]; return this.runMeshEdit('Inset Faces', (m) => { insetFaces(m, t, factor); }); }
  editBevel(amount = 0.14, source: 'edit' | 'ai' = 'edit') { const t = this.editMode === 'face' && this.selectedEditIndices.length ? this.selectedEditIndices : [0, 1]; return this.runMeshEdit('Bevel', (m) => { bevelFaces(m, t, amount); }, source); }
  editSubdivide() { return this.runMeshEdit('Subdivide', (m) => { subdivideMesh(m); }); }
  editSmooth() { return this.runMeshEdit('Smooth', (m) => { smoothMesh(m, 1, 0.45); }); }
  editDeleteSelectedFaces() { return this.selectedEditIndices.length > 0 && this.runMeshEdit('Delete Faces', (m) => { deleteFaces(m, this.selectedEditIndices); this.selectedEditIndices = []; }); }
  editMergeVertices() { return this.runMeshEdit('Merge Vertices', (m) => { mergeVertices(m, 0.002); }); }
  editRecalculateNormals() { return this.runMeshEdit('Recalculate Normals', (m) => { recalculateNormals(m); }); }
  editFlipNormals() { return this.runMeshEdit('Flip Normals', (m) => { flipNormals(m); }); }
  editNudgeVertices(delta: Vec3) { return this.selectedEditIndices.length > 0 && this.runMeshEdit('Move Vertices', (m) => { translateVertices(m, this.selectedEditIndices, delta); }); }

  booleanOperation(op: 'union' | 'subtract' | 'intersect', idA?: string, idB?: string): SceneObjectRecord | null {
    const a = idA ? (this.sceneNodes.get(idA) as Mesh) : this.getSelectedMeshes()[0];
    const b = idB ? (this.sceneNodes.get(idB) as Mesh) : this.getSelectedMeshes()[1];
    if (!(a instanceof Mesh) || !(b instanceof Mesh) || a === b) return null;
    const out = performBooleanCSG(a, b, op, `${a.name}_${op}`), newId = `obj_${Math.random().toString(36).slice(2, 10)}`; out.id = newId;
    const rec: SceneObjectRecord = { id: newId, name: out.name, type: 'mesh', transform: this.readNodeTransform(out), materialId: this.objectRecords.get(a.id)?.materialId, geometry: serializeMeshGeometry(out), vertexCount: out.getTotalVertices(), triangleCount: Math.floor(out.getTotalIndices() / 3), visible: true, locked: false, metadata: { geometryDirty: true } };
    this.objectRecords.set(newId, rec); this.sceneNodes.set(newId, out);
    this.setObjectVisibility(a.id, false); this.setObjectVisibility(b.id, false); this.selectObject(newId, false); this.emitObjects(); this.emitStats(); this.callbacks.onDirty(); return rec;
  }

  joinSelectedMeshes(): SceneObjectRecord | null {
    const meshes = this.getSelectedMeshes(); if (meshes.length < 2) return null;
    const merged = Mesh.MergeMeshes(meshes, false, true, undefined, false, true); if (!merged) return null;
    const newId = `obj_${Math.random().toString(36).slice(2, 10)}`; merged.id = newId; merged.name = `${meshes[0].name}_Joined`; ensureEditableMesh(merged);
    const rec: SceneObjectRecord = { id: newId, name: merged.name, type: 'mesh', transform: this.readNodeTransform(merged), materialId: this.objectRecords.get(meshes[0].id)?.materialId, geometry: serializeMeshGeometry(merged), vertexCount: merged.getTotalVertices(), triangleCount: Math.floor(merged.getTotalIndices() / 3), visible: true, locked: false, metadata: { geometryDirty: true } };
    this.objectRecords.set(newId, rec); this.sceneNodes.set(newId, merged);
    for (const m of meshes) this.setObjectVisibility(m.id, false); this.selectObject(newId, false); this.emitObjects(); this.emitStats(); this.callbacks.onDirty(); return rec;
  }

  updateSculptSettings(p: Partial<SculptSettings>) { this.sculptSettings = { ...this.sculptSettings, ...p }; }
  clearSculptMask() { const m = this.getSelectedMesh(); if (m) this.sculptEngine.clearMask(m); }

  upsertMaterial(record: MaterialRecord, applyToSelected = false) {
    const mat = this.materialEngine.applyRecord(record);
    if (applyToSelected) {
      for (const m of this.getSelectedMeshes()) { m.material = mat; const r = this.objectRecords.get(m.id); if (r) r.materialId = record.id; }
      this.emitObjects();
    }
    this.callbacks.onMaterialsChanged(this.materialEngine.listRecords()); this.callbacks.onDirty();
  }

  assignMaterial(objectId: string, materialId: string): boolean {
    const n = this.sceneNodes.get(objectId), r = this.objectRecords.get(objectId), m = this.materialEngine.getMaterial(materialId);
    if (!(n instanceof Mesh) || !r || !m) return false;
    const oldId = r.materialId; n.material = m; r.materialId = materialId; this.emitObjects();
    this.history.push({ label: `Assign ${m.name} to ${r.name}`, source: 'material', undo: () => { if (oldId) { const pm = this.materialEngine.getMaterial(oldId); if (pm) n.material = pm; r.materialId = oldId; this.emitObjects(); } }, redo: () => { n.material = m; r.materialId = materialId; this.emitObjects(); } });
    this.callbacks.onDirty(); return true;
  }

  async importFile(file: File) {
    const res = await importModelFile(file, this.scene);
    const created: SceneObjectRecord[] = [];
    for (const m of res.meshes) {
      if (m.name === '__root__') continue;
      if (!m.id || this.sceneNodes.has(m.id)) m.id = `imp_${Math.random().toString(36).slice(2, 10)}`;
      const rec: SceneObjectRecord = { id: m.id, name: m.name || file.name, type: 'imported', transform: this.readNodeTransform(m), vertexCount: m.getTotalVertices(), triangleCount: Math.floor(m.getTotalIndices() / 3), hasSkeleton: !!m.skeleton, visible: true, locked: false };
      this.objectRecords.set(rec.id, rec); this.sceneNodes.set(rec.id, m);
      if (this.shadowGenerator) this.shadowGenerator.addShadowCaster(m);
      created.push(rec);
    }
    this.characterEngine.syncImportedSkeletons(); this.callbacks.onBonesChanged();
    this.emitObjects(); this.emitStats(); this.frameAll(); this.callbacks.onDirty();
    return { ...res, objects: created };
  }

  async exportModel(format: ExportFormat, filename: string, selectedOnly = false) {
    const clip = this.animationEngine.getClip();
    if (clip && (format === 'glb' || format === 'gltf')) this.animationEngine.bakeClipToBabylonGroup(clip);
    return exportSceneAs(this.scene, format, filename, selectedOnly ? this.getSelectedMeshes() : undefined);
  }
  renderImage(w: number, h: number) { return renderSnapshotPNG(this.scene, w, h); }
  getThumbnail() { return captureThumbnail(this.scene); }

  listObjects(): SceneObjectRecord[] {
    return Array.from(this.objectRecords.values()).map((o) => { const n = this.sceneNodes.get(o.id); return n instanceof TransformNode ? { ...o, transform: this.readNodeTransform(n) } : { ...o }; });
  }
  getObject(id: string): SceneObjectRecord | undefined {
    const r = this.objectRecords.get(id); if (!r) return undefined;
    const n = this.sceneNodes.get(id); return n instanceof TransformNode ? { ...r, transform: this.readNodeTransform(n) } : { ...r };
  }
  getSceneContextSummary() {
    return {
      objects: this.listObjects().map((o) => ({ id: o.id, name: o.name, type: o.type, primitiveType: o.primitiveType, position: o.transform.position, rotation: o.transform.rotation, scaling: o.transform.scaling, materialId: o.materialId, visible: o.visible, parentId: o.parentId ?? null })),
      materials: this.materialEngine.listRecords().map((m) => ({ id: m.id, name: m.name, baseColor: m.baseColor, metallic: m.metallic, roughness: m.roughness, albedoPreset: m.albedoPreset })),
      selectedIds: [...this.selectedIds], workspaceMode: this.workspaceMode, bones: this.characterEngine.listBones().map((b) => b.name), activeAnimation: this.animationEngine.getClip(),
    };
  }
  private emitObjects() { this.callbacks.onObjectsChanged(this.listObjects()); }
  dispose() {
    this.disposed = true; window.removeEventListener('resize', this.handleResize);
    this.gizmoManager.dispose(); this.highlightLayer.dispose(); this.sculptEngine.dispose();
    this.characterEngine.dispose(); this.materialEngine.dispose(); this.scene.dispose(); this.engine.dispose();
  }
}
