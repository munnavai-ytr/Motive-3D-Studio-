import type { AIMode } from '@/lib/types/studio';
import type { AIToolCallPayload } from './toolRegistry';

export interface AIProviderInfo {
  id: 'gemini' | 'openai-compatible' | 'openrouter';
  label: string;
  description: string;
  models: string[];
  configured: boolean;
}

export interface AIOrchestrateResponse {
  reply: string;
  planSummary: string;
  toolCalls: AIToolCallPayload[];
  provider: string;
  model: string;
}

export async function fetchProviderHealth(): Promise<AIProviderInfo[]> {
  try {
    const res = await fetch('/api/ai/health', { cache: 'no-store' });
    if (!res.ok) throw new Error('Health check unavailable.');
    const data = await res.json();
    return data.providers as AIProviderInfo[];
  } catch {
    return [
      {
        id: 'gemini',
        label: 'Google Gemini (Server)',
        description: 'Managed server-side via environment secret GEMINI_API_KEY.',
        models: ['gemini-helium', 'gemini-4-hydrogen', 'gemini-3.5-flash-lite'],
        configured: false,
      },
      {
        id: 'openai-compatible',
        label: 'OpenAI-Compatible (Server)',
        description: 'Optional server-side adapter using OPENAI_API_KEY.',
        models: ['gpt-4o-mini'],
        configured: false,
      },
      {
        id: 'openrouter',
        label: 'OpenRouter (Server)',
        description: 'Optional server-side adapter using OPENROUTER_API_KEY.',
        models: ['google/gemini-2.5-flash'],
        configured: false,
      },
    ];
  }
}

export async function callAIOrchestrator(params: {
  prompt: string;
  mode: AIMode;
  provider: 'gemini' | 'openai-compatible' | 'openrouter';
  model: string;
  sceneContext: unknown;
  history: Array<{ role: string; content: string }>;
  signal?: AbortSignal;
}): Promise<AIOrchestrateResponse> {
  const res = await fetch('/api/ai/orchestrate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: params.signal,
    body: JSON.stringify({
      prompt: params.prompt,
      mode: params.mode,
      provider: params.provider,
      model: params.model,
      sceneContext: params.sceneContext,
      history: params.history,
    }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `AI request failed (${res.status}).`);
  }
  return data as AIOrchestrateResponse;
}

/**
 * Pluggable External 3D Mesh Generation Adapter contract.
 * Never fabricates meshes when unconfigured.
 */
export interface MeshGenerationStatus {
  jobId: string;
  status: 'unconfigured' | 'queued' | 'running' | 'completed' | 'failed';
  message: string;
  glbUrl?: string;
}

export async function requestExternalMeshGeneration(params: {
  type: 'text-to-3d' | 'image-to-3d';
  prompt?: string;
  endpoint?: string;
}): Promise<MeshGenerationStatus> {
  if (!params.endpoint || !params.endpoint.trim()) {
    return {
      jobId: '',
      status: 'unconfigured',
      message:
        'External mesh generation requires a configured Text-to-3D / Image-to-3D provider endpoint in Settings. Use AI Scene Builder for immediate procedural 3D creation using MOTIVE studio tools.',
    };
  }
  return {
    jobId: '',
    status: 'failed',
    message:
      'Direct browser requests to external 3D generation endpoints are disabled for security. Configure a server-side adapter route for your chosen provider.',
  };
}
