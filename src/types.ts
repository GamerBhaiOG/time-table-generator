export type InstitutionType = 'School' | 'College';

export type UiTheme = 'light' | 'dark';

export type TimetablePresetId =
  | 'executive-slate'
  | 'classic-school'
  | 'university-registrar'
  | 'clinical-matrix'
  | 'polytech-blueprint'
  | 'obsidian-ledger'
  | 'montessori-studio'
  | 'law-seminar'
  | 'corporate-sprint'
  | 'monochrome-print';

export interface Institution {
  id: string;
  name: string;
  type: InstitutionType;
}

export interface ClassGroup {
  id: string;
  institutionId: string;
  name: string; // e.g., "Std 10" or "IT - Sem 5"
}

export interface Division {
  id: string;
  classGroupId: string;
  name: string; // e.g., "A", "B", "C"
}

export interface Subject {
  id: string;
  divisionId: string;
  name: string;
  shortName?: string;
  subjectCode?: string;
  classroom?: string;
  frequencyPerWeek: number;
  durationMinutes: number;
  isLab: boolean;
  color: string;
  teacher?: string;
  teacherShortName?: string;
  fixedDaysOfWeek?: number[];
  fixedStartTime?: string | null;
  fixedTimes?: Record<number, string>;
  fixedSlots?: { day: number; time?: string }[];
  isSplitBatch?: boolean; // If true, can share slot with another split batch subject
  preferredPeriod?: 'Any' | 'StartOfDay' | 'MiddleOfDay' | 'EndOfDay';
}

export interface Break {
  id: string;
  name: string;
  startTime: string; // HH:mm
  durationMinutes: number;
}

export interface ScheduleConfig {
  divisionId: string;
  workingDays: number[]; // 0 = Sunday, 1 = Monday, ... 6 = Saturday
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  slotDurationMinutes: number;
  breaks: Break[];
}

export interface TimetableSlot {
  id: string;
  divisionId: string;
  dayOfWeek: number;
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  subjectIds: string[]; // Can hold multiple if split batch
  isBreak: boolean;
  breakName?: string;
  isLabSecondHalf?: boolean;
}

export interface WorkspacePayload {
  institution: Institution | null;
  classGroups: ClassGroup[];
  divisions: Division[];
  subjects: Subject[];
  scheduleConfigs: Record<string, ScheduleConfig>;
  timetables: Record<string, TimetableSlot[]>;
  timetablePreset?: TimetablePresetId;
}

export interface SnapshotSummary {
  id: string;
  name: string;
  updatedAt: string;
  institutionName: string;
  institutionType: string;
  divisionCount: number;
  subjectCount: number;
  timetableCount: number;
  timetablePreset?: string;
}

export interface ProjectSnapshot {
  id: string;
  name: string;
  updatedAt: string;
  data: WorkspacePayload;
}

export interface ExtractedSubjectInput {
  name: string;
  shortName?: string;
  subjectCode?: string;
  teacher?: string;
  teacherShortName?: string;
  classroom?: string;
  frequencyPerWeek: number;
  isLab: boolean;
  isSplitBatch: boolean;
}

export interface ExtractedBreakInput {
  name: string;
  startTime: string;
  durationMinutes: number;
}

export interface ExtractedSlotEntry {
  subjectKey: string; // matches shortName or name in subjects list
  isLabSecondHalf?: boolean;
}

export interface ExtractedScheduleSlot {
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  isBreak: boolean;
  breakName?: string;
  isLabSecondHalf?: boolean;
  entries: ExtractedSlotEntry[];
}

export interface ExtractedTimetableData {
  institutionName: string;
  institutionType: InstitutionType;
  classGroupName: string;
  divisionName: string;
  workingDays: number[];
  startTime: string;
  endTime: string;
  slotDurationMinutes: number;
  breaks: ExtractedBreakInput[];
  subjects: ExtractedSubjectInput[];
  scheduleSlots: ExtractedScheduleSlot[];
}

