import type { AIMode } from '@/src/lib/types/studio';
import type { AIToolCallPayload } from './toolRegistry';

export interface AIProviderInfo { id: 'gemini' | 'openai-compatible' | 'openrouter'; label: string; description: string; models: string[]; configured: boolean; }
export interface AIOrchestrateResponse { reply: string; planSummary: string; toolCalls: AIToolCallPayload[]; provider: string; model: string; }

export async function fetchProviderHealth(): Promise<AIProviderInfo[]> {
  try {
    const res = await fetch('/api/ai/health', { cache: 'no-store' });
    if (!res.ok) throw new Error('Health unavailable');
    return (await res.json()).providers as AIProviderInfo[];
  } catch {
    return [
      { id: 'gemini', label: 'Google Gemini (Server)', description: 'Uses server-side GEMINI_API_KEY.', models: ['gemini-helium', 'gemini-4-hydrogen', 'gemini-3.5-flash-lite'], configured: false },
      { id: 'openai-compatible', label: 'OpenAI-Compatible (Server)', description: 'Uses server-side OPENAI_API_KEY.', models: ['gpt-4o-mini', 'gpt-4o'], configured: false },
      { id: 'openrouter', label: 'OpenRouter (Server)', description: 'Uses server-side OPENROUTER_API_KEY.', models: ['google/gemini-2.5-flash'], configured: false },
    ];
  }
}

export async function callAIOrchestrator(params: {
  prompt: string; mode: AIMode; provider: 'gemini' | 'openai-compatible' | 'openrouter';
  model: string; sceneContext: unknown; history: Array<{ role: string; content: string }>; signal?: AbortSignal;
}): Promise<AIOrchestrateResponse> {
  const res = await fetch('/api/ai/orchestrate', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: params.signal,
    body: JSON.stringify(params),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error || `AI request failed (${res.status}).`);
  return data as AIOrchestrateResponse;
}

export async function requestExternalMeshGeneration(params: { type: 'text-to-3d' | 'image-to-3d'; prompt?: string; endpoint?: string }) {
  if (!params.endpoint?.trim()) {
    return { status: 'unconfigured' as const, message: 'External Text-to-3D / Image-to-3D generation requires a configured external provider adapter. Use AI Scene Builder for immediate procedural 3D creation using MOTIVE studio tools.' };
  }
  return { status: 'failed' as const, message: 'Configure a server-side proxy route for your external 3D mesh provider to keep credentials private.' };
}
