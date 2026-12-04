import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import {
  Institution,
  ClassGroup,
  Division,
  Subject,
  ScheduleConfig,
  TimetableSlot,
  UiTheme,
  TimetablePresetId,
  WorkspacePayload,
} from './types';

interface AppState {
  institution: Institution | null;
  classGroups: ClassGroup[];
  divisions: Division[];
  subjects: Subject[];
  scheduleConfigs: Record<string, ScheduleConfig>;
  timetables: Record<string, TimetableSlot[]>;
  currentStep: number;
  uiTheme: UiTheme;
  timetablePreset: TimetablePresetId;
  activeProjectId: string | null;
  activeProjectName: string | null;
  lastSavedAt: string | null;

  setInstitution: (inst: Institution) => void;
  addClassGroup: (group: ClassGroup) => void;
  removeClassGroup: (id: string) => void;
  addDivision: (div: Division) => void;
  removeDivision: (id: string) => void;
  addSubject: (subject: Subject) => void;
  addSubjects: (subjects: Subject[]) => void;
  updateSubject: (id: string, subject: Partial<Subject>) => void;
  removeSubject: (id: string) => void;
  setScheduleConfig: (divisionId: string, config: ScheduleConfig) => void;
  setTimetable: (divisionId: string, slots: TimetableSlot[]) => void;
  setAllTimetables: (timetables: Record<string, TimetableSlot[]>) => void;
  updateTimetableSlot: (divisionId: string, slotId: string, updates: Partial<TimetableSlot>) => void;
  swapSlots: (divisionId: string, slotId1: string, slotId2: string) => void;
  setCurrentStep: (step: number) => void;
  setUiTheme: (theme: UiTheme) => void;
  toggleUiTheme: () => void;
  setTimetablePreset: (preset: TimetablePresetId) => void;
  setActiveProject: (id: string | null, name: string | null, savedAt?: string | null) => void;
  loadWorkspaceData: (
    data: WorkspacePayload,
    meta?: { id?: string | null; name?: string | null; savedAt?: string | null }
  ) => void;
  reset: () => void;
}

export const useStore = create<AppState>()(
  persist(
    (set) => ({
      institution: null,
      classGroups: [],
      divisions: [],
      subjects: [],
      scheduleConfigs: {},
      timetables: {},
      currentStep: 1,
      uiTheme: 'light',
      timetablePreset: 'executive-slate',
      activeProjectId: null,
      activeProjectName: null,
      lastSavedAt: null,

      setInstitution: (institution) => set({ institution }),

      addClassGroup: (group) => set((state) => ({ classGroups: [...state.classGroups, group] })),

      removeClassGroup: (id) =>
        set((state) => {
          const removedDivIds = new Set(
            state.divisions.filter((d) => d.classGroupId === id).map((d) => d.id)
          );
          return {
            classGroups: state.classGroups.filter((g) => g.id !== id),
            divisions: state.divisions.filter((d) => d.classGroupId !== id),
            subjects: state.subjects.filter((s) => !removedDivIds.has(s.divisionId)),
            scheduleConfigs: Object.fromEntries(
              Object.entries(state.scheduleConfigs).filter(([k]) => !removedDivIds.has(k))
            ),
            timetables: Object.fromEntries(
              Object.entries(state.timetables).filter(([k]) => !removedDivIds.has(k))
            ),
          };
        }),

      addDivision: (div) => set((state) => ({ divisions: [...state.divisions, div] })),

      removeDivision: (id) =>
        set((state) => ({
          divisions: state.divisions.filter((d) => d.id !== id),
          subjects: state.subjects.filter((s) => s.divisionId !== id),
          scheduleConfigs: Object.fromEntries(
            Object.entries(state.scheduleConfigs).filter(([k]) => k !== id)
          ),
          timetables: Object.fromEntries(
            Object.entries(state.timetables).filter(([k]) => k !== id)
          ),
        })),

      addSubject: (subject) => set((state) => ({ subjects: [...state.subjects, subject] })),
      addSubjects: (newSubjects) =>
        set((state) => ({ subjects: [...state.subjects, ...newSubjects] })),

      updateSubject: (id, updates) =>
        set((state) => ({
          subjects: state.subjects.map((s) => (s.id === id ? { ...s, ...updates } : s)),
        })),

      removeSubject: (id) =>
        set((state) => ({ subjects: state.subjects.filter((s) => s.id !== id) })),

      setScheduleConfig: (divisionId, config) =>
        set((state) => ({
          scheduleConfigs: { ...state.scheduleConfigs, [divisionId]: config },
        })),

      setTimetable: (divisionId, slots) =>
        set((state) => ({
          timetables: { ...state.timetables, [divisionId]: slots },
        })),

      setAllTimetables: (newTimetables) =>
        set((state) => ({
          timetables: { ...state.timetables, ...newTimetables },
        })),

      updateTimetableSlot: (divisionId, slotId, updates) =>
        set((state) => {
          const slots = state.timetables[divisionId] || [];
          return {
            timetables: {
              ...state.timetables,
              [divisionId]: slots.map((slot) =>
                slot.id === slotId ? { ...slot, ...updates } : slot
              ),
            },
          };
        }),

      swapSlots: (divisionId, slotId1, slotId2) =>
        set((state) => {
          const slots = [...(state.timetables[divisionId] || [])];
          const idx1 = slots.findIndex((s) => s.id === slotId1);
          const idx2 = slots.findIndex((s) => s.id === slotId2);

          if (idx1 !== -1 && idx2 !== -1 && !slots[idx1].isBreak && !slots[idx2].isBreak) {
            const subjects1 = slots[idx1].subjectIds;
            const subjects2 = slots[idx2].subjectIds;
            const isLab1 = slots[idx1].isLabSecondHalf;
            const isLab2 = slots[idx2].isLabSecondHalf;

            slots[idx1] = { ...slots[idx1], subjectIds: subjects2, isLabSecondHalf: isLab2 };
            slots[idx2] = { ...slots[idx2], subjectIds: subjects1, isLabSecondHalf: isLab1 };
          }

          return {
            timetables: {
              ...state.timetables,
              [divisionId]: slots,
            },
          };
        }),

      setCurrentStep: (step) => set({ currentStep: step }),

      setUiTheme: (uiTheme) => set({ uiTheme }),
      toggleUiTheme: () =>
        set((state) => ({ uiTheme: state.uiTheme === 'light' ? 'dark' : 'light' })),

      setTimetablePreset: (timetablePreset) => set({ timetablePreset }),

      setActiveProject: (activeProjectId, activeProjectName, savedAt = null) =>
        set({
          activeProjectId,
          activeProjectName,
          lastSavedAt: savedAt !== undefined ? savedAt : null,
        }),

      loadWorkspaceData: (data, meta) =>
        set((state) => ({
          institution: data.institution ?? null,
          classGroups: Array.isArray(data.classGroups) ? data.classGroups : [],
          divisions: Array.isArray(data.divisions) ? data.divisions : [],
          subjects: Array.isArray(data.subjects) ? data.subjects : [],
          scheduleConfigs: data.scheduleConfigs || {},
          timetables: data.timetables || {},
          timetablePreset: data.timetablePreset || state.timetablePreset,
          activeProjectId: meta?.id !== undefined ? meta.id : null,
          activeProjectName: meta?.name !== undefined ? meta.name : null,
          lastSavedAt: meta?.savedAt !== undefined ? meta.savedAt : null,
        })),

      reset: () =>
        set({
          institution: null,
          classGroups: [],
          divisions: [],
          subjects: [],
          scheduleConfigs: {},
          timetables: {},
          currentStep: 1,
          activeProjectId: null,
          activeProjectName: null,
          lastSavedAt: null,
        }),
    }),
    {
      name: 'timetable-storage',
    }
  )
);
