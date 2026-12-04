import { useState, useMemo } from 'react';
import { useStore } from '../store';
import TimetableGrid from './TimetableGrid';
import { parseTime } from '../utils/timetableGenerator';
import { getPresetById } from '../constants/timetablePresets';
import {
  AlertTriangle,
  CheckCircle2,
  Wand2,
  Download,
  RefreshCw,
  Layers,
  UserCheck,
  ShieldAlert,
  FileSpreadsheet,
} from 'lucide-react';
import { exportComparisonTimetablePdf } from '../utils/pdfTimetableExporter';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export interface TimetableConflict {
  id: string;
  type: 'faculty' | 'room';
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  entityName: string;
  divAId: string;
  divAName: string;
  slotAId: string;
  subjectAName: string;
  divBId: string;
  divBName: string;
  slotBId: string;
  subjectBName: string;
}

export default function CompareView() {
  const { institution, classGroups, divisions, timetables, subjects, timetablePreset, swapSlots } = useStore();
  const activePreset = getPresetById(timetablePreset);

  const generatedDivisions = divisions.filter(
    (d) => timetables[d.id] && timetables[d.id].length > 0
  );

  const [div1, setDiv1] = useState<string>(generatedDivisions[0]?.id || '');
  const [div2, setDiv2] = useState<string>(generatedDivisions[1]?.id || '');
  const [compareMode, setCompareMode] = useState<'selected' | 'all'>('selected');
  const [actionMessage, setActionMessage] = useState<{
    text: string;
    type: 'success' | 'info' | 'error';
  } | null>(null);
  const [isExportingPdf, setIsExportingPdf] = useState(false);

  // Compute interval-overlap conflicts deterministically across divisions
  const conflicts = useMemo(() => {
    const list: TimetableConflict[] = [];

    const divsToCompare =
      compareMode === 'all'
        ? generatedDivisions
        : generatedDivisions.filter((d) => d.id === div1 || d.id === div2);

    if (divsToCompare.length < 2) return list;

    for (let i = 0; i < divsToCompare.length; i++) {
      for (let j = i + 1; j < divsToCompare.length; j++) {
        const dA = divsToCompare[i];
        const dB = divsToCompare[j];
        const slotsA = timetables[dA.id] || [];
        const slotsB = timetables[dB.id] || [];

        const groupA = classGroups.find((g) => g.id === dA.classGroupId)?.name || '';
        const groupB = classGroups.find((g) => g.id === dB.classGroupId)?.name || '';
        const divAName = `${groupA} - Div ${dA.name}`;
        const divBName = `${groupB} - Div ${dB.name}`;

        const divASubjects = subjects.filter((s) => s.divisionId === dA.id);
        const divBSubjects = subjects.filter((s) => s.divisionId === dB.id);

        for (const slotA of slotsA) {
          if (slotA.isBreak || !slotA.subjectIds || slotA.subjectIds.length === 0) continue;
          const startA = parseTime(slotA.startTime);
          const endA = parseTime(slotA.endTime);

          const overlappingSlotsB = slotsB.filter((s) => {
            if (s.isBreak || !s.subjectIds || s.subjectIds.length === 0) return false;
            if (s.dayOfWeek !== slotA.dayOfWeek) return false;
            const startB = parseTime(s.startTime);
            const endB = parseTime(s.endTime);
            return startA < endB && endA > startB;
          });

          for (const slotB of overlappingSlotsB) {
            const subsA = slotA.subjectIds
              .map((id) => divASubjects.find((s) => s.id === id))
              .filter((s): s is (typeof divASubjects)[0] => s !== undefined);

            const subsB = slotB.subjectIds
              .map((id) => divBSubjects.find((s) => s.id === id))
              .filter((s): s is (typeof divBSubjects)[0] => s !== undefined);

            for (const subA of subsA) {
              for (const subB of subsB) {
                const teacherA = subA.teacher?.trim().toLowerCase();
                const teacherB = subB.teacher?.trim().toLowerCase();

                if (teacherA && teacherB && teacherA === teacherB) {
                  list.push({
                    id: `faculty-${slotA.id}-${slotB.id}-${subA.id}-${subB.id}`,
                    type: 'faculty',
                    dayOfWeek: slotA.dayOfWeek,
                    startTime: slotA.startTime,
                    endTime: slotA.endTime,
                    entityName: subA.teacher || 'Faculty',
                    divAId: dA.id,
                    divAName,
                    slotAId: slotA.id,
                    subjectAName: subA.name,
                    divBId: dB.id,
                    divBName,
                    slotBId: slotB.id,
                    subjectBName: subB.name,
                  });
                }

                const roomA = subA.classroom?.trim().toLowerCase();
                const roomB = subB.classroom?.trim().toLowerCase();

                if (roomA && roomB && roomA === roomB) {
                  list.push({
                    id: `room-${slotA.id}-${slotB.id}-${subA.id}-${subB.id}`,
                    type: 'room',
                    dayOfWeek: slotA.dayOfWeek,
                    startTime: slotA.startTime,
                    endTime: slotA.endTime,
                    entityName: subA.classroom || 'Classroom',
                    divAId: dA.id,
                    divAName,
                    slotAId: slotA.id,
                    subjectAName: subA.name,
                    divBId: dB.id,
                    divBName,
                    slotBId: slotB.id,
                    subjectBName: subB.name,
                  });
                }
              }
            }
          }
        }
      }
    }

    return list;
  }, [div1, div2, compareMode, generatedDivisions, timetables, subjects, classGroups]);

  const conflictingSlotIdsDiv1 = useMemo(() => {
    const set = new Set<string>();
    conflicts.forEach((c) => {
      if (c.divAId === div1) set.add(c.slotAId);
      if (c.divBId === div1) set.add(c.slotBId);
    });
    return set;
  }, [conflicts, div1]);

  const conflictingSlotIdsDiv2 = useMemo(() => {
    const set = new Set<string>();
    conflicts.forEach((c) => {
      if (c.divAId === div2) set.add(c.slotAId);
      if (c.divBId === div2) set.add(c.slotBId);
    });
    return set;
  }, [conflicts, div2]);

  const handleAutoAdjust = () => {
    if (conflicts.length === 0) {
      setActionMessage({ text: 'No conflicts detected to adjust.', type: 'info' });
      setTimeout(() => setActionMessage(null), 3000);
      return;
    }

    let resolvedCount = 0;

    conflicts.forEach((c) => {
      const slotsB = timetables[c.divBId] || [];
      const slotB = slotsB.find((s) => s.id === c.slotBId);
      if (!slotB) return;

      const slotBSubs = (slotB.subjectIds || [])
        .map((id) => subjects.find((s) => s.id === id))
        .filter(Boolean);

      // Avoid breaking continuous 2-slot lab blocks during quick swap
      if (slotB.isLabSecondHalf || slotBSubs.some((s) => s?.isLab)) return;

      const candidateSlotB = slotsB.find((cand) => {
        if (cand.id === slotB.id || cand.isBreak || cand.isLabSecondHalf) return false;
        const candSubs = (cand.subjectIds || [])
          .map((id) => subjects.find((s) => s.id === id))
          .filter(Boolean);
        if (candSubs.some((s) => s?.isLab)) return false;

        const candStart = parseTime(cand.startTime);
        const candEnd = parseTime(cand.endTime);

        const overlappingA = (timetables[c.divAId] || []).filter(
          (s) =>
            !s.isBreak &&
            s.dayOfWeek === cand.dayOfWeek &&
            parseTime(s.startTime) < candEnd &&
            parseTime(s.endTime) > candStart
        );

        const hasConflictOnSwap = overlappingA.some((slotA) =>
          (slotA.subjectIds || []).some((idA) => {
            const subA = subjects.find((s) => s.id === idA);
            return slotBSubs.some((subB) => {
              const tA = subA?.teacher?.trim().toLowerCase();
              const tB = subB?.teacher?.trim().toLowerCase();
              const rA = subA?.classroom?.trim().toLowerCase();
              const rB = subB?.classroom?.trim().toLowerCase();
              return (tA && tB && tA === tB) || (rA && rB && rA === rB);
            });
          })
        );

        return !hasConflictOnSwap;
      });

      if (candidateSlotB) {
        swapSlots(c.divBId, slotB.id, candidateSlotB.id);
        resolvedCount++;
      }
    });

    if (resolvedCount > 0) {
      setActionMessage({
        text: `Adjusted ${resolvedCount} conflict(s). Schedules updated.`,
        type: 'success',
      });
    } else {
      setActionMessage({
        text: 'Remaining conflicts involve lab blocks or locked slots. Use Regenerate in Timetables to re-solve globally.',
        type: 'error',
      });
    }

    setTimeout(() => setActionMessage(null), 4000);
  };

  const handleDownloadPdf = async () => {
    setIsExportingPdf(true);
    setActionMessage(null);

    try {
      const divsToExport =
        compareMode === 'all'
          ? generatedDivisions
          : generatedDivisions.filter((d) => d.id === div1 || d.id === div2);

      const payload = divsToExport.map((d) => {
        const groupName = classGroups.find((g) => g.id === d.classGroupId)?.name || 'Class';
        const conflictIds = new Set<string>(
          conflicts
            .filter((c) => c.divAId === d.id || c.divBId === d.id)
            .map((c) => (c.divAId === d.id ? c.slotAId : c.slotBId))
        );
        return {
          institutionName: institution?.name || 'Academic Timetable',
          classGroupName: groupName,
          divisionName: d.name,
          slots: timetables[d.id] || [],
          subjects: subjects.filter((s) => s.divisionId === d.id),
          presetId: activePreset.id,
          conflictingSlotIds: conflictIds,
        };
      });

      exportComparisonTimetablePdf(payload, conflicts, activePreset.id);

      setActionMessage({ text: 'Horizontal A4 PDF report downloaded.', type: 'success' });
      setTimeout(() => setActionMessage(null), 3000);
    } catch (err) {
      console.error('PDF Export Error:', err);
      setActionMessage({ text: 'Failed to generate PDF download.', type: 'error' });
    } finally {
      setIsExportingPdf(false);
    }
  };

  if (generatedDivisions.length < 2) {
    return (
      <div className="p-12 text-center flex flex-col items-center justify-center min-h-[450px]">
        <div className="w-14 h-14 bg-slate-100 dark:bg-slate-800 rounded-xl flex items-center justify-center mb-4 text-slate-500 dark:text-slate-400 font-bold text-lg font-mono">
          2+
        </div>
        <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100 mb-1.5">
          At least 2 Timetables Required
        </h3>
        <p className="text-slate-500 dark:text-slate-400 max-w-md text-sm">
          Generate timetables for at least two divisions in the Timetables tab to compare schedules and audit faculty or room clashes.
        </p>
      </div>
    );
  }

  const group1Name =
    classGroups.find((g) => g.id === divisions.find((d) => d.id === div1)?.classGroupId)?.name ||
    '';
  const div1Name = divisions.find((d) => d.id === div1)?.name || '';
  const group2Name =
    classGroups.find((g) => g.id === divisions.find((d) => d.id === div2)?.classGroupId)?.name ||
    '';
  const div2Name = divisions.find((d) => d.id === div2)?.name || '';

  return (
    <div className="p-4 sm:p-6 flex flex-col gap-6 min-w-0">
      {/* Top Toolbar */}
      <div className="p-3.5 sm:p-4 bg-slate-50 dark:bg-slate-950/50 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3 sm:gap-4">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 flex-1 min-w-0">
          {/* Mode Switcher */}
          <div className="grid grid-cols-2 sm:inline-flex rounded-lg bg-slate-200/70 dark:bg-slate-800 p-1 shrink-0">
            <button
              type="button"
              onClick={() => setCompareMode('selected')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap ${
                compareMode === 'selected'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <Layers size={14} className="shrink-0" />
              <span className="truncate">Compare 2</span>
            </button>
            <button
              type="button"
              onClick={() => setCompareMode('all')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap ${
                compareMode === 'all'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <FileSpreadsheet size={14} className="shrink-0" />
              <span className="truncate">All ({generatedDivisions.length})</span>
            </button>
          </div>

          {compareMode === 'selected' && (
            <div className="flex flex-col sm:flex-row flex-1 items-stretch sm:items-center gap-2 min-w-0">
              <select
                value={div1}
                onChange={(e) => setDiv1(e.target.value)}
                className="flex-1 min-w-0 w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-300 dark:border-slate-700 focus:ring-2 focus:ring-indigo-600 outline-none bg-white dark:bg-slate-900 font-medium text-slate-800 dark:text-slate-200"
              >
                {generatedDivisions.map((d) => {
                  const group = classGroups.find((g) => g.id === d.classGroupId);
                  return (
                    <option key={d.id} value={d.id}>
                      {group?.name} - Division {d.name}
                    </option>
                  );
                })}
              </select>

              <span className="text-[11px] font-bold text-slate-400 uppercase shrink-0 text-center">
                VS
              </span>

              <select
                value={div2}
                onChange={(e) => setDiv2(e.target.value)}
                className="flex-1 min-w-0 w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-300 dark:border-slate-700 focus:ring-2 focus:ring-indigo-600 outline-none bg-white dark:bg-slate-900 font-medium text-slate-800 dark:text-slate-200"
              >
                {generatedDivisions.map((d) => {
                  const group = classGroups.find((g) => g.id === d.classGroupId);
                  return (
                    <option key={d.id} value={d.id}>
                      {group?.name} - Division {d.name}
                    </option>
                  );
                })}
              </select>
            </div>
          )}
        </div>

        {/* Action Buttons */}
        <div className="grid grid-cols-1 sm:flex sm:items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleAutoAdjust}
            disabled={conflicts.length === 0}
            className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-200 dark:disabled:bg-slate-800 disabled:text-slate-400 dark:disabled:text-slate-600 text-white rounded-lg text-xs sm:text-sm font-semibold transition-colors flex items-center justify-center gap-2 whitespace-nowrap"
          >
            <Wand2 size={15} /> Auto-Adjust Conflicts
          </button>

          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={isExportingPdf}
            className="px-4 py-2 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 rounded-lg text-xs sm:text-sm font-semibold transition-colors flex items-center justify-center gap-2 disabled:opacity-50 border border-slate-300 dark:border-slate-700 whitespace-nowrap"
          >
            <Download size={15} />
            {isExportingPdf ? 'Exporting...' : 'Export PDF'}
          </button>
        </div>
      </div>

      {/* Notification Banner */}
      {actionMessage && (
        <div
          className={`p-3.5 rounded-xl border text-xs sm:text-sm font-medium flex items-center gap-2.5 ${
            actionMessage.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 border-emerald-200 dark:border-emerald-800'
              : actionMessage.type === 'error'
              ? 'bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-200 border-red-200 dark:border-red-800'
              : 'bg-indigo-50 dark:bg-indigo-950/40 text-indigo-800 dark:text-indigo-200 border-indigo-200 dark:border-indigo-800'
          }`}
        >
          {actionMessage.type === 'success' ? (
            <CheckCircle2 size={18} />
          ) : (
            <AlertTriangle size={18} />
          )}
          <span>{actionMessage.text}</span>
        </div>
      )}

      {/* Summary Stats */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="p-4 bg-white dark:bg-slate-950/40 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
              Audit Status
            </p>
            <p
              className={`text-lg font-bold mt-0.5 tabular-nums ${
                conflicts.length > 0
                  ? 'text-red-600 dark:text-red-400'
                  : 'text-emerald-600 dark:text-emerald-400'
              }`}
            >
              {conflicts.length > 0 ? `${conflicts.length} Conflict(s)` : 'All Schedules Clear'}
            </p>
          </div>
          <div
            className={`p-2.5 rounded-lg ${
              conflicts.length > 0
                ? 'bg-red-50 dark:bg-red-950/50 text-red-600 dark:text-red-400'
                : 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400'
            }`}
          >
            {conflicts.length > 0 ? <ShieldAlert size={20} /> : <UserCheck size={20} />}
          </div>
        </div>

        <div className="p-4 bg-white dark:bg-slate-950/40 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
              Faculty Clashes
            </p>
            <p className="text-lg font-bold text-slate-900 dark:text-slate-100 mt-0.5 tabular-nums font-mono">
              {conflicts.filter((c) => c.type === 'faculty').length}
            </p>
          </div>
          <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400">
            <AlertTriangle size={20} />
          </div>
        </div>

        <div className="p-4 bg-white dark:bg-slate-950/40 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
              Classroom Clashes
            </p>
            <p className="text-lg font-bold text-slate-900 dark:text-slate-100 mt-0.5 tabular-nums font-mono">
              {conflicts.filter((c) => c.type === 'room').length}
            </p>
          </div>
          <div className="p-2.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400">
            <RefreshCw size={20} />
          </div>
        </div>
      </div>

      {/* Conflicts Details Box */}
      {conflicts.length > 0 && (
        <div className="p-4 sm:p-5 bg-red-50/70 dark:bg-red-950/30 border border-red-200 dark:border-red-900 rounded-xl">
          <h4 className="font-bold text-red-900 dark:text-red-200 text-sm sm:text-base flex items-center gap-2 mb-3">
            <AlertTriangle size={17} className="text-red-600 dark:text-red-400" />
            Detected Cross-Division Conflicts
          </h4>
          <div className="divide-y divide-red-200 dark:divide-red-900/60 border border-red-200 dark:border-red-900/60 rounded-lg bg-white dark:bg-slate-900 max-h-52 overflow-y-auto">
            {conflicts.map((c, index) => (
              <div
                key={c.id || index}
                className="p-3 text-xs sm:text-sm flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2"
              >
                <div className="flex items-center gap-2.5 tabular-nums">
                  <span className="font-bold text-red-700 dark:text-red-400 uppercase text-[11px]">
                    {c.type === 'faculty' ? 'Faculty Clash' : 'Room Clash'}
                  </span>
                  <span aria-hidden="true" className="text-slate-400">
                    ·
                  </span>
                  <span className="font-semibold text-slate-900 dark:text-slate-100 font-mono text-xs">
                    {DAYS[c.dayOfWeek]} ({c.startTime}–{c.endTime})
                  </span>
                </div>
                <div className="text-slate-700 dark:text-slate-300">
                  <strong className="text-red-700 dark:text-red-400">{c.entityName}</strong> in{' '}
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {c.divAName}
                  </span>{' '}
                  ({c.subjectAName}) &amp;{' '}
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {c.divBName}
                  </span>{' '}
                  ({c.subjectBName})
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Comparison Timetables Container */}
      <div
        className="p-4 sm:p-5 rounded-xl border flex flex-col gap-6 min-w-0"
        style={{
          backgroundColor: activePreset.surfaceBg,
          borderColor: activePreset.gridBorder,
        }}
      >
        <div
          className="px-4 py-3 rounded-lg flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2"
          style={{
            backgroundColor: activePreset.headerBg,
            color: activePreset.headerText,
            borderRadius: activePreset.cellRadius,
          }}
        >
          <div>
            <h3 className="font-bold text-base sm:text-lg">Timetable Comparison Grid</h3>
            <p className="text-xs opacity-90">
              {compareMode === 'selected'
                ? `${group1Name} Div ${div1Name} vs ${group2Name} Div ${div2Name}`
                : `Cross-Division Audit across ${generatedDivisions.length} divisions`}
            </p>
          </div>
          <div className="text-xs font-semibold flex items-center gap-1.5">
            {conflicts.length === 0 ? (
              <>
                <CheckCircle2 size={14} /> 0 Conflicts
              </>
            ) : (
              <>
                <AlertTriangle size={14} /> {conflicts.length} Clashes
              </>
            )}
          </div>
        </div>

        {compareMode === 'selected' ? (
          <div className="flex flex-col gap-6 min-w-0">
            <div className="flex flex-col gap-2 min-w-0">
              <div
                className="px-3 py-2 text-xs font-bold uppercase tracking-wider flex justify-between items-center gap-2 rounded"
                style={{
                  backgroundColor: activePreset.subHeaderBg,
                  color: activePreset.subHeaderText,
                }}
              >
                <span className="truncate">
                  Timetable A · {group1Name} Div {div1Name}
                </span>
                {conflictingSlotIdsDiv1.size > 0 && (
                  <span className="text-[10px] text-red-600 font-bold shrink-0">
                    {conflictingSlotIdsDiv1.size} Clashing Slot(s)
                  </span>
                )}
              </div>
              <TimetableGrid
                divisionId={div1}
                conflictingSlotIds={conflictingSlotIdsDiv1}
                presetId={activePreset.id}
              />
            </div>

            <div className="flex flex-col gap-2 min-w-0">
              <div
                className="px-3 py-2 text-xs font-bold uppercase tracking-wider flex justify-between items-center gap-2 rounded"
                style={{
                  backgroundColor: activePreset.subHeaderBg,
                  color: activePreset.subHeaderText,
                }}
              >
                <span className="truncate">
                  Timetable B · {group2Name} Div {div2Name}
                </span>
                {conflictingSlotIdsDiv2.size > 0 && (
                  <span className="text-[10px] text-red-600 font-bold shrink-0">
                    {conflictingSlotIdsDiv2.size} Clashing Slot(s)
                  </span>
                )}
              </div>
              <TimetableGrid
                divisionId={div2}
                conflictingSlotIds={conflictingSlotIdsDiv2}
                presetId={activePreset.id}
              />
            </div>
          </div>
        ) : (
          <div className="space-y-8 min-w-0">
            {generatedDivisions.map((d) => {
              const group = classGroups.find((g) => g.id === d.classGroupId);
              const divConflicts = conflicts.filter((c) => c.divAId === d.id || c.divBId === d.id);
              const conflictSlotIds = new Set<string>(
                divConflicts.map((c) => (c.divAId === d.id ? c.slotAId : c.slotBId))
              );

              return (
                <div key={d.id} className="space-y-2 min-w-0">
                  <div
                    className="px-3 py-2 rounded font-bold text-xs sm:text-sm flex justify-between items-center"
                    style={{
                      backgroundColor: activePreset.subHeaderBg,
                      color: activePreset.subHeaderText,
                    }}
                  >
                    <span>
                      {group?.name} · Division {d.name}
                    </span>
                    <span
                      className={`text-xs font-semibold ${
                        divConflicts.length > 0 ? 'text-red-600' : ''
                      }`}
                    >
                      {divConflicts.length > 0 ? `${divConflicts.length} Conflict(s)` : 'Clear'}
                    </span>
                  </div>
                  <TimetableGrid
                    divisionId={d.id}
                    conflictingSlotIds={conflictSlotIds}
                    presetId={activePreset.id}
                  />
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
