import { v4 as uuidv4 } from 'uuid';
import { Subject, ScheduleConfig, TimetableSlot } from '../types';

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function parseTime(timeStr: string): number {
  if (!timeStr || typeof timeStr !== 'string' || !timeStr.includes(':')) return NaN;
  const [hoursStr, minutesStr] = timeStr.split(':');
  const hours = Number(hoursStr);
  const minutes = Number(minutesStr);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return NaN;
  return hours * 60 + minutes;
}

export function formatTime(totalMinutes: number): string {
  const safeMin = Math.max(0, Math.round(totalMinutes));
  const hours = Math.floor(safeMin / 60);
  const minutes = safeMin % 60;
  return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}`;
}

export interface GenerateOptions {
  otherTimetables?: Record<string, TimetableSlot[]>;
  allSubjects?: Subject[];
}

export interface GenerateResult {
  slots: TimetableSlot[];
  error?: string;
  stats?: {
    spreadScore: number;
    preferenceMatches: number;
    totalPlacements: number;
  };
}

interface BusyInterval {
  dayOfWeek: number;
  startMin: number;
  endMin: number;
  teacher?: string;
  classroom?: string;
  divisionId: string;
}

interface PlacementItem {
  id: string;
  subject: Subject;
  isLab: boolean;
  fixedConstraint?: { day: number; time?: string };
  allowSameDayDuplicate: boolean;
  priority: number;
}

function buildGenericDaySlots(config: ScheduleConfig): {
  slots: Omit<TimetableSlot, 'id' | 'dayOfWeek' | 'divisionId'>[];
  error?: string;
} {
  const startTimeMin = parseTime(config.startTime);
  const endTimeMin = parseTime(config.endTime);
  const slotDuration = Number(config.slotDurationMinutes);

  if (!Number.isFinite(startTimeMin) || !Number.isFinite(endTimeMin) || startTimeMin >= endTimeMin) {
    return { slots: [], error: 'Invalid daily schedule timings: Start Time must be earlier than End Time.' };
  }
  if (!Number.isFinite(slotDuration) || slotDuration < 10) {
    return { slots: [], error: 'Slot duration must be at least 10 minutes.' };
  }
  if (!Array.isArray(config.workingDays) || config.workingDays.length === 0) {
    return { slots: [], error: 'Please select at least one working day in Time Configuration.' };
  }

  const validBreaks = (config.breaks || [])
    .map((b) => ({
      ...b,
      startMin: parseTime(b.startTime),
      durationMinutes: Number(b.durationMinutes) || 0,
    }))
    .filter((b) => Number.isFinite(b.startMin) && b.durationMinutes > 0)
    .sort((a, b) => a.startMin - b.startMin);

  const genericDaySlots: Omit<TimetableSlot, 'id' | 'dayOfWeek' | 'divisionId'>[] = [];
  let currentMin = startTimeMin;
  let guard = 0;

  while (currentMin < endTimeMin && guard < 200) {
    guard++;
    const exactBreak = validBreaks.find((b) => b.startMin === currentMin);
    if (exactBreak) {
      genericDaySlots.push({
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
      const shortenedDuration = interruptingBreak.startMin - currentMin;
      if (shortenedDuration >= 10) {
        genericDaySlots.push({
          startTime: formatTime(currentMin),
          endTime: formatTime(currentMin + shortenedDuration),
          subjectIds: [],
          isBreak: false,
        });
      }
      currentMin = interruptingBreak.startMin;
      continue;
    }

    if (currentMin + slotDuration <= endTimeMin) {
      genericDaySlots.push({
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

  return { slots: genericDaySlots };
}

function buildCrossDivisionBusyMap(
  currentDivisionId: string,
  otherTimetables: Record<string, TimetableSlot[]>,
  allSubjects: Subject[]
): Map<number, BusyInterval[]> {
  const byDay = new Map<number, BusyInterval[]>();
  const subjectById = new Map<string, Subject>();
  for (const s of allSubjects) {
    subjectById.set(s.id, s);
  }

  for (const [divId, slots] of Object.entries(otherTimetables)) {
    if (divId === currentDivisionId || !Array.isArray(slots)) continue;
    for (const slot of slots) {
      if (slot.isBreak || !slot.subjectIds || slot.subjectIds.length === 0) continue;
      const sMin = parseTime(slot.startTime);
      const eMin = parseTime(slot.endTime);
      if (!Number.isFinite(sMin) || !Number.isFinite(eMin)) continue;

      for (const subId of slot.subjectIds) {
        const sub = subjectById.get(subId);
        if (!sub) continue;
        const teacher = sub.teacher?.trim().toLowerCase() || undefined;
        const classroom = sub.classroom?.trim().toLowerCase() || undefined;
        if (!teacher && !classroom) continue;

        if (!byDay.has(slot.dayOfWeek)) {
          byDay.set(slot.dayOfWeek, []);
        }
        byDay.get(slot.dayOfWeek)!.push({
          dayOfWeek: slot.dayOfWeek,
          startMin: sMin,
          endMin: eMin,
          teacher,
          classroom,
          divisionId: divId,
        });
      }
    }
  }

  return byDay;
}

function matchesPreferredPeriod(
  slot: TimetableSlot,
  daySlots: TimetableSlot[],
  preferredPeriod?: Subject['preferredPeriod']
): boolean {
  if (!preferredPeriod || preferredPeriod === 'Any') return true;
  const totalSlots = daySlots.length;
  if (totalSlots === 0) return true;
  const idx = daySlots.findIndex((s) => s.id === slot.id);
  if (idx === -1) return true;

  if (preferredPeriod === 'StartOfDay') {
    const maxStartIdx = Math.max(1, Math.ceil(totalSlots / 3));
    return idx < maxStartIdx;
  }
  if (preferredPeriod === 'MiddleOfDay') {
    if (totalSlots <= 2) return true;
    const startCut = Math.max(1, Math.floor(totalSlots / 4));
    const endCut = totalSlots - Math.max(1, Math.floor(totalSlots / 4));
    return idx >= startCut && idx < endCut;
  }
  if (preferredPeriod === 'EndOfDay') {
    const minEndIdx = totalSlots - Math.max(1, Math.ceil(totalSlots / 3));
    return idx >= minEndIdx;
  }
  return true;
}

export function generateTimetable(
  divisionId: string,
  subjects: Subject[],
  config: ScheduleConfig,
  options?: GenerateOptions
): GenerateResult {
  if (!subjects || subjects.length === 0) {
    return { slots: [], error: 'No subjects configured for this division.' };
  }

  const { slots: genericDaySlots, error: daySlotError } = buildGenericDaySlots(config);
  if (daySlotError) {
    return { slots: [], error: daySlotError };
  }

  const nonBreakGenericCount = genericDaySlots.filter((s) => !s.isBreak).length;
  if (nonBreakGenericCount === 0) {
    return {
      slots: [],
      error: 'No teachable time slots fit between Start Time and End Time with the configured slot duration and breaks.',
    };
  }

  // Build master slot template
  const buildFreshSlots = () => {
    const allSlots: TimetableSlot[] = [];
    const sortedDays = [...config.workingDays].sort((a, b) => a - b);
    for (const day of sortedDays) {
      for (const g of genericDaySlots) {
        allSlots.push({
          ...g,
          id: uuidv4(),
          divisionId,
          dayOfWeek: day,
          subjectIds: [],
          isLabSecondHalf: undefined,
        });
      }
    }
    return allSlots;
  };

  // Pre-validate capacity & constraints using template
  const templateSlots = buildFreshSlots();
  const templateAvailable = templateSlots.filter((s) => !s.isBreak);
  const busyMap = buildCrossDivisionBusyMap(
    divisionId,
    options?.otherTimetables || {},
    options?.allSubjects || subjects
  );

  // Build consecutive pair lookup on template indices
  const availableByDayTemplate = new Map<number, TimetableSlot[]>();
  for (const s of templateAvailable) {
    if (!availableByDayTemplate.has(s.dayOfWeek)) {
      availableByDayTemplate.set(s.dayOfWeek, []);
    }
    availableByDayTemplate.get(s.dayOfWeek)!.push(s);
  }

  let maxLabSlotsPerWeek = 0;
  for (const [, dayList] of availableByDayTemplate.entries()) {
    let i = 0;
    while (i < dayList.length - 1) {
      if (dayList[i].endTime === dayList[i + 1].startTime) {
        maxLabSlotsPerWeek++;
        i += 2;
      } else {
        i++;
      }
    }
  }

  let requiredExclusiveSlots = 0;
  let requiredExclusiveLabSessions = 0;

  for (const sub of subjects) {
    const freq = Math.max(0, Number(sub.frequencyPerWeek) || 0);
    if (!sub.isSplitBatch) {
      requiredExclusiveSlots += freq * (sub.isLab ? 2 : 1);
      if (sub.isLab) requiredExclusiveLabSessions += freq;
    }
  }

  if (requiredExclusiveSlots > templateAvailable.length) {
    return {
      slots: [],
      error: `Insufficient schedule capacity: ${requiredExclusiveSlots} lecture slots are needed, but only ${templateAvailable.length} teachable slots exist across your working days.`,
    };
  }

  if (requiredExclusiveLabSessions > maxLabSlotsPerWeek) {
    return {
      slots: [],
      error: `Not enough consecutive non-break double slots for labs: ${requiredExclusiveLabSessions} lab sessions requested, but only ${maxLabSlotsPerWeek} unbroken double-slot pairs fit around your breaks.`,
    };
  }

  // Validate fixed slot constraints early so user gets exact diagnostics
  for (const sub of subjects) {
    const fixedSlots =
      sub.fixedSlots && sub.fixedSlots.length > 0
        ? sub.fixedSlots
        : sub.fixedDaysOfWeek
        ? sub.fixedDaysOfWeek.map((day) => ({ day, time: sub.fixedTimes?.[day] }))
        : [];

    for (let i = 0; i < Math.min(fixedSlots.length, sub.frequencyPerWeek); i++) {
      const fc = fixedSlots[i];
      if (!config.workingDays.includes(fc.day)) {
        return {
          slots: [],
          error: `"${sub.name}" has a fixed slot on ${DAY_NAMES[fc.day] || `Day ${fc.day}`}, which is not enabled in Working Days.`,
        };
      }
      if (fc.time) {
        const daySlots = availableByDayTemplate.get(fc.day) || [];
        const matchIdx = daySlots.findIndex((s) => s.startTime === fc.time);
        if (matchIdx === -1) {
          return {
            slots: [],
            error: `"${sub.name}" is pinned to ${DAY_NAMES[fc.day]} at ${fc.time}, which is a break or outside daily timings.`,
          };
        }
        if (sub.isLab) {
          const next = daySlots[matchIdx + 1];
          if (!next || daySlots[matchIdx].endTime !== next.startTime) {
            return {
              slots: [],
              error: `Lab "${sub.name}" is pinned to ${DAY_NAMES[fc.day]} at ${fc.time}, but there is no consecutive non-break slot immediately after it for the 2nd lab period.`,
            };
          }
        }
      }
    }
  }

  // Helper: check if slot has cross-division teacher or classroom clash
  const hasCrossDivisionClash = (slot: TimetableSlot, subject: Subject): string | null => {
    const dayBusy = busyMap.get(slot.dayOfWeek);
    if (!dayBusy || dayBusy.length === 0) return null;

    const teacher = subject.teacher?.trim().toLowerCase();
    const classroom = subject.classroom?.trim().toLowerCase();
    if (!teacher && !classroom) return null;

    const sMin = parseTime(slot.startTime);
    const eMin = parseTime(slot.endTime);

    for (const interval of dayBusy) {
      const overlaps = sMin < interval.endMin && eMin > interval.startMin;
      if (!overlaps) continue;
      if (teacher && interval.teacher && teacher === interval.teacher) {
        return `Faculty "${subject.teacher}" is already teaching another division on ${DAY_NAMES[slot.dayOfWeek]} at ${slot.startTime}.`;
      }
      if (classroom && interval.classroom && classroom === interval.classroom) {
        return `Classroom "${subject.classroom}" is already booked by another division on ${DAY_NAMES[slot.dayOfWeek]} at ${slot.startTime}.`;
      }
    }
    return null;
  };

  // Build placement items
  const workingDayCount = config.workingDays.length;
  const subjectById = new Map(subjects.map((s) => [s.id, s]));

  const buildPlacementItems = (): PlacementItem[] => {
    const items: PlacementItem[] = [];
    for (const sub of subjects) {
      const freq = Math.max(0, Number(sub.frequencyPerWeek) || 0);
      const fixedSlots =
        sub.fixedSlots && sub.fixedSlots.length > 0
          ? sub.fixedSlots
          : sub.fixedDaysOfWeek
          ? sub.fixedDaysOfWeek.map((day) => ({ day, time: sub.fixedTimes?.[day] }))
          : [];

      const allowSameDay = freq > workingDayCount;

      for (let i = 0; i < freq; i++) {
        const fc = i < fixedSlots.length ? fixedSlots[i] : undefined;
        let priority = 0;
        if (fc?.time) priority += 1000;
        else if (fc) priority += 600;
        if (sub.isLab) priority += 300;
        if (sub.preferredPeriod && sub.preferredPeriod !== 'Any') priority += 120;
        if (sub.teacher || sub.classroom) priority += 40;
        if (!sub.isSplitBatch) priority += 20;
        priority += Math.min(freq, 10);

        items.push({
          id: `${sub.id}-${i}`,
          subject: sub,
          isLab: sub.isLab,
          fixedConstraint: fc,
          allowSameDayDuplicate: allowSameDay,
          priority,
        });
      }
    }
    items.sort((a, b) => b.priority - a.priority);
    return items;
  };

  const placementItems = buildPlacementItems();

  const scoreSchedule = (allSlots: TimetableSlot[]): { total: number; prefMatches: number } => {
    const avail = allSlots.filter((s) => !s.isBreak);
    const byDay = new Map<number, TimetableSlot[]>();
    for (const s of avail) {
      if (!byDay.has(s.dayOfWeek)) byDay.set(s.dayOfWeek, []);
      byDay.get(s.dayOfWeek)!.push(s);
    }

    let score = 0;
    let prefMatches = 0;

    // Track per-subject day counts and consecutive slots
    const subjectDayCounts = new Map<string, Map<number, number>>();
    for (const sub of subjects) {
      const m = new Map<number, number>();
      for (const d of config.workingDays) m.set(d, 0);
      subjectDayCounts.set(sub.id, m);
    }

    for (const [day, daySlots] of byDay.entries()) {
      for (let i = 0; i < daySlots.length; i++) {
        const slot = daySlots[i];
        const prevSlot = i > 0 ? daySlots[i - 1] : undefined;

        for (const subId of slot.subjectIds) {
          const sub = subjectById.get(subId);
          if (!sub) continue;

          // Only count first half of lab as 1 occurrence
          if (!(slot.isLabSecondHalf && prevSlot?.subjectIds.includes(subId))) {
            const m = subjectDayCounts.get(subId);
            if (m) m.set(day, (m.get(day) || 0) + 1);
          }

          if (sub.preferredPeriod && sub.preferredPeriod !== 'Any') {
            if (matchesPreferredPeriod(slot, daySlots, sub.preferredPeriod)) {
              score += 18;
              prefMatches++;
            } else {
              score -= 10;
            }
          }

          // Penalize adjacent non-lab duplicates on same day
          if (!sub.isLab && prevSlot && prevSlot.subjectIds.includes(subId)) {
            score -= 40;
          }
        }
      }
    }

    // Score weekly spread per subject
    for (const sub of subjects) {
      const countsMap = subjectDayCounts.get(sub.id);
      if (!countsMap) continue;
      const counts = Array.from(countsMap.values());
      const idealPerDay = sub.frequencyPerWeek / Math.max(1, counts.length);
      let variancePenalty = 0;
      for (const c of counts) {
        if (c > 1 && sub.frequencyPerWeek <= counts.length) {
          variancePenalty += 65 * (c - 1) * (c - 1);
        } else {
          variancePenalty += Math.abs(c - idealPerDay) * 15;
        }
      }
      score -= variancePenalty;

      // Encourage non-consecutive day spacing when frequency <= half of working days
      if (sub.frequencyPerWeek >= 2 && sub.frequencyPerWeek <= Math.floor(counts.length / 2)) {
        const sortedActiveDays = Array.from(countsMap.entries())
          .filter(([, c]) => c > 0)
          .map(([d]) => d)
          .sort((a, b) => a - b);
        for (let k = 1; k < sortedActiveDays.length; k++) {
          if (sortedActiveDays[k] - sortedActiveDays[k - 1] === 1) {
            score -= 12;
          }
        }
      }
    }

    return { total: score, prefMatches };
  };

  const solveSinglePass = (optionsPass: {
    enforcePreferredPeriod: boolean;
    strictNoSameDay: boolean;
    avoidCrossDivClash: boolean;
    randomizeOrder: boolean;
    maxNodes: number;
  }): { slots: TimetableSlot[] | null; failureReason: string } => {
    const allSlots = buildFreshSlots();
    const availableSlots = allSlots.filter((s) => !s.isBreak);
    const byDay = new Map<number, TimetableSlot[]>();
    const nextSlotMap = new Map<string, TimetableSlot | null>();

    for (const s of availableSlots) {
      if (!byDay.has(s.dayOfWeek)) byDay.set(s.dayOfWeek, []);
      byDay.get(s.dayOfWeek)!.push(s);
    }
    for (const [, list] of byDay.entries()) {
      for (let i = 0; i < list.length; i++) {
        const cur = list[i];
        const nxt = list[i + 1];
        nextSlotMap.set(cur.id, nxt && cur.endTime === nxt.startTime ? nxt : null);
      }
    }

    const placementsPerDay: Record<string, Record<number, number>> = {};
    for (const sub of subjects) {
      placementsPerDay[sub.id] = {};
      for (const d of config.workingDays) placementsPerDay[sub.id][d] = 0;
    }

    const canPlaceInSingleSlot = (slot: TimetableSlot, subject: Subject): boolean => {
      if (slot.subjectIds.includes(subject.id)) return false;
      if (slot.subjectIds.length === 0) return true;
      if (subject.isSplitBatch) {
        return slot.subjectIds.every((id) => subjectById.get(id)?.isSplitBatch);
      }
      return false;
    };

    const getCandidateSlots = (item: PlacementItem): { candidates: TimetableSlot[]; reason: string } => {
      const { subject, isLab, fixedConstraint } = item;
      let pool = availableSlots;

      if (fixedConstraint) {
        pool = pool.filter((s) => s.dayOfWeek === fixedConstraint.day);
        if (fixedConstraint.time) {
          pool = pool.filter((s) => s.startTime === fixedConstraint.time);
        }
      }

      if (optionsPass.enforcePreferredPeriod && subject.preferredPeriod && subject.preferredPeriod !== 'Any') {
        pool = pool.filter((s) =>
          matchesPreferredPeriod(s, byDay.get(s.dayOfWeek) || [], subject.preferredPeriod)
        );
      }

      const valid: TimetableSlot[] = [];
      let lastReason = '';

      for (const s1 of pool) {
        if (optionsPass.strictNoSameDay && !item.allowSameDayDuplicate) {
          if ((placementsPerDay[subject.id][s1.dayOfWeek] || 0) >= 1) {
            lastReason = `"${subject.name}" cannot spread evenly across separate days.`;
            continue;
          }
        }

        if (!canPlaceInSingleSlot(s1, subject)) {
          lastReason = `Slots for "${subject.name}" are already occupied.`;
          continue;
        }

        if (optionsPass.avoidCrossDivClash) {
          const clash = hasCrossDivisionClash(s1, subject);
          if (clash) {
            lastReason = clash;
            continue;
          }
        }

        if (isLab) {
          const s2 = nextSlotMap.get(s1.id);
          if (!s2 || !canPlaceInSingleSlot(s2, subject)) {
            lastReason = `No consecutive 2-slot lab block is open for "${subject.name}".`;
            continue;
          }
          if (optionsPass.avoidCrossDivClash) {
            const clash2 = hasCrossDivisionClash(s2, subject);
            if (clash2) {
              lastReason = clash2;
              continue;
            }
          }
        }

        valid.push(s1);
      }

      // Sort candidates to encourage even spread across days and preferred times
      valid.sort((a, b) => {
        const countA = placementsPerDay[subject.id][a.dayOfWeek] || 0;
        const countB = placementsPerDay[subject.id][b.dayOfWeek] || 0;
        if (countA !== countB) return countA - countB;

        // Also prefer days with fewer total subjects to keep daily load balanced
        const loadA = (byDay.get(a.dayOfWeek) || []).reduce((acc, s) => acc + (s.subjectIds.length > 0 ? 1 : 0), 0);
        const loadB = (byDay.get(b.dayOfWeek) || []).reduce((acc, s) => acc + (s.subjectIds.length > 0 ? 1 : 0), 0);
        if (Math.abs(loadA - loadB) > 1) return loadA - loadB;

        const timeA = parseTime(a.startTime);
        const timeB = parseTime(b.startTime);

        if (subject.preferredPeriod === 'StartOfDay' && timeA !== timeB) {
          return timeA - timeB;
        }
        if (subject.preferredPeriod === 'EndOfDay' && timeA !== timeB) {
          return timeB - timeA;
        }
        if (subject.preferredPeriod === 'MiddleOfDay') {
          const mid = (parseTime(config.startTime) + parseTime(config.endTime)) / 2;
          const distDiff = Math.abs(timeA - mid) - Math.abs(timeB - mid);
          if (distDiff !== 0) return distDiff;
        }

        return optionsPass.randomizeOrder ? Math.random() - 0.5 : timeA - timeB;
      });

      return { candidates: valid, reason: lastReason };
    };

    let nodes = 0;
    let deepestIndex = -1;
    let deepestFailure = '';

    const backtrack = (idx: number): boolean => {
      if (idx >= placementItems.length) return true;
      if (nodes >= optionsPass.maxNodes) return false;
      nodes++;

      const item = placementItems[idx];
      const { candidates, reason } = getCandidateSlots(item);

      if (candidates.length === 0) {
        if (idx >= deepestIndex) {
          deepestIndex = idx;
          deepestFailure = reason || `Could not place "${item.subject.name}" without conflicts.`;
        }
        return false;
      }

      for (const s1 of candidates) {
        const s2 = item.isLab ? nextSlotMap.get(s1.id) : null;
        if (item.isLab && !s2) continue;

        s1.subjectIds.push(item.subject.id);
        let prevSecondHalf: boolean | undefined;
        if (s2) {
          s2.subjectIds.push(item.subject.id);
          prevSecondHalf = s2.isLabSecondHalf;
          s2.isLabSecondHalf = true;
        }
        placementsPerDay[item.subject.id][s1.dayOfWeek]++;

        if (backtrack(idx + 1)) return true;

        // Undo
        placementsPerDay[item.subject.id][s1.dayOfWeek]--;
        s1.subjectIds.pop();
        if (s2) {
          s2.subjectIds.pop();
          s2.isLabSecondHalf = prevSecondHalf;
        }
      }

      return false;
    };

    const ok = backtrack(0);
    return { slots: ok ? allSlots : null, failureReason: deepestFailure };
  };

  // Multi-tier solving: from strictest ideal to relaxed soft preferences (never breaking hard clashes)
  const tiers = [
    { enforcePreferredPeriod: true, strictNoSameDay: true, avoidCrossDivClash: true },
    { enforcePreferredPeriod: true, strictNoSameDay: false, avoidCrossDivClash: true },
    { enforcePreferredPeriod: false, strictNoSameDay: true, avoidCrossDivClash: true },
    { enforcePreferredPeriod: false, strictNoSameDay: false, avoidCrossDivClash: true },
  ];

  let bestSlots: TimetableSlot[] | null = null;
  let bestScore = -Infinity;
  let bestPrefMatches = 0;
  let lastError = '';

  const startMs = Date.now();

  for (const tier of tiers) {
    // Try multiple randomized restarts within time budget to find the highest-scoring spread
    const maxStarts = tier.enforcePreferredPeriod && tier.strictNoSameDay ? 12 : 6;
    for (let run = 0; run < maxStarts; run++) {
      if (bestSlots && Date.now() - startMs > 160) break;

      const res = solveSinglePass({
        ...tier,
        randomizeOrder: run > 0,
        maxNodes: 10000,
      });

      if (res.slots) {
        const { total, prefMatches } = scoreSchedule(res.slots);
        if (total > bestScore) {
          bestScore = total;
          bestSlots = res.slots;
          bestPrefMatches = prefMatches;
        }
      } else if (res.failureReason) {
        lastError = res.failureReason;
      }
    }

    if (bestSlots) break;
  }

  if (!bestSlots) {
    return {
      slots: [],
      error:
        lastError ||
        'Unable to build a conflict-free timetable with the current constraints. Check fixed slots, double-booked faculty/classrooms across divisions, or break timings.',
    };
  }

  return {
    slots: bestSlots,
    stats: {
      spreadScore: Math.round(bestScore),
      preferenceMatches: bestPrefMatches,
      totalPlacements: placementItems.length,
    },
  };
}

export function generateAllDivisionsTimetables(
  divisionIds: string[],
  allSubjects: Subject[],
  scheduleConfigs: Record<string, ScheduleConfig>,
  defaultFallbackConfig?: ScheduleConfig
): {
  timetables: Record<string, TimetableSlot[]>;
  errors: Record<string, string>;
} {
  // Order divisions most-constrained first (labs + fixed slots + total frequency)
  const ordered = [...divisionIds].sort((a, b) => {
    const subsA = allSubjects.filter((s) => s.divisionId === a);
    const subsB = allSubjects.filter((s) => s.divisionId === b);
    const weightA = subsA.reduce(
      (sum, s) => sum + s.frequencyPerWeek * (s.isLab ? 3 : 1) + (s.fixedSlots?.length || 0) * 5,
      0
    );
    const weightB = subsB.reduce(
      (sum, s) => sum + s.frequencyPerWeek * (s.isLab ? 3 : 1) + (s.fixedSlots?.length || 0) * 5,
      0
    );
    return weightB - weightA;
  });

  const timetables: Record<string, TimetableSlot[]> = {};
  const errors: Record<string, string> = {};

  for (const divId of ordered) {
    const divSubs = allSubjects.filter((s) => s.divisionId === divId);
    if (divSubs.length === 0) {
      errors[divId] = 'No subjects added for this division.';
      continue;
    }

    const config =
      scheduleConfigs[divId] ||
      defaultFallbackConfig || {
        divisionId: divId,
        workingDays: [1, 2, 3, 4, 5],
        startTime: '08:00',
        endTime: '14:00',
        slotDurationMinutes: 45,
        breaks: [{ id: '1', name: 'Recess', startTime: '11:00', durationMinutes: 30 }],
      };

    const result = generateTimetable(divId, divSubs, config, {
      otherTimetables: timetables,
      allSubjects,
    });

    if (result.error && result.slots.length === 0) {
      errors[divId] = result.error;
    } else {
      timetables[divId] = result.slots;
    }
  }

  return { timetables, errors };
}
