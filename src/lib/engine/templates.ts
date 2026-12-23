import type { MaterialRecord, ProjectRecord, SceneData } from '@/src/lib/types/studio';

export const DEFAULT_MATERIALS: MaterialRecord[] = [
  { id: 'mat_clay', name: 'Studio Clay', type: 'pbr', baseColor: '#8A93A3', metallic: 0.02, roughness: 0.72, alpha: 1, emissiveColor: '#000000', emissiveIntensity: 0, uScale: 1, vScale: 1, uOffset: 0, vOffset: 0, albedoPreset: 'none', isLibraryDefault: true },
  { id: 'mat_concrete', name: 'Architectural Concrete', type: 'pbr', baseColor: '#C5C9CF', metallic: 0.0, roughness: 0.88, alpha: 1, emissiveColor: '#000000', emissiveIntensity: 0, uScale: 2, vScale: 2, uOffset: 0, vOffset: 0, albedoPreset: 'concrete', isLibraryDefault: true },
  { id: 'mat_metal', name: 'Brushed Steel', type: 'pbr', baseColor: '#B8C0CC', metallic: 0.92, roughness: 0.28, alpha: 1, emissiveColor: '#000000', emissiveIntensity: 0, uScale: 2, vScale: 2, uOffset: 0, vOffset: 0, albedoPreset: 'brushed-metal', isLibraryDefault: true },
  { id: 'mat_glass', name: 'Clear Glass', type: 'pbr', baseColor: '#B8D4F5', metallic: 0.05, roughness: 0.06, alpha: 0.34, emissiveColor: '#000000', emissiveIntensity: 0, uScale: 1, vScale: 1, uOffset: 0, vOffset: 0, albedoPreset: 'none', isLibraryDefault: true },
  { id: 'mat_wood', name: 'Walnut Timber', type: 'pbr', baseColor: '#8B6240', metallic: 0.0, roughness: 0.68, alpha: 1, emissiveColor: '#000000', emissiveIntensity: 0, uScale: 2, vScale: 2, uOffset: 0, vOffset: 0, albedoPreset: 'wood', isLibraryDefault: true },
  { id: 'mat_cobalt', name: 'Anodized Cobalt', type: 'pbr', baseColor: '#3B82F6', metallic: 0.72, roughness: 0.32, alpha: 1, emissiveColor: '#000000', emissiveIntensity: 0, uScale: 1, vScale: 1, uOffset: 0, vOffset: 0, albedoPreset: 'none', isLibraryDefault: true },
  { id: 'mat_marble', name: 'Carrara Marble', type: 'pbr', baseColor: '#E2E4E8', metallic: 0.04, roughness: 0.22, alpha: 1, emissiveColor: '#000000', emissiveIntensity: 0, uScale: 2, vScale: 2, uOffset: 0, vOffset: 0, albedoPreset: 'marble', isLibraryDefault: true },
  { id: 'mat_water', name: 'Pool Water', type: 'pbr', baseColor: '#2E90BA', metallic: 0.1, roughness: 0.08, alpha: 0.65, emissiveColor: '#0A2536', emissiveIntensity: 0.2, uScale: 1, vScale: 1, uOffset: 0, vOffset: 0, albedoPreset: 'none', isLibraryDefault: true },
];

export interface ProjectTemplate { id: string; name: string; description: string; category: string; build: (projectId: string, sceneId: string) => SceneData; }

const baseEnv = { backgroundColor: '#12151C', showGrid: true, showAxes: true, ambientIntensity: 0.65, fogEnabled: false, fogDensity: 0.02, exposure: 1.15, toneMapping: true, shadowsEnabled: true };
const baseCam = { mode: 'perspective' as const, fov: 0.78, alpha: -Math.PI / 3.2, beta: Math.PI / 2.7, radius: 8.5, target: { x: 0, y: 1.0, z: 0 }, preset: 'perspective' as const };

export const PROJECT_TEMPLATES: ProjectTemplate[] = [
  {
    id: 'studio-blank', name: 'Default Studio', category: 'Modeling',
    description: 'Clean studio cube with three-point lighting ready for modeling or sculpting.',
    build: (projectId, sceneId) => ({
      id: sceneId, projectId, materials: structuredClone(DEFAULT_MATERIALS),
      animations: [{ id: 'anim_default', name: 'Scene Timeline', frameRate: 30, startFrame: 0, endFrame: 120, loop: true, tracks: [] }],
      activeAnimationId: 'anim_default', camera: { ...baseCam, radius: 6.8, target: { x: 0, y: 0.8, z: 0 } }, environment: { ...baseEnv },
      objects: [
        { id: 'obj_cube_starter', name: 'Hero Cube', type: 'mesh', primitiveType: 'cube', primitiveParams: { size: 1.6 }, transform: { position: { x: 0, y: 0.8, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, scaling: { x: 1, y: 1, z: 1 } }, materialId: 'mat_clay', visible: true, locked: false },
        { id: 'light_hemi_1', name: 'Studio Sky', type: 'light', lightType: 'hemispheric', lightColor: '#DCE6F7', lightIntensity: 0.8, castShadows: false, transform: { position: { x: 0, y: 10, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, scaling: { x: 1, y: 1, z: 1 } }, visible: true, locked: false },
        { id: 'light_dir_key', name: 'Key Light', type: 'light', lightType: 'directional', lightColor: '#FFF5E6', lightIntensity: 1.9, castShadows: true, transform: { position: { x: 6, y: 9, z: 5 }, rotation: { x: -0.75, y: 0.65, z: 0 }, scaling: { x: 1, y: 1, z: 1 } }, visible: true, locked: false },
      ],
    }),
  },
  {
    id: 'arch-pavilion', name: 'Modern Pavilion', category: 'Architecture',
    description: 'Two-tier architectural villa massing with glass curtain walls and reflection pool.',
    build: (projectId, sceneId) => ({
      id: sceneId, projectId, materials: structuredClone(DEFAULT_MATERIALS),
      animations: [{ id: 'anim_arch', name: 'Sun Study', frameRate: 30, startFrame: 0, endFrame: 120, loop: true, tracks: [] }],
      activeAnimationId: 'anim_arch', camera: { ...baseCam, alpha: -Math.PI / 3.8, beta: Math.PI / 2.9, radius: 13.5, target: { x: 0, y: 1.4, z: 0 } }, environment: { ...baseEnv, backgroundColor: '#111622' },
      objects: [
        { id: 'obj_ground', name: 'Site Slab', type: 'mesh', primitiveType: 'cube', primitiveParams: { width: 10, height: 0.2, depth: 8 }, transform: { position: { x: 0, y: 0.1, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, scaling: { x: 1, y: 1, z: 1 } }, materialId: 'mat_concrete', visible: true, locked: false },
        { id: 'obj_pool', name: 'Reflection Pool', type: 'mesh', primitiveType: 'cube', primitiveParams: { width: 4.5, height: 0.24, depth: 2.4 }, transform: { position: { x: -1.5, y: 0.11, z: 2.1 }, rotation: { x: 0, y: 0, z: 0 }, scaling: { x: 1, y: 1, z: 1 } }, materialId: 'mat_water', visible: true, locked: false },
        { id: 'obj_base_vol', name: 'Ground Floor Core', type: 'mesh', primitiveType: 'cube', primitiveParams: { width: 5.8, height: 1.8, depth: 3.4 }, transform: { position: { x: 0.5, y: 1.1, z: -1.1 }, rotation: { x: 0, y: 0, z: 0 }, scaling: { x: 1, y: 1, z: 1 } }, materialId: 'mat_concrete', visible: true, locked: false },
        { id: 'obj_glass_front', name: 'Curtain Glass', type: 'mesh', primitiveType: 'cube', primitiveParams: { width: 4.2, height: 1.5, depth: 0.1 }, transform: { position: { x: 0.2, y: 1.05, z: 0.62 }, rotation: { x: 0, y: 0, z: 0 }, scaling: { x: 1, y: 1, z: 1 } }, materialId: 'mat_glass', visible: true, locked: false },
        { id: 'obj_upper_vol', name: 'Cantilever Floor', type: 'mesh', primitiveType: 'cube', primitiveParams: { width: 6.4, height: 1.6, depth: 4.2 }, transform: { position: { x: -0.6, y: 2.8, z: -0.6 }, rotation: { x: 0, y: 0, z: 0 }, scaling: { x: 1, y: 1, z: 1 } }, materialId: 'mat_marble', visible: true, locked: false },
        { id: 'obj_timber_louver', name: 'Timber Accent Wall', type: 'mesh', primitiveType: 'cube', primitiveParams: { width: 1.2, height: 3.3, depth: 0.22 }, transform: { position: { x: 3.1, y: 1.85, z: 0.5 }, rotation: { x: 0, y: 0, z: 0 }, scaling: { x: 1, y: 1, z: 1 } }, materialId: 'mat_wood', visible: true, locked: false },
        { id: 'light_hemi_arch', name: 'Sky Fill', type: 'light', lightType: 'hemispheric', lightColor: '#CBDDF7', lightIntensity: 0.72, castShadows: false, transform: { position: { x: 0, y: 12, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, scaling: { x: 1, y: 1, z: 1 } }, visible: true, locked: false },
        { id: 'light_dir_arch', name: 'Sun Key', type: 'light', lightType: 'directional', lightColor: '#FFE8C7', lightIntensity: 2.2, castShadows: true, transform: { position: { x: 8, y: 10, z: 7 }, rotation: { x: -0.8, y: 0.7, z: 0 }, scaling: { x: 1, y: 1, z: 1 } }, visible: true, locked: false },
      ],
    }),
  },
  {
    id: 'product-stage', name: 'Product Turntable', category: 'Product',
    description: 'Brushed steel plinth and sculpted torus with keyframed rotation animation.',
    build: (projectId, sceneId) => ({
      id: sceneId, projectId, materials: structuredClone(DEFAULT_MATERIALS),
      animations: [{
        id: 'anim_turntable', name: 'Turntable Spin', frameRate: 30, startFrame: 0, endFrame: 120, loop: true,
        tracks: [{
          id: 'trk_spin_torus', targetId: 'obj_hero_torus', targetName: 'Sculpted Torus', property: 'rotation',
          keyframes: [
            { id: 'kf_1', frame: 0, value: { x: 0.4, y: 0, z: 0 }, interpolation: 'linear' },
            { id: 'kf_2', frame: 120, value: { x: 0.4, y: Math.PI * 2, z: 0 }, interpolation: 'linear' },
          ],
        }],
      }],
      activeAnimationId: 'anim_turntable', camera: { ...baseCam, radius: 6.2, target: { x: 0, y: 1.0, z: 0 } }, environment: { ...baseEnv },
      objects: [
        { id: 'obj_plinth', name: 'Stage Plinth', type: 'mesh', primitiveType: 'cylinder', primitiveParams: { diameter: 3.4, height: 0.35, tessellation: 48 }, transform: { position: { x: 0, y: 0.175, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, scaling: { x: 1, y: 1, z: 1 } }, materialId: 'mat_marble', visible: true, locked: false },
        { id: 'obj_hero_torus', name: 'Sculpted Torus', type: 'mesh', primitiveType: 'torus', primitiveParams: { diameter: 1.6, thickness: 0.48, tessellation: 42 }, transform: { position: { x: 0, y: 1.45, z: 0 }, rotation: { x: 0.4, y: 0, z: 0 }, scaling: { x: 1, y: 1, z: 1 } }, materialId: 'mat_cobalt', visible: true, locked: false },
        { id: 'obj_core_sphere', name: 'Center Core', type: 'mesh', primitiveType: 'uvsphere', primitiveParams: { diameter: 0.72, segments: 24 }, transform: { position: { x: 0, y: 1.45, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, scaling: { x: 1, y: 1, z: 1 } }, materialId: 'mat_metal', visible: true, locked: false },
        { id: 'light_hemi_p', name: 'Ambient Dome', type: 'light', lightType: 'hemispheric', lightColor: '#E2E8F0', lightIntensity: 0.75, castShadows: false, transform: { position: { x: 0, y: 8, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, scaling: { x: 1, y: 1, z: 1 } }, visible: true, locked: false },
        { id: 'light_dir_p', name: 'Studio Key', type: 'light', lightType: 'directional', lightColor: '#FFFFFF', lightIntensity: 2.0, castShadows: true, transform: { position: { x: 5, y: 7, z: 4 }, rotation: { x: -0.7, y: 0.7, z: 0 }, scaling: { x: 1, y: 1, z: 1 } }, visible: true, locked: false },
      ],
    }),
  },
  {
    id: 'sculpt-head', name: 'Sculpting Basemesh', category: 'Sculpting',
    description: 'High-density UV sphere ready for organic clay, grab, smooth, and crease sculpting.',
    build: (projectId, sceneId) => ({
      id: sceneId, projectId, materials: structuredClone(DEFAULT_MATERIALS),
      animations: [{ id: 'anim_sculpt', name: 'Timeline', frameRate: 30, startFrame: 0, endFrame: 120, loop: true, tracks: [] }],
      activeAnimationId: 'anim_sculpt', camera: { ...baseCam, radius: 5.5, target: { x: 0, y: 1.2, z: 0 } }, environment: { ...baseEnv },
      objects: [
        { id: 'obj_sculpt_sphere', name: 'Sculpt Sphere', type: 'mesh', primitiveType: 'uvsphere', primitiveParams: { diameter: 2.2, segments: 28 }, transform: { position: { x: 0, y: 1.2, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, scaling: { x: 1, y: 1.15, z: 1 } }, materialId: 'mat_clay', visible: true, locked: false },
        { id: 'light_hemi_s', name: 'Soft Fill', type: 'light', lightType: 'hemispheric', lightColor: '#CFD8E8', lightIntensity: 0.65, castShadows: false, transform: { position: { x: 0, y: 9, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, scaling: { x: 1, y: 1, z: 1 } }, visible: true, locked: false },
        { id: 'light_dir_s', name: 'Sculpt Key', type: 'light', lightType: 'directional', lightColor: '#FFF3E0', lightIntensity: 2.1, castShadows: true, transform: { position: { x: 5, y: 7, z: 5 }, rotation: { x: -0.7, y: 0.7, z: 0 }, scaling: { x: 1, y: 1, z: 1 } }, visible: true, locked: false },
      ],
    }),
  },
];

export function createProjectFromTemplate(templateId: string, name?: string): { project: ProjectRecord; scene: SceneData } {
  const tpl = PROJECT_TEMPLATES.find((t) => t.id === templateId) ?? PROJECT_TEMPLATES[0];
  const now = Date.now();
  const projectId = `proj_${Math.random().toString(36).slice(2, 10)}`;
  const sceneId = `scene_${Math.random().toString(36).slice(2, 10)}`;
  const scene = tpl.build(projectId, sceneId);
  return {
    project: {
      id: projectId, name: name?.trim() || tpl.name, description: tpl.description,
      createdAt: now, updatedAt: now, sceneId, templateId: tpl.id,
      stats: { objectCount: scene.objects.filter((o) => o.type !== 'light' && o.type !== 'camera').length, triangleCount: 0, materialCount: scene.materials.length },
    },
    scene,
  };
}
