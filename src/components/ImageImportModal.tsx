import React, { useState, useRef, useEffect } from 'react';
import { v4 as uuidv4 } from 'uuid';
import {
  X,
  Upload,
  Sparkles,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Wand2,
  CalendarCheck,
  Plus,
  Trash2,
  Image as ImageIcon,
  RotateCcw,
} from 'lucide-react';
import { useStore } from '../store';
import {
  ExtractedTimetableData,
  ExtractedSubjectInput,
  ExtractedBreakInput,
  InstitutionType,
  ScheduleConfig,
  Subject,
  TimetableSlot,
} from '../types';
import { generateTimetable, parseTime, formatTime } from '../utils/timetableGenerator';

interface ImageImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImported?: (divisionId: string) => void;
}

const SUBJECT_COLORS = [
  '#3b82f6',
  '#6366f1',
  '#22c55e',
  '#f59e0b',
  '#ef4444',
  '#06b6d4',
  '#8b5cf6',
  '#f97316',
  '#d946ef',
  '#84cc16',
  '#f43f5e',
];

const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/**
 * Resizes/compresses large images client-side so uploads stay fast and under payload limits
 * while preserving crisp text for Gemini Vision extraction.
 */
async function prepareImageForUpload(
  file: File
): Promise<{ base64: string; mimeType: string; previewUrl: string }> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read selected image file.'));
    reader.readAsDataURL(file);
  });

  // Load into Image element to check dimensions
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new window.Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Unable to decode image. Please try another file.'));
    el.src = dataUrl;
  });

  const maxDim = 1800;
  const needsResize = img.width > maxDim || img.height > maxDim || file.size > 3.5 * 1024 * 1024;

  if (!needsResize) {
    const commaIdx = dataUrl.indexOf(',');
    const header = dataUrl.slice(0, commaIdx);
    const mimeMatch = header.match(/data:([^;]+);base64/);
    return {
      base64: dataUrl.slice(commaIdx + 1),
      mimeType: mimeMatch?.[1] || file.type || 'image/png',
      previewUrl: dataUrl,
    };
  }

  const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
  const targetWidth = Math.max(1, Math.round(img.width * scale));
  const targetHeight = Math.max(1, Math.round(img.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    const commaIdx = dataUrl.indexOf(',');
    return {
      base64: dataUrl.slice(commaIdx + 1),
      mimeType: file.type || 'image/png',
      previewUrl: dataUrl,
    };
  }

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, targetWidth, targetHeight);
  ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

  const outMime = file.type === 'image/png' && file.size <= 2 * 1024 * 1024 ? 'image/png' : 'image/jpeg';
  const compressedUrl = canvas.toDataURL(outMime, 0.9);
  const commaIdx = compressedUrl.indexOf(',');

  return {
    base64: compressedUrl.slice(commaIdx + 1),
    mimeType: outMime,
    previewUrl: compressedUrl,
  };
}

function buildCanonicalDayGrid(config: ScheduleConfig): Omit<TimetableSlot, 'id' | 'dayOfWeek' | 'divisionId'>[] {
  const startTimeMin = parseTime(config.startTime);
  const endTimeMin = parseTime(config.endTime);
  const slotDuration = Number(config.slotDurationMinutes) || 60;
  if (!Number.isFinite(startTimeMin) || !Number.isFinite(endTimeMin) || startTimeMin >= endTimeMin) {
    return [];
  }

  const validBreaks = (config.breaks || [])
    .map((b) => ({
      ...b,
      startMin: parseTime(b.startTime),
      durationMinutes: Number(b.durationMinutes) || 0,
    }))
    .filter((b) => Number.isFinite(b.startMin) && b.durationMinutes > 0)
    .sort((a, b) => a.startMin - b.startMin);

  const daySlots: Omit<TimetableSlot, 'id' | 'dayOfWeek' | 'divisionId'>[] = [];
  let currentMin = startTimeMin;
  let guard = 0;

  while (currentMin < endTimeMin && guard < 200) {
    guard++;
    const exactBreak = validBreaks.find((b) => b.startMin === currentMin);
    if (exactBreak) {
      daySlots.push({
        startTime: formatTime(currentMin),
        endTime: formatTime(currentMin + exactBreak.durationMinutes),
        subjectIds: [],
        isBreak: true,
        breakName: exactBreak.name || 'Recess',
      });
      currentMin += exactBreak.durationMinutes;
      continue;
    }

    const interruptingBreak = validBreaks.find(
      (b) => b.startMin > currentMin && b.startMin < currentMin + slotDuration
    );
    if (interruptingBreak) {
      const shortened = interruptingBreak.startMin - currentMin;
      if (shortened >= 10) {
        daySlots.push({
          startTime: formatTime(currentMin),
          endTime: formatTime(currentMin + shortened),
          subjectIds: [],
          isBreak: false,
        });
      }
      currentMin = interruptingBreak.startMin;
      continue;
    }

    if (currentMin + slotDuration <= endTimeMin) {
      daySlots.push({
        startTime: formatTime(currentMin),
        endTime: formatTime(currentMin + slotDuration),
        subjectIds: [],
        isBreak: false,
      });
      currentMin += slotDuration;
    } else {
      break;
    }
  }

  return daySlots;
}

function buildExactSlotsFromExtraction(
  divisionId: string,
  config: ScheduleConfig,
  createdSubjects: Subject[],
  extracted: ExtractedTimetableData
): TimetableSlot[] {
  const genericDay = buildCanonicalDayGrid(config);
  const sortedDays = [...config.workingDays].sort((a, b) => a - b);

  // Lookup helper for subject keys
  const findSubjectId = (key: string): string | null => {
    const clean = key.trim().toLowerCase();
    if (!clean) return null;
    const exactShort = createdSubjects.find(
      (s) => s.shortName && s.shortName.trim().toLowerCase() === clean
    );
    if (exactShort) return exactShort.id;
    const exactName = createdSubjects.find((s) => s.name.trim().toLowerCase() === clean);
    if (exactName) return exactName.id;
    const partial = createdSubjects.find(
      (s) =>
        (s.shortName && clean.includes(s.shortName.trim().toLowerCase())) ||
        s.name.trim().toLowerCase().includes(clean) ||
        clean.includes(s.name.trim().toLowerCase())
    );
    return partial ? partial.id : null;
  };

  const slots: TimetableSlot[] = [];

  for (const day of sortedDays) {
    for (const row of genericDay) {
      const rowStartMin = parseTime(row.startTime);
      let matchedSubjectIds: string[] = [];
      let isLabSecondHalf = false;

      if (!row.isBreak) {
        const dayExtracted = extracted.scheduleSlots.filter(
          (s) => s.dayOfWeek === day && !s.isBreak
        );
        // Find exact or nearest start time within 15 minutes
        let bestMatch = dayExtracted.find((s) => s.startTime === row.startTime);
        if (!bestMatch) {
          bestMatch = dayExtracted.find(
            (s) => Math.abs(parseTime(s.startTime) - rowStartMin) <= 15
          );
        }

        if (bestMatch && bestMatch.entries.length > 0) {
          const ids: string[] = [];
          for (const entry of bestMatch.entries) {
            const subId = findSubjectId(entry.subjectKey);
            if (subId && !ids.includes(subId)) {
              ids.push(subId);
            }
            if (entry.isLabSecondHalf) {
              isLabSecondHalf = true;
            }
          }
          if (bestMatch.isLabSecondHalf) {
            isLabSecondHalf = true;
          }
          matchedSubjectIds = ids;
        }
      }

      slots.push({
        id: uuidv4(),
        divisionId,
        dayOfWeek: day,
        startTime: row.startTime,
        endTime: row.endTime,
        subjectIds: matchedSubjectIds,
        isBreak: row.isBreak,
        breakName: row.breakName,
        isLabSecondHalf: isLabSecondHalf || undefined,
      });
    }
  }

  return slots;
}

export default function ImageImportModal({
  isOpen,
  onClose,
  onImported,
}: ImageImportModalProps) {
  const {
    institution,
    classGroups,
    subjects,
    timetables,
    setInstitution,
    addClassGroup,
    addDivision,
    addSubjects,
    setScheduleConfig,
    setTimetable,
    loadWorkspaceData,
    timetablePreset,
  } = useStore();

  const fileInputRef = useRef<HTMLInputElement>(null);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [preparedPayload, setPreparedPayload] = useState<{
    base64: string;
    mimeType: string;
  } | null>(null);

  const [isExtracting, setIsExtracting] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [extracted, setExtracted] = useState<ExtractedTimetableData | null>(null);
  const [importMode, setImportMode] = useState<'add-division' | 'replace-workspace'>(
    institution ? 'add-division' : 'replace-workspace'
  );

  useEffect(() => {
    if (isOpen) {
      setImportMode(institution ? 'add-division' : 'replace-workspace');
    }
  }, [isOpen, institution]);

  if (!isOpen) return null;

  const resetModal = () => {
    setSelectedFile(null);
    setPreviewUrl(null);
    setPreparedPayload(null);
    setExtracted(null);
    setError(null);
    setIsExtracting(false);
    setImportMode(institution ? 'add-division' : 'replace-workspace');
  };

  const handleClose = () => {
    resetModal();
    onClose();
  };

  const handleFileSelected = async (file: File) => {
    setError(null);
    if (!file.type.startsWith('image/')) {
      setError('Please select a valid image file (PNG, JPEG, WebP, or GIF).');
      return;
    }

    try {
      const prepared = await prepareImageForUpload(file);
      setSelectedFile(file);
      setPreviewUrl(prepared.previewUrl);
      setPreparedPayload({ base64: prepared.base64, mimeType: prepared.mimeType });
      setExtracted(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to read image file.');
    }
  };

  const handleExtract = async () => {
    if (!preparedPayload) return;
    setIsExtracting(true);
    setError(null);

    try {
      const res = await fetch('/api/extract-timetable-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: preparedPayload.base64,
          mimeType: preparedPayload.mimeType,
        }),
      });

      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(body.error || 'Failed to extract timetable from image.');
      }
      if (!body.extracted) {
        throw new Error('Unexpected response from extraction service.');
      }

      setExtracted(body.extracted);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to analyze timetable image with Gemini AI.'
      );
    } finally {
      setIsExtracting(false);
    }
  };

  const updateExtractedField = <K extends keyof ExtractedTimetableData>(
    key: K,
    value: ExtractedTimetableData[K]
  ) => {
    if (!extracted) return;
    setExtracted({ ...extracted, [key]: value });
  };

  const toggleDay = (day: number) => {
    if (!extracted) return;
    const exists = extracted.workingDays.includes(day);
    const nextDays = exists
      ? extracted.workingDays.filter((d) => d !== day)
      : [...extracted.workingDays, day].sort((a, b) => a - b);
    if (nextDays.length === 0) return;
    updateExtractedField('workingDays', nextDays);
  };

  const updateSubjectRow = (idx: number, patch: Partial<ExtractedSubjectInput>) => {
    if (!extracted) return;
    const next = [...extracted.subjects];
    next[idx] = { ...next[idx], ...patch };
    updateExtractedField('subjects', next);
  };

  const removeSubjectRow = (idx: number) => {
    if (!extracted) return;
    updateExtractedField(
      'subjects',
      extracted.subjects.filter((_, i) => i !== idx)
    );
  };

  const addSubjectRow = () => {
    if (!extracted) return;
    updateExtractedField('subjects', [
      ...extracted.subjects,
      {
        name: 'New Subject',
        shortName: 'SUB',
        subjectCode: '',
        teacher: '',
        teacherShortName: '',
        classroom: '',
        frequencyPerWeek: 3,
        isLab: false,
        isSplitBatch: false,
      },
    ]);
  };

  const updateBreakRow = (idx: number, patch: Partial<ExtractedBreakInput>) => {
    if (!extracted) return;
    const next = [...extracted.breaks];
    next[idx] = { ...next[idx], ...patch };
    updateExtractedField('breaks', next);
  };

  const removeBreakRow = (idx: number) => {
    if (!extracted) return;
    updateExtractedField(
      'breaks',
      extracted.breaks.filter((_, i) => i !== idx)
    );
  };

  const addBreakRow = () => {
    if (!extracted) return;
    updateExtractedField('breaks', [
      ...extracted.breaks,
      { name: 'Recess', startTime: '11:00', durationMinutes: 15 },
    ]);
  };

  const handleCommitImport = (mode: 'generate' | 'exact') => {
    if (!extracted) return;
    setError(null);

    if (extracted.subjects.length === 0) {
      setError('Please keep or add at least one subject before importing.');
      return;
    }

    const useReplace = !institution || importMode === 'replace-workspace';

    const instId = useReplace ? uuidv4() : institution!.id;
    const newInst = useReplace
      ? {
          id: instId,
          name: extracted.institutionName.trim() || 'Imported Institution',
          type: (extracted.institutionType === 'School' ? 'School' : 'College') as InstitutionType,
        }
      : institution!;

    // Reuse matching class group if adding division to existing workspace
    const targetGroupName = extracted.classGroupName.trim() || 'Class 1';
    const existingGroup = !useReplace
      ? classGroups.find((g) => g.name.trim().toLowerCase() === targetGroupName.toLowerCase())
      : undefined;

    const groupId = existingGroup ? existingGroup.id : uuidv4();
    const divisionId = uuidv4();

    const newConfig: ScheduleConfig = {
      divisionId,
      workingDays: [...extracted.workingDays].sort((a, b) => a - b),
      startTime: extracted.startTime,
      endTime: extracted.endTime,
      slotDurationMinutes: Number(extracted.slotDurationMinutes) || 60,
      breaks: extracted.breaks.map((b) => ({
        id: uuidv4(),
        name: b.name.trim() || 'Recess',
        startTime: b.startTime,
        durationMinutes: Math.max(5, Number(b.durationMinutes) || 15),
      })),
    };

    const newSubjects: Subject[] = extracted.subjects
      .filter((s) => s.name.trim())
      .map((s, idx) => ({
        id: uuidv4(),
        divisionId,
        name: s.name.trim(),
        shortName: s.shortName?.trim() || undefined,
        subjectCode: s.subjectCode?.trim() || undefined,
        classroom: s.classroom?.trim() || undefined,
        frequencyPerWeek: Math.max(1, Number(s.frequencyPerWeek) || 1),
        durationMinutes: newConfig.slotDurationMinutes,
        isLab: Boolean(s.isLab),
        isSplitBatch: Boolean(s.isSplitBatch),
        teacher: s.teacher?.trim() || undefined,
        teacherShortName: s.teacherShortName?.trim() || undefined,
        preferredPeriod: 'Any',
        color: SUBJECT_COLORS[idx % SUBJECT_COLORS.length],
      }));

    let finalSlots: TimetableSlot[] = [];

    if (mode === 'generate') {
      const result = generateTimetable(divisionId, newSubjects, newConfig, {
        otherTimetables: useReplace ? {} : timetables,
        allSubjects: useReplace ? newSubjects : [...subjects, ...newSubjects],
      });

      if (result.error && result.slots.length === 0) {
        setError(
          `${result.error} You can adjust frequencies/timings above or click "Import Exact Schedule".`
        );
        return;
      }
      finalSlots = result.slots;
    } else {
      finalSlots = buildExactSlotsFromExtraction(divisionId, newConfig, newSubjects, extracted);
    }

    if (useReplace) {
      loadWorkspaceData(
        {
          institution: newInst,
          classGroups: [{ id: groupId, institutionId: instId, name: targetGroupName }],
          divisions: [{ id: divisionId, classGroupId: groupId, name: extracted.divisionName.trim() || 'A' }],
          subjects: newSubjects,
          scheduleConfigs: { [divisionId]: newConfig },
          timetables: { [divisionId]: finalSlots },
          timetablePreset,
        },
        { id: null, name: null, savedAt: null }
      );
    } else {
      if (!institution) {
        setInstitution(newInst);
      }
      if (!existingGroup) {
        addClassGroup({ id: groupId, institutionId: instId, name: targetGroupName });
      }
      addDivision({
        id: divisionId,
        classGroupId: groupId,
        name: extracted.divisionName.trim() || 'A',
      });
      setScheduleConfig(divisionId, newConfig);
      addSubjects(newSubjects);
      setTimetable(divisionId, finalSlots);
    }

    onImported?.(divisionId);
    handleClose();
  };

  const inputCls =
    'w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-xs sm:text-sm focus:ring-2 focus:ring-indigo-600 outline-none';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-[2px] p-2 sm:p-6 hide-print"
      role="dialog"
      aria-modal="true"
      aria-labelledby="image-import-title"
    >
      <div className="w-full max-w-5xl max-h-[95dvh] sm:max-h-[92vh] bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden">
        {/* Modal Header */}
        <div className="px-4 py-3 sm:px-5 sm:py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 shrink-0">
              <Sparkles size={18} />
            </div>
            <div className="min-w-0">
              <h2
                id="image-import-title"
                className="text-sm sm:text-lg font-bold text-slate-900 dark:text-slate-100 truncate"
              >
                Import Timetable from Image
              </h2>
              <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 truncate">
                Upload any timetable image to extract subjects, timings, and schedule with AI.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
            aria-label="Close modal"
          >
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-3.5 sm:p-5 space-y-4 sm:space-y-5">
          {error && (
            <div className="p-3.5 rounded-xl border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-200 flex items-start gap-2.5 text-xs sm:text-sm">
              <AlertCircle size={17} className="shrink-0 mt-0.5 text-red-600 dark:text-red-400" />
              <span>{error}</span>
            </div>
          )}

          {!extracted ? (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
              {/* Upload Dropzone */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  const dropped = e.dataTransfer.files?.[0];
                  if (dropped) handleFileSelected(dropped);
                }}
                onClick={() => fileInputRef.current?.click()}
                className={`border-2 border-dashed rounded-xl p-6 sm:p-8 flex flex-col items-center justify-center text-center cursor-pointer transition-colors min-h-[280px] ${
                  isDragging
                    ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/30'
                    : 'border-slate-300 dark:border-slate-700 hover:border-indigo-400 dark:hover:border-indigo-600 bg-slate-50/70 dark:bg-slate-950/40'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleFileSelected(f);
                    e.target.value = '';
                  }}
                />
                <div className="p-3.5 rounded-full bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 mb-3">
                  <Upload size={24} />
                </div>
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {selectedFile ? selectedFile.name : 'Click or drop a timetable image'}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-xs">
                  Supports PNG, JPG, or WebP screenshots, PDF exports, or clear photos with subject & faculty legends.
                </p>
                {selectedFile && (
                  <span className="mt-3 text-[11px] font-mono text-indigo-600 dark:text-indigo-400">
                    Ready · {(selectedFile.size / 1024).toFixed(0)} KB · Click to replace
                  </span>
                )}
              </div>

              {/* Image Preview */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-4 flex flex-col justify-between min-h-[280px]">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Image Preview
                  </span>
                  {previewUrl && (
                    <button
                      type="button"
                      onClick={resetModal}
                      className="text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 flex items-center gap-1"
                    >
                      <RotateCcw size={12} /> Clear
                    </button>
                  )}
                </div>

                {previewUrl ? (
                  <div className="flex-1 flex items-center justify-center overflow-hidden rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 max-h-[300px]">
                    <img
                      src={previewUrl}
                      alt="Uploaded timetable preview"
                      className="max-h-[290px] w-auto object-contain"
                    />
                  </div>
                ) : (
                  <div className="flex-1 flex flex-col items-center justify-center text-slate-400 dark:text-slate-500 text-xs gap-2">
                    <ImageIcon size={32} className="opacity-40" />
                    <span>Your selected timetable image will appear here.</span>
                  </div>
                )}

                <div className="mt-4 flex justify-end">
                  <button
                    type="button"
                    disabled={!preparedPayload || isExtracting}
                    onClick={handleExtract}
                    className="w-full sm:w-auto px-5 py-2.5 bg-indigo-600 text-white rounded-lg text-sm font-semibold hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2"
                  >
                    {isExtracting ? (
                      <>
                        <Loader2 size={16} className="animate-spin" />
                        <span>Extracting Timetable with Gemini AI...</span>
                      </>
                    ) : (
                      <>
                        <Sparkles size={16} />
                        <span>Extract Data with Gemini AI</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              {/* Extraction Confirmation Banner + Import Scope */}
              <div className="p-3.5 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 text-emerald-900 dark:text-emerald-200 text-xs sm:text-sm font-medium">
                  <CheckCircle2 size={17} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>
                    Extracted {extracted.subjects.length} subjects, {extracted.breaks.length} break(s), and{' '}
                    {extracted.workingDays.length} working days. Review or edit details below before importing.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setExtracted(null)}
                  className="text-xs font-semibold text-slate-700 dark:text-slate-300 hover:underline whitespace-nowrap shrink-0"
                >
                  Change Image
                </button>
              </div>

              {/* Workspace Destination & Institution Details */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                {previewUrl && (
                  <div className="lg:col-span-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-2 flex items-center justify-center max-h-44 overflow-hidden">
                    <img
                      src={previewUrl}
                      alt="Reference timetable"
                      className="max-h-40 w-auto object-contain rounded"
                    />
                  </div>
                )}

                <div
                  className={`${
                    previewUrl ? 'lg:col-span-9' : 'lg:col-span-12'
                  } rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-4 space-y-3`}
                >
                  {institution && (
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
                      <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Import Destination
                      </span>
                      <div className="grid grid-cols-2 sm:flex items-center gap-1 bg-white dark:bg-slate-900 p-1 rounded-lg border border-slate-200 dark:border-slate-800">
                        <button
                          type="button"
                          onClick={() => setImportMode('add-division')}
                          className={`px-2.5 sm:px-3 py-1.5 rounded-md text-[11px] sm:text-xs font-semibold transition-colors text-center ${
                            importMode === 'add-division'
                              ? 'bg-indigo-600 text-white'
                              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                          }`}
                        >
                          Add Division
                        </button>
                        <button
                          type="button"
                          onClick={() => setImportMode('replace-workspace')}
                          className={`px-2.5 sm:px-3 py-1.5 rounded-md text-[11px] sm:text-xs font-semibold transition-colors text-center ${
                            importMode === 'replace-workspace'
                              ? 'bg-indigo-600 text-white'
                              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                          }`}
                        >
                          Replace Workspace
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        Institution Name
                      </label>
                      <input
                        type="text"
                        value={extracted.institutionName}
                        disabled={Boolean(institution && importMode === 'add-division')}
                        onChange={(e) => updateExtractedField('institutionName', e.target.value)}
                        className={`${inputCls} disabled:opacity-60`}
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        Type
                      </label>
                      <select
                        value={extracted.institutionType}
                        disabled={Boolean(institution && importMode === 'add-division')}
                        onChange={(e) =>
                          updateExtractedField(
                            'institutionType',
                            e.target.value as InstitutionType
                          )
                        }
                        className={`${inputCls} disabled:opacity-60`}
                      >
                        <option value="College">College</option>
                        <option value="School">School</option>
                      </select>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                          Class / Sem
                        </label>
                        <input
                          type="text"
                          value={extracted.classGroupName}
                          onChange={(e) => updateExtractedField('classGroupName', e.target.value)}
                          className={inputCls}
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                          Division
                        </label>
                        <input
                          type="text"
                          value={extracted.divisionName}
                          onChange={(e) => updateExtractedField('divisionName', e.target.value)}
                          className={inputCls}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Timings, Days & Breaks */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      Start Time (24h)
                    </label>
                    <input
                      type="time"
                      value={extracted.startTime}
                      onChange={(e) => updateExtractedField('startTime', e.target.value)}
                      className={`${inputCls} font-mono`}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      End Time (24h)
                    </label>
                    <input
                      type="time"
                      value={extracted.endTime}
                      onChange={(e) => updateExtractedField('endTime', e.target.value)}
                      className={`${inputCls} font-mono`}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      Period Duration (mins)
                    </label>
                    <input
                      type="number"
                      min={15}
                      max={180}
                      value={extracted.slotDurationMinutes}
                      onChange={(e) =>
                        updateExtractedField(
                          'slotDurationMinutes',
                          Math.max(15, parseInt(e.target.value || '60', 10))
                        )
                      }
                      className={`${inputCls} font-mono tabular-nums`}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      Working Days
                    </label>
                    <div className="flex flex-wrap gap-1">
                      {DAY_LABELS.map((label, dayIdx) => {
                        const active = extracted.workingDays.includes(dayIdx);
                        return (
                          <button
                            key={label}
                            type="button"
                            onClick={() => toggleDay(dayIdx)}
                            className={`px-2 py-1 rounded text-[11px] font-semibold border transition-colors ${
                              active
                                ? 'bg-indigo-600 text-white border-indigo-600'
                                : 'bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-400 border-slate-300 dark:border-slate-700'
                            }`}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Breaks */}
                <div className="pt-3 border-t border-slate-200 dark:border-slate-800">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Breaks & Recess ({extracted.breaks.length})
                    </span>
                    <button
                      type="button"
                      onClick={addBreakRow}
                      className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1"
                    >
                      <Plus size={13} /> Add Break
                    </button>
                  </div>
                  {extracted.breaks.length > 0 ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                      {extracted.breaks.map((brk, idx) => (
                        <div
                          key={idx}
                          className="flex flex-col sm:flex-row sm:items-center gap-2 p-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50"
                        >
                          <input
                            type="text"
                            value={brk.name}
                            onChange={(e) => updateBreakRow(idx, { name: e.target.value })}
                            placeholder="Recess"
                            className="w-full sm:flex-1 min-w-0 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                          />
                          <div className="flex items-center gap-1.5">
                            <input
                              type="time"
                              value={brk.startTime}
                              onChange={(e) => updateBreakRow(idx, { startTime: e.target.value })}
                              className="flex-1 sm:w-24 px-1.5 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono"
                            />
                            <input
                              type="number"
                              min={5}
                              max={180}
                              value={brk.durationMinutes}
                              onChange={(e) =>
                                updateBreakRow(idx, {
                                  durationMinutes: parseInt(e.target.value || '15', 10),
                                })
                              }
                              className="w-14 px-1.5 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono tabular-nums"
                              title="Duration in minutes"
                            />
                            <button
                              type="button"
                              onClick={() => removeBreakRow(idx)}
                              className="p-1 text-slate-400 hover:text-red-600 transition-colors shrink-0"
                              aria-label="Remove break"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-400 dark:text-slate-500">No breaks detected.</p>
                  )}
                </div>
              </div>

              {/* Extracted Subjects (Mobile Cards + Desktop Table) */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                <div className="px-4 py-3 bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                  <span className="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-200 truncate">
                    Extracted Subjects & Faculty ({extracted.subjects.length})
                  </span>
                  <button
                    type="button"
                    onClick={addSubjectRow}
                    className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1 shrink-0"
                  >
                    <Plus size={14} /> Add Subject
                  </button>
                </div>

                {/* Mobile Cards */}
                <div className="md:hidden divide-y divide-slate-200 dark:divide-slate-800">
                  {extracted.subjects.map((sub, idx) => (
                    <div key={idx} className="p-3 space-y-2.5 bg-white dark:bg-slate-900">
                      <div className="flex items-start gap-2">
                        <div className="flex-1 min-w-0">
                          <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-0.5">
                            Subject Name
                          </label>
                          <input
                            type="text"
                            value={sub.name}
                            onChange={(e) => updateSubjectRow(idx, { name: e.target.value })}
                            className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => removeSubjectRow(idx)}
                          className="mt-4 p-1.5 text-slate-400 hover:text-red-600 transition-colors shrink-0"
                          aria-label={`Remove ${sub.name}`}
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>

                      <div className="grid grid-cols-3 gap-2">
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-0.5">
                            Short
                          </label>
                          <input
                            type="text"
                            value={sub.shortName || ''}
                            onChange={(e) => updateSubjectRow(idx, { shortName: e.target.value })}
                            className="w-full px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-semibold"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-0.5">
                            Code
                          </label>
                          <input
                            type="text"
                            value={sub.subjectCode || ''}
                            onChange={(e) => updateSubjectRow(idx, { subjectCode: e.target.value })}
                            className="w-full px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-0.5">
                            Room
                          </label>
                          <input
                            type="text"
                            value={sub.classroom || ''}
                            onChange={(e) => updateSubjectRow(idx, { classroom: e.target.value })}
                            className="w-full px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-2">
                        <div className="col-span-2">
                          <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-0.5">
                            Faculty
                          </label>
                          <input
                            type="text"
                            value={sub.teacher || ''}
                            onChange={(e) => updateSubjectRow(idx, { teacher: e.target.value })}
                            className="w-full px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-0.5">
                            Initials
                          </label>
                          <input
                            type="text"
                            value={sub.teacherShortName || ''}
                            onChange={(e) =>
                              updateSubjectRow(idx, { teacherShortName: e.target.value })
                            }
                            className="w-full px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                            Wkly:
                          </span>
                          <input
                            type="number"
                            min={1}
                            max={20}
                            value={sub.frequencyPerWeek}
                            onChange={(e) =>
                              updateSubjectRow(idx, {
                                frequencyPerWeek: Math.max(1, parseInt(e.target.value || '1', 10)),
                              })
                            }
                            className="w-14 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-center font-mono tabular-nums"
                          />
                        </div>
                        <div className="flex items-center gap-4 text-xs">
                          <label className="flex items-center gap-1.5 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={sub.isLab}
                              onChange={(e) => updateSubjectRow(idx, { isLab: e.target.checked })}
                              className="w-4 h-4 text-indigo-600 rounded border-slate-300"
                            />
                            <span>Lab</span>
                          </label>
                          <label className="flex items-center gap-1.5 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={sub.isSplitBatch}
                              onChange={(e) =>
                                updateSubjectRow(idx, { isSplitBatch: e.target.checked })
                              }
                              className="w-4 h-4 text-indigo-600 rounded border-slate-300"
                            />
                            <span>Split</span>
                          </label>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Desktop Table */}
                <div className="hidden md:block overflow-x-auto thin-scrollbar">
                  <table className="w-full text-left border-collapse min-w-[780px]">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider bg-slate-50/50 dark:bg-slate-950/30">
                        <th className="py-2 px-3">Subject Name</th>
                        <th className="py-2 px-2 w-24">Short</th>
                        <th className="py-2 px-2 w-28">Code</th>
                        <th className="py-2 px-2">Faculty</th>
                        <th className="py-2 px-2 w-20">Initials</th>
                        <th className="py-2 px-2 w-24">Room</th>
                        <th className="py-2 px-2 w-16 text-center">Wkly</th>
                        <th className="py-2 px-2 w-16 text-center">Lab</th>
                        <th className="py-2 px-2 w-16 text-center">Split</th>
                        <th className="py-2 px-2 w-10"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                      {extracted.subjects.map((sub, idx) => (
                        <tr key={idx} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                          <td className="p-2">
                            <input
                              type="text"
                              value={sub.name}
                              onChange={(e) => updateSubjectRow(idx, { name: e.target.value })}
                              className="w-full px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                            />
                          </td>
                          <td className="p-2">
                            <input
                              type="text"
                              value={sub.shortName || ''}
                              onChange={(e) => updateSubjectRow(idx, { shortName: e.target.value })}
                              className="w-full px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-semibold"
                            />
                          </td>
                          <td className="p-2">
                            <input
                              type="text"
                              value={sub.subjectCode || ''}
                              onChange={(e) => updateSubjectRow(idx, { subjectCode: e.target.value })}
                              className="w-full px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono"
                            />
                          </td>
                          <td className="p-2">
                            <input
                              type="text"
                              value={sub.teacher || ''}
                              onChange={(e) => updateSubjectRow(idx, { teacher: e.target.value })}
                              className="w-full px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                            />
                          </td>
                          <td className="p-2">
                            <input
                              type="text"
                              value={sub.teacherShortName || ''}
                              onChange={(e) =>
                                updateSubjectRow(idx, { teacherShortName: e.target.value })
                              }
                              className="w-full px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                            />
                          </td>
                          <td className="p-2">
                            <input
                              type="text"
                              value={sub.classroom || ''}
                              onChange={(e) => updateSubjectRow(idx, { classroom: e.target.value })}
                              className="w-full px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono"
                            />
                          </td>
                          <td className="p-2 text-center">
                            <input
                              type="number"
                              min={1}
                              max={20}
                              value={sub.frequencyPerWeek}
                              onChange={(e) =>
                                updateSubjectRow(idx, {
                                  frequencyPerWeek: Math.max(1, parseInt(e.target.value || '1', 10)),
                                })
                              }
                              className="w-14 px-1.5 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-center font-mono tabular-nums"
                            />
                          </td>
                          <td className="p-2 text-center">
                            <input
                              type="checkbox"
                              checked={sub.isLab}
                              onChange={(e) => updateSubjectRow(idx, { isLab: e.target.checked })}
                              className="w-4 h-4 text-indigo-600 rounded border-slate-300"
                            />
                          </td>
                          <td className="p-2 text-center">
                            <input
                              type="checkbox"
                              checked={sub.isSplitBatch}
                              onChange={(e) =>
                                updateSubjectRow(idx, { isSplitBatch: e.target.checked })
                              }
                              className="w-4 h-4 text-indigo-600 rounded border-slate-300"
                            />
                          </td>
                          <td className="p-2 text-center">
                            <button
                              type="button"
                              onClick={() => removeSubjectRow(idx)}
                              className="p-1 text-slate-400 hover:text-red-600 transition-colors"
                              aria-label={`Remove ${sub.name}`}
                            >
                              <Trash2 size={14} />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="px-5 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 flex flex-col sm:flex-row items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={handleClose}
            className="w-full sm:w-auto px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 text-xs sm:text-sm font-medium hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            Cancel
          </button>

          {extracted && (
            <div className="flex flex-col sm:flex-row items-center gap-2.5 w-full sm:w-auto">
              <button
                type="button"
                onClick={() => handleCommitImport('exact')}
                className="w-full sm:w-auto px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 text-xs sm:text-sm font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors flex items-center justify-center gap-2"
                title="Load the exact cell layout captured from the uploaded image"
              >
                <CalendarCheck size={16} />
                <span>Import Exact Schedule</span>
              </button>
              <button
                type="button"
                onClick={() => handleCommitImport('generate')}
                className="w-full sm:w-auto px-5 py-2 rounded-lg bg-indigo-600 text-white text-xs sm:text-sm font-semibold hover:bg-indigo-700 transition-colors flex items-center justify-center gap-2"
                title="Import subjects & timings and generate a new optimized, clash-free timetable"
              >
                <Wand2 size={16} />
                <span>Import & Generate Timetable</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
