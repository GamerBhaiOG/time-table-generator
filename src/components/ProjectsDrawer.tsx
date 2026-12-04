import { useState, useEffect, useRef, ChangeEvent, FormEvent } from 'react';
import { v4 as uuidv4 } from 'uuid';
import { useStore } from '../store';
import { SnapshotSummary, WorkspacePayload } from '../types';
import {
  X,
  Save,
  FolderOpen,
  Trash2,
  Download,
  Upload,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Plus,
  HardDrive,
} from 'lucide-react';

interface ProjectsDrawerProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function ProjectsDrawer({ isOpen, onClose }: ProjectsDrawerProps) {
  const {
    institution,
    classGroups,
    divisions,
    subjects,
    scheduleConfigs,
    timetables,
    timetablePreset,
    activeProjectId,
    activeProjectName,
    setActiveProject,
    loadWorkspaceData,
  } = useStore();

  const [snapshots, setSnapshots] = useState<SnapshotSummary[]>([]);
  const [isLoadingList, setIsLoadingList] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [projectName, setProjectName] = useState('');
  const [feedback, setFeedback] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const showFeedback = (text: string, type: 'success' | 'error') => {
    setFeedback({ text, type });
    setTimeout(() => {
      setFeedback((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  };

  const fetchSnapshots = async () => {
    setIsLoadingList(true);
    try {
      const res = await fetch('/api/snapshots');
      if (!res.ok) throw new Error('Failed to load snapshots');
      const json = await res.json();
      setSnapshots(Array.isArray(json.snapshots) ? json.snapshots : []);
    } catch {
      showFeedback('Could not reach the project storage server.', 'error');
    } finally {
      setIsLoadingList(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      fetchSnapshots();
      setProjectName(
        activeProjectName ||
          (institution?.name ? `${institution.name} Schedule` : 'Academic Timetable Project')
      );
    }
  }, [isOpen, activeProjectName, institution?.name]);

  if (!isOpen) return null;

  const getCurrentPayload = (): WorkspacePayload => ({
    institution,
    classGroups,
    divisions,
    subjects,
    scheduleConfigs,
    timetables,
    timetablePreset,
  });

  const handleSaveSnapshot = async (e: FormEvent, forceNew = false) => {
    e.preventDefault();
    const trimmedName = projectName.trim();
    if (!trimmedName) {
      showFeedback('Enter a project name before saving.', 'error');
      return;
    }

    setIsSaving(true);
    try {
      const targetId = !forceNew && activeProjectId ? activeProjectId : uuidv4();
      const res = await fetch('/api/snapshots', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: targetId,
          name: trimmedName,
          data: getCurrentPayload(),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || 'Failed to save snapshot');
      }

      setActiveProject(json.snapshot.id, json.snapshot.name, json.snapshot.updatedAt);
      await fetchSnapshots();
      showFeedback(
        forceNew || !activeProjectId
          ? `Saved new project "${json.snapshot.name}" to server.`
          : `Updated project "${json.snapshot.name}" on server.`,
        'success'
      );
    } catch (err: unknown) {
      showFeedback((err as Error).message || 'Failed to save project.', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleLoadSnapshot = async (id: string) => {
    setLoadingId(id);
    try {
      const res = await fetch(`/api/snapshots/${encodeURIComponent(id)}`);
      const json = await res.json();
      if (!res.ok || !json.snapshot) {
        throw new Error(json.error || 'Failed to load project');
      }

      loadWorkspaceData(json.snapshot.data, {
        id: json.snapshot.id,
        name: json.snapshot.name,
        savedAt: json.snapshot.updatedAt,
      });
      setProjectName(json.snapshot.name);
      showFeedback(`Loaded "${json.snapshot.name}".`, 'success');
    } catch (err: unknown) {
      showFeedback((err as Error).message || 'Unable to load project.', 'error');
    } finally {
      setLoadingId(null);
    }
  };

  const handleDeleteSnapshot = async (id: string, name: string) => {
    setDeletingId(id);
    try {
      const res = await fetch(`/api/snapshots/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        throw new Error(json.error || 'Failed to delete project');
      }
      if (activeProjectId === id) {
        setActiveProject(null, null, null);
      }
      setSnapshots((prev) => prev.filter((s) => s.id !== id));
      showFeedback(`Deleted "${name}".`, 'success');
    } catch (err: unknown) {
      showFeedback((err as Error).message || 'Failed to delete project.', 'error');
    } finally {
      setDeletingId(null);
    }
  };

  const handleExportJson = () => {
    const exportPayload = {
      format: 'timetable-studio-snapshot',
      version: 1,
      name: projectName.trim() || activeProjectName || institution?.name || 'Timetable_Backup',
      exportedAt: new Date().toISOString(),
      data: getCurrentPayload(),
    };

    const blob = new Blob([JSON.stringify(exportPayload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const safeFileName = (exportPayload.name || 'timetable_backup').replace(/[^a-zA-Z0-9_-]/g, '_');
    a.href = url;
    a.download = `${safeFileName}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showFeedback('Exported workspace snapshot as JSON.', 'success');
  };

  const handleImportJson = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const data: WorkspacePayload = parsed?.data ? parsed.data : parsed;

      if (
        !data ||
        typeof data !== 'object' ||
        !Array.isArray(data.classGroups) ||
        !Array.isArray(data.divisions) ||
        !Array.isArray(data.subjects) ||
        typeof data.scheduleConfigs !== 'object' ||
        typeof data.timetables !== 'object'
      ) {
        throw new Error('This JSON file is not a valid Timetable Studio snapshot.');
      }

      const importedName =
        typeof parsed?.name === 'string' && parsed.name.trim()
          ? parsed.name.trim()
          : file.name.replace(/\.json$/i, '');

      loadWorkspaceData(data, {
        id: null,
        name: importedName,
        savedAt: null,
      });
      setProjectName(importedName);
      showFeedback(`Imported "${importedName}" from JSON. Click Save Snapshot to store on server.`, 'success');
    } catch (err: unknown) {
      showFeedback((err as Error).message || 'Failed to parse JSON file.', 'error');
    }
  };

  const formatTimestamp = (iso: string) => {
    try {
      return new Date(iso).toLocaleString(undefined, {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return iso;
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/50 backdrop-blur-xs hide-print">
      <div
        className="w-full max-w-lg bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 h-full flex flex-col shadow-2xl text-slate-900 dark:text-slate-100"
        role="dialog"
        aria-label="Projects and Backups"
      >
        {/* Header */}
        <div className="px-4 sm:px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 truncate">
              Saved Projects & Backups
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Persist named snapshots on the server or transfer via JSON files
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
            aria-label="Close projects drawer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
          {feedback && (
            <div
              className={`p-3 rounded-lg border text-xs sm:text-sm font-medium flex items-center gap-2 ${
                feedback.type === 'success'
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 border-emerald-200 dark:border-emerald-800'
                  : 'bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-200 border-red-200 dark:border-red-800'
              }`}
            >
              {feedback.type === 'success' ? (
                <CheckCircle2 size={16} className="shrink-0" />
              ) : (
                <AlertCircle size={16} className="shrink-0" />
              )}
              <span>{feedback.text}</span>
            </div>
          )}

          {/* Save Current Workspace */}
          <form onSubmit={(e) => handleSaveSnapshot(e, false)} className="space-y-3 pb-6 border-b border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Save Current Workspace
              </label>
              {activeProjectId && (
                <span className="text-xs text-indigo-600 dark:text-indigo-400 font-medium">
                  Active: {activeProjectName}
                </span>
              )}
            </div>

            <input
              type="text"
              value={projectName}
              onChange={(e) => setProjectName(e.target.value)}
              placeholder="e.g. Fall Semester 2026 — Engineering"
              maxLength={100}
              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-indigo-600 outline-none"
            />

            <div className="flex flex-wrap gap-2">
              <button
                type="submit"
                disabled={isSaving || !projectName.trim()}
                className="flex-1 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-lg text-xs sm:text-sm font-semibold transition-colors flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
              >
                {isSaving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
                {activeProjectId ? 'Update Snapshot' : 'Save Snapshot'}
              </button>

              {activeProjectId && (
                <button
                  type="button"
                  disabled={isSaving || !projectName.trim()}
                  onClick={(e) => handleSaveSnapshot(e, true)}
                  className="px-4 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 rounded-lg text-xs sm:text-sm font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Plus size={15} /> Save as New
                </button>
              )}
            </div>
          </form>

          {/* Portable JSON Import / Export */}
          <div className="space-y-3 pb-6 border-b border-slate-200 dark:border-slate-800">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              JSON File Backup
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={handleExportJson}
                className="px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs sm:text-sm font-medium transition-colors flex items-center justify-center gap-2 whitespace-nowrap"
              >
                <Download size={15} /> Export JSON
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs sm:text-sm font-medium transition-colors flex items-center justify-center gap-2 whitespace-nowrap"
              >
                <Upload size={15} /> Import JSON
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                onChange={handleImportJson}
                className="hidden"
              />
            </div>
          </div>

          {/* Server Saved Snapshots List */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Server Snapshots ({snapshots.length})
              </span>
              <button
                type="button"
                onClick={fetchSnapshots}
                className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
              >
                Refresh
              </button>
            </div>

            {isLoadingList ? (
              <div className="space-y-2.5">
                {[1, 2, 3].map((n) => (
                  <div
                    key={n}
                    className="h-20 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 animate-pulse"
                  />
                ))}
              </div>
            ) : snapshots.length === 0 ? (
              <div className="py-10 px-4 text-center border border-dashed border-slate-300 dark:border-slate-700 rounded-xl">
                <HardDrive size={28} className="mx-auto mb-2 text-slate-400" />
                <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                  No server snapshots saved yet
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Save your current setup above to preserve it across sessions.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                {snapshots.map((snap) => {
                  const isActive = snap.id === activeProjectId;
                  return (
                    <div
                      key={snap.id}
                      className={`p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3 transition-colors ${
                        isActive
                          ? 'bg-indigo-50/70 dark:bg-indigo-950/30'
                          : 'bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <h4 className="font-semibold text-sm text-slate-900 dark:text-slate-100 truncate">
                            {snap.name}
                          </h4>
                          {isActive && (
                            <span className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 shrink-0">
                              Active
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 tabular-nums">
                          <span>{snap.institutionName}</span>
                          <span aria-hidden="true">·</span>
                          <span>{snap.divisionCount} divisions</span>
                          <span aria-hidden="true">·</span>
                          <span>{snap.subjectCount} subjects</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono text-[11px]">{formatTimestamp(snap.updatedAt)}</span>
                        </div>
                      </div>

                      <div className="flex items-center justify-end gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleLoadSnapshot(snap.id)}
                          disabled={loadingId === snap.id}
                          className="flex-1 sm:flex-none px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90 text-xs font-semibold transition-opacity flex items-center justify-center gap-1.5 whitespace-nowrap"
                        >
                          {loadingId === snap.id ? (
                            <Loader2 size={13} className="animate-spin" />
                          ) : (
                            <FolderOpen size={13} />
                          )}
                          Load
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteSnapshot(snap.id, snap.name)}
                          disabled={deletingId === snap.id}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
                          title="Delete Snapshot"
                          aria-label={`Delete ${snap.name}`}
                        >
                          {deletingId === snap.id ? (
                            <Loader2 size={15} className="animate-spin" />
                          ) : (
                            <Trash2 size={15} />
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
