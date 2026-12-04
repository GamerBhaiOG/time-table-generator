import { useState, FormEvent, ChangeEvent, useMemo, useRef } from 'react';
import { v4 as uuidv4 } from 'uuid';
import { useStore } from '../store';
import { Subject } from '../types';
import { Plus, Trash2, Edit2, CheckCircle2, AlertCircle, X } from 'lucide-react';
import { parseTime, formatTime } from '../utils/timetableGenerator';

const COLORS = [
  '#ef4444',
  '#f97316',
  '#f59e0b',
  '#84cc16',
  '#22c55e',
  '#06b6d4',
  '#3b82f6',
  '#6366f1',
  '#8b5cf6',
  '#d946ef',
  '#f43f5e',
];

export default function SubjectsSetup() {
  const {
    classGroups,
    divisions,
    subjects,
    addSubject,
    addSubjects,
    updateSubject,
    removeSubject,
    scheduleConfigs,
    setScheduleConfig,
  } = useStore();
  const [selectedDivId, setSelectedDivId] = useState<string>(divisions[0]?.id || '');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [copySourceDivId, setCopySourceDivId] = useState<string>('');
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  const formRef = useRef<HTMLFormElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);

  const [newSubject, setNewSubject] = useState<{
    name: string;
    shortName: string;
    subjectCode: string;
    classroom: string;
    frequencyPerWeek: number | string;
    durationMinutes: number | string;
    isLab: boolean;
    teacher: string;
    teacherShortName: string;
    fixedDaysOfWeek: number[];
    fixedStartTime: string;
    fixedTimes: Record<number, string>;
    fixedSlots: { day: number; time?: string }[];
    isSplitBatch: boolean;
    preferredPeriod: 'Any' | 'StartOfDay' | 'MiddleOfDay' | 'EndOfDay';
  }>({
    name: '',
    shortName: '',
    subjectCode: '',
    classroom: '',
    frequencyPerWeek: 4,
    durationMinutes: 45,
    isLab: false,
    teacher: '',
    teacherShortName: '',
    fixedDaysOfWeek: [],
    fixedStartTime: '',
    fixedTimes: {},
    fixedSlots: [],
    isSplitBatch: false,
    preferredPeriod: 'Any',
  });

  const resetForm = () => {
    setNewSubject({
      name: '',
      shortName: '',
      subjectCode: '',
      classroom: '',
      frequencyPerWeek: 4,
      durationMinutes: 45,
      isLab: false,
      teacher: '',
      teacherShortName: '',
      isSplitBatch: false,
      fixedDaysOfWeek: [],
      fixedStartTime: '',
      fixedTimes: {},
      fixedSlots: [],
      preferredPeriod: 'Any',
    });
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!selectedDivId || !newSubject.name.trim()) return;

    const subjectData = {
      name: newSubject.name.trim(),
      shortName: newSubject.shortName.trim() || undefined,
      subjectCode: newSubject.subjectCode.trim() || undefined,
      classroom: newSubject.classroom.trim() || undefined,
      frequencyPerWeek: Number(newSubject.frequencyPerWeek) || 1,
      durationMinutes: Number(newSubject.durationMinutes) || 45,
      isLab: newSubject.isLab,
      teacher: newSubject.teacher.trim(),
      teacherShortName: newSubject.teacherShortName.trim() || undefined,
      fixedDaysOfWeek: undefined,
      fixedStartTime: null,
      fixedTimes: undefined,
      fixedSlots: newSubject.fixedSlots.length > 0 ? newSubject.fixedSlots : undefined,
      isSplitBatch: newSubject.isSplitBatch,
      preferredPeriod: newSubject.preferredPeriod,
    };

    if (editingId) {
      updateSubject(editingId, subjectData);
      setEditingId(null);
      setToast({ message: `Updated subject "${subjectData.name}"`, type: 'success' });
    } else {
      addSubject({
        ...subjectData,
        id: uuidv4(),
        divisionId: selectedDivId,
        color: COLORS[subjects.filter((s) => s.divisionId === selectedDivId).length % COLORS.length],
      });
      setToast({ message: `Added subject "${subjectData.name}"`, type: 'success' });
    }

    resetForm();
    setTimeout(() => setToast(null), 3000);
  };

  const handleEdit = (sub: Subject) => {
    let migratedSlots = sub.fixedSlots || [];

    if (migratedSlots.length === 0 && sub.fixedDaysOfWeek && sub.fixedDaysOfWeek.length > 0) {
      migratedSlots = sub.fixedDaysOfWeek.map((day: number) => ({
        day,
        time: sub.fixedTimes?.[day] || undefined,
      }));
    }

    const legacyPref = sub.preferredPeriod as string | undefined;
    const mappedPref: 'Any' | 'StartOfDay' | 'MiddleOfDay' | 'EndOfDay' =
      legacyPref === 'BeforeBreak'
        ? 'StartOfDay'
        : legacyPref === 'AfterBreak'
        ? 'EndOfDay'
        : (sub.preferredPeriod as 'Any' | 'StartOfDay' | 'MiddleOfDay' | 'EndOfDay') || 'Any';

    setEditingId(sub.id);
    setNewSubject({
      name: sub.name,
      shortName: sub.shortName || '',
      subjectCode: sub.subjectCode || '',
      classroom: sub.classroom || '',
      frequencyPerWeek: sub.frequencyPerWeek,
      durationMinutes: sub.durationMinutes,
      isLab: sub.isLab,
      teacher: sub.teacher || '',
      teacherShortName: sub.teacherShortName || '',
      fixedDaysOfWeek: [],
      fixedStartTime: '',
      fixedTimes: {},
      fixedSlots: migratedSlots,
      isSplitBatch: sub.isSplitBatch || false,
      preferredPeriod: mappedPref,
    });

    setTimeout(() => {
      formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      nameInputRef.current?.focus();
    }, 50);
  };

  const addFixedSlot = () => {
    setNewSubject({
      ...newSubject,
      fixedSlots: [...newSubject.fixedSlots, { day: 1 }],
    });
  };

  const updateFixedSlot = (index: number, field: 'day' | 'time', value: string) => {
    const updated = [...newSubject.fixedSlots];
    if (field === 'day') updated[index] = { ...updated[index], day: parseInt(value) };
    if (field === 'time') updated[index] = { ...updated[index], time: value || undefined };
    setNewSubject({ ...newSubject, fixedSlots: updated });
  };

  const removeFixedSlot = (index: number) => {
    const updated = [...newSubject.fixedSlots];
    updated.splice(index, 1);
    setNewSubject({ ...newSubject, fixedSlots: updated });
  };

  const divSubjects = subjects.filter((s) => s.divisionId === selectedDivId);

  const availableTimeSlots = useMemo(() => {
    if (!selectedDivId) return [];
    const config = scheduleConfigs[selectedDivId];
    if (!config) return [];

    const startTimeMin = parseTime(config.startTime);
    const endTimeMin = parseTime(config.endTime);
    const slotDuration = Number(config.slotDurationMinutes) || 45;

    if (!Number.isFinite(startTimeMin) || !Number.isFinite(endTimeMin) || startTimeMin >= endTimeMin) {
      return [];
    }

    let currentMin = startTimeMin;
    const timeSlots: string[] = [];
    let guard = 0;

    while (currentMin < endTimeMin && guard < 200) {
      guard++;
      const exactBreak = config.breaks.find((b) => parseTime(b.startTime) === currentMin);
      if (exactBreak) {
        const dur = Number(exactBreak.durationMinutes) || 0;
        if (dur <= 0) break;
        currentMin += dur;
        continue;
      }

      const interruptingBreak = config.breaks.find((b) => {
        const bStart = parseTime(b.startTime);
        return bStart > currentMin && bStart < currentMin + slotDuration;
      });

      if (interruptingBreak) {
        const shortenedDuration = parseTime(interruptingBreak.startTime) - currentMin;
        if (shortenedDuration >= 10) {
          timeSlots.push(formatTime(currentMin));
        }
        currentMin += shortenedDuration;
        continue;
      }

      if (currentMin + slotDuration <= endTimeMin) {
        timeSlots.push(formatTime(currentMin));
        currentMin += slotDuration;
      } else {
        break;
      }
    }

    return timeSlots;
  }, [selectedDivId, scheduleConfigs]);

  const handleCopyFromDivision = (e: ChangeEvent<HTMLSelectElement>) => {
    const fromDivId = e.target.value;
    if (!fromDivId || !selectedDivId || fromDivId === selectedDivId) return;

    const subjectsToCopy = subjects.filter((s) => s.divisionId === fromDivId);
    if (subjectsToCopy.length === 0) {
      setToast({ message: 'The selected division has no subjects to copy.', type: 'error' });
      setCopySourceDivId('');
      setTimeout(() => setToast(null), 3000);
      return;
    }

    const fromGroup = classGroups.find(
      (g) => g.id === divisions.find((d) => d.id === fromDivId)?.classGroupId
    );
    const fromDivName = divisions.find((d) => d.id === fromDivId)?.name || '';
    const nameStr = `${fromGroup?.name ? fromGroup.name + ' - ' : ''}Division ${fromDivName}`;

    const existingSubjectNames = new Set(
      subjects.filter((s) => s.divisionId === selectedDivId).map((s) => s.name.trim().toLowerCase())
    );

    const uniqueSubjectsToCopy = subjectsToCopy.filter(
      (sub) => !existingSubjectNames.has(sub.name.trim().toLowerCase())
    );

    if (uniqueSubjectsToCopy.length === 0) {
      setToast({
        message: `All ${subjectsToCopy.length} subject(s) from ${nameStr} are already present in this division.`,
        type: 'error',
      });
      setCopySourceDivId('');
      setTimeout(() => setToast(null), 4000);
      return;
    }

    const newSubjects = uniqueSubjectsToCopy.map((sub, index) => ({
      name: sub.name,
      shortName: sub.shortName,
      subjectCode: sub.subjectCode,
      classroom: sub.classroom,
      frequencyPerWeek: sub.frequencyPerWeek,
      durationMinutes: sub.durationMinutes,
      isLab: sub.isLab,
      teacher: sub.teacher,
      teacherShortName: sub.teacherShortName,
      fixedSlots: sub.fixedSlots ? sub.fixedSlots.map((slot) => ({ ...slot })) : undefined,
      isSplitBatch: sub.isSplitBatch,
      preferredPeriod: sub.preferredPeriod,
      id: uuidv4(),
      divisionId: selectedDivId,
      color: COLORS[(divSubjects.length + index) % COLORS.length],
    }));

    addSubjects(newSubjects);

    const fromConfig = scheduleConfigs[fromDivId];
    if (fromConfig) {
      setScheduleConfig(selectedDivId, { ...fromConfig, divisionId: selectedDivId });
    }

    const skippedCount = subjectsToCopy.length - uniqueSubjectsToCopy.length;
    const skippedMsg = skippedCount > 0 ? ` (${skippedCount} duplicate(s) skipped)` : '';

    setToast({
      message: `Successfully copied ${newSubjects.length} subject(s) & schedule timings from ${nameStr}${skippedMsg}.`,
      type: 'success',
    });

    setCopySourceDivId('');
    setTimeout(() => setToast(null), 4000);
  };

  if (divisions.length === 0) {
    return (
      <div className="p-8 flex items-center justify-center h-full">
        <p className="text-slate-500 dark:text-slate-400 text-sm">
          Please add classes and divisions first.
        </p>
      </div>
    );
  }

  if (selectedDivId && !divisions.find((d) => d.id === selectedDivId)) {
    setSelectedDivId(divisions[0].id);
  }

  const inputCls =
    'w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-indigo-600 outline-none text-sm';

  return (
    <div className="flex flex-col md:flex-row md:h-[620px] min-h-[500px]">
      {/* Mobile Division Selector */}
      <div className="md:hidden p-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60">
        <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1">
          Select Division
        </label>
        <select
          value={selectedDivId}
          onChange={(e) => setSelectedDivId(e.target.value)}
          className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-sm font-medium focus:ring-2 focus:ring-indigo-600 outline-none"
        >
          {classGroups.map((group) => {
            const groupDivs = divisions.filter((d) => d.classGroupId === group.id);
            if (groupDivs.length === 0) return null;
            return (
              <optgroup key={group.id} label={group.name}>
                {groupDivs.map((div) => (
                  <option key={div.id} value={div.id}>
                    Division {div.name}
                  </option>
                ))}
              </optgroup>
            );
          })}
        </select>
      </div>

      {/* Desktop Sidebar */}
      <div className="hidden md:block w-64 border-r border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 overflow-y-auto shrink-0">
        <div className="p-4 border-b border-slate-200 dark:border-slate-800">
          <h3 className="font-semibold text-slate-800 dark:text-slate-200 text-sm">
            Select Division
          </h3>
        </div>
        <div className="p-2 space-y-1">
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
                    onClick={() => setSelectedDivId(div.id)}
                    className={`w-full text-left px-3 py-2 rounded-lg text-sm transition-colors ${
                      selectedDivId === div.id
                        ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-semibold'
                        : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                    }`}
                  >
                    Division {div.name}
                  </button>
                ))}
              </div>
            );
          })}
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col bg-white dark:bg-slate-900 overflow-hidden">
        {selectedDivId ? (
          <div className="p-4 sm:p-6 md:p-8 flex-1 overflow-y-auto">
            <div className="mb-6 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
              <div>
                <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100">
                  Manage Subjects
                </h2>
                <p className="text-slate-500 dark:text-slate-400 text-xs sm:text-sm">
                  Add subjects, short codes, weekly frequency, faculty, and lab rules.
                </p>
              </div>
              <div className="shrink-0 w-full sm:w-auto">
                <select
                  onChange={handleCopyFromDivision}
                  value={copySourceDivId}
                  className="w-full sm:w-auto text-xs sm:text-sm px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg outline-none focus:border-indigo-500 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-200"
                >
                  <option value="" disabled>
                    Copy from Division...
                  </option>
                  {divisions
                    .filter((d) => d.id !== selectedDivId)
                    .map((div) => {
                      const group = classGroups.find((g) => g.id === div.classGroupId);
                      return (
                        <option key={div.id} value={div.id}>
                          {group?.name} - {div.name}
                        </option>
                      );
                    })}
                </select>
              </div>
            </div>

            {toast && (
              <div
                className={`mb-4 p-3 rounded-lg flex items-center justify-between text-xs sm:text-sm font-medium border ${
                  toast.type === 'success'
                    ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 border-emerald-200 dark:border-emerald-800'
                    : 'bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-200 border-red-200 dark:border-red-800'
                }`}
              >
                <div className="flex items-center gap-2">
                  {toast.type === 'success' ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
                  <span>{toast.message}</span>
                </div>
                <button type="button" onClick={() => setToast(null)} className="p-1 hover:opacity-75">
                  <X size={14} />
                </button>
              </div>
            )}

            <form
              ref={formRef}
              onSubmit={handleSubmit}
              className={`p-5 rounded-xl border transition-colors mb-8 space-y-4 ${
                editingId
                  ? 'bg-indigo-50/50 dark:bg-indigo-950/30 border-indigo-400 dark:border-indigo-700'
                  : 'bg-slate-50 dark:bg-slate-950/50 border-slate-200 dark:border-slate-800'
              }`}
            >
              <div className="flex justify-between items-center mb-2">
                <h3 className="font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-2 text-sm sm:text-base">
                  {editingId ? (
                    <>
                      <Edit2 size={16} className="text-indigo-600 dark:text-indigo-400" />
                      <span className="text-indigo-900 dark:text-indigo-200 font-bold">
                        Edit Subject
                      </span>
                    </>
                  ) : (
                    'Add New Subject'
                  )}
                </h3>
                {editingId && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(null);
                      resetForm();
                    }}
                    className="text-xs text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 font-medium px-2.5 py-1 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md"
                  >
                    Cancel Edit
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 items-end">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Subject Name
                  </label>
                  <input
                    ref={nameInputRef}
                    type="text"
                    value={newSubject.name}
                    onChange={(e) => setNewSubject({ ...newSubject, name: e.target.value })}
                    placeholder="e.g. Distributed Systems"
                    className={inputCls}
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Subject Short Name
                  </label>
                  <input
                    type="text"
                    value={newSubject.shortName}
                    onChange={(e) => setNewSubject({ ...newSubject, shortName: e.target.value })}
                    placeholder="e.g. DS (Optional)"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Subject Code
                  </label>
                  <input
                    type="text"
                    value={newSubject.subjectCode}
                    onChange={(e) => setNewSubject({ ...newSubject, subjectCode: e.target.value })}
                    placeholder="e.g. CS401 (Optional)"
                    className={`${inputCls} font-mono`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Classroom
                  </label>
                  <input
                    type="text"
                    value={newSubject.classroom}
                    onChange={(e) => setNewSubject({ ...newSubject, classroom: e.target.value })}
                    placeholder="e.g. Room 101 (Optional)"
                    className={inputCls}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 items-end">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Faculty (Teacher)
                  </label>
                  <input
                    type="text"
                    value={newSubject.teacher}
                    onChange={(e) => setNewSubject({ ...newSubject, teacher: e.target.value })}
                    placeholder="e.g. Prof. John Doe"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Faculty Short Name
                  </label>
                  <input
                    type="text"
                    value={newSubject.teacherShortName}
                    onChange={(e) =>
                      setNewSubject({ ...newSubject, teacherShortName: e.target.value })
                    }
                    placeholder="e.g. JD (Optional)"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Freq / Week
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={newSubject.frequencyPerWeek}
                    onChange={(e) =>
                      setNewSubject({
                        ...newSubject,
                        frequencyPerWeek: e.target.value === '' ? '' : parseInt(e.target.value),
                      })
                    }
                    className={`${inputCls} font-mono tabular-nums`}
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Period Preference
                  </label>
                  <select
                    value={newSubject.preferredPeriod}
                    onChange={(e) =>
                      setNewSubject({
                        ...newSubject,
                        preferredPeriod: e.target.value as
                          | 'Any'
                          | 'StartOfDay'
                          | 'MiddleOfDay'
                          | 'EndOfDay',
                      })
                    }
                    className={inputCls}
                  >
                    <option value="Any">Any Time (Flexible)</option>
                    <option value="StartOfDay">At the starting of the day</option>
                    <option value="MiddleOfDay">At the middle of the day</option>
                    <option value="EndOfDay">At the end of the day</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 items-end">
                <div className="lg:col-span-2 flex flex-col gap-2">
                  <div className="flex items-center justify-between">
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                      Fixed Occurrences (Optional)
                    </label>
                    <button
                      type="button"
                      onClick={addFixedSlot}
                      className="text-xs text-indigo-600 dark:text-indigo-400 hover:underline font-medium flex items-center gap-1"
                    >
                      <Plus size={14} /> Add Fixed Slot
                    </button>
                  </div>
                  {newSubject.fixedSlots.length > 0 ? (
                    <div className="flex flex-col gap-2 p-3 bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-700 max-h-32 overflow-y-auto">
                      {newSubject.fixedSlots.map((slot, index) => (
                        <div key={index} className="flex items-center gap-2">
                          <select
                            value={slot.day}
                            onChange={(e) => updateFixedSlot(index, 'day', e.target.value)}
                            className="text-xs px-2 py-1.5 border border-slate-200 dark:border-slate-700 rounded outline-none focus:border-indigo-500 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shrink-0"
                          >
                            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d, i) => (
                              <option key={i} value={i}>
                                {d}
                              </option>
                            ))}
                          </select>
                          <select
                            value={slot.time || ''}
                            onChange={(e) => updateFixedSlot(index, 'time', e.target.value)}
                            className="text-xs px-2 py-1.5 border border-slate-200 dark:border-slate-700 rounded outline-none focus:border-indigo-500 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex-1 min-w-0 font-mono"
                          >
                            <option value="">Any Time</option>
                            {availableTimeSlots.map((time) => (
                              <option key={time} value={time}>
                                {time}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() => removeFixedSlot(index)}
                            className="text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 p-1.5 rounded transition-colors shrink-0"
                            aria-label="Remove fixed slot"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="text-xs text-slate-400 dark:text-slate-500 p-2 border border-dashed border-slate-300 dark:border-slate-700 rounded text-center">
                      No fixed slots set.
                    </div>
                  )}
                </div>

                <div className="flex flex-col gap-2 justify-center">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newSubject.isLab}
                      onChange={(e) => setNewSubject({ ...newSubject, isLab: e.target.checked })}
                      className="w-4 h-4 text-indigo-600 rounded border-slate-300 dark:border-slate-700 focus:ring-indigo-600"
                    />
                    <span className="text-sm font-medium text-slate-700 dark:text-slate-300">
                      Is Lab (2 slots)
                    </span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newSubject.isSplitBatch}
                      onChange={(e) =>
                        setNewSubject({ ...newSubject, isSplitBatch: e.target.checked })
                      }
                      className="w-4 h-4 text-indigo-600 rounded border-slate-300 dark:border-slate-700 focus:ring-indigo-600"
                    />
                    <span className="text-sm font-medium text-slate-700 dark:text-slate-300">
                      Split Batch (Shared slot)
                    </span>
                  </label>
                </div>

                <button
                  type="submit"
                  disabled={!newSubject.name.trim()}
                  className="w-full py-2 bg-slate-900 dark:bg-indigo-600 text-white rounded-lg text-sm font-semibold hover:bg-slate-800 dark:hover:bg-indigo-500 disabled:opacity-50 transition-colors flex items-center justify-center gap-2 h-[40px]"
                >
                  {editingId ? (
                    <>
                      <Edit2 size={16} /> Update
                    </>
                  ) : (
                    <>
                      <Plus size={16} /> Add Subject
                    </>
                  )}
                </button>
              </div>
            </form>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {divSubjects.map((sub) => (
                <div
                  key={sub.id}
                  className={`border rounded-xl p-4 flex items-start gap-3 bg-white dark:bg-slate-950/40 relative transition-colors ${
                    editingId === sub.id
                      ? 'ring-2 ring-indigo-500 border-indigo-400 dark:border-indigo-700'
                      : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <div className="absolute top-2.5 right-2.5 flex items-center gap-1 bg-white dark:bg-slate-900 rounded-md border border-slate-200 dark:border-slate-700 z-10">
                    <button
                      type="button"
                      onClick={() => handleEdit(sub)}
                      className="p-1.5 text-slate-600 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors"
                      title="Edit Subject"
                      aria-label={`Edit ${sub.name}`}
                    >
                      <Edit2 size={15} />
                    </button>
                    <div className="w-px h-4 bg-slate-200 dark:bg-slate-700" />
                    <button
                      type="button"
                      onClick={() => {
                        removeSubject(sub.id);
                        if (editingId === sub.id) {
                          setEditingId(null);
                          resetForm();
                        }
                        setToast({ message: `Removed subject "${sub.name}"`, type: 'success' });
                        setTimeout(() => setToast(null), 3000);
                      }}
                      className="p-1.5 text-slate-600 dark:text-slate-300 hover:text-red-600 dark:hover:text-red-400 transition-colors"
                      title="Delete Subject"
                      aria-label={`Delete ${sub.name}`}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>

                  <div
                    className="w-3.5 h-3.5 rounded-sm mt-1 shrink-0"
                    style={{ backgroundColor: sub.color }}
                  />

                  <div className="flex-1 min-w-0">
                    <h4 className="font-bold text-slate-900 dark:text-slate-100 pr-16 truncate">
                      {sub.name}
                    </h4>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex flex-wrap items-center gap-x-1.5">
                      {sub.shortName && <span className="font-semibold">{sub.shortName}</span>}
                      {sub.shortName && sub.subjectCode && <span aria-hidden="true">·</span>}
                      {sub.subjectCode && <span className="font-mono">{sub.subjectCode}</span>}
                    </div>
                    {sub.teacher && (
                      <div className="text-xs text-slate-700 dark:text-slate-300 font-medium mt-1">
                        {sub.teacher}
                        {sub.teacherShortName ? ` (${sub.teacherShortName})` : ''}
                      </div>
                    )}
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 tabular-nums">
                      <span>{sub.frequencyPerWeek}/wk</span>
                      {sub.classroom && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>Room {sub.classroom}</span>
                        </>
                      )}
                      {sub.isLab && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-indigo-600 dark:text-indigo-400 font-medium">
                            Lab (2 slots)
                          </span>
                        </>
                      )}
                      {sub.isSplitBatch && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-amber-600 dark:text-amber-400 font-medium">
                            Split Batch
                          </span>
                        </>
                      )}
                      {sub.preferredPeriod && sub.preferredPeriod !== 'Any' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-sky-600 dark:text-sky-400 font-medium">
                            {sub.preferredPeriod === 'StartOfDay'
                              ? 'Start of day'
                              : sub.preferredPeriod === 'MiddleOfDay'
                              ? 'Middle of day'
                              : 'End of day'}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              ))}
              {divSubjects.length === 0 && (
                <div className="col-span-full py-12 text-center text-slate-400 dark:text-slate-500 border border-dashed border-slate-300 dark:border-slate-700 rounded-xl text-sm">
                  No subjects added for this division.
                </div>
              )}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
