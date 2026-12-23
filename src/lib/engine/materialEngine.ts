import { Color3, DynamicTexture, PBRMaterial, type Scene, Texture } from '@babylonjs/core';
import type { MaterialRecord, TexturePreset } from '@/src/lib/types/studio';

function generatePresetTexture(scene: Scene, preset: TexturePreset, cacheKey: string): DynamicTexture | null {
  if (preset === 'none') return null;
  const size = 256;
  const tex = new DynamicTexture(`proc_${cacheKey}_${preset}`, size, scene, true);
  const ctx = tex.getContext() as CanvasRenderingContext2D;
  let seed = 1337;
  const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

  if (preset === 'concrete') {
    ctx.fillStyle = '#c8ccd2'; ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 4000; i++) {
      const v = 165 + Math.floor(rand() * 55);
      ctx.fillStyle = `rgb(${v},${v + 2},${v + 4})`;
      ctx.fillRect(Math.floor(rand() * size), Math.floor(rand() * size), 2 + Math.floor(rand() * 3), 2 + Math.floor(rand() * 3));
    }
    ctx.strokeStyle = 'rgba(80,85,95,0.22)'; ctx.lineWidth = 2; ctx.strokeRect(1, 1, size - 2, size - 2);
  } else if (preset === 'brushed-metal') {
    ctx.fillStyle = '#b4bcc8'; ctx.fillRect(0, 0, size, size);
    for (let y = 0; y < size; y++) { const s = 155 + Math.floor(rand() * 50); ctx.fillStyle = `rgb(${s},${s + 4},${s + 9})`; ctx.fillRect(0, y, size, 1); }
  } else if (preset === 'wood') {
    ctx.fillStyle = '#7e5534'; ctx.fillRect(0, 0, size, size);
    for (let y = 0; y < size; y++) {
      const w = Math.sin(y * 0.14) * 14 + Math.sin(y * 0.45) * 6;
      ctx.fillStyle = `rgb(${Math.floor(Math.min(255, Math.max(0, 128 + w + (rand() - 0.5) * 14)))},${Math.floor(Math.min(255, Math.max(0, 86 + w * 0.65)))},${Math.floor(Math.min(255, Math.max(0, 52 + w * 0.4)))})`;
      ctx.fillRect(0, y, size, 1);
    }
  } else if (preset === 'marble') {
    ctx.fillStyle = '#e6e8ec'; ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = 'rgba(120,126,138,0.32)';
    for (let v = 0; v < 8; v++) {
      ctx.beginPath(); ctx.lineWidth = 1 + rand() * 3;
      let px = rand() * size, py = 0; ctx.moveTo(px, py);
      for (let s = 0; s < 12; s++) { px += (rand() - 0.5) * 44; py += size / 11; ctx.lineTo(px, py); }
      ctx.stroke();
    }
  } else if (preset === 'fabric') {
    ctx.fillStyle = '#5f6878'; ctx.fillRect(0, 0, size, size);
    for (let y = 0; y < size; y += 4) for (let x = 0; x < size; x += 4) { ctx.fillStyle = (x + y) % 8 === 0 ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.14)'; ctx.fillRect(x, y, 3, 3); }
  } else if (preset === 'checker') {
    for (let y = 0; y < size; y += 32) for (let x = 0; x < size; x += 32) { ctx.fillStyle = (x / 32 + y / 32) % 2 === 0 ? '#343b48' : '#cbd5e1'; ctx.fillRect(x, y, 32, 32); }
  } else if (preset === 'grid') {
    ctx.fillStyle = '#2b313d'; ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = '#60a5fa'; ctx.lineWidth = 2;
    for (let i = 0; i <= size; i += 32) { ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, size); ctx.stroke(); ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(size, i); ctx.stroke(); }
  }
  tex.update();
  return tex;
}

const safeHex = (v: string | undefined, fb: string) => (v && /^#[0-9a-fA-F]{6}$/.test(v) ? v : fb);
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, Number.isFinite(n) ? n : min));

export class MaterialEngine {
  private scene: Scene;
  private cache = new Map<string, PBRMaterial>();
  private records = new Map<string, MaterialRecord>();
  private textureUrls = new Map<string, string>();

  constructor(scene: Scene) { this.scene = scene; }
  registerTextureData(textureId: string, dataUrl: string) { this.textureUrls.set(textureId, dataUrl); }

  applyRecord(record: MaterialRecord): PBRMaterial {
    this.records.set(record.id, { ...record });
    let mat = this.cache.get(record.id);
    if (!mat) { mat = new PBRMaterial(record.id, this.scene); this.cache.set(record.id, mat); }

    mat.name = record.name;
    mat.albedoColor = Color3.FromHexString(safeHex(record.baseColor, '#8A93A3'));
    mat.metallic = clamp(record.metallic, 0, 1);
    mat.roughness = clamp(record.roughness, 0.04, 1);
    mat.alpha = clamp(record.alpha, 0, 1);
    mat.transparencyMode = mat.alpha < 0.99 ? PBRMaterial.PBRMATERIAL_ALPHABLEND : PBRMaterial.PBRMATERIAL_OPAQUE;
    mat.emissiveColor = Color3.FromHexString(safeHex(record.emissiveColor, '#000000'));
    mat.emissiveIntensity = clamp(record.emissiveIntensity, 0, 5);
    mat.backFaceCulling = !record.doubleSided;
    mat.wireframe = !!record.wireframe;

    if (record.albedoTextureId && this.textureUrls.has(record.albedoTextureId)) {
      const url = this.textureUrls.get(record.albedoTextureId)!;
      if (!mat.albedoTexture || (mat.albedoTexture as Texture).url !== url) {
        mat.albedoTexture?.dispose();
        mat.albedoTexture = new Texture(url, this.scene);
      }
    } else if (record.albedoPreset && record.albedoPreset !== 'none') {
      if (!(mat.albedoTexture?.name || '').endsWith(`_${record.albedoPreset}`)) {
        mat.albedoTexture?.dispose();
        mat.albedoTexture = generatePresetTexture(this.scene, record.albedoPreset, record.id);
      }
    } else if (mat.albedoTexture) {
      mat.albedoTexture.dispose();
      mat.albedoTexture = null;
    }

    if (mat.albedoTexture instanceof Texture) {
      mat.albedoTexture.uScale = record.uScale || 1;
      mat.albedoTexture.vScale = record.vScale || 1;
      mat.albedoTexture.uOffset = record.uOffset || 0;
      mat.albedoTexture.vOffset = record.vOffset || 0;
    }
    return mat;
  }

  getMaterial(id: string) { return this.cache.get(id); }
  getRecord(id: string) { return this.records.get(id); }
  listRecords() { return Array.from(this.records.values()); }
  dispose() { for (const m of this.cache.values()) m.dispose(false, true); this.cache.clear(); this.records.clear(); }
}
