import { z } from 'zod';

const vec3Schema = z.object({
  x: z.number().finite(),
  y: z.number().finite(),
  z: z.number().finite(),
});

const hexColorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/);

export const TOOL_SCHEMAS = {
  add_object: z.object({
    primitive: z.enum(['cube', 'sphere', 'uvsphere', 'cylinder', 'cone', 'plane', 'torus', 'capsule']),
    name: z.string().min(1).max(80),
    position: vec3Schema.optional(),
    rotation: vec3Schema.optional(),
    scaling: vec3Schema.optional(),
    materialId: z.string().optional(),
    params: z
      .object({
        size: z.number().positive().max(100).optional(),
        width: z.number().positive().max(100).optional(),
        height: z.number().positive().max(100).optional(),
        depth: z.number().positive().max(100).optional(),
        diameter: z.number().positive().max(100).optional(),
        thickness: z.number().positive().max(50).optional(),
        segments: z.number().int().min(4).max(64).optional(),
      })
      .optional(),
  }),
  delete_object: z.object({
    objectId: z.string().min(1),
  }),
  duplicate_object: z.object({
    objectId: z.string().min(1),
  }),
  select_object: z.object({
    objectId: z.string().min(1),
  }),
  transform_object: z.object({
    objectId: z.string().min(1),
    position: vec3Schema.optional(),
    rotation: vec3Schema.optional(),
    scaling: vec3Schema.optional(),
  }),
  edit_mesh: z.object({
    objectId: z.string().min(1),
    operation: z.enum(['subdivide', 'smooth', 'merge_vertices', 'recalculate_normals', 'flip_normals']),
  }),
  extrude_faces: z.object({
    objectId: z.string().min(1),
    distance: z.number().min(-10).max(10).default(0.45),
    faceIndices: z.array(z.number().int().min(0)).optional(),
  }),
  bevel_edges: z.object({
    objectId: z.string().min(1),
    amount: z.number().min(0.02).max(2).default(0.14),
  }),
  apply_boolean: z.object({
    operation: z.enum(['union', 'subtract', 'intersect']),
    objectIdA: z.string().min(1),
    objectIdB: z.string().min(1),
  }),
  apply_material: z.object({
    objectId: z.string().min(1),
    materialId: z.string().min(1),
  }),
  modify_material: z.object({
    materialId: z.string().min(1),
    name: z.string().min(1).max(60).optional(),
    baseColor: hexColorSchema.optional(),
    metallic: z.number().min(0).max(1).optional(),
    roughness: z.number().min(0.04).max(1).optional(),
    alpha: z.number().min(0).max(1).optional(),
    emissiveColor: hexColorSchema.optional(),
    emissiveIntensity: z.number().min(0).max(5).optional(),
    albedoPreset: z
      .enum(['none', 'concrete', 'brushed-metal', 'wood', 'marble', 'fabric', 'grid', 'checker'])
      .optional(),
    assignToObjectId: z.string().optional(),
  }),
  create_texture: z.object({
    materialId: z.string().min(1),
    preset: z.enum(['concrete', 'brushed-metal', 'wood', 'marble', 'fabric', 'grid', 'checker']),
    uScale: z.number().min(0.25).max(20).optional(),
    vScale: z.number().min(0.25).max(20).optional(),
  }),
  add_light: z.object({
    lightType: z.enum(['hemispheric', 'directional', 'point', 'spot']),
    name: z.string().min(1).max(60).optional(),
    color: hexColorSchema.optional(),
    intensity: z.number().min(0).max(10).optional(),
    position: vec3Schema.optional(),
    castShadows: z.boolean().optional(),
  }),
  create_camera: z.object({
    preset: z.enum(['perspective', 'front', 'back', 'left', 'right', 'top', 'bottom']).optional(),
    fov: z.number().min(0.25).max(1.6).optional(),
    focusObjectId: z.string().optional(),
  }),
  organize_scene: z.object({
    action: z.enum(['create_group', 'parent', 'rename']),
    name: z.string().optional(),
    objectId: z.string().optional(),
    parentId: z.string().nullable().optional(),
  }),
  create_skeleton: z.object({
    name: z.string().min(1).max(60).default('HumanoidRig'),
    origin: vec3Schema.optional(),
    bindObjectId: z.string().optional(),
  }),
  modify_bone: z.object({
    boneName: z.string().min(1),
    rotation: vec3Schema.optional(),
    position: vec3Schema.optional(),
  }),
  create_keyframe: z.object({
    objectId: z.string().min(1),
    property: z.enum(['position', 'rotation', 'scaling']),
    frame: z.number().min(0).max(600),
    value: vec3Schema,
    interpolation: z.enum(['linear', 'bezier', 'step']).default('linear'),
  }),
  create_animation: z.object({
    name: z.string().min(1).max(60),
    frameRate: z.number().int().min(12).max(60).default(30),
    endFrame: z.number().int().min(10).max(600).default(120),
    loop: z.boolean().default(true),
  }),
  export_scene: z.object({
    format: z.enum(['glb', 'gltf', 'obj', 'stl']).default('glb'),
    filename: z.string().min(1).max(80).default('motive_export'),
  }),
} as const;

export type ToolName = keyof typeof TOOL_SCHEMAS;

export interface AIToolCallPayload {
  tool: string;
  args: Record<string, unknown>;
}

export const AI_TOOL_LIST = Object.keys(TOOL_SCHEMAS) as ToolName[];

export const TOOL_SYSTEM_DOC = `
Available registered tools (return ONLY these tool names inside toolCalls JSON array):
1. add_object { primitive: "cube"|"sphere"|"uvsphere"|"cylinder"|"cone"|"plane"|"torus"|"capsule", name, position?: {x,y,z}, rotation?: {x,y,z}, scaling?: {x,y,z}, materialId?, params?: {size,width,height,depth,diameter,thickness,segments} }
2. delete_object { objectId }
3. duplicate_object { objectId }
4. select_object { objectId }
5. transform_object { objectId, position?, rotation?, scaling? }
6. edit_mesh { objectId, operation: "subdivide"|"smooth"|"merge_vertices"|"recalculate_normals"|"flip_normals" }
7. extrude_faces { objectId, distance, faceIndices? }
8. bevel_edges { objectId, amount }
9. apply_boolean { operation: "union"|"subtract"|"intersect", objectIdA, objectIdB }
10. apply_material { objectId, materialId }
11. modify_material { materialId, name?, baseColor? (hex #RRGGBB), metallic? (0..1), roughness? (0.04..1), alpha? (0..1), emissiveColor?, emissiveIntensity?, albedoPreset?: "none"|"concrete"|"brushed-metal"|"wood"|"marble"|"fabric"|"grid"|"checker", assignToObjectId? }
12. create_texture { materialId, preset: "concrete"|"brushed-metal"|"wood"|"marble"|"fabric"|"grid"|"checker", uScale?, vScale? }
13. add_light { lightType: "hemispheric"|"directional"|"point"|"spot", name?, color?, intensity?, position?, castShadows? }
14. create_camera { preset?, fov?, focusObjectId? }
15. organize_scene { action: "create_group"|"parent"|"rename", name?, objectId?, parentId? }
16. create_skeleton { name, origin?, bindObjectId? }
17. modify_bone { boneName, rotation?, position? }
18. create_keyframe { objectId, property: "position"|"rotation"|"scaling", frame, value: {x,y,z}, interpolation }
19. create_animation { name, frameRate, endFrame, loop }
20. export_scene { format: "glb"|"gltf"|"obj"|"stl", filename }
`.trim();
