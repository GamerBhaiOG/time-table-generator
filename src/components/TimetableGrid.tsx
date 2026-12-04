import React from 'react';
import { DndContext, closestCenter, PointerSensor, TouchSensor, useSensor, useSensors, DragEndEvent } from '@dnd-kit/core';
import { SortableContext, useSortable, rectSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useStore } from '../store';
import { TimetableSlot, Subject, TimetablePresetId } from '../types';
import { getPresetById, TimetablePreset } from '../constants/timetablePresets';

const SHORT_DAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

function getInitials(name: string) {
  const words = name.split(' ').filter((word) => word.length > 0);
  if (words.length === 0) return '';
  if (words.length === 1) return words[0].substring(0, 3).toUpperCase();
  return words.map((word) => word[0].toUpperCase()).join('').substring(0, 4);
}

interface SortableSlotProps {
  slot: TimetableSlot;
  subjects: Subject[];
  preset: TimetablePreset;
  isContinuation?: boolean;
  hasNextContinuation?: boolean;
  hasConflict?: boolean;
}

function SortableSlot({
  slot,
  subjects,
  preset,
  isContinuation,
  hasNextContinuation,
  hasConflict,
}: SortableSlotProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: slot.id,
  });

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    backgroundColor: subjects.length === 0 ? preset.cellFreeBg : preset.cellBg,
    borderRadius: preset.cellRadius,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...attributes}
      {...listeners}
      className={`text-xs flex flex-col cursor-grab active:cursor-grabbing h-full w-full min-h-[62px] transition-opacity ${
        isDragging ? 'opacity-75 z-20 shadow-md' : ''
      }`}
    >
      {subjects.length > 0 ? (
        subjects.map((subject, idx) => {
          const hasFacultyOrRoom = subject.teacher || subject.classroom;
          const swatchColor = preset.monochromeOnly ? preset.accentColor : subject.color;

          return (
            <div
              key={subject.id}
              className="p-2 flex flex-col justify-between flex-1 relative overflow-hidden"
              style={{
                backgroundColor: hasConflict ? '#fef2f2' : preset.cellBg,
                borderTop: idx > 0 ? `1px dashed ${preset.cellDivider}` : undefined,
                borderRight: hasNextContinuation ? 'none' : undefined,
              }}
            >
              {!isContinuation ? (
                <>
                  <div className="flex items-start justify-between gap-1.5 mb-1">
                    <div className="flex items-center gap-1.5 min-w-0">
                      {preset.showSubjectColorBar && (
                        <span
                          className="w-2 h-2 rounded-[2px] shrink-0"
                          style={{ backgroundColor: hasConflict ? '#dc2626' : swatchColor }}
                        />
                      )}
                      <span
                        className="font-bold line-clamp-1 leading-tight"
                        style={{ color: hasConflict ? '#991b1b' : preset.cellTitleText }}
                        title={subject.name}
                      >
                        {subject.shortName || getInitials(subject.name)}
                      </span>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {hasConflict && (
                        <span
                          className="text-[9px] font-bold px-1 py-0.5 uppercase"
                          style={{ backgroundColor: '#fee2e2', color: '#b91c1c' }}
                        >
                          CLASH
                        </span>
                      )}
                      {subject.isLab && (
                        <span
                          className="text-[9px] font-bold px-1 py-0.5 border"
                          style={{
                            backgroundColor: preset.labTagBg,
                            color: preset.labTagText,
                            borderColor: preset.labTagBorder,
                            borderRadius: preset.cellRadius,
                          }}
                        >
                          LAB
                        </span>
                      )}
                    </div>
                  </div>

                  {hasFacultyOrRoom && (
                    <div
                      className="mt-auto pt-1 flex items-center justify-between gap-1 text-[10px]"
                      style={{
                        borderTop: `1px solid ${preset.cellDivider}`,
                        color: hasConflict ? '#b91c1c' : preset.cellMetaText,
                      }}
                    >
                      <span className="font-medium truncate" title={subject.teacher}>
                        {subject.teacher
                          ? subject.teacherShortName || getInitials(subject.teacher)
                          : 'N/A'}
                      </span>
                      {subject.classroom && (
                        <span className="shrink-0 text-[9px] font-mono tabular-nums opacity-85">
                          {subject.classroom}
                        </span>
                      )}
                    </div>
                  )}
                </>
              ) : (
                <div className="flex flex-col items-center justify-center h-full text-center gap-1">
                  <span
                    className="text-[9px] font-semibold uppercase tracking-wider opacity-60"
                    style={{ color: hasConflict ? '#b91c1c' : preset.cellMetaText }}
                  >
                    Cont.
                  </span>
                  {hasConflict && (
                    <span
                      className="text-[9px] font-bold px-1 py-0.5 uppercase"
                      style={{ backgroundColor: '#fee2e2', color: '#b91c1c' }}
                    >
                      CLASH
                    </span>
                  )}
                </div>
              )}
            </div>
          );
        })
      ) : (
        <span
          className="flex-1 flex items-center justify-center text-[10px] font-medium tracking-wider uppercase"
          style={{ color: preset.cellFreeText }}
        >
          Free
        </span>
      )}
    </div>
  );
}

export default function TimetableGrid({
  divisionId,
  conflictingSlotIds,
  presetId,
}: {
  divisionId: string;
  conflictingSlotIds?: Set<string> | string[];
  presetId?: TimetablePresetId;
}) {
  const { timetables, subjects, swapSlots, timetablePreset } = useStore();
  const activePreset = getPresetById(presetId || timetablePreset);

  const slots = timetables[divisionId] || [];
  const divSubjects = subjects.filter((s) => s.divisionId === divisionId);

  const conflictSet = React.useMemo(() => {
    if (!conflictingSlotIds) return new Set<string>();
    if (conflictingSlotIds instanceof Set) return conflictingSlotIds;
    return new Set(conflictingSlotIds);
  }, [conflictingSlotIds]);

  const gridScrollRef = React.useRef<HTMLDivElement>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 10 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } })
  );

  if (slots.length === 0) return null;

  const workingDays = Array.from(new Set(slots.map((s) => s.dayOfWeek))).sort((a, b) => a - b);

  const timeSet = new Set(slots.map((s) => `${s.startTime}-${s.endTime}`));
  const timeSlots = Array.from(timeSet).sort((a, b) => {
    const [startA] = a.split('-');
    const [startB] = b.split('-');
    return startA.localeCompare(startB);
  });

  let periodCounter = 0;
  const colMeta = timeSlots.map((tk) => {
    const [start, end] = tk.split('-');
    const breakSlot = slots.find((s) => s.startTime === start && s.isBreak);
    const isBreak = !!breakSlot;
    const periodNum = isBreak ? null : ++periodCounter;
    return {
      key: tk,
      start,
      end,
      isBreak,
      breakName: breakSlot?.breakName || 'RECESS',
      periodNum,
    };
  });

  const teachSlots = slots.filter((s) => !s.isBreak);
  const templateCols = `72px ${colMeta
    .map((c) => (c.isBreak ? '38px' : 'minmax(118px, 1fr)'))
    .join(' ')}`;

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (over && active.id !== over.id) {
      swapSlots(divisionId, active.id as string, over.id as string);
    }
  };

  const scrollGrid = (dir: 'left' | 'right') => {
    if (!gridScrollRef.current) return;
    gridScrollRef.current.scrollBy({
      left: dir === 'left' ? -240 : 240,
      behavior: 'smooth',
    });
  };

  const uniqueSubjects = Array.from(new Map(divSubjects.map((s) => [s.name, s])).values());
  const uniqueFaculties = Array.from(
    new Map(divSubjects.filter((s) => s.teacher).map((s) => [s.teacher as string, s])).values()
  );

  return (
    <div className="pb-2" style={{ backgroundColor: activePreset.surfaceBg }}>
      {/* Mobile Horizontal Scroll Hint + Buttons */}
      <div className="sm:hidden text-[11px] text-slate-600 dark:text-slate-300 py-1.5 px-2.5 bg-slate-100 dark:bg-slate-800/70 rounded-lg mb-3 flex items-center justify-between gap-2 font-medium hide-print">
        <button
          type="button"
          onClick={() => scrollGrid('left')}
          className="px-2 py-1 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold shrink-0"
          aria-label="Scroll timetable left"
        >
          ←
        </button>
        <span className="truncate text-center">Swipe or use arrows to scroll periods</span>
        <button
          type="button"
          onClick={() => scrollGrid('right')}
          className="px-2 py-1 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold shrink-0"
          aria-label="Scroll timetable right"
        >
          →
        </button>
      </div>

      {/* Horizontal Day x Period Matrix */}
      <div
        ref={gridScrollRef}
        className="overflow-x-auto touch-pan-x thin-scrollbar pb-2 print:overflow-visible"
      >
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
          <div
            className="grid min-w-[740px] print:min-w-0"
            style={{
              gridTemplateColumns: templateCols,
              borderLeft: `1px solid ${activePreset.gridBorder}`,
              borderTop: `1px solid ${activePreset.gridBorder}`,
              backgroundColor: activePreset.surfaceBg,
            }}
          >
            {/* Row 1, Col 1: PERIOD Header */}
            <div
              className="px-2 py-1.5 text-[10px] font-bold uppercase tracking-wider sticky left-0 z-10 flex items-center justify-center"
              style={{
                gridColumn: 1,
                gridRow: 1,
                backgroundColor: activePreset.subHeaderBg,
                color: activePreset.subHeaderText,
                borderRight: `1px solid ${activePreset.gridBorder}`,
                borderBottom: `1px solid ${activePreset.gridBorder}`,
              }}
            >
              Period
            </div>

            {/* Row 2, Col 1: TIME Header */}
            <div
              className="px-2 py-1.5 text-[10px] font-bold uppercase tracking-wider sticky left-0 z-10 flex items-center justify-center"
              style={{
                gridColumn: 1,
                gridRow: 2,
                backgroundColor: activePreset.subHeaderBg,
                color: activePreset.subHeaderText,
                borderRight: `1px solid ${activePreset.gridBorder}`,
                borderBottom: `1px solid ${activePreset.gridBorder}`,
              }}
            >
              Time
            </div>

            {/* Column Headers (Periods & Breaks) */}
            {colMeta.map((col, cIdx) => {
              const gridCol = cIdx + 2;
              if (col.isBreak) {
                return (
                  <div
                    key={`hdr-${col.key}`}
                    className="p-1 flex flex-col items-center justify-center text-[9px] font-bold leading-tight text-center"
                    style={{
                      gridColumn: gridCol,
                      gridRow: '1 / span 2',
                      backgroundColor: activePreset.breakBg,
                      color: activePreset.breakText,
                      borderRight: `1px solid ${activePreset.gridBorder}`,
                      borderBottom: `1px solid ${activePreset.gridBorder}`,
                    }}
                  >
                    <span>{col.start}</span>
                    <span>{col.end}</span>
                  </div>
                );
              }

              return (
                <React.Fragment key={`hdr-${col.key}`}>
                  <div
                    className="px-2 py-1.5 text-xs font-bold text-center flex items-center justify-center"
                    style={{
                      gridColumn: gridCol,
                      gridRow: 1,
                      backgroundColor: activePreset.subHeaderBg,
                      color: activePreset.subHeaderText,
                      borderRight: `1px solid ${activePreset.gridBorder}`,
                      borderBottom: `1px solid ${activePreset.gridBorder}`,
                    }}
                  >
                    {col.periodNum}
                  </div>
                  <div
                    className={`px-1.5 py-1.5 text-[11px] font-semibold text-center flex items-center justify-center ${
                      activePreset.useMonospaceTime ? 'font-mono tabular-nums' : 'tabular-nums'
                    }`}
                    style={{
                      gridColumn: gridCol,
                      gridRow: 2,
                      backgroundColor: activePreset.timeColumnBg,
                      color: activePreset.timePrimaryText,
                      borderRight: `1px solid ${activePreset.gridBorder}`,
                      borderBottom: `1px solid ${activePreset.gridBorder}`,
                    }}
                  >
                    {col.start}-{col.end}
                  </div>
                </React.Fragment>
              );
            })}

            {/* Vertical Merged Break Columns across All Day Rows */}
            {colMeta.map((col, cIdx) => {
              if (!col.isBreak) return null;
              const label = col.breakName.toUpperCase();
              const stackLetters = label.length <= 8;

              return (
                <div
                  key={`brk-col-${col.key}`}
                  className="flex flex-col items-center justify-center py-2 select-none"
                  style={{
                    gridColumn: cIdx + 2,
                    gridRow: `3 / span ${workingDays.length}`,
                    backgroundColor: activePreset.breakBg,
                    color: activePreset.breakText,
                    borderRight: `1px solid ${activePreset.gridBorder}`,
                    borderBottom: `1px solid ${activePreset.gridBorder}`,
                  }}
                >
                  {stackLetters ? (
                    <div className="flex flex-col items-center justify-center gap-1 text-[10px] font-bold tracking-widest">
                      {label.split('').map((ch, idx) => (
                        <span key={idx}>{ch}</span>
                      ))}
                    </div>
                  ) : (
                    <span
                      className="text-[10px] font-bold tracking-widest uppercase whitespace-nowrap"
                      style={{ writingMode: 'vertical-rl', transform: 'rotate(180deg)' }}
                    >
                      {label}
                    </span>
                  )}
                </div>
              );
            })}

            {/* Day Rows & Sortable Teaching Cells */}
            <SortableContext items={teachSlots.map((s) => s.id)} strategy={rectSortingStrategy}>
              {workingDays.map((day, dIdx) => {
                const gridRow = dIdx + 3;

                return (
                  <React.Fragment key={`day-${day}`}>
                    {/* Sticky Left Day Cell */}
                    <div
                      className="px-2 py-3 text-xs font-bold uppercase tracking-wider sticky left-0 z-10 flex items-center justify-center"
                      style={{
                        gridColumn: 1,
                        gridRow,
                        backgroundColor: activePreset.timeColumnBg,
                        color: activePreset.timePrimaryText,
                        borderRight: `1px solid ${activePreset.gridBorder}`,
                        borderBottom: `1px solid ${activePreset.gridBorder}`,
                      }}
                    >
                      {SHORT_DAYS[day]}
                    </div>

                    {colMeta.map((col, cIdx) => {
                      if (col.isBreak) return null;
                      const gridCol = cIdx + 2;

                      const slot = slots.find(
                        (s) => s.startTime === col.start && s.dayOfWeek === day
                      );

                      if (!slot) {
                        return (
                          <div
                            key={`empty-${day}-${col.key}`}
                            className="p-2"
                            style={{
                              gridColumn: gridCol,
                              gridRow,
                              backgroundColor: activePreset.cellFreeBg,
                              borderRight: `1px solid ${activePreset.gridBorder}`,
                              borderBottom: `1px solid ${activePreset.gridBorder}`,
                            }}
                          />
                        );
                      }

                      const slotSubjects = slot.subjectIds
                        ? slot.subjectIds
                            .map((id) => divSubjects.find((s) => s.id === id))
                            .filter((s): s is Subject => s !== undefined)
                        : [];

                      const prevCol = cIdx > 0 && !colMeta[cIdx - 1].isBreak ? colMeta[cIdx - 1] : null;
                      const nextCol =
                        cIdx < colMeta.length - 1 && !colMeta[cIdx + 1].isBreak
                          ? colMeta[cIdx + 1]
                          : null;

                      const prevSlot = prevCol
                        ? slots.find((s) => s.startTime === prevCol.start && s.dayOfWeek === day)
                        : null;
                      const nextSlot = nextCol
                        ? slots.find((s) => s.startTime === nextCol.start && s.dayOfWeek === day)
                        : null;

                      const currentIds = (slot.subjectIds || []).slice().sort().join(',');
                      const isSameAsPrev =
                        !!prevSlot &&
                        (prevSlot.subjectIds || []).slice().sort().join(',') === currentIds &&
                        currentIds !== '';
                      const isSameAsNext =
                        !!nextSlot &&
                        (nextSlot.subjectIds || []).slice().sort().join(',') === currentIds &&
                        currentIds !== '';

                      return (
                        <div
                          key={slot.id}
                          className="flex flex-col p-0 relative"
                          style={{
                            gridColumn: gridCol,
                            gridRow,
                            backgroundColor: activePreset.cellBg,
                            borderRight: isSameAsNext
                              ? 'none'
                              : `1px solid ${activePreset.gridBorder}`,
                            borderBottom: `1px solid ${activePreset.gridBorder}`,
                          }}
                        >
                          <SortableSlot
                            slot={slot}
                            subjects={slotSubjects}
                            preset={activePreset}
                            isContinuation={isSameAsPrev}
                            hasNextContinuation={isSameAsNext}
                            hasConflict={conflictSet.has(slot.id)}
                          />
                        </div>
                      );
                    })}
                  </React.Fragment>
                );
              })}
            </SortableContext>
          </div>
        </DndContext>
      </div>

      {/* Bordered Academic Legends (Subjects & Faculties) */}
      {(uniqueSubjects.length > 0 || uniqueFaculties.length > 0) && (
        <div
          className="mt-5 pt-4 grid grid-cols-1 lg:grid-cols-2 gap-4"
          style={{ borderTop: `1px solid ${activePreset.gridBorder}` }}
        >
          {uniqueSubjects.length > 0 && (
            <div
              className="overflow-x-auto"
              style={{
                borderTop: `1px solid ${activePreset.gridBorder}`,
                borderLeft: `1px solid ${activePreset.gridBorder}`,
              }}
            >
              <div
                className="px-3 py-1.5 text-xs font-bold uppercase tracking-wider text-center"
                style={{
                  backgroundColor: activePreset.subHeaderBg,
                  color: activePreset.legendHeadingText,
                  borderRight: `1px solid ${activePreset.gridBorder}`,
                  borderBottom: `1px solid ${activePreset.gridBorder}`,
                }}
              >
                Subjects
              </div>
              {uniqueSubjects.map((subject) => (
                <div
                  key={subject.id}
                  className="grid text-xs"
                  style={{
                    gridTemplateColumns: '64px 1fr 84px',
                    backgroundColor: activePreset.cellBg,
                    color: activePreset.legendBodyText,
                  }}
                >
                  <div
                    className="px-2 py-1.5 font-bold flex items-center gap-1.5 truncate"
                    style={{
                      color: activePreset.legendBoldText,
                      borderRight: `1px solid ${activePreset.gridBorder}`,
                      borderBottom: `1px solid ${activePreset.gridBorder}`,
                    }}
                  >
                    {activePreset.showSubjectColorBar && !activePreset.monochromeOnly && (
                      <span
                        className="w-2 h-2 rounded-[2px] shrink-0"
                        style={{ backgroundColor: subject.color }}
                      />
                    )}
                    <span className="truncate">
                      {subject.shortName || getInitials(subject.name)}
                    </span>
                  </div>
                  <div
                    className="px-2.5 py-1.5 truncate"
                    style={{
                      borderRight: `1px solid ${activePreset.gridBorder}`,
                      borderBottom: `1px solid ${activePreset.gridBorder}`,
                    }}
                    title={subject.name}
                  >
                    {subject.name}
                  </div>
                  <div
                    className="px-2 py-1.5 font-mono text-[11px] text-center truncate"
                    style={{
                      borderRight: `1px solid ${activePreset.gridBorder}`,
                      borderBottom: `1px solid ${activePreset.gridBorder}`,
                    }}
                  >
                    {subject.subjectCode || '—'}
                  </div>
                </div>
              ))}
            </div>
          )}

          {uniqueFaculties.length > 0 && (
            <div
              className="overflow-x-auto"
              style={{
                borderTop: `1px solid ${activePreset.gridBorder}`,
                borderLeft: `1px solid ${activePreset.gridBorder}`,
              }}
            >
              <div
                className="px-3 py-1.5 text-xs font-bold uppercase tracking-wider text-center"
                style={{
                  backgroundColor: activePreset.subHeaderBg,
                  color: activePreset.legendHeadingText,
                  borderRight: `1px solid ${activePreset.gridBorder}`,
                  borderBottom: `1px solid ${activePreset.gridBorder}`,
                }}
              >
                Faculties
              </div>
              {uniqueFaculties.map((subject) => (
                <div
                  key={subject.teacher}
                  className="grid text-xs"
                  style={{
                    gridTemplateColumns: '64px 1fr',
                    backgroundColor: activePreset.cellBg,
                    color: activePreset.legendBodyText,
                  }}
                >
                  <div
                    className="px-2 py-1.5 font-bold text-center truncate"
                    style={{
                      color: activePreset.legendBoldText,
                      borderRight: `1px solid ${activePreset.gridBorder}`,
                      borderBottom: `1px solid ${activePreset.gridBorder}`,
                    }}
                  >
                    {subject.teacherShortName || getInitials(subject.teacher as string)}
                  </div>
                  <div
                    className="px-2.5 py-1.5 truncate"
                    style={{
                      borderRight: `1px solid ${activePreset.gridBorder}`,
                      borderBottom: `1px solid ${activePreset.gridBorder}`,
                    }}
                  >
                    {subject.teacher}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
