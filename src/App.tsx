/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from 'react';
import { useStore } from './store';
import Wizard from './components/Wizard';
import Dashboard from './components/Dashboard';
import ProjectsDrawer from './components/ProjectsDrawer';
import ImageImportModal from './components/ImageImportModal';
import SettingsModal from './components/SettingsModal';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';
import { FolderKanban, Moon, Sun, RotateCcw, Settings } from 'lucide-react';

export default function App() {
  const {
    institution,
    uiTheme,
    toggleUiTheme,
    activeProjectName,
    lastSavedAt,
    reset,
  } = useStore();

  const [isProjectsOpen, setIsProjectsOpen] = useState(false);
  const [isImageImportOpen, setIsImageImportOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [requestedDiv, setRequestedDiv] = useState<{ id: string; nonce: number } | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => {
    const root = document.documentElement;
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (uiTheme === 'dark') {
      root.classList.add('dark');
      themeMeta?.setAttribute('content', '#020617');
    } else {
      root.classList.remove('dark');
      themeMeta?.setAttribute('content', '#0f172a');
    }
  }, [uiTheme]);

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 transition-colors duration-150">
      {/* Top Bar Contract: Zone 1 (Wordmark) — Zone 2 (Clean Workspace Context) — Zone 3 (Primary Actions) */}
      <header className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-3 sm:px-6 lg:px-8 py-3 flex items-center justify-between gap-2 sm:gap-6 hide-print">
        {/* Zone 1: Single-element wordmark */}
        <span className="text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0">
          Timetable Studio
        </span>

        {/* Zone 2: Clean unboxed metadata */}
        <div className="hidden md:flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 truncate min-w-0">
          {institution ? (
            <>
              <span className="font-medium text-slate-700 dark:text-slate-300 truncate">
                {institution.name}
              </span>
              <span aria-hidden="true">·</span>
              <span>{institution.type}</span>
              {activeProjectName && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="truncate">{activeProjectName}</span>
                </>
              )}
              {lastSavedAt && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">Saved</span>
                </>
              )}
            </>
          ) : (
            <span>Academic & Institutional Scheduling Workspace</span>
          )}
        </div>

        {/* Zone 3: Workspace Controls */}
        <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
          <PWAInstallButton />

          <button
            type="button"
            onClick={toggleUiTheme}
            className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
            title={uiTheme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            aria-label={uiTheme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          >
            {uiTheme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
          </button>

          <button
            type="button"
            onClick={() => setIsSettingsOpen(true)}
            className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
            title="Settings"
            aria-label="Settings"
          >
            <Settings size={17} />
          </button>

          <button
            type="button"
            onClick={() => setIsProjectsOpen(true)}
            className="px-2.5 sm:px-3.5 py-2 bg-slate-900 dark:bg-indigo-600 text-white rounded-lg text-xs sm:text-sm font-semibold hover:bg-slate-800 dark:hover:bg-indigo-500 transition-colors flex items-center gap-1.5 sm:gap-2 whitespace-nowrap shrink-0"
          >
            <FolderKanban size={16} />
            <span className="hidden sm:inline">Projects & Backups</span>
            <span className="sm:hidden">Projects</span>
          </button>
        </div>
      </header>

      <main className="max-w-[1440px] mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-6">
        {!institution ? (
          <Wizard
            onOpenProjects={() => setIsProjectsOpen(true)}
            onOpenImageImport={() => setIsImageImportOpen(true)}
          />
        ) : (
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-2 hide-print">
              <div className="md:hidden text-xs text-slate-500 dark:text-slate-400 truncate">
                <span className="font-semibold text-slate-700 dark:text-slate-200">{institution.name}</span>
                <span aria-hidden="true"> · </span>
                <span>{institution.type}</span>
                {activeProjectName && (
                  <>
                    <span aria-hidden="true"> · </span>
                    <span>{activeProjectName}</span>
                  </>
                )}
              </div>

              <div className="ml-auto flex items-center gap-2">
                {!confirmReset ? (
                  <button
                    type="button"
                    onClick={() => setConfirmReset(true)}
                    className="text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-red-600 dark:hover:text-red-400 transition-colors flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg"
                  >
                    <RotateCcw size={13} />
                    Reset Workspace
                  </button>
                ) : (
                  <div className="flex items-center gap-2 text-xs">
                    <span className="text-red-600 dark:text-red-400 font-medium">Clear local workspace?</span>
                    <button
                      type="button"
                      onClick={() => {
                        reset();
                        setConfirmReset(false);
                      }}
                      className="px-2.5 py-1 bg-red-600 text-white rounded-md font-semibold hover:bg-red-700 transition-colors"
                    >
                      Confirm Reset
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmReset(false)}
                      className="px-2.5 py-1 bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 rounded-md font-medium hover:bg-slate-300 dark:hover:bg-slate-700 transition-colors"
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </div>
            </div>

            <Dashboard
              onOpenImageImport={() => setIsImageImportOpen(true)}
              requestedDiv={requestedDiv}
            />
          </div>
        )}
      </main>

      <ProjectsDrawer isOpen={isProjectsOpen} onClose={() => setIsProjectsOpen(false)} />
      <SettingsModal isOpen={isSettingsOpen} onClose={() => setIsSettingsOpen(false)} />
      <ImageImportModal
        isOpen={isImageImportOpen}
        onClose={() => setIsImageImportOpen(false)}
        onImported={(divId) => setRequestedDiv({ id: divId, nonce: Date.now() })}
      />
      <OfflineIndicator />
    </div>
  );
}
