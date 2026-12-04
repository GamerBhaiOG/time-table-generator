import { useState, useEffect } from 'react';
import { v4 as uuidv4 } from 'uuid';
import { useStore } from '../store';
import { ScheduleConfig, Break } from '../types';
import { Plus, Trash2, AlertCircle, CheckCircle2 } from 'lucide-react';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const DEFAULT_CONFIG: ScheduleConfig = {
  divisionId: '',
  workingDays: [1, 2, 3, 4, 5],
  startTime: '08:00',
  endTime: '14:00',
  slotDurationMinutes: 45,
  breaks: [{ id: uuidv4(), name: 'Recess', startTime: '11:00', durationMinutes: 30 }],
};

export default function ScheduleSetup() {
  const { classGroups, divisions, scheduleConfigs, setScheduleConfig } = useStore();
  const [selectedDivId, setSelectedDivId] = useState<string>(divisions[0]?.id || '');
  const [config, setConfig] = useState<ScheduleConfig>(DEFAULT_CONFIG);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    if (selectedDivId) {
      const existing = scheduleConfigs[selectedDivId];
      if (existing) {
        setConfig(existing);
      } else {
        setConfig({ ...DEFAULT_CONFIG, divisionId: selectedDivId });
      }
    }
  }, [selectedDivId, scheduleConfigs]);

  const showSavedToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((prev) => (prev === msg ? null : prev)), 3000);
  };

  const saveConfig = () => {
    if (selectedDivId) {
      const sanitizedConfig = {
        ...config,
        slotDurationMinutes: Number(config.slotDurationMinutes) || 45,
        breaks: config.breaks.map((b) => ({
          ...b,
          durationMinutes: Number(b.durationMinutes) || 0,
        })),
      };
      setScheduleConfig(selectedDivId, sanitizedConfig);
      showSavedToast('Schedule configuration saved.');
    }
  };

  const toggleDay = (dayIndex: number) => {
    const newDays = config.workingDays.includes(dayIndex)
      ? config.workingDays.filter((d) => d !== dayIndex)
      : [...config.workingDays, dayIndex].sort();
    setConfig({ ...config, workingDays: newDays });
  };

  const addBreak = () => {
    setConfig({
      ...config,
      breaks: [
        ...config.breaks,
        { id: uuidv4(), name: 'New Break', startTime: '10:00', durationMinutes: 15 },
      ],
    });
  };

  const updateBreak = (id: string, updates: Partial<Break>) => {
    setConfig({
      ...config,
      breaks: config.breaks.map((b) => (b.id === id ? { ...b, ...updates } : b)),
    });
  };

  const removeBreak = (id: string) => {
    setConfig({
      ...config,
      breaks: config.breaks.filter((b) => b.id !== id),
    });
  };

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

  const isSaved = JSON.stringify(scheduleConfigs[selectedDivId]) === JSON.stringify(config);

  return (
    <div className="flex flex-col md:flex-row md:h-[620px] min-h-[500px]">
      {/* Mobile Division Selector */}
      <div className="md:hidden p-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60">
        <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1">
          Select Division
        </label>
        <select
          value={selectedDivId}
          onChange={(e) => {
            if (!isSaved) saveConfig();
            setSelectedDivId(e.target.value);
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
                    Division {div.name} {!scheduleConfigs[div.id] ? '(Not configured)' : ''}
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
                    onClick={() => {
                      if (!isSaved) saveConfig();
                      setSelectedDivId(div.id);
                    }}
                    className={`w-full text-left px-3 py-2 rounded-lg text-sm transition-colors flex justify-between items-center ${
                      selectedDivId === div.id
                        ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-semibold'
                        : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span>Division {div.name}</span>
                    {!scheduleConfigs[div.id] && (
                      <AlertCircle size={14} className="text-amber-500" title="Not configured" />
                    )}
                  </button>
                ))}
              </div>
            );
          })}
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 min-w-0 p-4 sm:p-6 md:p-8 overflow-y-auto bg-white dark:bg-slate-900">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-6">
          <div>
            <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100">
              Schedule Configuration
            </h2>
            <p className="text-slate-500 dark:text-slate-400 text-xs sm:text-sm">
              Set working days, daily timings, slot lengths, and breaks.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:flex sm:flex-wrap gap-2 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => {
                const sanitizedConfig = {
                  ...config,
                  slotDurationMinutes: Number(config.slotDurationMinutes) || 45,
                  breaks: config.breaks.map((b) => ({
                    ...b,
                    durationMinutes: Number(b.durationMinutes) || 0,
                  })),
                };
                divisions.forEach((d) => {
                  setScheduleConfig(d.id, { ...sanitizedConfig, divisionId: d.id });
                });
                showSavedToast(`Applied timings to all ${divisions.length} divisions.`);
              }}
              className="px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium transition-colors bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap"
              title="Apply these schedule timings and breaks to all divisions"
            >
              Apply to All Divisions
            </button>
            <button
              type="button"
              onClick={saveConfig}
              disabled={isSaved}
              className={`px-4 sm:px-5 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap ${
                isSaved
                  ? 'bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500'
                  : 'bg-indigo-600 text-white hover:bg-indigo-700'
              }`}
            >
              {isSaved ? 'Saved' : 'Save Changes'}
            </button>
          </div>
        </div>

        {toast && (
          <div className="mb-5 p-3 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 text-xs sm:text-sm font-medium flex items-center gap-2 max-w-3xl">
            <CheckCircle2 size={16} className="shrink-0" />
            <span>{toast}</span>
          </div>
        )}

        <div className="space-y-6 max-w-3xl">
          {/* Working Days */}
          <div className="bg-slate-50 dark:bg-slate-950/50 p-4 sm:p-6 rounded-xl border border-slate-200 dark:border-slate-800">
            <h3 className="font-semibold text-slate-800 dark:text-slate-200 text-sm sm:text-base mb-3 sm:mb-4">
              Working Days
            </h3>
            <div className="flex flex-wrap gap-2">
              {DAYS.map((day, idx) => (
                <button
                  key={day}
                  type="button"
                  onClick={() => toggleDay(idx)}
                  className={`px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium border transition-colors whitespace-nowrap ${
                    config.workingDays.includes(idx)
                      ? 'bg-indigo-600 border-indigo-600 text-white'
                      : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-indigo-400'
                  }`}
                >
                  {day.slice(0, 3)}
                </button>
              ))}
            </div>
          </div>

          {/* Timings */}
          <div className="bg-slate-50 dark:bg-slate-950/50 p-4 sm:p-6 rounded-xl border border-slate-200 dark:border-slate-800">
            <h3 className="font-semibold text-slate-800 dark:text-slate-200 text-sm sm:text-base mb-3 sm:mb-4">
              Daily Timings
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 sm:gap-6">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Start Time
                </label>
                <input
                  type="time"
                  value={config.startTime}
                  onChange={(e) => setConfig({ ...config, startTime: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 outline-none focus:border-indigo-600 text-sm font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  End Time
                </label>
                <input
                  type="time"
                  value={config.endTime}
                  onChange={(e) => setConfig({ ...config, endTime: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 outline-none focus:border-indigo-600 text-sm font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Slot Duration (mins)
                </label>
                <input
                  type="number"
                  min="15"
                  step="5"
                  value={config.slotDurationMinutes}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      slotDurationMinutes:
                        e.target.value === '' ? ('' as unknown as number) : parseInt(e.target.value),
                    })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 outline-none focus:border-indigo-600 text-sm font-mono tabular-nums"
                />
              </div>
            </div>
          </div>

          {/* Breaks */}
          <div className="bg-slate-50 dark:bg-slate-950/50 p-4 sm:p-6 rounded-xl border border-slate-200 dark:border-slate-800">
            <div className="flex justify-between items-center mb-4">
              <h3 className="font-semibold text-slate-800 dark:text-slate-200 text-sm sm:text-base">
                Breaks / Recess
              </h3>
              <button
                type="button"
                onClick={addBreak}
                className="text-indigo-600 dark:text-indigo-400 text-xs sm:text-sm font-medium hover:underline flex items-center gap-1 whitespace-nowrap"
              >
                <Plus size={16} /> Add Break
              </button>
            </div>

            <div className="space-y-3">
              {config.breaks.map((b) => (
                <div
                  key={b.id}
                  className="flex flex-col sm:flex-row gap-2 sm:gap-4 items-stretch sm:items-center bg-white dark:bg-slate-900 p-3 rounded-lg border border-slate-200 dark:border-slate-800"
                >
                  <input
                    type="text"
                    value={b.name}
                    onChange={(e) => updateBreak(b.id, { name: e.target.value })}
                    className="flex-1 min-w-0 px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-md text-sm outline-none focus:border-indigo-600"
                    placeholder="Break Name"
                  />
                  <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                    <input
                      type="time"
                      value={b.startTime}
                      onChange={(e) => updateBreak(b.id, { startTime: e.target.value })}
                      className="flex-1 min-w-[110px] sm:w-32 px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-md text-sm outline-none focus:border-indigo-600 font-mono tabular-nums"
                    />
                    <div className="flex items-center gap-1.5 shrink-0">
                      <input
                        type="number"
                        value={b.durationMinutes}
                        onChange={(e) =>
                          updateBreak(b.id, {
                            durationMinutes:
                              e.target.value === ''
                                ? ('' as unknown as number)
                                : parseInt(e.target.value),
                          })
                        }
                        className="w-16 sm:w-20 px-2 sm:px-3 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-md text-sm outline-none focus:border-indigo-600 font-mono tabular-nums"
                      />
                      <span className="text-xs text-slate-500 dark:text-slate-400">mins</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeBreak(b.id)}
                      className="text-slate-400 hover:text-red-500 p-2 shrink-0 ml-auto sm:ml-0"
                      aria-label="Remove break"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>
              ))}
              {config.breaks.length === 0 && (
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  No breaks configured.
                </p>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
