'use client';

import { useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Send,
  Square,
  Trash2,
  Undo2,
  Wand2,
} from 'lucide-react';
import { callAIOrchestrator, requestExternalMeshGeneration } from '@/lib/ai/providers';
import { executeAIToolCalls } from '@/lib/ai/sceneExecutor';
import { dbService } from '@/lib/storage/indexedDb';
import { useStudioStore } from '@/lib/store/useStudioStore';
import type { AIMode } from '@/lib/types/studio';

const MODE_LIST: Array<{ id: AIMode; label: string; sample: string }> = [
  {
    id: 'scene-builder',
    label: 'Scene Builder',
    sample:
      'Create a modern minimalist pavilion with a concrete base, glass wall, walnut accent column, pool water slab, and warm key lighting.',
  },
  {
    id: 'object-assistant',
    label: 'Object Assistant',
    sample: 'Extrude the selected object slightly, bevel it, and double its vertical scale.',
  },
  {
    id: 'material-assistant',
    label: 'Material Assistant',
    sample: 'Give the selected object a brushed steel PBR material with metallic 0.92 and roughness 0.25.',
  },
  {
    id: 'character-assistant',
    label: 'Character Assistant',
    sample: 'Create a biped humanoid skeleton rig positioned at the origin ready for posing.',
  },
  {
    id: 'animation-assistant',
    label: 'Animation Assistant',
    sample: 'Animate the selected object rotating 360 degrees smoothly over 120 frames.',
  },
  {
    id: 'learning-assistant',
    label: 'Learning Assistant',
    sample: 'How should I prepare a mesh for smooth sculpting on an Android smartphone?',
  },
];

export function AIStudioView() {
  const engine = useStudioStore((s) => s.engine);
  const aiMessages = useStudioStore((s) => s.aiMessages);
  const aiMode = useStudioStore((s) => s.aiMode);
  const settings = useStudioStore((s) => s.settings);
  const canUndo = useStudioStore((s) => s.canUndo);
  const setAIMode = useStudioStore((s) => s.setAIMode);
  const addAIMessage = useStudioStore((s) => s.addAIMessage);
  const setAIMessages = useStudioStore((s) => s.setAIMessages);
  const setActiveClip = useStudioStore((s) => s.setActiveClip);
  const setRoute = useStudioStore((s) => s.setRoute);
  const pushToast = useStudioStore((s) => s.pushToast);

  const [tab, setTab] = useState<'orchestrator' | 'mesh-gen'>('orchestrator');
  const [prompt, setPrompt] = useState('');
  const [isRunning, setIsRunning] = useState(false);
  const [meshPrompt, setMeshPrompt] = useState('');
  const [meshNotice, setMeshNotice] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const handleSend = async (customPrompt?: string) => {
    const text = (customPrompt ?? prompt).trim();
    if (!text || isRunning) return;

    if (!engine) {
      pushToast('Open a project in Workspace first so AI can modify the live 3D scene.', 'warning');
      setRoute('home');
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;
    setIsRunning(true);
    setPrompt('');

    addAIMessage({
      id: `msg_${Math.random().toString(36).slice(2, 9)}`,
      role: 'user',
      content: text,
      mode: aiMode,
      timestamp: Date.now(),
    });

    try {
      const sceneContext = engine.getSceneContextSummary();
      const recentHistory = aiMessages.slice(-6).map((m) => ({
        role: m.role,
        content: m.content,
      }));

      const response = await callAIOrchestrator({
        prompt: text,
        mode: aiMode,
        provider: settings.aiProvider,
        model: settings.aiModel,
        sceneContext,
        history: recentHistory,
        signal: controller.signal,
      });

      const toolResults =
        response.toolCalls.length > 0
          ? await executeAIToolCalls(engine, response.toolCalls, {
              label: `AI: ${text.slice(0, 36)}`,
              signal: controller.signal,
              onClipChanged: (clip) => setActiveClip(clip),
            })
          : [];

      if (toolResults.length > 0) {
        engine.frameAll();
      }

      addAIMessage({
        id: `msg_${Math.random().toString(36).slice(2, 9)}`,
        role: 'assistant',
        content: response.reply,
        planSummary: response.planSummary,
        toolResults,
        provider: response.provider,
        model: response.model,
        mode: aiMode,
        timestamp: Date.now(),
      });

      const okCount = toolResults.filter((r) => r.status === 'success').length;
      if (okCount > 0) {
        pushToast(`AI executed ${okCount} scene operation${okCount === 1 ? '' : 's'}`, 'success');
      }
    } catch (err) {
      const msg =
        err instanceof DOMException && err.name === 'AbortError'
          ? 'Request cancelled.'
          : err instanceof Error
            ? err.message
            : 'AI orchestration failed.';
      addAIMessage({
        id: `msg_${Math.random().toString(36).slice(2, 9)}`,
        role: 'assistant',
        content: msg,
        error: msg,
        mode: aiMode,
        timestamp: Date.now(),
      });
      pushToast(msg, 'error');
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
    const undone = await engine.history.undo();
    if (undone) pushToast(`Undid: ${undone.label}`, 'info');
  };

  const handleClearChat = async () => {
    await dbService.clearAIMessages();
    setAIMessages([]);
  };

  const handleExternalMeshGen = async (type: 'text-to-3d' | 'image-to-3d') => {
    const res = await requestExternalMeshGeneration({
      type,
      prompt: meshPrompt,
      endpoint: settings.aiMeshEndpoint,
    });
    setMeshNotice(res.message);
  };

  const currentModeInfo = MODE_LIST.find((m) => m.id === aiMode) ?? MODE_LIST[0];

  return (
    <div className="h-full flex flex-col max-w-5xl mx-auto px-4 pt-5 pb-20 sm:px-6 overflow-hidden">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#2A2F3A] pb-4 shrink-0">
        <div>
          <h1 className="text-xl sm:text-2xl font-semibold text-[#F0F2F5]">AI Studio</h1>
          <p className="text-xs text-[#9BA3B0] mt-0.5">
            Operates the live Babylon.js scene through 20 validated tools · Provider: {settings.aiProvider} ({settings.aiModel})
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setTab('orchestrator')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer min-h-[36px] ${
              tab === 'orchestrator'
                ? 'bg-[#3B82F6] text-white'
                : 'border border-[#2A2F3A] bg-[#161920] text-[#9BA3B0]'
            }`}
          >
            Scene Orchestrator
          </button>
          <button
            type="button"
            onClick={() => setTab('mesh-gen')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer min-h-[36px] ${
              tab === 'mesh-gen'
                ? 'bg-[#3B82F6] text-white'
                : 'border border-[#2A2F3A] bg-[#161920] text-[#9BA3B0]'
            }`}
          >
            External 3D Mesh
          </button>
        </div>
      </div>

      {tab === 'mesh-gen' ? (
        <div className="flex-1 overflow-y-auto py-6 space-y-5">
          <div className="rounded-lg border border-[#2A2F3A] bg-[#161920] p-5 space-y-4">
            <h2 className="text-base font-semibold text-[#F0F2F5]">External Text-to-3D & Image-to-3D Adapters</h2>
            <p className="text-sm text-[#9BA3B0] leading-relaxed">
              MOTIVE keeps procedural scene building (using editor tools) separate from external neural mesh generation.
              External Text-to-3D and Image-to-3D generation are optional plugins and are never required for manual modeling.
            </p>
            <div>
              <label className="block text-xs font-medium text-[#9BA3B0] mb-1.5">
                Mesh Description Prompt
              </label>
              <input
                type="text"
                value={meshPrompt}
                onChange={(e) => setMeshPrompt(e.target.value)}
                placeholder="e.g. Low-poly medieval lantern with iron handle"
                className="w-full rounded-md border border-[#2A2F3A] bg-[#0F1115] px-3 py-2.5 text-sm text-[#F0F2F5] min-h-[44px]"
              />
            </div>
            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={() => handleExternalMeshGen('text-to-3d')}
                className="rounded-md bg-[#3B82F6] px-4 py-2 text-sm font-medium text-white hover:bg-[#2563EB] cursor-pointer min-h-[42px]"
              >
                Request Text-to-3D
              </button>
              <button
                type="button"
                onClick={() => handleExternalMeshGen('image-to-3d')}
                className="rounded-md border border-[#2A2F3A] bg-[#1E222B] px-4 py-2 text-sm font-medium text-[#F0F2F5] hover:bg-[#262B36] cursor-pointer min-h-[42px]"
              >
                Request Image-to-3D
              </button>
            </div>
            {meshNotice && (
              <div className="rounded-md border border-amber-500/40 bg-[#231C12] p-3.5 text-xs text-amber-100 leading-relaxed">
                {meshNotice}
              </div>
            )}
          </div>
        </div>
      ) : (
        <>
          {/* Mode selector */}
          <div className="flex items-center gap-1.5 overflow-x-auto py-3 shrink-0">
            {MODE_LIST.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setAIMode(m.id)}
                className={`px-3 py-1.5 rounded text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer min-h-[34px] ${
                  aiMode === m.id
                    ? 'bg-[#1E222B] text-[#60A5FA] border border-[#3B82F6]/60'
                    : 'bg-[#161920] text-[#9BA3B0] border border-[#2A2F3A] hover:text-[#F0F2F5]'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          {!engine && (
            <div className="mb-3 rounded-md border border-amber-500/40 bg-[#231C12] px-3.5 py-2.5 text-xs text-amber-100 flex items-center justify-between gap-3 shrink-0">
              <span>No active project loaded. Open a project to let AI execute tools on the 3D scene.</span>
              <button
                type="button"
                onClick={() => setRoute('home')}
                className="text-amber-200 underline whitespace-nowrap cursor-pointer"
              >
                Go to Projects
              </button>
            </div>
          )}

          {/* Conversation thread */}
          <div className="flex-1 overflow-y-auto space-y-4 pr-1 py-2">
            {aiMessages.length === 0 ? (
              <div className="rounded-lg border border-dashed border-[#2A2F3A] bg-[#161920]/60 p-6 text-center">
                <Wand2 className="w-7 h-7 text-[#60A5FA] mx-auto" />
                <h2 className="mt-2.5 text-base font-medium text-[#F0F2F5]">
                  {currentModeInfo.label} Ready
                </h2>
                <p className="mt-1 text-xs text-[#9BA3B0] max-w-md mx-auto">
                  Every instruction executes through validated studio tools and is grouped into a single Undo transaction.
                </p>
                <button
                  type="button"
                  onClick={() => setPrompt(currentModeInfo.sample)}
                  className="mt-4 inline-flex text-left rounded-md border border-[#2A2F3A] bg-[#1E222B] px-3.5 py-2.5 text-xs text-[#E5E7EB] hover:border-[#3B82F6] cursor-pointer max-w-lg"
                >
                  Try: &ldquo;{currentModeInfo.sample}&rdquo;
                </button>
              </div>
            ) : (
              aiMessages.map((msg) => (
                <div
                  key={msg.id}
                  className={`rounded-lg border p-3.5 text-sm ${
                    msg.role === 'user'
                      ? 'border-[#3B82F6]/40 bg-[#1B2230] ml-8'
                      : msg.error
                        ? 'border-red-500/40 bg-[#231416] mr-4'
                        : 'border-[#2A2F3A] bg-[#161920] mr-4'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs text-[#9BA3B0] mb-1.5">
                    <span className="font-medium text-[#E5E7EB]">
                      {msg.role === 'user' ? 'You' : 'MOTIVE AI'}
                    </span>
                    <span>{msg.mode.replace('-', ' ')}</span>
                  </div>
                  <div className="text-[#F0F2F5] whitespace-pre-wrap leading-relaxed text-sm">
                    {msg.content}
                  </div>
                  {msg.toolResults && msg.toolResults.length > 0 && (
                    <div className="mt-3 pt-2.5 border-t border-[#2A2F3A] space-y-1.5">
                      <div className="text-xs font-medium text-[#9BA3B0]">
                        Executed Tool Calls ({msg.toolResults.length})
                      </div>
                      {msg.toolResults.map((tr, i) => (
                        <div
                          key={`${msg.id}_${i}`}
                          className="flex items-start gap-2 text-xs text-[#CBD5E1]"
                        >
                          {tr.status === 'success' ? (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                          ) : (
                            <AlertCircle className="w-3.5 h-3.5 text-red-400 shrink-0 mt-0.5" />
                          )}
                          <span className="font-mono text-[11px] text-[#93C5FD] shrink-0">{tr.tool}</span>
                          <span className="text-[#9BA3B0]">{tr.message}</span>
                        </div>
                      ))}
                      <div className="pt-1.5 flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => setRoute('workspace')}
                          className="text-xs font-medium text-[#60A5FA] hover:text-[#93C5FD] cursor-pointer"
                        >
                          View in Workspace
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>

          {/* Prompt Composer */}
          <div className="pt-3 border-t border-[#2A2F3A] shrink-0 space-y-2">
            <div className="flex items-center justify-between text-xs text-[#9BA3B0]">
              <button
                type="button"
                onClick={handleUndoLast}
                disabled={!canUndo}
                className="inline-flex items-center gap-1 hover:text-[#F0F2F5] disabled:opacity-40 cursor-pointer"
              >
                <Undo2 className="w-3.5 h-3.5" />
                Undo last action
              </button>
              {aiMessages.length > 0 && (
                <button
                  type="button"
                  onClick={handleClearChat}
                  className="inline-flex items-center gap-1 hover:text-red-400 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Clear log
                </button>
              )}
            </div>
            <div className="flex items-end gap-2">
              <textarea
                rows={2}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSend();
                  }
                }}
                placeholder="Describe a scene to build or an edit to apply..."
                className="flex-1 resize-none rounded-md border border-[#2A2F3A] bg-[#161920] px-3 py-2.5 text-sm text-[#F0F2F5] placeholder-[#6B7280] focus:border-[#3B82F6] focus:outline-none"
              />
              {isRunning ? (
                <button
                  type="button"
                  onClick={handleCancel}
                  className="rounded-md bg-red-600 px-4 py-3 text-sm font-medium text-white hover:bg-red-700 cursor-pointer min-h-[48px] flex items-center gap-2 shrink-0"
                >
                  <Square className="w-4 h-4 fill-current" />
                  Stop
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => handleSend()}
                  disabled={!prompt.trim()}
                  className="rounded-md bg-[#3B82F6] px-4 py-3 text-sm font-medium text-white hover:bg-[#2563EB] disabled:opacity-45 cursor-pointer min-h-[48px] flex items-center gap-2 shrink-0"
                >
                  {isRunning ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                  Run
                </button>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
