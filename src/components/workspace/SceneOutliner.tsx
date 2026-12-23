import { useState } from 'react';
import {
  Box,
  Copy,
  Eye,
  EyeOff,
  FolderPlus,
  History,
  Layers,
  Lock,
  Sun,
  Trash2,
  Unlock,
} from 'lucide-react';
import { useStudioStore } from '@/src/lib/store/useStudioStore';

interface SceneOutlinerProps {
  onCloseMobile?: () => void;
}

export function SceneOutliner({ onCloseMobile }: SceneOutlinerProps) {
  const objects = useStudioStore((s) => s.objects);
  const selectedIds = useStudioStore((s) => s.selectedIds);
  const historyEntries = useStudioStore((s) => s.historyEntries);
  const engine = useStudioStore((s) => s.engine);

  const [tab, setTab] = useState<'hierarchy' | 'history'>('hierarchy');

  return (
    <aside className="flex h-full flex-col border-r border-[#2A2F3A] bg-[#161920] text-[#F0F2F5]">
      <div className="flex border-b border-[#2A2F3A]">
        <button
          type="button"
          onClick={() => setTab('hierarchy')}
          className={`flex flex-1 items-center justify-center gap-1.5 py-2.5 text-xs font-medium transition-colors ${
            tab === 'hierarchy'
              ? 'border-b-2 border-[#3B82F6] text-[#F0F2F5]'
              : 'text-[#9BA3B0] hover:text-[#F0F2F5]'
          }`}
        >
          <Layers className="h-3.5 w-3.5" />
          <span>Scene</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('history')}
          className={`flex flex-1 items-center justify-center gap-1.5 py-2.5 text-xs font-medium transition-colors ${
            tab === 'history'
              ? 'border-b-2 border-[#3B82F6] text-[#F0F2F5]'
              : 'text-[#9BA3B0] hover:text-[#F0F2F5]'
          }`}
        >
          <History className="h-3.5 w-3.5" />
          <span>History</span>
        </button>
      </div>

      {tab === 'hierarchy' ? (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex items-center justify-between border-b border-[#2A2F3A] px-2.5 py-1.5">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[#9BA3B0]">
              {objects.length} items
            </span>
            <button
              type="button"
              onClick={() => engine?.addGroup('New Group')}
              className="flex h-7 items-center gap-1 rounded px-2 text-[11px] text-[#9BA3B0] hover:bg-[#1E222B] hover:text-[#F0F2F5]"
              title="Add Group"
            >
              <FolderPlus className="h-3.5 w-3.5" />
              <span>Group</span>
            </button>
          </div>
          <div className="flex-1 overflow-y-auto p-1.5">
            {objects.length === 0 ? (
              <p className="px-2 py-6 text-center text-xs text-[#6B7280]">Empty scene</p>
            ) : (
              <ul className="space-y-0.5">
                {objects.map((obj) => {
                  const isSel = selectedIds.includes(obj.id);
                  const Icon = obj.type === 'light' ? Sun : obj.type === 'group' ? FolderPlus : Box;
                  return (
                    <li
                      key={obj.id}
                      className={`group flex items-center gap-1 rounded px-1.5 py-1.5 text-xs transition-colors ${
                        isSel
                          ? 'bg-[#3B82F6]/20 text-[#F0F2F5]'
                          : 'text-[#9BA3B0] hover:bg-[#1E222B] hover:text-[#F0F2F5]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={(e) => {
                          engine?.selectObject(obj.id, e.shiftKey);
                          onCloseMobile?.();
                        }}
                        className={`flex min-w-0 flex-1 items-center gap-1.5 text-left ${
                          obj.parentId ? 'pl-3' : ''
                        }`}
                      >
                        <Icon className={`h-3.5 w-3.5 shrink-0 ${isSel ? 'text-[#3B82F6]' : ''}`} />
                        <span className="truncate">{obj.name}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => engine?.setObjectVisibility(obj.id, !obj.visible)}
                        className="flex h-6 w-6 shrink-0 items-center justify-center rounded hover:bg-[#2A2F3A]"
                        aria-label={obj.visible ? `Hide ${obj.name}` : `Show ${obj.name}`}
                      >
                        {obj.visible ? (
                          <Eye className="h-3 w-3" />
                        ) : (
                          <EyeOff className="h-3 w-3 text-[#6B7280]" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => engine?.setObjectLocked(obj.id, !obj.locked)}
                        className="flex h-6 w-6 shrink-0 items-center justify-center rounded hover:bg-[#2A2F3A]"
                        aria-label={obj.locked ? `Unlock ${obj.name}` : `Lock ${obj.name}`}
                      >
                        {obj.locked ? (
                          <Lock className="h-3 w-3 text-amber-400" />
                        ) : (
                          <Unlock className="h-3 w-3 opacity-60" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => engine?.duplicateObject(obj.id)}
                        className="hidden h-6 w-6 shrink-0 items-center justify-center rounded hover:bg-[#2A2F3A] group-hover:flex"
                        aria-label={`Duplicate ${obj.name}`}
                      >
                        <Copy className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => engine?.deleteObject(obj.id)}
                        className="flex h-6 w-6 shrink-0 items-center justify-center rounded hover:bg-red-500/20 hover:text-red-400"
                        aria-label={`Delete ${obj.name}`}
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto p-2">
          {historyEntries.length === 0 ? (
            <p className="py-6 text-center text-xs text-[#6B7280]">No actions recorded yet.</p>
          ) : (
            <ul className="space-y-1">
              {historyEntries.map((entry) => (
                <li
                  key={entry.id}
                  className="rounded border border-[#2A2F3A] bg-[#0F1115] px-2.5 py-2 text-[11px]"
                >
                  <div className="font-medium text-[#F0F2F5]">{entry.label}</div>
                  <div className="mt-0.5 flex justify-between text-[10px] text-[#9BA3B0]">
                    <span className="uppercase">{entry.source}</span>
                    <span className="tabular-nums">
                      {new Date(entry.timestamp).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      })}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </aside>
  );
}
