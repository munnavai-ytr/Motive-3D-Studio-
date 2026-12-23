import type { SceneEngine } from '@/lib/engine/sceneEngine';
import type {
  AIToolExecutionResult,
  AnimationClipRecord,
  MaterialRecord,
} from '@/lib/types/studio';
import { TOOL_SCHEMAS, type AIToolCallPayload, type ToolName } from './toolRegistry';

export interface ExecutionBatchOptions {
  label: string;
  signal?: AbortSignal;
  onClipChanged?: (clip: AnimationClipRecord) => void;
}

/**
 * Executes a batch of AI-proposed tool calls exclusively through the registered,
 * Zod-validated tool registry against the authoritative SceneEngine.
 * Never evaluates raw JavaScript. Wraps operations inside a single Undo transaction.
 */
export async function executeAIToolCalls(
  engine: SceneEngine,
  toolCalls: AIToolCallPayload[],
  options: ExecutionBatchOptions
): Promise<AIToolExecutionResult[]> {
  const results: AIToolExecutionResult[] = [];
  const createdNameMap = new Map<string, string>(); // friendly name -> real objectId

  const resolveId = (rawId: string): string => {
    if (engine.getObject(rawId)) return rawId;
    if (createdNameMap.has(rawId)) return createdNameMap.get(rawId)!;
    // fallback match by name (case-insensitive)
    const lower = rawId.toLowerCase();
    const match = engine.listObjects().find((o) => o.name.toLowerCase() === lower);
    return match ? match.id : rawId;
  };

  engine.history.beginTransaction(options.label, 'ai');

  try {
    for (const call of toolCalls) {
      if (options.signal?.aborted) {
        results.push({
          tool: call.tool,
          args: call.args,
          status: 'skipped',
          message: 'Cancelled by user.',
        });
        break;
      }

      if (!(call.tool in TOOL_SCHEMAS)) {
        results.push({
          tool: call.tool,
          args: call.args,
          status: 'error',
          message: `Rejected unregistered tool "${call.tool}".`,
        });
        continue;
      }

      const toolName = call.tool as ToolName;
      const schema = TOOL_SCHEMAS[toolName];
      const parsed = schema.safeParse(call.args);
      if (!parsed.success) {
        results.push({
          tool: toolName,
          args: call.args,
          status: 'error',
          message: `Validation failed: ${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`,
        });
        continue;
      }

      const args = parsed.data as Record<string, unknown>;
      try {
        switch (toolName) {
          case 'add_object': {
            const p = args as {
              primitive: 'cube' | 'sphere' | 'uvsphere' | 'cylinder' | 'cone' | 'plane' | 'torus' | 'capsule';
              name: string;
              position?: { x: number; y: number; z: number };
              rotation?: { x: number; y: number; z: number };
              scaling?: { x: number; y: number; z: number };
              materialId?: string;
              params?: Record<string, number>;
            };
            const created = engine.addPrimitive(p.primitive, {
              name: p.name,
              position: p.position,
              rotation: p.rotation,
              scaling: p.scaling,
              materialId: p.materialId,
              params: p.params,
              source: 'ai',
            });
            createdNameMap.set(p.name, created.id);
            results.push({
              tool: toolName,
              args,
              status: 'success',
              message: `Created ${p.primitive} "${created.name}" (${created.id}).`,
              createdIds: [created.id],
            });
            break;
          }
          case 'delete_object': {
            const id = resolveId(String(args.objectId));
            const ok = engine.deleteObject(id, 'ai');
            results.push({
              tool: toolName,
              args,
              status: ok ? 'success' : 'error',
              message: ok ? `Deleted object ${id}.` : `Object "${args.objectId}" not found.`,
            });
            break;
          }
          case 'duplicate_object': {
            const id = resolveId(String(args.objectId));
            const dup = engine.duplicateObject(id);
            results.push({
              tool: toolName,
              args,
              status: dup ? 'success' : 'error',
              message: dup ? `Duplicated as "${dup.name}" (${dup.id}).` : `Object "${args.objectId}" not found.`,
              createdIds: dup ? [dup.id] : undefined,
            });
            break;
          }
          case 'select_object': {
            const id = resolveId(String(args.objectId));
            if (!engine.getObject(id)) {
              results.push({ tool: toolName, args, status: 'error', message: `Object "${args.objectId}" not found.` });
            } else {
              engine.selectObject(id, false);
              results.push({ tool: toolName, args, status: 'success', message: `Selected "${id}".` });
            }
            break;
          }
          case 'transform_object': {
            const id = resolveId(String(args.objectId));
            if (!engine.getObject(id)) {
              results.push({ tool: toolName, args, status: 'error', message: `Object "${args.objectId}" not found.` });
              break;
            }
            engine.setObjectTransform(
              id,
              {
                position: args.position as { x: number; y: number; z: number } | undefined,
                rotation: args.rotation as { x: number; y: number; z: number } | undefined,
                scaling: args.scaling as { x: number; y: number; z: number } | undefined,
              },
              true,
              'ai'
            );
            results.push({ tool: toolName, args, status: 'success', message: `Transformed "${id}".` });
            break;
          }
          case 'edit_mesh': {
            const id = resolveId(String(args.objectId));
            if (!engine.getObject(id)) {
              results.push({ tool: toolName, args, status: 'error', message: `Object "${args.objectId}" not found.` });
              break;
            }
            engine.selectObject(id, false);
            const op = args.operation as string;
            let ok = false;
            if (op === 'subdivide') ok = engine.editSubdivide();
            else if (op === 'smooth') ok = engine.editSmooth();
            else if (op === 'merge_vertices') ok = engine.editMergeVertices();
            else if (op === 'recalculate_normals') ok = engine.editRecalculateNormals();
            else if (op === 'flip_normals') ok = engine.editFlipNormals();
            results.push({
              tool: toolName,
              args,
              status: ok ? 'success' : 'error',
              message: ok ? `Applied ${op} on "${id}".` : `Could not apply ${op}.`,
            });
            break;
          }
          case 'extrude_faces': {
            const id = resolveId(String(args.objectId));
            if (!engine.getObject(id)) {
              results.push({ tool: toolName, args, status: 'error', message: `Object "${args.objectId}" not found.` });
              break;
            }
            engine.selectObject(id, false);
            const ok = engine.editExtrude(Number(args.distance ?? 0.45), args.faceIndices as number[] | undefined, 'ai');
            results.push({
              tool: toolName,
              args,
              status: ok ? 'success' : 'error',
              message: ok ? `Extruded faces on "${id}".` : `Extrude failed.`,
            });
            break;
          }
          case 'bevel_edges': {
            const id = resolveId(String(args.objectId));
            if (!engine.getObject(id)) {
              results.push({ tool: toolName, args, status: 'error', message: `Object "${args.objectId}" not found.` });
              break;
            }
            engine.selectObject(id, false);
            const ok = engine.editBevel(Number(args.amount ?? 0.14), 'ai');
            results.push({
              tool: toolName,
              args,
              status: ok ? 'success' : 'error',
              message: ok ? `Beveled "${id}".` : `Bevel failed.`,
            });
            break;
          }
          case 'apply_boolean': {
            const a = resolveId(String(args.objectIdA));
            const b = resolveId(String(args.objectIdB));
            const res = engine.booleanOperation(args.operation as 'union' | 'subtract' | 'intersect', a, b);
            results.push({
              tool: toolName,
              args,
              status: res ? 'success' : 'error',
              message: res ? `Boolean ${args.operation} produced "${res.name}".` : `Boolean operation failed (check object IDs).`,
              createdIds: res ? [res.id] : undefined,
            });
            break;
          }
          case 'apply_material': {
            const id = resolveId(String(args.objectId));
            const ok = engine.assignMaterial(id, String(args.materialId));
            results.push({
              tool: toolName,
              args,
              status: ok ? 'success' : 'error',
              message: ok ? `Applied material "${args.materialId}" to "${id}".` : `Material or object not found.`,
            });
            break;
          }
          case 'modify_material': {
            const matId = String(args.materialId);
            const existing = engine.materialEngine.getRecord(matId);
            const nextMat: MaterialRecord = existing
              ? { ...existing }
              : {
                  id: matId,
                  name: String(args.name ?? matId),
                  type: 'pbr',
                  baseColor: '#94A3B8',
                  metallic: 0.1,
                  roughness: 0.65,
                  alpha: 1,
                  emissiveColor: '#000000',
                  emissiveIntensity: 0,
                  uScale: 1,
                  vScale: 1,
                  uOffset: 0,
                  vOffset: 0,
                };
            if (args.name) nextMat.name = String(args.name);
            if (args.baseColor) nextMat.baseColor = String(args.baseColor);
            if (args.metallic !== undefined) nextMat.metallic = Number(args.metallic);
            if (args.roughness !== undefined) nextMat.roughness = Number(args.roughness);
            if (args.alpha !== undefined) nextMat.alpha = Number(args.alpha);
            if (args.emissiveColor) nextMat.emissiveColor = String(args.emissiveColor);
            if (args.emissiveIntensity !== undefined) nextMat.emissiveIntensity = Number(args.emissiveIntensity);
            if (args.albedoPreset) nextMat.albedoPreset = args.albedoPreset as MaterialRecord['albedoPreset'];
            engine.upsertMaterial(nextMat, false);
            if (args.assignToObjectId) {
              const target = resolveId(String(args.assignToObjectId));
              engine.assignMaterial(target, matId);
            }
            results.push({
              tool: toolName,
              args,
              status: 'success',
              message: `${existing ? 'Updated' : 'Created'} material "${nextMat.name}".`,
            });
            break;
          }
          case 'create_texture': {
            const matId = String(args.materialId);
            const existing = engine.materialEngine.getRecord(matId);
            if (!existing) {
              results.push({ tool: toolName, args, status: 'error', message: `Material "${matId}" not found.` });
              break;
            }
            engine.upsertMaterial(
              {
                ...existing,
                albedoPreset: args.preset as MaterialRecord['albedoPreset'],
                uScale: Number(args.uScale ?? existing.uScale),
                vScale: Number(args.vScale ?? existing.vScale),
              },
              false
            );
            results.push({
              tool: toolName,
              args,
              status: 'success',
              message: `Applied procedural ${args.preset} texture to "${existing.name}".`,
            });
            break;
          }
          case 'add_light': {
            const l = engine.addLight(args.lightType as 'hemispheric' | 'directional' | 'point' | 'spot', {
              name: args.name ? String(args.name) : undefined,
              color: args.color ? String(args.color) : undefined,
              intensity: args.intensity !== undefined ? Number(args.intensity) : undefined,
              position: args.position as { x: number; y: number; z: number } | undefined,
              castShadows: Boolean(args.castShadows),
            });
            results.push({
              tool: toolName,
              args,
              status: 'success',
              message: `Added ${args.lightType} light "${l.name}".`,
              createdIds: [l.id],
            });
            break;
          }
          case 'create_camera': {
            if (args.preset) {
              engine.setCameraPreset(args.preset as 'perspective' | 'front' | 'back' | 'left' | 'right' | 'top' | 'bottom');
            }
            if (args.fov !== undefined) engine.setCameraFov(Number(args.fov));
            if (args.focusObjectId) {
              engine.selectObject(resolveId(String(args.focusObjectId)), false);
              engine.focusSelected();
            } else {
              engine.frameAll();
            }
            results.push({ tool: toolName, args, status: 'success', message: 'Updated active camera framing.' });
            break;
          }
          case 'organize_scene': {
            if (args.action === 'create_group') {
              const g = engine.addGroup(String(args.name ?? 'Group'));
              results.push({ tool: toolName, args, status: 'success', message: `Created group "${g.name}".`, createdIds: [g.id] });
            } else if (args.action === 'rename' && args.objectId && args.name) {
              engine.renameObject(resolveId(String(args.objectId)), String(args.name));
              results.push({ tool: toolName, args, status: 'success', message: `Renamed to "${args.name}".` });
            } else if (args.action === 'parent' && args.objectId) {
              engine.setParent(resolveId(String(args.objectId)), args.parentId ? resolveId(String(args.parentId)) : null);
              results.push({ tool: toolName, args, status: 'success', message: 'Updated object parenting.' });
            } else {
              results.push({ tool: toolName, args, status: 'error', message: 'Incomplete organize_scene parameters.' });
            }
            break;
          }
          case 'create_skeleton': {
            const skel = engine.characterEngine.createBipedSkeleton(
              String(args.name ?? 'HumanoidRig'),
              args.origin as { x: number; y: number; z: number } | undefined
            );
            if (args.bindObjectId) {
              engine.selectObject(resolveId(String(args.bindObjectId)), false);
              const mesh = engine.getSelectedMesh();
              if (mesh) engine.characterEngine.autoBindMeshToSkeleton(mesh, skel);
            }
            results.push({
              tool: toolName,
              args,
              status: 'success',
              message: `Created skeleton "${skel.name}" with ${skel.bones.length} bones.`,
            });
            break;
          }
          case 'modify_bone': {
            const ok = engine.characterEngine.setBoneTransform(
              String(args.boneName),
              args.rotation as { x: number; y: number; z: number } | undefined,
              args.position as { x: number; y: number; z: number } | undefined
            );
            results.push({
              tool: toolName,
              args,
              status: ok ? 'success' : 'error',
              message: ok ? `Updated bone "${args.boneName}".` : `Bone "${args.boneName}" not found.`,
            });
            break;
          }
          case 'create_animation': {
            const clip: AnimationClipRecord = {
              id: `anim_${Math.random().toString(36).slice(2, 8)}`,
              name: String(args.name),
              frameRate: Number(args.frameRate ?? 30),
              startFrame: 0,
              endFrame: Number(args.endFrame ?? 120),
              loop: Boolean(args.loop ?? true),
              tracks: [],
            };
            engine.animationEngine.setClip(clip);
            options.onClipChanged?.(clip);
            results.push({ tool: toolName, args, status: 'success', message: `Created animation clip "${clip.name}".` });
            break;
          }
          case 'create_keyframe': {
            const id = resolveId(String(args.objectId));
            const obj = engine.getObject(id);
            if (!obj) {
              results.push({ tool: toolName, args, status: 'error', message: `Object "${args.objectId}" not found.` });
              break;
            }
            let clip = engine.animationEngine.getClip();
            if (!clip) {
              clip = {
                id: 'anim_ai',
                name: 'AI Animation',
                frameRate: 30,
                startFrame: 0,
                endFrame: 120,
                loop: true,
                tracks: [],
              };
            }
            const prop = args.property as 'position' | 'rotation' | 'scaling';
            let track = clip.tracks.find((t) => t.targetId === id && t.property === prop);
            if (!track) {
              track = {
                id: `trk_${Math.random().toString(36).slice(2, 8)}`,
                targetId: id,
                targetName: obj.name,
                property: prop,
                keyframes: [],
              };
              clip.tracks.push(track);
            }
            const frame = Number(args.frame);
            track.keyframes = track.keyframes.filter((k) => k.frame !== frame);
            track.keyframes.push({
              id: `kf_${Math.random().toString(36).slice(2, 8)}`,
              frame,
              value: args.value as { x: number; y: number; z: number },
              interpolation: (args.interpolation as 'linear' | 'bezier' | 'step') ?? 'linear',
            });
            engine.animationEngine.setClip({ ...clip });
            options.onClipChanged?.({ ...clip });
            results.push({
              tool: toolName,
              args,
              status: 'success',
              message: `Keyframe added for ${obj.name}.${prop} at frame ${frame}.`,
            });
            break;
          }
          case 'export_scene': {
            const fmt = (args.format as 'glb' | 'gltf' | 'obj' | 'stl') ?? 'glb';
            const res = await engine.exportModel(fmt, String(args.filename ?? 'motive_export'));
            results.push({
              tool: toolName,
              args,
              status: 'success',
              message: `Exported ${res.filename} (${Math.round(res.byteSize / 1024)} KB).`,
            });
            break;
          }
        }
      } catch (err) {
        results.push({
          tool: toolName,
          args,
          status: 'error',
          message: err instanceof Error ? err.message : 'Execution error.',
        });
      }
    }

    engine.history.commitTransaction();
  } catch (err) {
    engine.history.rollbackTransaction();
    throw err;
  }

  return results;
}
