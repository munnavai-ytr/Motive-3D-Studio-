export type AppRoute = 'home' | 'workspace' | 'ai-studio' | 'assets' | 'settings';

export type WorkspaceMode = 'object' | 'edit' | 'sculpt' | 'character' | 'animate';

export type TransformTool = 'select' | 'move' | 'rotate' | 'scale';

export type ViewportShading = 'solid' | 'wireframe' | 'material' | 'lighting';

export type CameraPreset =
  | 'perspective'
  | 'front'
  | 'back'
  | 'left'
  | 'right'
  | 'top'
  | 'bottom';

export type PrimitiveType =
  | 'cube'
  | 'sphere'
  | 'uvsphere'
  | 'cylinder'
  | 'cone'
  | 'plane'
  | 'torus'
  | 'capsule';

export type LightType = 'hemispheric' | 'directional' | 'point' | 'spot';

export type EditSelectionMode = 'vertex' | 'edge' | 'face';

export type SculptBrush =
  | 'draw'
  | 'clay'
  | 'clayStrips'
  | 'grab'
  | 'smooth'
  | 'inflate'
  | 'flatten'
  | 'crease'
  | 'pinch'
  | 'mask'
  | 'scrape';

export type SculptSymmetry = 'none' | 'x' | 'y' | 'z';

export type SculptFalloff = 'smooth' | 'linear' | 'sharp';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface TransformData {
  position: Vec3;
  rotation: Vec3; // radians
  scaling: Vec3;
}

export interface PrimitiveParams {
  size?: number;
  width?: number;
  height?: number;
  depth?: number;
  diameter?: number;
  diameterTop?: number;
  diameterBottom?: number;
  thickness?: number;
  segments?: number;
  tessellation?: number;
  radius?: number;
  subdivisions?: number;
}

export interface SerializedGeometry {
  positions: number[];
  indices: number[];
  normals: number[];
  uvs: number[];
}

export interface SceneObjectRecord {
  id: string;
  name: string;
  type: 'mesh' | 'group' | 'light' | 'camera' | 'imported';
  primitiveType?: PrimitiveType;
  primitiveParams?: PrimitiveParams;
  lightType?: LightType;
  lightColor?: string;
  lightIntensity?: number;
  castShadows?: boolean;
  transform: TransformData;
  materialId?: string;
  parentId?: string | null;
  visible: boolean;
  locked: boolean;
  geometry?: SerializedGeometry;
  vertexCount?: number;
  triangleCount?: number;
  hasSkeleton?: boolean;
  assetId?: string; // reference to IndexedDB blob for imported GLB
  metadata?: Record<string, string | number | boolean>;
}

export type TexturePreset =
  | 'none'
  | 'concrete'
  | 'brushed-metal'
  | 'wood'
  | 'marble'
  | 'fabric'
  | 'grid'
  | 'checker';

export interface MaterialRecord {
  id: string;
  name: string;
  type: 'pbr';
  baseColor: string;
  metallic: number;
  roughness: number;
  alpha: number;
  emissiveColor: string;
  emissiveIntensity: number;
  uScale: number;
  vScale: number;
  uOffset: number;
  vOffset: number;
  albedoPreset?: TexturePreset;
  albedoTextureId?: string;
  normalTextureId?: string;
  aoTextureId?: string;
  doubleSided?: boolean;
  wireframe?: boolean;
  isLibraryDefault?: boolean;
}

export interface TextureRecord {
  id: string;
  name: string;
  mimeType: string;
  width: number;
  height: number;
  dataUrl?: string;
  createdAt: number;
}

export type AnimProperty =
  | 'position'
  | 'rotation'
  | 'scaling'
  | 'material.baseColor'
  | 'material.metallic'
  | 'bone.rotation';

export type KeyframeInterpolation = 'linear' | 'bezier' | 'step';

export interface KeyframeRecord {
  id: string;
  frame: number;
  value: Vec3 | number | string;
  interpolation: KeyframeInterpolation;
}

export interface AnimationTrackRecord {
  id: string;
  targetId: string; // mesh id, material id, or bone name
  targetName: string;
  property: AnimProperty;
  keyframes: KeyframeRecord[];
}

export interface AnimationClipRecord {
  id: string;
  name: string;
  frameRate: number;
  startFrame: number;
  endFrame: number;
  loop: boolean;
  tracks: AnimationTrackRecord[];
}

export interface CameraSettings {
  mode: 'perspective' | 'orthographic';
  fov: number;
  alpha: number;
  beta: number;
  radius: number;
  target: Vec3;
  preset: CameraPreset;
}

export interface EnvironmentSettings {
  backgroundColor: string;
  showGrid: boolean;
  showAxes: boolean;
  ambientIntensity: number;
  fogEnabled: boolean;
  fogDensity: number;
  exposure: number;
  toneMapping: boolean;
  shadowsEnabled: boolean;
}

export interface SceneData {
  id: string;
  projectId: string;
  objects: SceneObjectRecord[];
  materials: MaterialRecord[];
  animations: AnimationClipRecord[];
  camera: CameraSettings;
  environment: EnvironmentSettings;
  activeAnimationId?: string | null;
}

export interface ProjectRecord {
  id: string;
  name: string;
  description?: string;
  createdAt: number;
  updatedAt: number;
  thumbnail?: string; // data URL
  sceneId: string;
  templateId?: string;
  stats?: {
    objectCount: number;
    triangleCount: number;
    materialCount: number;
  };
}

export interface StoredAssetRecord {
  id: string;
  name: string;
  category: 'model' | 'texture' | 'character' | 'animation';
  mimeType: string;
  size: number;
  createdAt: number;
  source: 'imported' | 'created' | 'builtin';
  previewDataUrl?: string;
  blob?: Blob;
}

export interface SculptSettings {
  brush: SculptBrush;
  radius: number;
  strength: number;
  falloff: SculptFalloff;
  symmetry: SculptSymmetry;
  invert: boolean;
  smoothIntensity: number;
  showMask: boolean;
}

export interface GraphicsSettings {
  quality: 'low' | 'medium' | 'high';
  performanceMode: boolean;
  pixelRatio: number;
  preferWebGPU: boolean;
  shadowsEnabled: boolean;
  antiAliasing: boolean;
  theme: 'dark' | 'light';
  touchSensitivity: number;
  invertPan: boolean;
  autosaveEnabled: boolean;
  autosaveIntervalSec: number;
  defaultExportFormat: 'glb' | 'gltf' | 'obj' | 'stl';
  renderResolution: '720p' | '1080p' | '1440p';
  renderAspect: '16:9' | '1:1' | '9:16' | '4:3';
  aiProvider: 'gemini' | 'openai-compatible' | 'openrouter';
  aiModel: string;
  aiMeshProvider: 'none' | 'custom-webhook';
  aiMeshEndpoint: string;
}

export interface HistoryEntry {
  id: string;
  label: string;
  timestamp: number;
  source: 'manual' | 'ai' | 'sculpt' | 'edit' | 'animation' | 'material';
}

export type AIMode =
  | 'scene-builder'
  | 'object-assistant'
  | 'character-assistant'
  | 'animation-assistant'
  | 'material-assistant'
  | 'learning-assistant';

export interface AIToolExecutionResult {
  tool: string;
  args: Record<string, unknown>;
  status: 'success' | 'error' | 'skipped';
  message: string;
  createdIds?: string[];
}

export interface AIMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  mode: AIMode;
  timestamp: number;
  planSummary?: string;
  toolResults?: AIToolExecutionResult[];
  provider?: string;
  model?: string;
  error?: string;
}

export interface BoneInfo {
  id: string;
  name: string;
  skeletonName: string;
  parentName: string | null;
  position: Vec3;
  rotation: Vec3;
  index: number;
}
