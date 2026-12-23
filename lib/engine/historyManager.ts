import type { HistoryEntry } from '@/lib/types/studio';

export interface HistoryCommand {
  id: string;
  label: string;
  source: HistoryEntry['source'];
  timestamp: number;
  undo: () => void | Promise<void>;
  redo: () => void | Promise<void>;
}

const MAX_HISTORY = 50;

export class HistoryManager {
  private undoStack: HistoryCommand[] = [];
  private redoStack: HistoryCommand[] = [];
  private activeTransaction: { label: string; source: HistoryEntry['source']; commands: HistoryCommand[] } | null = null;
  private listeners = new Set<() => void>();

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify() {
    for (const l of this.listeners) l();
  }

  push(command: Omit<HistoryCommand, 'id' | 'timestamp'>) {
    const entry: HistoryCommand = {
      ...command,
      id: `cmd_${Math.random().toString(36).slice(2, 10)}`,
      timestamp: Date.now(),
    };

    if (this.activeTransaction) {
      this.activeTransaction.commands.push(entry);
      return;
    }

    this.undoStack.push(entry);
    if (this.undoStack.length > MAX_HISTORY) {
      this.undoStack.shift();
    }
    this.redoStack = [];
    this.notify();
  }

  beginTransaction(label: string, source: HistoryEntry['source'] = 'ai') {
    this.activeTransaction = { label, source, commands: [] };
  }

  commitTransaction() {
    if (!this.activeTransaction) return;
    const { label, source, commands } = this.activeTransaction;
    this.activeTransaction = null;
    if (commands.length === 0) return;

    this.undoStack.push({
      id: `txn_${Math.random().toString(36).slice(2, 10)}`,
      label,
      source,
      timestamp: Date.now(),
      undo: async () => {
        for (let i = commands.length - 1; i >= 0; i--) {
          await commands[i].undo();
        }
      },
      redo: async () => {
        for (let i = 0; i < commands.length; i++) {
          await commands[i].redo();
        }
      },
    });
    if (this.undoStack.length > MAX_HISTORY) {
      this.undoStack.shift();
    }
    this.redoStack = [];
    this.notify();
  }

  rollbackTransaction() {
    this.activeTransaction = null;
  }

  async undo(): Promise<HistoryEntry | null> {
    const cmd = this.undoStack.pop();
    if (!cmd) return null;
    await cmd.undo();
    this.redoStack.push(cmd);
    this.notify();
    return { id: cmd.id, label: cmd.label, source: cmd.source, timestamp: cmd.timestamp };
  }

  async redo(): Promise<HistoryEntry | null> {
    const cmd = this.redoStack.pop();
    if (!cmd) return null;
    await cmd.redo();
    this.undoStack.push(cmd);
    this.notify();
    return { id: cmd.id, label: cmd.label, source: cmd.source, timestamp: cmd.timestamp };
  }

  canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  getEntries(): HistoryEntry[] {
    return this.undoStack
      .map((c) => ({ id: c.id, label: c.label, source: c.source, timestamp: c.timestamp }))
      .reverse();
  }

  getRedoEntries(): HistoryEntry[] {
    return this.redoStack
      .map((c) => ({ id: c.id, label: c.label, source: c.source, timestamp: c.timestamp }))
      .reverse();
  }

  clear() {
    this.undoStack = [];
    this.redoStack = [];
    this.activeTransaction = null;
    this.notify();
  }
}
