'use client';

import { useState } from 'react';
import {
  Box,
  Copy,
  Eye,
  EyeOff,
  FolderPlus,
  History,
  Lock,
  Sun,
  Trash2,
  Unlock,
} from 'lucide-react';
import { useStudioStore } from '@/lib/store/useStudioStore';

export function SceneOutliner({ onClose }: { onClose?: () => void }) {
  const objects = useStudioStore((s) => s.objects);
  const selectedIds = useStudioStore((s) => s.selectedIds);
  const historyEntries = useStudioStore((s) => s.historyEntries);
  const engine = useStudioStore((s) => s.engine);

  const [tab, setTab] = useState<'scene' | 'history'>('scene');

  return (
    <div className="h-full flex flex-col bg-[#161920] text-[#F0F2F5]">
      <div className="flex items-center justify-between border-b border-[#2A2F3A] px-3 py-2 shrink-0">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setTab('scene')}
            className={`px-2.5 py-1.5 rounded text-xs font-medium cursor-pointer ${
              tab === 'scene' ? 'bg-[#1E222B] text-[#60A5FA]' : 'text-[#9BA3B0] hover:text-[#F0F2F5]'
            }`}
          >
            Hierarchy ({objects.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('history')}
            className={`px-2.5 py-1.5 rounded text-xs font-medium cursor-pointer flex items-center gap-1 ${
              tab === 'history' ? 'bg-[#1E222B] text-[#60A5FA]' : 'text-[#9BA3B0] hover:text-[#F0F2F5]'
            }`}
          >
            <History className="w-3 h-3" />
            History
          </button>
        </div>
        {tab === 'scene' && (
          <button
            type="button"
            onClick={() => engine?.addGroup()}
            title="Create group"
            aria-label="Create group"
            className="p-1.5 rounded text-[#9BA3B0] hover:text-[#F0F2F5] hover:bg-[#1E222B] cursor-pointer"
          >
            <FolderPlus className="w-4 h-4" />
          </button>
        )}
      </div>

      {tab === 'history' ? (
        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {historyEntries.length === 0 ? (
            <div className="p-4 text-xs text-[#6B7280] text-center">No operations yet.</div>
          ) : (
            historyEntries.map((h) => (
              <div
                key={h.id}
                className="rounded px-2.5 py-2 text-xs bg-[#0F1115] border border-[#2A2F3A]/60 flex items-center justify-between gap-2"
              >
                <span className="truncate text-[#E5E7EB]">{h.label}</span>
                <span className="text-[10px] text-[#6B7280] shrink-0">{h.source}</span>
              </div>
            ))
          )}
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto p-1.5 space-y-0.5">
          {objects.length === 0 ? (
            <div className="p-4 text-xs text-[#6B7280] text-center">
              Scene is empty. Tap + Add to insert a primitive.
            </div>
          ) : (
            objects.map((obj) => {
              const selected = selectedIds.includes(obj.id);
              return (
                <div
                  key={obj.id}
                  onClick={(e) => {
                    engine?.selectObject(obj.id, e.shiftKey);
                    if (onClose && !e.shiftKey) onClose();
                  }}
                  className={`group flex items-center justify-between gap-1.5 rounded px-2 py-2 text-xs cursor-pointer min-h-[38px] ${
                    selected
                      ? 'bg-[#3B82F6]/20 text-white border border-[#3B82F6]/40'
                      : 'text-[#CBD5E1] hover:bg-[#1E222B] border border-transparent'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {obj.type === 'light' ? (
                      <Sun className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    ) : (
                      <Box className="w-3.5 h-3.5 text-[#60A5FA] shrink-0" />
                    )}
                    <span className={`truncate ${!obj.visible ? 'opacity-45 line-through' : ''}`}>
                      {obj.name}
                    </span>
                  </div>
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        engine?.setObjectVisibility(obj.id, !obj.visible);
                      }}
                      aria-label={obj.visible ? 'Hide object' : 'Show object'}
                      className="p-1 text-[#9BA3B0] hover:text-white cursor-pointer"
                    >
                      {obj.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        engine?.setObjectLocked(obj.id, !obj.locked);
                      }}
                      aria-label={obj.locked ? 'Unlock object' : 'Lock object'}
                      className="p-1 text-[#9BA3B0] hover:text-white cursor-pointer"
                    >
                      {obj.locked ? <Lock className="w-3.5 h-3.5 text-amber-400" /> : <Unlock className="w-3.5 h-3.5 opacity-60" />}
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        engine?.duplicateObject(obj.id);
                      }}
                      aria-label="Duplicate object"
                      className="p-1 text-[#9BA3B0] hover:text-white cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5 opacity-60" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        engine?.deleteObject(obj.id);
                      }}
                      aria-label="Delete object"
                      className="p-1 text-[#9BA3B0] hover:text-red-400 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5 opacity-60" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
