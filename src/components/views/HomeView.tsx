import { useRef, useState } from 'react';
import {
  Box,
  Copy,
  Download,
  FolderOpen,
  HardDrive,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useStudioStore } from '@/src/lib/store/useStudioStore';
import { createProjectFromTemplate, PROJECT_TEMPLATES } from '@/src/lib/engine/templates';
import { dbService } from '@/src/lib/storage/indexedDb';
import type { ProjectRecord } from '@/src/lib/types/studio';
import { PWAInstallButton } from '@/src/components/pwa/PWAInstallButton';

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 MB';
  const mb = bytes / (1024 * 1024);
  if (mb < 1) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  if (mb >= 1024) return `${(mb / 1024).toFixed(2)} GB`;
  return `${mb.toFixed(1)} MB`;
}

function formatDate(ts: number): string {
  return new Date(ts).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function HomeView() {
  const projects = useStudioStore((s) => s.projects);
  const storageInfo = useStudioStore((s) => s.storageInfo);
  const setProjects = useStudioStore((s) => s.setProjects);
  const setActiveProject = useStudioStore((s) => s.setActiveProject);
  const setPendingSceneData = useStudioStore((s) => s.setPendingSceneData);
  const setRoute = useStudioStore((s) => s.setRoute);
  const pushToast = useStudioStore((s) => s.pushToast);

  const [query, setQuery] = useState('');
  const [showNewModal, setShowNewModal] = useState(false);
  const [newName, setNewName] = useState('');
  const [selectedTemplateId, setSelectedTemplateId] = useState(PROJECT_TEMPLATES[0].id);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const importInputRef = useRef<HTMLInputElement>(null);

  const filtered = projects.filter(
    (p) =>
      p.name.toLowerCase().includes(query.trim().toLowerCase()) ||
      (p.description ?? '').toLowerCase().includes(query.trim().toLowerCase()),
  );

  const refreshProjects = async () => {
    const list = await dbService.listProjects();
    setProjects(list);
  };

  const handleCreate = async (templateId: string, customName?: string) => {
    try {
      const { project, scene } = createProjectFromTemplate(templateId, customName);
      await dbService.saveScene(scene);
      await dbService.saveProject(project);
      await refreshProjects();
      setActiveProject(project);
      setPendingSceneData(scene);
      setShowNewModal(false);
      setNewName('');
      setRoute('workspace');
      pushToast(`Created "${project.name}".`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to create project.', 'error');
    }
  };

  const handleOpen = async (project: ProjectRecord) => {
    try {
      const scene = await dbService.getScene(project.sceneId);
      if (!scene) {
        const rebuilt = createProjectFromTemplate(project.templateId ?? 'studio-blank', project.name);
        rebuilt.scene.id = project.sceneId;
        rebuilt.scene.projectId = project.id;
        await dbService.saveScene(rebuilt.scene);
        setPendingSceneData(rebuilt.scene);
      } else {
        setPendingSceneData(scene);
      }
      setActiveProject(project);
      setRoute('workspace');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to open project.', 'error');
    }
  };

  const handleDuplicate = async (project: ProjectRecord) => {
    try {
      const bundle = await dbService.exportProjectBundle(project.id);
      const imported = await dbService.importProjectBundle(bundle);
      imported.project.name = `${project.name} Copy`;
      await dbService.saveProject(imported.project);
      await refreshProjects();
      pushToast(`Duplicated "${project.name}".`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to duplicate project.', 'error');
    }
  };

  const handleExportBackup = async (project: ProjectRecord) => {
    try {
      const json = await dbService.exportProjectBundle(project.id);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${project.name.replace(/[^a-zA-Z0-9_-]/g, '_')}.motive.json`;
      a.click();
      URL.revokeObjectURL(url);
      pushToast(`Exported backup for "${project.name}".`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Backup export failed.', 'error');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await dbService.deleteProject(id);
      await refreshProjects();
      setConfirmDeleteId(null);
      pushToast('Project deleted.', 'info');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Delete failed.', 'error');
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const { project, scene } = await dbService.importProjectBundle(text);
      await refreshProjects();
      setActiveProject(project);
      setPendingSceneData(scene);
      setRoute('workspace');
      pushToast(`Imported "${project.name}".`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Invalid project archive.', 'error');
    }
  };

  const usagePct =
    storageInfo.quota > 0
      ? Math.min(100, Math.max(1, (storageInfo.usage / storageInfo.quota) * 100))
      : 0;

  return (
    <div className="h-full overflow-y-auto bg-[#0F1115] px-4 py-6 text-[#F0F2F5] sm:px-6 lg:px-8">
      <div className="mx-auto max-w-6xl space-y-8 pb-20 md:pb-8">
        <header className="flex flex-col justify-between gap-4 border-b border-[#2A2F3A] pb-6 sm:flex-row sm:items-end">
          <div className="space-y-1.5">
            <h1 className="text-2xl font-semibold tracking-tight text-[#F0F2F5] sm:text-3xl">
              MOTIVE 3D Studio
            </h1>
            <p className="max-w-xl text-sm leading-relaxed text-[#9BA3B0]">
              Hybrid manual and AI 3D modeling, sculpting, PBR materials, character rigging, and animation built for mobile touch and desktop browsers.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <PWAInstallButton />
            <button
              type="button"
              onClick={() => importInputRef.current?.click()}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-md border border-[#2A2F3A] bg-[#161920] px-3.5 text-xs font-medium text-[#F0F2F5] transition-colors hover:border-[#3B82F6] hover:bg-[#1E222B]"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>Import Project</span>
            </button>
            <input
              ref={importInputRef}
              type="file"
              accept=".json,.motive.json"
              onChange={handleImportFile}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => {
                setSelectedTemplateId(PROJECT_TEMPLATES[0].id);
                setNewName('');
                setShowNewModal(true);
              }}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-md bg-[#3B82F6] px-4 text-xs font-medium text-white transition-colors hover:bg-[#2563EB]"
            >
              <Plus className="h-4 w-4" />
              <span>New Project</span>
            </button>
          </div>
        </header>

        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#9BA3B0]">
              Starter Templates
            </h2>
            <button
              type="button"
              onClick={() => setRoute('ai-studio')}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#3B82F6] hover:underline"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Open AI Studio</span>
            </button>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {PROJECT_TEMPLATES.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                onClick={() => handleCreate(tpl.id)}
                className="group flex flex-col justify-between rounded-lg border border-[#2A2F3A] bg-[#161920] p-4 text-left transition-colors hover:border-[#3B82F6] hover:bg-[#1E222B]"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-[11px] font-medium uppercase tracking-wider text-[#9BA3B0]">
                    <span>{tpl.category}</span>
                    <Box className="h-3.5 w-3.5 text-[#3B82F6]" />
                  </div>
                  <h3 className="text-sm font-semibold text-[#F0F2F5]">{tpl.name}</h3>
                  <p className="text-xs leading-relaxed text-[#9BA3B0]">{tpl.description}</p>
                </div>
                <span className="mt-4 inline-flex items-center gap-1 text-xs font-medium text-[#3B82F6] group-hover:underline">
                  Create from template
                </span>
              </button>
            ))}
          </div>
        </section>

        <section className="space-y-4">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#9BA3B0]">
              Recent Projects ({projects.length})
            </h2>
            <div className="relative w-full sm:w-72">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#9BA3B0]" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search local projects..."
                className="h-9 w-full rounded-md border border-[#2A2F3A] bg-[#161920] pl-9 pr-3 text-xs text-[#F0F2F5] placeholder-[#6B7280] focus:border-[#3B82F6] focus:outline-none"
              />
            </div>
          </div>

          {filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-[#2A2F3A] bg-[#161920]/60 px-6 py-12 text-center">
              <FolderOpen className="mb-3 h-7 w-7 text-[#6B7280]" />
              <p className="text-sm font-medium text-[#F0F2F5]">
                {projects.length === 0 ? 'No saved projects yet' : 'No matching projects'}
              </p>
              <p className="mt-1 max-w-sm text-xs text-[#9BA3B0]">
                {projects.length === 0
                  ? 'Start from a template above or create a new project to open the live 3D workspace.'
                  : 'Try clearing the search query to view all local projects.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {filtered.map((project) => (
                <article
                  key={project.id}
                  className="flex flex-col overflow-hidden rounded-lg border border-[#2A2F3A] bg-[#161920] transition-colors hover:border-[#3B82F6]/60"
                >
                  <button
                    type="button"
                    onClick={() => handleOpen(project)}
                    className="relative aspect-video w-full overflow-hidden border-b border-[#2A2F3A] bg-[#0F1115]"
                  >
                    {project.thumbnail ? (
                      <img
                        src={project.thumbnail}
                        alt={project.name}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 text-[#6B7280]">
                        <Box className="h-7 w-7" />
                        <span className="text-[11px]">Open to capture preview</span>
                      </div>
                    )}
                  </button>
                  <div className="flex flex-1 flex-col justify-between p-3.5">
                    <div>
                      <button
                        type="button"
                        onClick={() => handleOpen(project)}
                        className="text-left text-sm font-semibold text-[#F0F2F5] hover:text-[#3B82F6]"
                      >
                        {project.name}
                      </button>
                      <div className="mt-1 flex items-center gap-3 text-[11px] text-[#9BA3B0] tabular-nums">
                        <span>{formatDate(project.updatedAt)}</span>
                        {project.stats && <span>{project.stats.objectCount} objects</span>}
                      </div>
                    </div>
                    <div className="mt-3 flex items-center justify-between border-t border-[#2A2F3A] pt-2.5">
                      <button
                        type="button"
                        onClick={() => handleOpen(project)}
                        className="text-xs font-medium text-[#3B82F6] hover:underline"
                      >
                        Open Workspace
                      </button>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleDuplicate(project)}
                          className="flex h-8 w-8 items-center justify-center rounded text-[#9BA3B0] hover:bg-[#1E222B] hover:text-[#F0F2F5]"
                          title="Duplicate project"
                          aria-label={`Duplicate ${project.name}`}
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleExportBackup(project)}
                          className="flex h-8 w-8 items-center justify-center rounded text-[#9BA3B0] hover:bg-[#1E222B] hover:text-[#F0F2F5]"
                          title="Export .motive.json backup"
                          aria-label={`Export ${project.name}`}
                        >
                          <Download className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(project.id)}
                          className="flex h-8 w-8 items-center justify-center rounded text-[#9BA3B0] hover:bg-red-500/15 hover:text-red-400"
                          title="Delete project"
                          aria-label={`Delete ${project.name}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-lg border border-[#2A2F3A] bg-[#161920] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 text-[#F0F2F5]">
              <HardDrive className="h-4 w-4 text-[#3B82F6]" />
              <span className="font-medium">Local IndexedDB Storage</span>
            </div>
            <span className="text-[#9BA3B0] tabular-nums">
              {formatBytes(storageInfo.usage)} used
              {storageInfo.quota > 0 ? ` of ${formatBytes(storageInfo.quota)}` : ''}
              {storageInfo.persisted ? ' · Persistent' : ''}
            </span>
          </div>
          <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-[#0F1115]">
            <div
              className="h-full bg-[#3B82F6] transition-all"
              style={{ width: `${Math.max(storageInfo.usage > 0 ? 2 : 0, usagePct)}%` }}
            />
          </div>
        </section>
      </div>

      {showNewModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Create New Project"
        >
          <div className="w-full max-w-md rounded-lg border border-[#2A2F3A] bg-[#161920] p-5 text-[#F0F2F5]">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-sm font-semibold">Create New Project</h3>
              <button
                type="button"
                onClick={() => setShowNewModal(false)}
                className="flex h-8 w-8 items-center justify-center rounded text-[#9BA3B0] hover:bg-[#1E222B] hover:text-[#F0F2F5]"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#9BA3B0]" htmlFor="motive-new-name">
                  Project Name
                </label>
                <input
                  id="motive-new-name"
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Untitled Scene"
                  className="h-10 w-full rounded-md border border-[#2A2F3A] bg-[#0F1115] px-3 text-sm text-[#F0F2F5] placeholder-[#6B7280] focus:border-[#3B82F6] focus:outline-none"
                />
              </div>
              <div>
                <span className="mb-1.5 block text-xs font-medium text-[#9BA3B0]">Template</span>
                <div className="grid grid-cols-2 gap-2">
                  {PROJECT_TEMPLATES.map((tpl) => {
                    const active = selectedTemplateId === tpl.id;
                    return (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => setSelectedTemplateId(tpl.id)}
                        className={`rounded-md border p-2.5 text-left text-xs transition-colors ${
                          active
                            ? 'border-[#3B82F6] bg-[#3B82F6]/15 text-[#F0F2F5]'
                            : 'border-[#2A2F3A] bg-[#0F1115] text-[#9BA3B0] hover:border-[#3B82F6]/50'
                        }`}
                      >
                        <div className="font-medium text-[#F0F2F5]">{tpl.name}</div>
                        <div className="mt-0.5 text-[11px]">{tpl.category}</div>
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowNewModal(false)}
                  className="h-9 rounded-md border border-[#2A2F3A] bg-[#1E222B] px-3.5 text-xs font-medium text-[#F0F2F5] hover:bg-[#252A36]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => handleCreate(selectedTemplateId, newName)}
                  className="h-9 rounded-md bg-[#3B82F6] px-4 text-xs font-medium text-white hover:bg-[#2563EB]"
                >
                  Create Project
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {confirmDeleteId && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm Delete Project"
        >
          <div className="w-full max-w-sm rounded-lg border border-[#2A2F3A] bg-[#161920] p-5 text-[#F0F2F5]">
            <h3 className="text-sm font-semibold">Delete project?</h3>
            <p className="mt-1.5 text-xs text-[#9BA3B0]">
              This permanently removes the project and its scene data from local browser storage.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteId(null)}
                className="h-9 rounded-md border border-[#2A2F3A] bg-[#1E222B] px-3.5 text-xs font-medium hover:bg-[#252A36]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleDelete(confirmDeleteId)}
                className="h-9 rounded-md bg-red-600 px-3.5 text-xs font-medium text-white hover:bg-red-700"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
