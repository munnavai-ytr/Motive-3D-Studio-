'use client';

import { useMemo, useRef, useState } from 'react';
import {
  Box,
  Copy,
  Download,
  FolderOpen,
  HardDrive,
  Plus,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { createProjectFromTemplate, PROJECT_TEMPLATES } from '@/lib/engine/templates';
import { dbService } from '@/lib/storage/indexedDb';
import { useStudioStore } from '@/lib/store/useStudioStore';
import { PWAInstallButton } from '@/components/pwa/PWAInstallButton';

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 KB';
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(1)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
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
  const [newName, setNewName] = useState('Untitled Studio');
  const [selectedTemplate, setSelectedTemplate] = useState(PROJECT_TEMPLATES[0].id);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const filteredProjects = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return projects;
    return projects.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        (p.description ?? '').toLowerCase().includes(q)
    );
  }, [projects, query]);

  const handleCreate = async (templateId = selectedTemplate, customName?: string) => {
    try {
      const { project, scene } = createProjectFromTemplate(templateId, customName);
      await dbService.saveProject(project);
      await dbService.saveScene(scene);
      const updated = await dbService.listProjects();
      setProjects(updated);
      setActiveProject(project);
      setPendingSceneData(scene);
      setShowNewModal(false);
      setRoute('workspace');
      pushToast(`Created "${project.name}"`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Could not create project.', 'error');
    }
  };

  const handleOpen = async (projectId: string) => {
    try {
      const project = await dbService.getProject(projectId);
      if (!project) throw new Error('Project not found.');
      const scene = await dbService.getScene(project.sceneId);
      if (!scene) throw new Error('Scene data is missing from local storage.');
      setActiveProject(project);
      setPendingSceneData(scene);
      setRoute('workspace');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to open project.', 'error');
    }
  };

  const handleDuplicate = async (projectId: string) => {
    try {
      const orig = await dbService.getProject(projectId);
      if (!orig) return;
      const origScene = await dbService.getScene(orig.sceneId);
      if (!origScene) return;
      const newProjId = `proj_${Math.random().toString(36).slice(2, 10)}`;
      const newSceneId = `scene_${Math.random().toString(36).slice(2, 10)}`;
      const copyProj = {
        ...orig,
        id: newProjId,
        sceneId: newSceneId,
        name: `${orig.name} Copy`,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      const copyScene = { ...origScene, id: newSceneId, projectId: newProjId };
      await dbService.saveProject(copyProj);
      await dbService.saveScene(copyScene);
      setProjects(await dbService.listProjects());
      pushToast(`Duplicated "${orig.name}"`, 'success');
    } catch {
      pushToast('Failed duplicating project.', 'error');
    }
  };

  const handleDelete = async (projectId: string, name: string) => {
    try {
      await dbService.deleteProject(projectId);
      setProjects(await dbService.listProjects());
      pushToast(`Deleted "${name}"`, 'info');
    } catch {
      pushToast('Failed deleting project.', 'error');
    }
  };

  const handleExportArchive = async (projectId: string, name: string) => {
    try {
      const json = await dbService.exportProjectBundle(projectId);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${name.replace(/[^a-zA-Z0-9_-]/g, '_')}.motive.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      pushToast(`Exported backup for "${name}"`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Export failed.', 'error');
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const { project, scene } = await dbService.importProjectBundle(text);
      setProjects(await dbService.listProjects());
      setActiveProject(project);
      setPendingSceneData(scene);
      setRoute('workspace');
      pushToast(`Imported "${project.name}"`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Invalid project file.', 'error');
    } finally {
      e.target.value = '';
    }
  };

  const usagePercent =
    storageInfo.quota > 0
      ? Math.min(100, (storageInfo.usage / storageInfo.quota) * 100)
      : 0;

  return (
    <div className="h-full overflow-y-auto px-4 py-6 sm:px-6 lg:px-10 max-w-7xl mx-auto pb-24">
      {/* Header row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#2A2F3A] pb-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#F0F2F5] dark:text-[#F0F2F5]">
            Projects
          </h1>
          <p className="mt-1.5 text-sm text-[#9BA3B0]">
            Local-first 3D workspace stored in IndexedDB with offline manual editing and GLB export.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <PWAInstallButton />
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,.motive.json"
            onChange={handleImportFile}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-2 rounded-md border border-[#2A2F3A] bg-[#161920] px-4 py-2 text-sm font-medium text-[#F0F2F5] hover:bg-[#1E222B] transition-colors cursor-pointer min-h-[44px] whitespace-nowrap"
          >
            <Upload className="w-4 h-4 shrink-0" />
            Import Project
          </button>
          <button
            type="button"
            onClick={() => {
              setNewName(`Scene ${projects.length + 1}`);
              setShowNewModal(true);
            }}
            className="flex items-center gap-2 rounded-md bg-[#3B82F6] px-4 py-2 text-sm font-medium text-white hover:bg-[#2563EB] transition-colors cursor-pointer min-h-[44px] whitespace-nowrap"
          >
            <Plus className="w-4 h-4 shrink-0" />
            New Project
          </button>
        </div>
      </div>

      {/* Quick Starter Templates */}
      <section className="mt-8">
        <div className="flex items-baseline justify-between mb-4">
          <h2 className="text-sm font-semibold text-[#F0F2F5]">Starter Templates</h2>
          <span className="text-xs text-[#9BA3B0]">Tap any template to launch directly</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {PROJECT_TEMPLATES.map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              onClick={() => handleCreate(tpl.id, tpl.name)}
              className="group text-left rounded-lg border border-[#2A2F3A] bg-[#161920] p-4 hover:border-[#3B82F6]/70 hover:bg-[#1B1F28] transition-colors cursor-pointer flex flex-col justify-between min-h-[124px]"
            >
              <div>
                <div className="flex items-center justify-between gap-2 text-xs text-[#9BA3B0]">
                  <span>{tpl.category}</span>
                  <Box className="w-4 h-4 text-[#3B82F6] group-hover:translate-x-0.5 transition-transform" />
                </div>
                <div className="mt-2 text-base font-semibold text-[#F0F2F5]">{tpl.name}</div>
                <p className="mt-1 text-xs text-[#9BA3B0] leading-relaxed line-clamp-2">
                  {tpl.description}
                </p>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Search & Storage bar */}
      <div className="mt-10 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[#9BA3B0] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search recent projects..."
            className="w-full rounded-md border border-[#2A2F3A] bg-[#161920] pl-9 pr-3 py-2 text-sm text-[#F0F2F5] placeholder-[#6B7280] focus:border-[#3B82F6] focus:outline-none min-h-[42px]"
          />
        </div>
        <div className="flex items-center gap-3 text-xs text-[#9BA3B0] tabular-nums">
          <HardDrive className="w-4 h-4 shrink-0" />
          <span>
            {formatBytes(storageInfo.usage)} used
            {storageInfo.quota > 0 ? ` of ${formatBytes(storageInfo.quota)}` : ''}
          </span>
          {storageInfo.quota > 0 && (
            <div className="w-24 h-1.5 rounded-full bg-[#2A2F3A] overflow-hidden">
              <div
                className="h-full bg-[#3B82F6]"
                style={{ width: `${Math.max(2, usagePercent)}%` }}
              />
            </div>
          )}
        </div>
      </div>

      {/* Recent Projects Grid */}
      <section className="mt-5">
        <h2 className="text-sm font-semibold text-[#F0F2F5] mb-3.5">
          Recent Projects <span className="text-[#9BA3B0] font-normal tabular-nums">({filteredProjects.length})</span>
        </h2>

        {filteredProjects.length === 0 ? (
          <div className="rounded-lg border border-dashed border-[#2A2F3A] bg-[#161920]/60 py-14 px-6 text-center">
            <Box className="w-8 h-8 text-[#4B5563] mx-auto" />
            <h3 className="mt-3 text-base font-medium text-[#F0F2F5]">
              {query ? 'No matching projects' : 'No saved projects yet'}
            </h3>
            <p className="mt-1 text-sm text-[#9BA3B0] max-w-md mx-auto">
              {query
                ? 'Try a different search keyword or create a fresh 3D project.'
                : 'Start from a studio template above or create a new project to open the Babylon.js viewport.'}
            </p>
            {!query && (
              <button
                type="button"
                onClick={() => handleCreate('studio-blank', 'First Studio Scene')}
                className="mt-5 inline-flex items-center gap-2 rounded-md bg-[#3B82F6] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#2563EB] cursor-pointer min-h-[44px]"
              >
                <Plus className="w-4 h-4" />
                Create First Project
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredProjects.map((proj) => (
              <article
                key={proj.id}
                className="rounded-lg border border-[#2A2F3A] bg-[#161920] overflow-hidden flex flex-col hover:border-[#3B4252] transition-colors"
              >
                <button
                  type="button"
                  onClick={() => handleOpen(proj.id)}
                  className="relative aspect-video w-full bg-[#12151C] overflow-hidden cursor-pointer flex items-center justify-center border-b border-[#2A2F3A]"
                >
                  {proj.thumbnail ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={proj.thumbnail}
                      alt={proj.name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="flex flex-col items-center gap-1.5 text-[#4B5563]">
                      <Box className="w-8 h-8" />
                      <span className="text-xs">No snapshot yet</span>
                    </div>
                  )}
                </button>
                <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                  <div>
                    <button
                      type="button"
                      onClick={() => handleOpen(proj.id)}
                      className="text-left text-base font-semibold text-[#F0F2F5] hover:text-[#60A5FA] transition-colors cursor-pointer line-clamp-1"
                    >
                      {proj.name}
                    </button>
                    <div className="mt-1 flex items-center gap-2 text-xs text-[#9BA3B0] tabular-nums">
                      <span>{formatDate(proj.updatedAt)}</span>
                      {proj.stats && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{proj.stats.objectCount} objects</span>
                        </>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-[#2A2F3A]">
                    <button
                      type="button"
                      onClick={() => handleOpen(proj.id)}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-[#60A5FA] hover:text-[#93C5FD] cursor-pointer min-h-[36px] px-1"
                    >
                      <FolderOpen className="w-3.5 h-3.5" />
                      Open
                    </button>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleDuplicate(proj.id)}
                        title="Duplicate project"
                        aria-label="Duplicate project"
                        className="p-2 rounded text-[#9BA3B0] hover:text-[#F0F2F5] hover:bg-[#1E222B] cursor-pointer min-w-[36px] min-h-[36px] flex items-center justify-center"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleExportArchive(proj.id, proj.name)}
                        title="Backup project JSON"
                        aria-label="Backup project JSON"
                        className="p-2 rounded text-[#9BA3B0] hover:text-[#F0F2F5] hover:bg-[#1E222B] cursor-pointer min-w-[36px] min-h-[36px] flex items-center justify-center"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(proj.id, proj.name)}
                        title="Delete project"
                        aria-label="Delete project"
                        className="p-2 rounded text-[#9BA3B0] hover:text-red-400 hover:bg-[#1E222B] cursor-pointer min-w-[36px] min-h-[36px] flex items-center justify-center"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* New Project Modal */}
      {showNewModal && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-lg rounded-lg border border-[#2A2F3A] bg-[#161920] p-6">
            <h2 className="text-lg font-semibold text-[#F0F2F5]">Create New Project</h2>
            <div className="mt-4">
              <label className="block text-xs font-medium text-[#9BA3B0] mb-1.5">
                Project Name
              </label>
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                className="w-full rounded-md border border-[#2A2F3A] bg-[#0F1115] px-3 py-2.5 text-sm text-[#F0F2F5] focus:border-[#3B82F6] focus:outline-none min-h-[44px]"
                placeholder="e.g. Modern Villa Concept"
              />
            </div>
            <div className="mt-5">
              <span className="block text-xs font-medium text-[#9BA3B0] mb-2">
                Select Template
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {PROJECT_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => setSelectedTemplate(tpl.id)}
                    className={`text-left rounded-md border p-3 transition-colors cursor-pointer ${
                      selectedTemplate === tpl.id
                        ? 'border-[#3B82F6] bg-[#3B82F6]/10'
                        : 'border-[#2A2F3A] bg-[#0F1115] hover:border-[#3B4252]'
                    }`}
                  >
                    <div className="text-sm font-medium text-[#F0F2F5]">{tpl.name}</div>
                    <div className="text-xs text-[#9BA3B0] mt-0.5">{tpl.category}</div>
                  </button>
                ))}
              </div>
            </div>
            <div className="mt-6 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setShowNewModal(false)}
                className="rounded-md border border-[#2A2F3A] px-4 py-2 text-sm text-[#9BA3B0] hover:text-[#F0F2F5] cursor-pointer min-h-[42px]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleCreate(selectedTemplate, newName)}
                className="rounded-md bg-[#3B82F6] px-5 py-2 text-sm font-medium text-white hover:bg-[#2563EB] cursor-pointer min-h-[42px]"
              >
                Create & Open
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
