import type { SceneEngine } from '@/src/lib/engine/sceneEngine';
import type { AIToolExecutionResult, AnimationClipRecord, MaterialRecord } from '@/src/lib/types/studio';
import { TOOL_SCHEMAS, type AIToolCallPayload, type ToolName } from './toolRegistry';

export async function executeAIToolCalls(
  engine: SceneEngine,
  toolCalls: AIToolCallPayload[],
  options: { label: string; signal?: AbortSignal; onClipChanged?: (clip: AnimationClipRecord) => void }
): Promise<AIToolExecutionResult[]> {
  const results: AIToolExecutionResult[] = [];
  const createdNames = new Map<string, string>();
  const resolveId = (raw: string) => {
    if (engine.getObject(raw)) return raw;
    if (createdNames.has(raw)) return createdNames.get(raw)!;
    const match = engine.listObjects().find((o) => o.name.toLowerCase() === raw.toLowerCase());
    return match ? match.id : raw;
  };

  engine.history.beginTransaction(options.label, 'ai');
  try {
    for (const call of toolCalls) {
      if (options.signal?.aborted) { results.push({ tool: call.tool, args: call.args, status: 'skipped', message: 'Cancelled.' }); break; }
      if (!(call.tool in TOOL_SCHEMAS)) { results.push({ tool: call.tool, args: call.args, status: 'error', message: `Rejected unregistered tool "${call.tool}".` }); continue; }
      const toolName = call.tool as ToolName;
      const parsed = TOOL_SCHEMAS[toolName].safeParse(call.args);
      if (!parsed.success) { results.push({ tool: toolName, args: call.args, status: 'error', message: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ') }); continue; }
      const args = parsed.data as Record<string, unknown>;
      try {
        switch (toolName) {
          case 'add_object': {
            const p = args as { primitive: 'cube' | 'sphere' | 'uvsphere' | 'cylinder' | 'cone' | 'plane' | 'torus' | 'capsule'; name: string; position?: { x: number; y: number; z: number }; rotation?: { x: number; y: number; z: number }; scaling?: { x: number; y: number; z: number }; materialId?: string; params?: Record<string, number>; };
            const c = engine.addPrimitive(p.primitive, { ...p, source: 'ai' });
            createdNames.set(p.name, c.id);
            results.push({ tool: toolName, args, status: 'success', message: `Created ${p.primitive} "${c.name}".`, createdIds: [c.id] });
            break;
          }
          case 'delete_object': { const ok = engine.deleteObject(resolveId(String(args.objectId)), 'ai'); results.push({ tool: toolName, args, status: ok ? 'success' : 'error', message: ok ? 'Deleted object.' : 'Object not found.' }); break; }
          case 'duplicate_object': { const d = engine.duplicateObject(resolveId(String(args.objectId))); results.push({ tool: toolName, args, status: d ? 'success' : 'error', message: d ? `Duplicated as "${d.name}".` : 'Object not found.' }); break; }
          case 'select_object': { const id = resolveId(String(args.objectId)); const ok = !!engine.getObject(id); if (ok) engine.selectObject(id, false); results.push({ tool: toolName, args, status: ok ? 'success' : 'error', message: ok ? `Selected "${id}".` : 'Object not found.' }); break; }
          case 'transform_object': {
            const id = resolveId(String(args.objectId)); if (!engine.getObject(id)) { results.push({ tool: toolName, args, status: 'error', message: 'Object not found.' }); break; }
            engine.setObjectTransform(id, { position: args.position as { x: number; y: number; z: number } | undefined, rotation: args.rotation as { x: number; y: number; z: number } | undefined, scaling: args.scaling as { x: number; y: number; z: number } | undefined }, true, 'ai');
            results.push({ tool: toolName, args, status: 'success', message: `Transformed "${id}".` }); break;
          }
          case 'edit_mesh': {
            const id = resolveId(String(args.objectId)); if (!engine.getObject(id)) { results.push({ tool: toolName, args, status: 'error', message: 'Object not found.' }); break; }
            engine.selectObject(id, false); const op = String(args.operation);
            const ok = op === 'subdivide' ? engine.editSubdivide() : op === 'smooth' ? engine.editSmooth() : op === 'merge_vertices' ? engine.editMergeVertices() : op === 'recalculate_normals' ? engine.editRecalculateNormals() : engine.editFlipNormals();
            results.push({ tool: toolName, args, status: ok ? 'success' : 'error', message: ok ? `Applied ${op}.` : 'Operation failed.' }); break;
          }
          case 'extrude_faces': { const id = resolveId(String(args.objectId)); engine.selectObject(id, false); const ok = engine.editExtrude(Number(args.distance ?? 0.45), args.faceIndices as number[] | undefined, 'ai'); results.push({ tool: toolName, args, status: ok ? 'success' : 'error', message: ok ? 'Extruded faces.' : 'Extrude failed.' }); break; }
          case 'bevel_edges': { const id = resolveId(String(args.objectId)); engine.selectObject(id, false); const ok = engine.editBevel(Number(args.amount ?? 0.14), 'ai'); results.push({ tool: toolName, args, status: ok ? 'success' : 'error', message: ok ? 'Beveled mesh.' : 'Bevel failed.' }); break; }
          case 'apply_boolean': { const r = engine.booleanOperation(args.operation as 'union' | 'subtract' | 'intersect', resolveId(String(args.objectIdA)), resolveId(String(args.objectIdB))); results.push({ tool: toolName, args, status: r ? 'success' : 'error', message: r ? `Boolean produced "${r.name}".` : 'Boolean failed.' }); break; }
          case 'apply_material': { const ok = engine.assignMaterial(resolveId(String(args.objectId)), String(args.materialId)); results.push({ tool: toolName, args, status: ok ? 'success' : 'error', message: ok ? 'Material applied.' : 'Object or material not found.' }); break; }
          case 'modify_material': {
            const matId = String(args.materialId), ex = engine.materialEngine.getRecord(matId);
            const next: MaterialRecord = ex ? { ...ex } : { id: matId, name: String(args.name ?? matId), type: 'pbr', baseColor: '#94A3B8', metallic: 0.1, roughness: 0.65, alpha: 1, emissiveColor: '#000000', emissiveIntensity: 0, uScale: 1, vScale: 1, uOffset: 0, vOffset: 0 };
            if (args.name) next.name = String(args.name); if (args.baseColor) next.baseColor = String(args.baseColor);
            if (args.metallic !== undefined) next.metallic = Number(args.metallic); if (args.roughness !== undefined) next.roughness = Number(args.roughness);
            if (args.alpha !== undefined) next.alpha = Number(args.alpha); if (args.emissiveColor) next.emissiveColor = String(args.emissiveColor);
            if (args.emissiveIntensity !== undefined) next.emissiveIntensity = Number(args.emissiveIntensity);
            if (args.albedoPreset) next.albedoPreset = args.albedoPreset as MaterialRecord['albedoPreset'];
            engine.upsertMaterial(next, false); if (args.assignToObjectId) engine.assignMaterial(resolveId(String(args.assignToObjectId)), matId);
            results.push({ tool: toolName, args, status: 'success', message: `${ex ? 'Updated' : 'Created'} material "${next.name}".` }); break;
          }
          case 'create_texture': {
            const ex = engine.materialEngine.getRecord(String(args.materialId)); if (!ex) { results.push({ tool: toolName, args, status: 'error', message: 'Material not found.' }); break; }
            engine.upsertMaterial({ ...ex, albedoPreset: args.preset as MaterialRecord['albedoPreset'], uScale: Number(args.uScale ?? ex.uScale), vScale: Number(args.vScale ?? ex.vScale) }, false);
            results.push({ tool: toolName, args, status: 'success', message: `Applied ${args.preset} texture.` }); break;
          }
          case 'add_light': { const l = engine.addLight(args.lightType as 'hemispheric' | 'directional' | 'point' | 'spot', { name: args.name ? String(args.name) : undefined, color: args.color ? String(args.color) : undefined, intensity: args.intensity !== undefined ? Number(args.intensity) : undefined, position: args.position as { x: number; y: number; z: number } | undefined, castShadows: Boolean(args.castShadows) }); results.push({ tool: toolName, args, status: 'success', message: `Added light "${l.name}".` }); break; }
          case 'create_camera': { if (args.preset) engine.setCameraPreset(args.preset as 'perspective' | 'front' | 'back' | 'left' | 'right' | 'top' | 'bottom'); if (args.fov !== undefined) engine.setCameraFov(Number(args.fov)); if (args.focusObjectId) { engine.selectObject(resolveId(String(args.focusObjectId)), false); engine.focusSelected(); } else engine.frameAll(); results.push({ tool: toolName, args, status: 'success', message: 'Camera updated.' }); break; }
          case 'organize_scene': {
            if (args.action === 'create_group') { const g = engine.addGroup(String(args.name ?? 'Group')); results.push({ tool: toolName, args, status: 'success', message: `Created group "${g.name}".` }); }
            else if (args.action === 'rename' && args.objectId && args.name) { engine.renameObject(resolveId(String(args.objectId)), String(args.name)); results.push({ tool: toolName, args, status: 'success', message: `Renamed to "${args.name}".` }); }
            else if (args.action === 'parent' && args.objectId) { engine.setParent(resolveId(String(args.objectId)), args.parentId ? resolveId(String(args.parentId)) : null); results.push({ tool: toolName, args, status: 'success', message: 'Updated parent.' }); }
            else results.push({ tool: toolName, args, status: 'error', message: 'Invalid organize_scene arguments.' });
            break;
          }
          case 'create_skeleton': {
            const skel = engine.characterEngine.createBipedSkeleton(String(args.name ?? 'HumanoidRig'), args.origin as { x: number; y: number; z: number } | undefined);
            if (args.bindObjectId) { engine.selectObject(resolveId(String(args.bindObjectId)), false); const m = engine.getSelectedMesh(); if (m) engine.characterEngine.autoBindMeshToSkeleton(m, skel); }
            results.push({ tool: toolName, args, status: 'success', message: `Created skeleton with ${skel.bones.length} bones.` }); break;
          }
          case 'modify_bone': { const ok = engine.characterEngine.setBoneTransform(String(args.boneName), args.rotation as { x: number; y: number; z: number } | undefined, args.position as { x: number; y: number; z: number } | undefined); results.push({ tool: toolName, args, status: ok ? 'success' : 'error', message: ok ? `Updated bone "${args.boneName}".` : 'Bone not found.' }); break; }
          case 'create_animation': { const clip: AnimationClipRecord = { id: `anim_${Math.random().toString(36).slice(2, 8)}`, name: String(args.name), frameRate: Number(args.frameRate ?? 30), startFrame: 0, endFrame: Number(args.endFrame ?? 120), loop: Boolean(args.loop ?? true), tracks: [] }; engine.animationEngine.setClip(clip); options.onClipChanged?.(clip); results.push({ tool: toolName, args, status: 'success', message: `Created animation "${clip.name}".` }); break; }
          case 'create_keyframe': {
            const id = resolveId(String(args.objectId)), obj = engine.getObject(id); if (!obj) { results.push({ tool: toolName, args, status: 'error', message: 'Object not found.' }); break; }
            const clip = engine.animationEngine.getClip() ?? { id: 'anim_ai', name: 'AI Animation', frameRate: 30, startFrame: 0, endFrame: 120, loop: true, tracks: [] };
            const prop = args.property as 'position' | 'rotation' | 'scaling';
            let trk = clip.tracks.find((t) => t.targetId === id && t.property === prop);
            if (!trk) { trk = { id: `trk_${Math.random().toString(36).slice(2, 8)}`, targetId: id, targetName: obj.name, property: prop, keyframes: [] }; clip.tracks.push(trk); }
            const f = Number(args.frame); trk.keyframes = trk.keyframes.filter((k) => k.frame !== f);
            trk.keyframes.push({ id: `kf_${Math.random().toString(36).slice(2, 8)}`, frame: f, value: args.value as { x: number; y: number; z: number }, interpolation: (args.interpolation as 'linear' | 'bezier' | 'step') ?? 'linear' });
            engine.animationEngine.setClip({ ...clip }); options.onClipChanged?.({ ...clip });
            results.push({ tool: toolName, args, status: 'success', message: `Keyframe added at frame ${f}.` }); break;
          }
          case 'export_scene': { const r = await engine.exportModel((args.format as 'glb' | 'gltf' | 'obj' | 'stl') ?? 'glb', String(args.filename ?? 'motive_export')); results.push({ tool: toolName, args, status: 'success', message: `Exported ${r.filename}.` }); break; }
        }
      } catch (err) { results.push({ tool: toolName, args, status: 'error', message: err instanceof Error ? err.message : 'Execution error.' }); }
    }
    engine.history.commitTransaction();
  } catch (err) { engine.history.rollbackTransaction(); throw err; }
  return results;
}
