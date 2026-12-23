import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Box,
  CheckCircle2,
  Loader2,
  Send,
  Sparkles,
  Square,
  Undo2,
  XCircle,
} from 'lucide-react';
import { useStudioStore } from '@/src/lib/store/useStudioStore';
import {
  callAIOrchestrator,
  fetchProviderHealth,
  requestExternalMeshGeneration,
  type AIProviderInfo,
} from '@/src/lib/ai/providers';
import { executeAIToolCalls } from '@/src/lib/ai/sceneExecutor';
import type { AIMessage, AIMode } from '@/src/lib/types/studio';

const AI_MODES: Array<{ id: AIMode; label: string; hint: string }> = [
  { id: 'scene-builder', label: 'Scene Builder', hint: 'Build props, rooms, pedestals, and lighting.' },
  { id: 'object-assistant', label: 'Object Editor', hint: 'Transform, subdivide, bevel, extrude, or combine.' },
  { id: 'material-assistant', label: 'Material Assistant', hint: 'Create PBR shaders and procedural textures.' },
  { id: 'character-assistant', label: 'Character Rig', hint: 'Create biped skeletons and pose bones.' },
  { id: 'animation-assistant', label: 'Animation', hint: 'Create clips and keyframe motion tracks.' },
  { id: 'learning-assistant', label: 'Advisor', hint: 'Ask how to model, sculpt, rig, or optimize.' },
];

const QUICK_PROMPTS: Array<{ mode: AIMode; text: string }> = [
  { mode: 'scene-builder', text: 'Create a minimalist exhibition pedestal with a brushed steel torus and dramatic warm key light.' },
  { mode: 'material-assistant', text: 'Apply polished Carrara marble to the selected object and create an anodized cobalt material.' },
  { mode: 'animation-assistant', text: 'Create a smooth 120-frame turntable rotation animation on the selected object.' },
  { mode: 'character-assistant', text: 'Create a humanoid biped skeleton rig at the origin ready for Pose Mode.' },
];

export function AIStudioView() {
  const engine = useStudioStore((s) => s.engine);
  const settings = useStudioStore((s) => s.settings);
  const aiMode = useStudioStore((s) => s.aiMode);
  const setAIMode = useStudioStore((s) => s.setAIMode);
  const aiMessages = useStudioStore((s) => s.aiMessages);
  const addAIMessage = useStudioStore((s) => s.addAIMessage);
  const setActiveClip = useStudioStore((s) => s.setActiveClip);
  const setRoute = useStudioStore((s) => s.setRoute);
  const canUndo = useStudioStore((s) => s.canUndo);
  const pushToast = useStudioStore((s) => s.pushToast);

  const [subTab, setSubTab] = useState<'orchestrator' | 'external-mesh'>('orchestrator');
  const [prompt, setPrompt] = useState('');
  const [isRunning, setIsRunning] = useState(false);
  const [providers, setProviders] = useState<AIProviderInfo[]>([]);
  const [meshPrompt, setMeshPrompt] = useState('');
  const [meshStatus, setMeshStatus] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fetchProviderHealth().then(setProviders);
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [aiMessages.length]);

  const activeProvider = providers.find((p) => p.id === settings.aiProvider);

  const handleSend = async (customPrompt?: string) => {
    const text = (customPrompt ?? prompt).trim();
    if (!text || isRunning) return;
    if (!engine) {
      pushToast('Open a project workspace first so AI can act on the live 3D scene.', 'warning');
      return;
    }

    const userMsg: AIMessage = {
      id: `ai_${Date.now()}_u`,
      role: 'user',
      content: text,
      mode: aiMode,
      timestamp: Date.now(),
    };
    addAIMessage(userMsg);
    setPrompt('');
    setIsRunning(true);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const response = await callAIOrchestrator({
        prompt: text,
        mode: aiMode,
        provider: settings.aiProvider,
        model: settings.aiModel,
        sceneContext: engine.getSceneContextSummary(),
        history: aiMessages.slice(-8).map((m) => ({ role: m.role, content: m.content })),
        signal: controller.signal,
      });

      const toolResults =
        response.toolCalls && response.toolCalls.length > 0
          ? await executeAIToolCalls(engine, response.toolCalls, {
              label: `AI (${aiMode}): ${text.slice(0, 32)}`,
              signal: controller.signal,
              onClipChanged: (clip) => setActiveClip(clip),
            })
          : [];

      const okCount = toolResults.filter((r) => r.status === 'success').length;
      const errCount = toolResults.filter((r) => r.status === 'error').length;

      addAIMessage({
        id: `ai_${Date.now()}_a`,
        role: 'assistant',
        content: response.reply,
        planSummary: response.planSummary,
        toolResults,
        mode: aiMode,
        timestamp: Date.now(),
        provider: response.provider,
        model: response.model,
      });

      if (okCount > 0) {
        pushToast(`AI executed ${okCount} scene action${okCount > 1 ? 's' : ''}.`, 'success');
      } else if (errCount > 0) {
        pushToast(`AI action finished with ${errCount} error${errCount > 1 ? 's' : ''}.`, 'warning');
      }
    } catch (err) {
      if ((err as Error).name === 'AbortError') {
        addAIMessage({
          id: `ai_${Date.now()}_c`,
          role: 'system',
          content: 'AI request cancelled.',
          mode: aiMode,
          timestamp: Date.now(),
        });
      } else {
        const message = err instanceof Error ? err.message : 'AI request failed.';
        addAIMessage({
          id: `ai_${Date.now()}_e`,
          role: 'assistant',
          content: 'Could not complete the AI request.',
          error: message,
          mode: aiMode,
          timestamp: Date.now(),
        });
        pushToast(message, 'error');
      }
    } finally {
      abortRef.current = null;
      setIsRunning(false);
    }
  };

  const handleCancel = () => {
    abortRef.current?.abort();
  };

  const handleUndoLast = async () => {
    if (!engine) return;
    const entry = await engine.history.undo();
    if (entry) pushToast(`Undid: ${entry.label}`, 'info');
  };

  const handleExternalMeshCheck = async (type: 'text-to-3d' | 'image-to-3d') => {
    const res = await requestExternalMeshGeneration({
      type,
      prompt: meshPrompt,
      endpoint: settings.aiMeshEndpoint,
    });
    setMeshStatus(res.message);
  };

  return (
    <div className="flex h-full flex-col bg-[#0F1115] text-[#F0F2F5]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#2A2F3A] bg-[#161920] px-4 py-3 sm:px-6">
        <div className="flex items-center gap-3">
          <Sparkles className="h-4 w-4 text-[#3B82F6]" />
          <div>
            <h1 className="text-sm font-semibold">AI Studio</h1>
            <p className="text-[11px] text-[#9BA3B0]">
              Executes validated MOTIVE 3D tools directly on the live scene
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSubTab('orchestrator')}
            className={`h-8 rounded-md px-3 text-xs font-medium transition-colors ${
              subTab === 'orchestrator'
                ? 'bg-[#3B82F6] text-white'
                : 'border border-[#2A2F3A] bg-[#1E222B] text-[#9BA3B0] hover:text-[#F0F2F5]'
            }`}
          >
            Tool Orchestrator
          </button>
          <button
            type="button"
            onClick={() => setSubTab('external-mesh')}
            className={`h-8 rounded-md px-3 text-xs font-medium transition-colors ${
              subTab === 'external-mesh'
                ? 'bg-[#3B82F6] text-white'
                : 'border border-[#2A2F3A] bg-[#1E222B] text-[#9BA3B0] hover:text-[#F0F2F5]'
            }`}
          >
            Text / Image-to-3D Adapter
          </button>
          {engine && (
            <button
              type="button"
              onClick={() => setRoute('workspace')}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#2A2F3A] bg-[#1E222B] px-3 text-xs text-[#F0F2F5] hover:border-[#3B82F6]"
            >
              <Box className="h-3.5 w-3.5 text-[#3B82F6]" />
              <span>View Scene</span>
            </button>
          )}
        </div>
      </div>

      {subTab === 'external-mesh' ? (
        <div className="flex-1 overflow-y-auto px-4 py-6 pb-20 sm:px-6 md:pb-8">
          <div className="mx-auto max-w-2xl space-y-5">
            <div className="flex items-start gap-3 rounded-lg border border-amber-500/35 bg-amber-950/25 p-4 text-xs text-amber-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <div className="space-y-1">
                <p className="font-medium text-amber-100">External 3D Mesh Adapter Required</p>
                <p className="leading-relaxed text-amber-200/90">
                  Direct neural Text-to-3D and Image-to-3D mesh generation requires an external provider adapter configured on the server. MOTIVE never fabricates placeholder meshes and labels them as AI-generated.
                </p>
              </div>
            </div>

            <div className="space-y-3 rounded-lg border border-[#2A2F3A] bg-[#161920] p-5">
              <h2 className="text-sm font-semibold">Check External Adapter</h2>
              <textarea
                rows={3}
                value={meshPrompt}
                onChange={(e) => setMeshPrompt(e.target.value)}
                placeholder="Describe a mesh you would send to an external Text-to-3D service..."
                className="w-full rounded-md border border-[#2A2F3A] bg-[#0F1115] p-3 text-xs text-[#F0F2F5] placeholder-[#6B7280] focus:border-[#3B82F6] focus:outline-none"
              />
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => handleExternalMeshCheck('text-to-3d')}
                  className="h-9 rounded-md border border-[#2A2F3A] bg-[#1E222B] px-3.5 text-xs font-medium text-[#F0F2F5] hover:border-[#3B82F6]"
                >
                  Request Text-to-3D
                </button>
                <button
                  type="button"
                  onClick={() => handleExternalMeshCheck('image-to-3d')}
                  className="h-9 rounded-md border border-[#2A2F3A] bg-[#1E222B] px-3.5 text-xs font-medium text-[#F0F2F5] hover:border-[#3B82F6]"
                >
                  Request Image-to-3D
                </button>
                <button
                  type="button"
                  onClick={() => setSubTab('orchestrator')}
                  className="h-9 rounded-md bg-[#3B82F6] px-3.5 text-xs font-medium text-white hover:bg-[#2563EB]"
                >
                  Use AI Scene Builder Instead
                </button>
              </div>
              {meshStatus && (
                <p className="rounded-md border border-[#2A2F3A] bg-[#0F1115] p-3 text-xs text-[#9BA3B0]">
                  {meshStatus}
                </p>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex items-center gap-1.5 overflow-x-auto border-b border-[#2A2F3A] bg-[#12151C] px-4 py-2 sm:px-6">
            {AI_MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setAIMode(m.id)}
                className={`shrink-0 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  aiMode === m.id
                    ? 'bg-[#3B82F6]/20 text-[#3B82F6] ring-1 ring-[#3B82F6]/50'
                    : 'text-[#9BA3B0] hover:bg-[#1E222B] hover:text-[#F0F2F5]'
                }`}
              >
                {m.label}
              </button>
            ))}
            <div className="ml-auto flex shrink-0 items-center gap-2 pl-3 text-[11px] text-[#9BA3B0]">
              <span className={activeProvider?.configured ? 'text-emerald-400' : 'text-amber-400'}>
                {activeProvider?.label ?? settings.aiProvider}:{' '}
                {activeProvider?.configured ? 'Ready' : 'Server key missing'}
              </span>
              {canUndo && engine && (
                <button
                  type="button"
                  onClick={handleUndoLast}
                  className="inline-flex h-7 items-center gap-1 rounded border border-[#2A2F3A] bg-[#1E222B] px-2 text-[11px] text-[#F0F2F5] hover:border-[#3B82F6]"
                >
                  <Undo2 className="h-3 w-3" />
                  <span>Undo</span>
                </button>
              )}
            </div>
          </div>

          {!engine && (
            <div className="flex items-center justify-between gap-3 border-b border-amber-500/30 bg-amber-950/30 px-4 py-2 text-xs text-amber-200 sm:px-6">
              <span>No active 3D scene loaded. Open or create a project from Home to run AI tools.</span>
              <button
                type="button"
                onClick={() => setRoute('home')}
                className="shrink-0 font-medium text-amber-100 underline"
              >
                Go to Home
              </button>
            </div>
          )}

          <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-6">
            <div className="mx-auto max-w-3xl space-y-4">
              {aiMessages.length === 0 && (
                <div className="space-y-4 py-6">
                  <div className="text-center">
                    <h2 className="text-sm font-semibold text-[#F0F2F5]">
                      {AI_MODES.find((m) => m.id === aiMode)?.label}
                    </h2>
                    <p className="mt-1 text-xs text-[#9BA3B0]">
                      {AI_MODES.find((m) => m.id === aiMode)?.hint}
                    </p>
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {QUICK_PROMPTS.map((q) => (
                      <button
                        key={q.text}
                        type="button"
                        onClick={() => {
                          setAIMode(q.mode);
                          handleSend(q.text);
                        }}
                        className="rounded-lg border border-[#2A2F3A] bg-[#161920] p-3 text-left text-xs leading-relaxed text-[#9BA3B0] transition-colors hover:border-[#3B82F6] hover:text-[#F0F2F5]"
                      >
                        {q.text}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {aiMessages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[92%] rounded-lg border px-3.5 py-2.5 text-xs leading-relaxed sm:max-w-[82%] ${
                      msg.role === 'user'
                        ? 'border-[#3B82F6]/50 bg-[#3B82F6]/15 text-[#F0F2F5]'
                        : msg.role === 'system'
                          ? 'border-[#2A2F3A] bg-[#161920] text-[#9BA3B0]'
                          : 'border-[#2A2F3A] bg-[#161920] text-[#F0F2F5]'
                    }`}
                  >
                    <p className="whitespace-pre-wrap">{msg.content}</p>
                    {msg.error && (
                      <p className="mt-2 rounded border border-red-500/40 bg-red-950/30 px-2.5 py-1.5 text-[11px] text-red-300">
                        {msg.error}
                      </p>
                    )}
                    {msg.planSummary && (
                      <p className="mt-2 border-t border-[#2A2F3A] pt-2 text-[11px] text-[#9BA3B0]">
                        Plan: {msg.planSummary}
                      </p>
                    )}
                    {msg.toolResults && msg.toolResults.length > 0 && (
                      <div className="mt-2 space-y-1 border-t border-[#2A2F3A] pt-2">
                        {msg.toolResults.map((tr, i) => (
                          <div key={i} className="flex items-start gap-1.5 text-[11px]">
                            {tr.status === 'success' ? (
                              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                            ) : (
                              <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-400" />
                            )}
                            <span>
                              <span className="font-mono text-[#F0F2F5]">{tr.tool}</span>
                              <span className="text-[#9BA3B0]"> — {tr.message}</span>
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ))}
              <div ref={endRef} />
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSend();
            }}
            className="border-t border-[#2A2F3A] bg-[#161920] px-4 py-3 pb-20 sm:px-6 md:pb-3"
          >
            <div className="mx-auto flex max-w-3xl items-end gap-2">
              <textarea
                rows={1}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSend();
                  }
                }}
                placeholder="Tell MOTIVE AI what to build, edit, shade, rig, or animate..."
                className="min-h-[42px] max-h-32 flex-1 resize-none rounded-md border border-[#2A2F3A] bg-[#0F1115] px-3 py-2.5 text-xs text-[#F0F2F5] placeholder-[#6B7280] focus:border-[#3B82F6] focus:outline-none"
              />
              {isRunning ? (
                <button
                  type="button"
                  onClick={handleCancel}
                  className="flex h-[42px] items-center gap-1.5 rounded-md border border-red-500/40 bg-red-950/40 px-3.5 text-xs font-medium text-red-300 hover:bg-red-900/40"
                >
                  <Square className="h-3.5 w-3.5" />
                  <span>Cancel</span>
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={!prompt.trim()}
                  className="flex h-[42px] items-center gap-1.5 rounded-md bg-[#3B82F6] px-4 text-xs font-medium text-white transition-colors hover:bg-[#2563EB] disabled:opacity-45"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>Run</span>
                </button>
              )}
            </div>
            {isRunning && (
              <div className="mx-auto mt-2 flex max-w-3xl items-center gap-2 text-[11px] text-[#9BA3B0]">
                <Loader2 className="h-3 w-3 animate-spin text-[#3B82F6]" />
                <span>Planning structured scene operations via {settings.aiProvider}...</span>
              </div>
            )}
          </form>
        </div>
      )}
    </div>
  );
}
