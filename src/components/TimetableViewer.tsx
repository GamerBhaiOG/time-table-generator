import { useState, useRef, useEffect } from 'react';
import { useStore } from '../store';
import { generateTimetable, generateAllDivisionsTimetables } from '../utils/timetableGenerator';
import { TIMETABLE_PRESETS, getPresetById } from '../constants/timetablePresets';
import TimetableGrid from './TimetableGrid';
import {
  Wand2,
  AlertCircle,
  Printer,
  Download,
  Loader2,
  Layers,
  CheckCircle2,
  Palette,
  ChevronLeft,
  ChevronRight,
  LayoutGrid,
} from 'lucide-react';
import { exportDivisionTimetablePdf } from '../utils/pdfTimetableExporter';

interface TimetableViewerProps {
  requestedDivId?: string | null;
}

export default function TimetableViewer({ requestedDivId }: TimetableViewerProps) {
  const {
    institution,
    classGroups,
    divisions,
    scheduleConfigs,
    timetables,
    subjects,
    timetablePreset,
    setTimetablePreset,
    setTimetable,
    setAllTimetables,
    setScheduleConfig,
  } = useStore();

  const [selectedDivId, setSelectedDivId] = useState<string>(divisions[0]?.id || '');
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [showAllPresets, setShowAllPresets] = useState(false);

  const presetStripRef = useRef<HTMLDivElement>(null);

  const scrollPresets = (dir: 'left' | 'right') => {
    if (!presetStripRef.current) return;
    presetStripRef.current.scrollBy({
      left: dir === 'left' ? -220 : 220,
      behavior: 'smooth',
    });
  };

  useEffect(() => {
    if (requestedDivId && divisions.some((d) => d.id === requestedDivId)) {
      setSelectedDivId(requestedDivId);
      setError(null);
      setStatusMessage(null);
    }
  }, [requestedDivId, divisions]);

  if (divisions.length === 0) {
    return (
      <div className="p-8 text-slate-500 dark:text-slate-400 text-sm">
        Please add divisions first.
      </div>
    );
  }

  if (selectedDivId && !divisions.find((d) => d.id === selectedDivId)) {
    setSelectedDivId(divisions[0].id);
  }

  const getOrInitConfig = (divId: string) => {
    let config = scheduleConfigs[divId];
    if (!config) {
      const existingConfig = Object.values(scheduleConfigs)[0];
      config = existingConfig
        ? { ...existingConfig, divisionId: divId }
        : {
            divisionId: divId,
            workingDays: [1, 2, 3, 4, 5],
            startTime: '08:00',
            endTime: '14:00',
            slotDurationMinutes: 45,
            breaks: [{ id: '1', name: 'Recess', startTime: '11:00', durationMinutes: 30 }],
          };
      setScheduleConfig(divId, config);
    }
    return config;
  };

  const handleGenerate = () => {
    setError(null);
    setStatusMessage(null);

    const config = getOrInitConfig(selectedDivId);
    const divSubjects = subjects.filter((s) => s.divisionId === selectedDivId);
    if (divSubjects.length === 0) {
      setError('No subjects added for this division. Please add subjects first.');
      return;
    }

    const result = generateTimetable(selectedDivId, divSubjects, config, {
      otherTimetables: timetables,
      allSubjects: subjects,
    });

    if (result.error && result.slots.length === 0) {
      setError(result.error);
    } else {
      setTimetable(selectedDivId, result.slots);
      if (result.stats) {
        setStatusMessage(
          `Generated conflict-free schedule · ${result.stats.totalPlacements} placements · ${result.stats.preferenceMatches} period preferences matched`
        );
      }
    }
  };

  const handleGenerateAll = () => {
    setError(null);
    setStatusMessage(null);

    const fallbackConfig = Object.values(scheduleConfigs)[0];
    const divIds = divisions.map((d) => d.id);

    // Ensure every division has a saved config
    divIds.forEach((id) => getOrInitConfig(id));

    const { timetables: solved, errors } = generateAllDivisionsTimetables(
      divIds,
      subjects,
      scheduleConfigs,
      fallbackConfig
    );

    const solvedCount = Object.keys(solved).length;
    if (solvedCount > 0) {
      setAllTimetables(solved);
    }

    const errorEntries = Object.entries(errors);
    if (errorEntries.length > 0) {
      const firstErrDiv = divisions.find((d) => d.id === errorEntries[0][0]);
      const firstGroup = classGroups.find((g) => g.id === firstErrDiv?.classGroupId);
      const label = `${firstGroup?.name || ''} Division ${firstErrDiv?.name || ''}`.trim();
      setError(
        `Generated ${solvedCount}/${divIds.length} divisions. ${label}: ${errorEntries[0][1]}`
      );
    } else {
      setStatusMessage(
        `All ${solvedCount} division timetables generated with zero cross-division teacher or classroom clashes.`
      );
    }
  };

  const handlePrint = () => {
    window.print();
  };

  const activePreset = getPresetById(timetablePreset);

  const handleDownloadPdf = async () => {
    const divSlots = timetables[selectedDivId];
    if (!divSlots || divSlots.length === 0) return;

    setIsExportingPdf(true);
    setError(null);

    try {
      const groupName =
        classGroups.find(
          (g) => g.id === divisions.find((d) => d.id === selectedDivId)?.classGroupId
        )?.name || 'Class';
      const divName = divisions.find((d) => d.id === selectedDivId)?.name || 'Division';
      const divSubjects = subjects.filter((s) => s.divisionId === selectedDivId);

      exportDivisionTimetablePdf({
        institutionName: institution?.name || 'Academic Timetable',
        classGroupName: groupName,
        divisionName: divName,
        slots: divSlots,
        subjects: divSubjects,
        presetId: activePreset.id,
      });
    } catch (err) {
      console.error('Failed to generate PDF:', err);
      setError(
        'Could not generate PDF download. You can still use the Print button to save as PDF via your browser.'
      );
    } finally {
      setIsExportingPdf(false);
    }
  };

  const hasTimetable = !!timetables[selectedDivId];
  const currentGroup = classGroups.find(
    (g) => g.id === divisions.find((d) => d.id === selectedDivId)?.classGroupId
  );
  const currentDiv = divisions.find((d) => d.id === selectedDivId);

  return (
    <div className="flex flex-col md:flex-row min-h-[560px]">
      {/* Mobile Division Selector */}
      <div className="md:hidden p-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 hide-print">
        <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1">
          Select Division
        </label>
        <select
          value={selectedDivId}
          onChange={(e) => {
            setSelectedDivId(e.target.value);
            setError(null);
            setStatusMessage(null);
          }}
          className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-sm font-medium focus:ring-2 focus:ring-indigo-600 outline-none"
        >
          {classGroups.map((group) => {
            const groupDivs = divisions.filter((d) => d.classGroupId === group.id);
            if (groupDivs.length === 0) return null;
            return (
              <optgroup key={group.id} label={group.name}>
                {groupDivs.map((div) => (
                  <option key={div.id} value={div.id}>
                    Division {div.name} {!timetables[div.id] ? '(Not generated)' : ''}
                  </option>
                ))}
              </optgroup>
            );
          })}
        </select>
      </div>

      {/* Desktop Sidebar */}
      <div className="hidden md:flex w-64 border-r border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 overflow-y-auto shrink-0 flex-col hide-print">
        <div className="p-4 border-b border-slate-200 dark:border-slate-800">
          <h3 className="font-semibold text-slate-800 dark:text-slate-200 text-sm">
            Select Division
          </h3>
        </div>
        <div className="p-2 space-y-1 flex-1 overflow-y-auto">
          {classGroups.map((group) => {
            const groupDivs = divisions.filter((d) => d.classGroupId === group.id);
            if (groupDivs.length === 0) return null;
            return (
              <div key={group.id} className="mb-4">
                <div className="px-3 py-1 text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                  {group.name}
                </div>
                {groupDivs.map((div) => (
                  <button
                    key={div.id}
                    type="button"
                    onClick={() => {
                      setSelectedDivId(div.id);
                      setError(null);
                      setStatusMessage(null);
                    }}
                    className={`w-full text-left px-3 py-2 rounded-lg text-sm transition-colors flex justify-between items-center ${
                      selectedDivId === div.id
                        ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-semibold'
                        : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span>Division {div.name}</span>
                    {!timetables[div.id] && (
                      <span className="text-[11px] text-slate-400 dark:text-slate-500">Empty</span>
                    )}
                  </button>
                ))}
              </div>
            );
          })}
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col bg-white dark:bg-slate-900 overflow-hidden print-area">
        {selectedDivId ? (
          <>
            {/* Top Action Toolbar */}
            <div className="p-4 sm:p-6 border-b border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4 shrink-0 hide-print">
              <div className="min-w-0">
                <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100 truncate">
                  {currentGroup?.name} · Division {currentDiv?.name}
                </h2>
                <p className="text-slate-500 dark:text-slate-400 text-xs sm:text-sm">
                  {hasTimetable
                    ? 'Long-press or drag cells to fine-tune, or switch visual presets below.'
                    : 'Ready to generate a clash-free, balanced weekly schedule.'}
                </p>
              </div>

              <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full lg:w-auto">
                {hasTimetable && (
                  <>
                    <button
                      type="button"
                      onClick={handlePrint}
                      className="px-3.5 py-2 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 rounded-lg text-xs sm:text-sm font-medium hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap"
                      title="Print or save as PDF via system dialog"
                    >
                      <Printer size={15} /> Print
                    </button>
                    <button
                      type="button"
                      onClick={handleDownloadPdf}
                      disabled={isExportingPdf}
                      className="px-3.5 py-2 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 rounded-lg text-xs sm:text-sm font-medium hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors flex items-center justify-center gap-1.5 disabled:opacity-50 whitespace-nowrap"
                      title="Download Timetable directly as PDF document"
                    >
                      {isExportingPdf ? (
                        <>
                          <Loader2 size={15} className="animate-spin text-indigo-600" />
                          <span>Generating...</span>
                        </>
                      ) : (
                        <>
                          <Download size={15} />
                          <span>Save PDF</span>
                        </>
                      )}
                    </button>
                  </>
                )}

                {divisions.length > 1 && (
                  <button
                    type="button"
                    onClick={handleGenerateAll}
                    className="px-3.5 py-2 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-200 rounded-lg text-xs sm:text-sm font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap"
                    title="Generate clash-free timetables across all divisions simultaneously"
                  >
                    <Layers size={15} /> Generate All ({divisions.length})
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleGenerate}
                  className={`${
                    divisions.length <= 1 && !hasTimetable ? 'col-span-2' : ''
                  } px-4 py-2 bg-indigo-600 text-white rounded-lg text-xs sm:text-sm font-semibold hover:bg-indigo-700 transition-colors flex items-center justify-center gap-2 whitespace-nowrap`}
                >
                  <Wand2 size={15} />
                  {hasTimetable ? 'Regenerate' : 'Generate Timetable'}
                </button>
              </div>
            </div>

            {/* 10 Timetable Visual Presets Bar */}
            <div className="px-3 sm:px-6 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40 hide-print min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 min-w-0">
                  <Palette size={14} className="text-indigo-600 dark:text-indigo-400 shrink-0" />
                  <span className="shrink-0">Style Preset</span>
                  <span aria-hidden="true" className="text-slate-400">
                    ·
                  </span>
                  <span className="font-normal text-slate-500 dark:text-slate-400 truncate">
                    {activePreset.name} ({activePreset.category})
                  </span>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {!showAllPresets && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => scrollPresets('left')}
                        className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                        aria-label="Scroll presets left"
                        title="Scroll left"
                      >
                        <ChevronLeft size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={() => scrollPresets('right')}
                        className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                        aria-label="Scroll presets right"
                        title="Scroll right"
                      >
                        <ChevronRight size={14} />
                      </button>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowAllPresets((prev) => !prev)}
                    className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors flex items-center gap-1 whitespace-nowrap"
                  >
                    <LayoutGrid size={12} />
                    <span>{showAllPresets ? 'Compact Strip' : `Show All (${TIMETABLE_PRESETS.length})`}</span>
                  </button>
                </div>
              </div>

              <div
                ref={presetStripRef}
                className={
                  showAllPresets
                    ? 'grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2'
                    : 'flex gap-2 overflow-x-auto thin-scrollbar touch-pan-x pb-2'
                }
              >
                {TIMETABLE_PRESETS.map((preset) => {
                  const isSelected = preset.id === activePreset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => setTimetablePreset(preset.id)}
                      title={preset.description}
                      className={`px-3 py-2 rounded-lg border text-left transition-colors flex items-center gap-2.5 ${
                        showAllPresets ? 'w-full min-w-0' : 'shrink-0'
                      } ${
                        isSelected
                          ? 'border-indigo-600 bg-white dark:bg-slate-800 ring-1 ring-indigo-600'
                          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-700'
                      }`}
                    >
                      {/* Mini 3-swatch color preview */}
                      <div
                        className="w-6 h-6 rounded border flex flex-col overflow-hidden shrink-0"
                        style={{ borderColor: preset.gridBorder }}
                      >
                        <div className="h-2.5 w-full" style={{ backgroundColor: preset.headerBg }} />
                        <div className="flex-1 flex">
                          <div className="w-2.5 h-full" style={{ backgroundColor: preset.subHeaderBg }} />
                          <div className="flex-1 h-full" style={{ backgroundColor: preset.surfaceBg }} />
                        </div>
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {preset.name}
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                          {preset.category}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Grid Viewport */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-6 print:overflow-visible print:p-0">
              {error && (
                <div className="mb-5 p-4 bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-200 rounded-xl border border-red-200 dark:border-red-800 flex items-start gap-3 hide-print">
                  <AlertCircle size={18} className="shrink-0 mt-0.5 text-red-600 dark:text-red-400" />
                  <div>
                    <h4 className="font-semibold text-sm">Schedule Constraint Alert</h4>
                    <p className="text-xs sm:text-sm mt-0.5 opacity-90">{error}</p>
                  </div>
                </div>
              )}

              {statusMessage && !error && (
                <div className="mb-5 p-3 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 rounded-xl border border-emerald-200 dark:border-emerald-800 flex items-center gap-2.5 text-xs sm:text-sm font-medium hide-print">
                  <CheckCircle2 size={16} className="shrink-0 text-emerald-600 dark:text-emerald-400" />
                  <span>{statusMessage}</span>
                </div>
              )}

              {hasTimetable ? (
                <div
                  className="p-4 sm:p-5 rounded-xl border overflow-hidden print:border-none print:rounded-none"
                  style={{
                    backgroundColor: activePreset.surfaceBg,
                    borderColor: activePreset.gridBorder,
                  }}
                >
                  {/* Authoritative Masthead (no preset category tags inside the timetable) */}
                  <div
                    className="px-4 py-3.5 mb-4 rounded-lg flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2"
                    style={{
                      backgroundColor: activePreset.headerBg,
                      color: activePreset.headerText,
                      borderRadius: activePreset.cellRadius,
                    }}
                  >
                    <div>
                      <h3 className="font-bold text-base sm:text-lg tracking-tight">
                        {institution?.name || 'Academic Timetable'}
                      </h3>
                      <p className="text-xs opacity-90 font-medium">
                        {currentGroup?.name} · Division {currentDiv?.name}
                      </p>
                    </div>
                    <div className="text-[11px] font-semibold opacity-90 uppercase tracking-wider">
                      Class Time Table
                    </div>
                  </div>

                  <TimetableGrid divisionId={selectedDivId} presetId={activePreset.id} />
                </div>
              ) : (
                !error && (
                  <div className="h-full min-h-[320px] flex flex-col items-center justify-center text-slate-400 dark:text-slate-500 border border-dashed border-slate-300 dark:border-slate-700 rounded-xl hide-print p-8 text-center">
                    <Wand2 size={40} className="mb-3 opacity-30" />
                    <p className="text-base font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      No timetable generated yet
                    </p>
                    <p className="text-xs sm:text-sm max-w-md text-slate-500 dark:text-slate-400">
                      Click Generate Timetable to arrange subjects evenly across the week without cross-division faculty or classroom clashes.
                    </p>
                  </div>
                )
              )}
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}
