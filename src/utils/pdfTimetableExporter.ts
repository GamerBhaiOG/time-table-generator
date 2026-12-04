import jsPDF from 'jspdf';
import { Subject, TimetablePresetId, TimetableSlot } from '../types';
import { getPresetById, TimetablePreset } from '../constants/timetablePresets';
import type { TimetableConflict } from '../components/CompareView';

const SHORT_DAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const FULL_DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function getInitials(name: string): string {
  const words = name.split(' ').filter((w) => w.length > 0);
  if (words.length === 0) return '';
  if (words.length === 1) return words[0].substring(0, 3).toUpperCase();
  return words.map((w) => w[0].toUpperCase()).join('').substring(0, 4);
}

function pdfSafeText(text: string): string {
  return (text || '')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u00B7/g, '|')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function hexToRgb(hex?: string, fallback: [number, number, number] = [255, 255, 255]): [number, number, number] {
  if (!hex || typeof hex !== 'string') return fallback;
  let clean = hex.trim().replace('#', '');
  if (clean.length === 3) {
    clean = clean
      .split('')
      .map((c) => c + c)
      .join('');
  }
  if (clean.length !== 6) return fallback;
  const num = parseInt(clean, 16);
  if (Number.isNaN(num)) return fallback;
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function setFill(doc: jsPDF, hex: string, fallback: [number, number, number] = [255, 255, 255]) {
  const [r, g, b] = hexToRgb(hex, fallback);
  doc.setFillColor(r, g, b);
}

function setDraw(doc: jsPDF, hex: string, fallback: [number, number, number] = [203, 213, 225]) {
  const [r, g, b] = hexToRgb(hex, fallback);
  doc.setDrawColor(r, g, b);
}

function setTextCol(doc: jsPDF, hex: string, fallback: [number, number, number] = [15, 23, 42]) {
  const [r, g, b] = hexToRgb(hex, fallback);
  doc.setTextColor(r, g, b);
}

export interface DivisionPdfInput {
  institutionName: string;
  classGroupName: string;
  divisionName: string;
  slots: TimetableSlot[];
  subjects: Subject[];
  presetId?: TimetablePresetId;
  conflictingSlotIds?: Set<string>;
}

/**
 * Renders a single division's timetable onto the current A4 Landscape page
 * using crisp, lightweight vector primitives matching a horizontal Day x Period layout.
 */
function renderDivisionOnPage(doc: jsPDF, input: DivisionPdfInput) {
  const preset: TimetablePreset = getPresetById(input.presetId);
  const { slots, subjects, conflictingSlotIds } = input;

  const pageW = doc.internal.pageSize.getWidth(); // 297mm
  const pageH = doc.internal.pageSize.getHeight(); // 210mm
  const margin = 10;
  const contentW = pageW - margin * 2; // 277mm

  // Paint page surface background (useful for tinted presets, zero-cost vector rect)
  if (preset.surfaceBg.toLowerCase() !== '#ffffff') {
    setFill(doc, preset.surfaceBg, [255, 255, 255]);
    doc.rect(0, 0, pageW, pageH, 'F');
  }

  let cursorY = margin;

  // 1. Clean Academic/Business Masthead (NO preset category label like "College Schedule")
  const headerH = 14;
  setFill(doc, preset.headerBg, [15, 23, 42]);
  setDraw(doc, preset.gridBorder, [203, 213, 225]);
  doc.rect(margin, cursorY, contentW, headerH, 'FD');

  setTextCol(doc, preset.headerText, [255, 255, 255]);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(pdfSafeText(input.institutionName || 'Academic Timetable'), margin + 4, cursorY + 5.8, {
    maxWidth: contentW - 70,
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  const subtitle = pdfSafeText(
    `${input.classGroupName ? input.classGroupName + '  |  ' : ''}Division ${input.divisionName}`
  );
  doc.text(subtitle, margin + 4, cursorY + 11, {
    maxWidth: contentW - 70,
  });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('CLASS TIME TABLE', pageW - margin - 4, cursorY + 8.5, { align: 'right' });

  cursorY += headerH + 3;

  // 2. Prepare Horizontal Axis (Columns = Time Slots, Rows = Working Days)
  const workingDays = Array.from(new Set(slots.map((s) => s.dayOfWeek))).sort((a, b) => a - b);
  const timeSlots = Array.from(new Set(slots.map((s) => `${s.startTime}-${s.endTime}`))).sort((a, b) =>
    a.split('-')[0].localeCompare(b.split('-')[0])
  );

  if (workingDays.length === 0 || timeSlots.length === 0) {
    setTextCol(doc, preset.cellMetaText);
    doc.setFontSize(10);
    doc.text('No timetable slots generated yet.', margin, cursorY + 10);
    return;
  }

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

  const breakCount = colMeta.filter((c) => c.isBreak).length;
  const teachCount = colMeta.length - breakCount;

  const dayColW = 18;
  const breakColW = breakCount > 0 ? Math.min(11, Math.max(8, 22 / breakCount)) : 0;
  const teachColW = teachCount > 0 ? (contentW - dayColW - breakCount * breakColW) / teachCount : contentW - dayColW;

  const colWidths = colMeta.map((c) => (c.isBreak ? breakColW : teachColW));
  const colX: number[] = [];
  let runningX = margin + dayColW;
  for (let i = 0; i < colMeta.length; i++) {
    colX.push(runningX);
    runningX += colWidths[i];
  }

  // Unique legends computed early so we know how to balance height cleanly on page 1
  const uniqueSubjects = Array.from(new Map(subjects.map((s) => [s.name, s])).values());
  const uniqueFaculties = Array.from(
    new Map(subjects.filter((s) => s.teacher).map((s) => [s.teacher as string, s])).values()
  );

  const estSubRows = uniqueSubjects.length;
  const estFacRows = uniqueFaculties.length > 5 ? Math.ceil(uniqueFaculties.length / 2) : uniqueFaculties.length;
  const estLegendRows = Math.max(estSubRows, estFacRows);
  const reserveLegendH = estLegendRows > 0 ? Math.min(58, 12 + estLegendRows * 5.2) : 0;

  const periodHdrH = 6.5;
  const timeHdrH = 7;
  const totalHdrH = periodHdrH + timeHdrH;

  const maxGridBudget = pageH - margin - cursorY - reserveLegendH - 4;
  const rawRowH = Math.floor((maxGridBudget - totalHdrH) / workingDays.length);
  const rowH = Math.max(13.5, Math.min(22, rawRowH));

  doc.setLineWidth(0.25);
  setDraw(doc, preset.gridBorder, [203, 213, 225]);

  // 3. Draw Header Rows (PERIOD + TIME)
  // Corner cell (split horizontally: PERIOD / TIME)
  setFill(doc, preset.subHeaderBg, [241, 245, 249]);
  doc.rect(margin, cursorY, dayColW, periodHdrH, 'FD');
  doc.rect(margin, cursorY + periodHdrH, dayColW, timeHdrH, 'FD');

  setTextCol(doc, preset.subHeaderText, [51, 65, 85]);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.text('PERIOD', margin + dayColW / 2, cursorY + 4.4, { align: 'center' });
  doc.text('TIME', margin + dayColW / 2, cursorY + periodHdrH + 4.7, { align: 'center' });

  colMeta.forEach((col, cIdx) => {
    const x = colX[cIdx];
    const w = colWidths[cIdx];

    if (col.isBreak) {
      setFill(doc, preset.breakBg, [241, 245, 249]);
      doc.rect(x, cursorY, w, totalHdrH, 'FD');
      setTextCol(doc, preset.breakText, [71, 85, 105]);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(5.8);
      doc.text(`${col.start}`, x + w / 2, cursorY + 5.5, { align: 'center', maxWidth: w - 1 });
      doc.text(`${col.end}`, x + w / 2, cursorY + 10.5, { align: 'center', maxWidth: w - 1 });
    } else {
      setFill(doc, preset.subHeaderBg, [241, 245, 249]);
      doc.rect(x, cursorY, w, periodHdrH, 'FD');
      doc.rect(x, cursorY + periodHdrH, w, timeHdrH, 'FD');

      setTextCol(doc, preset.subHeaderText, [51, 65, 85]);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.text(String(col.periodNum ?? ''), x + w / 2, cursorY + 4.5, { align: 'center' });

      setTextCol(doc, preset.timePrimaryText, [15, 23, 42]);
      doc.setFont(preset.useMonospaceTime ? 'courier' : 'helvetica', 'bold');
      doc.setFontSize(7);
      doc.text(`${col.start}-${col.end}`, x + w / 2, cursorY + periodHdrH + 4.7, {
        align: 'center',
        maxWidth: w - 1.5,
      });
    }
  });

  cursorY += totalHdrH;
  const bodyStartY = cursorY;
  const totalBodyH = workingDays.length * rowH;

  // 4. Draw Day Rows & Cells (with horizontal 2-slot lab merging)
  workingDays.forEach((day, dIdx) => {
    const rowY = bodyStartY + dIdx * rowH;

    // Day column cell
    setFill(doc, preset.timeColumnBg, [248, 250, 252]);
    setDraw(doc, preset.gridBorder, [203, 213, 225]);
    doc.rect(margin, rowY, dayColW, rowH, 'FD');

    setTextCol(doc, preset.timePrimaryText, [15, 23, 42]);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text(SHORT_DAYS[day] || 'DAY', margin + dayColW / 2, rowY + rowH / 2 + 1.2, {
      align: 'center',
    });

    for (let cIdx = 0; cIdx < colMeta.length; cIdx++) {
      const col = colMeta[cIdx];
      if (col.isBreak) {
        // Rendered once vertically across all day rows right after this loop
        continue;
      }

      const slot = slots.find((s) => s.startTime === col.start && s.dayOfWeek === day);
      if (!slot) {
        setFill(doc, preset.cellFreeBg, [248, 250, 252]);
        setDraw(doc, preset.gridBorder, [203, 213, 225]);
        doc.rect(colX[cIdx], rowY, colWidths[cIdx], rowH, 'FD');
        continue;
      }

      const currentIds = (slot.subjectIds || []).slice().sort().join(',');
      let colSpan = 1;

      // Merge adjacent horizontal column if it's a continuous 2-slot block (e.g. 2-hour Lab)
      if (currentIds !== '' && cIdx + 1 < colMeta.length && !colMeta[cIdx + 1].isBreak) {
        const nextCol = colMeta[cIdx + 1];
        const nextSlot = slots.find((s) => s.startTime === nextCol.start && s.dayOfWeek === day);
        const nextIds = (nextSlot?.subjectIds || []).slice().sort().join(',');
        if (nextIds === currentIds) {
          colSpan = 2;
        }
      }

      const cellX = colX[cIdx];
      const cellW = colSpan === 2 ? colWidths[cIdx] + colWidths[cIdx + 1] : colWidths[cIdx];

      const slotSubjects = (slot.subjectIds || [])
        .map((id) => subjects.find((s) => s.id === id))
        .filter((s): s is Subject => s !== undefined);

      const nextSlotInSpan =
        colSpan === 2
          ? slots.find((s) => s.startTime === colMeta[cIdx + 1].start && s.dayOfWeek === day)
          : undefined;
      const isConflict =
        !!conflictingSlotIds &&
        (conflictingSlotIds.has(slot.id) || (nextSlotInSpan ? conflictingSlotIds.has(nextSlotInSpan.id) : false));

      if (slotSubjects.length === 0) {
        setFill(doc, isConflict ? '#fef2f2' : preset.cellFreeBg, [248, 250, 252]);
        setDraw(doc, isConflict ? '#dc2626' : preset.gridBorder, [203, 213, 225]);
        doc.rect(cellX, rowY, cellW, rowH, 'FD');

        setTextCol(doc, preset.cellFreeText, [148, 163, 184]);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.5);
        doc.text('Free Hour', cellX + cellW / 2, rowY + rowH / 2 + 1, { align: 'center' });
      } else {
        setFill(doc, isConflict ? '#fef2f2' : preset.cellBg, [255, 255, 255]);
        setDraw(doc, isConflict ? '#dc2626' : preset.gridBorder, [203, 213, 225]);
        doc.rect(cellX, rowY, cellW, rowH, 'FD');

        const count = slotSubjects.length;
        const bandH = rowH / count;

        slotSubjects.forEach((sub, sIdx) => {
          const bandY = rowY + sIdx * bandH;

          // Subtle subject color strip on left edge when enabled
          if (preset.showSubjectColorBar && !preset.monochromeOnly) {
            setFill(doc, isConflict ? '#dc2626' : sub.color, [79, 70, 229]);
            doc.rect(cellX + 0.3, bandY + 0.3, 1.3, bandH - 0.6, 'F');
          }

          if (sIdx > 0) {
            setDraw(doc, preset.cellDivider, [226, 232, 240]);
            doc.line(cellX + 1.5, bandY, cellX + cellW - 1.5, bandY);
          }

          const shortTitle = pdfSafeText(sub.shortName || getInitials(sub.name));
          const teacherShort = sub.teacher
            ? pdfSafeText(sub.teacherShortName || getInitials(sub.teacher))
            : '';
          const roomStr = sub.classroom ? pdfSafeText(sub.classroom) : '';
          const metaLine = [teacherShort ? `(${teacherShort})` : '', roomStr].filter(Boolean).join(' ');

          const titleLabel =
            count > 1 && metaLine
              ? `${shortTitle} ${metaLine}`
              : `${shortTitle}${sub.isLab ? ' [LAB]' : ''}${isConflict ? ' !' : ''}`;

          setTextCol(doc, isConflict ? '#991b1b' : preset.cellTitleText, [15, 23, 42]);
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(count > 1 ? 7 : 8);

          const textCenterX = cellX + cellW / 2 + (preset.showSubjectColorBar && !preset.monochromeOnly ? 0.5 : 0);

          if (count > 1) {
            doc.text(titleLabel, textCenterX, bandY + bandH / 2 + 1, {
              align: 'center',
              maxWidth: cellW - 4,
            });
          } else {
            const hasMeta = metaLine.length > 0;
            doc.text(titleLabel, textCenterX, bandY + (hasMeta ? bandH * 0.42 : bandH * 0.56), {
              align: 'center',
              maxWidth: cellW - 4,
            });

            if (hasMeta) {
              setTextCol(doc, isConflict ? '#b91c1c' : preset.cellMetaText, [71, 85, 105]);
              doc.setFont('helvetica', 'normal');
              doc.setFontSize(6.8);
              doc.text(metaLine, textCenterX, bandY + bandH * 0.78, {
                align: 'center',
                maxWidth: cellW - 4,
              });
            }
          }
        });
      }

      if (colSpan === 2) {
        cIdx += 1; // skip merged continuation column
      }
    }
  });

  // 5. Draw Merged Vertical Break Columns (spanning all day rows)
  colMeta.forEach((col, cIdx) => {
    if (!col.isBreak) return;
    const x = colX[cIdx];
    const w = colWidths[cIdx];

    setFill(doc, preset.breakBg, [241, 245, 249]);
    setDraw(doc, preset.gridBorder, [203, 213, 225]);
    doc.rect(x, bodyStartY, w, totalBodyH, 'FD');

    setTextCol(doc, preset.breakText, [71, 85, 105]);
    doc.setFont('helvetica', 'bold');

    const cleanBreak = pdfSafeText(col.breakName).toUpperCase() || 'RECESS';
    if (cleanBreak.length <= 8 && totalBodyH >= cleanBreak.length * 4.5) {
      doc.setFontSize(7.5);
      const stepY = Math.min(8, (totalBodyH - 8) / Math.max(1, cleanBreak.length));
      const startTextY = bodyStartY + (totalBodyH - (cleanBreak.length - 1) * stepY) / 2 + 1;
      for (let i = 0; i < cleanBreak.length; i++) {
        doc.text(cleanBreak[i], x + w / 2, startTextY + i * stepY, { align: 'center' });
      }
    } else {
      doc.setFontSize(7.5);
      doc.text(cleanBreak, x + w / 2 + 1.2, bodyStartY + totalBodyH / 2, {
        align: 'center',
        angle: 90,
      });
    }
  });

  cursorY = bodyStartY + totalBodyH + 5;

  // 6. Subjects & Faculties Legend Tables (just like standard college/school schedules)
  if (uniqueSubjects.length === 0 && uniqueFaculties.length === 0) return;

  // If insufficient room on current page, place legend cleanly on page 2
  if (pageH - margin - cursorY < 26) {
    doc.addPage('a4', 'landscape');
    if (preset.surfaceBg.toLowerCase() !== '#ffffff') {
      setFill(doc, preset.surfaceBg, [255, 255, 255]);
      doc.rect(0, 0, pageW, pageH, 'F');
    }
    cursorY = margin;
  }

  const hasFaculties = uniqueFaculties.length > 0;
  const subTableW = hasFaculties ? contentW * 0.54 : contentW;
  const facTableX = margin + subTableW + 6;
  const facTableW = contentW - subTableW - 6;
  const legendRowH = 5.2;

  // Subjects Legend Table
  if (uniqueSubjects.length > 0) {
    let ly = cursorY;
    setFill(doc, preset.subHeaderBg, [241, 245, 249]);
    setDraw(doc, preset.gridBorder, [203, 213, 225]);
    doc.rect(margin, ly, subTableW, 5.8, 'FD');

    setTextCol(doc, preset.legendHeadingText, [15, 23, 42]);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.text('Subjects', margin + subTableW / 2, ly + 4, { align: 'center' });
    ly += 5.8;

    const c1W = 20;
    const c3W = 28;
    const c2W = subTableW - c1W - c3W;

    for (const sub of uniqueSubjects) {
      if (ly + legendRowH > pageH - margin) break;
      setFill(doc, preset.cellBg, [255, 255, 255]);
      setDraw(doc, preset.gridBorder, [203, 213, 225]);
      doc.rect(margin, ly, c1W, legendRowH, 'FD');
      doc.rect(margin + c1W, ly, c2W, legendRowH, 'FD');
      doc.rect(margin + c1W + c2W, ly, c3W, legendRowH, 'FD');

      setTextCol(doc, preset.legendBoldText, [15, 23, 42]);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.8);
      doc.text(pdfSafeText(sub.shortName || getInitials(sub.name)), margin + 2, ly + 3.6, {
        maxWidth: c1W - 3,
      });

      setTextCol(doc, preset.legendBodyText, [51, 65, 85]);
      doc.setFont('helvetica', 'normal');
      doc.text(pdfSafeText(sub.name), margin + c1W + 2, ly + 3.6, {
        maxWidth: c2W - 3,
      });

      doc.setFont('courier', 'normal');
      doc.text(pdfSafeText(sub.subjectCode || '-'), margin + c1W + c2W + 2, ly + 3.6, {
        maxWidth: c3W - 3,
      });

      ly += legendRowH;
    }
  }

  // Faculties Legend Table (2-column split if > 5 faculties, like the reference sheet)
  if (hasFaculties) {
    let fy = cursorY;
    setFill(doc, preset.subHeaderBg, [241, 245, 249]);
    setDraw(doc, preset.gridBorder, [203, 213, 225]);
    doc.rect(facTableX, fy, facTableW, 5.8, 'FD');

    setTextCol(doc, preset.legendHeadingText, [15, 23, 42]);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.text('Faculties', facTableX + facTableW / 2, fy + 4, { align: 'center' });
    fy += 5.8;

    const twoCols = uniqueFaculties.length > 5;
    const rowsCount = twoCols ? Math.ceil(uniqueFaculties.length / 2) : uniqueFaculties.length;
    const halfW = twoCols ? facTableW / 2 : facTableW;
    const codeW = 14;
    const nameW = halfW - codeW;

    for (let r = 0; r < rowsCount; r++) {
      if (fy + legendRowH > pageH - margin) break;

      const leftSub = uniqueFaculties[r];
      const rightSub = twoCols ? uniqueFaculties[r + rowsCount] : undefined;

      // Left pair
      setFill(doc, preset.cellBg, [255, 255, 255]);
      setDraw(doc, preset.gridBorder, [203, 213, 225]);
      doc.rect(facTableX, fy, codeW, legendRowH, 'FD');
      doc.rect(facTableX + codeW, fy, nameW, legendRowH, 'FD');

      setTextCol(doc, preset.legendBoldText, [15, 23, 42]);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.8);
      doc.text(
        pdfSafeText(leftSub.teacherShortName || getInitials(leftSub.teacher || '')),
        facTableX + 2,
        fy + 3.6,
        { maxWidth: codeW - 3 }
      );
      setTextCol(doc, preset.legendBodyText, [51, 65, 85]);
      doc.setFont('helvetica', 'normal');
      doc.text(pdfSafeText(leftSub.teacher || ''), facTableX + codeW + 2, fy + 3.6, {
        maxWidth: nameW - 3,
      });

      // Right pair if twoCols
      if (twoCols) {
        const rx = facTableX + halfW;
        setFill(doc, preset.cellBg, [255, 255, 255]);
        setDraw(doc, preset.gridBorder, [203, 213, 225]);
        doc.rect(rx, fy, codeW, legendRowH, 'FD');
        doc.rect(rx + codeW, fy, nameW, legendRowH, 'FD');

        if (rightSub) {
          setTextCol(doc, preset.legendBoldText, [15, 23, 42]);
          doc.setFont('helvetica', 'bold');
          doc.text(
            pdfSafeText(rightSub.teacherShortName || getInitials(rightSub.teacher || '')),
            rx + 2,
            fy + 3.6,
            { maxWidth: codeW - 3 }
          );
          setTextCol(doc, preset.legendBodyText, [51, 65, 85]);
          doc.setFont('helvetica', 'normal');
          doc.text(pdfSafeText(rightSub.teacher || ''), rx + codeW + 2, fy + 3.6, {
            maxWidth: nameW - 3,
          });
        }
      }

      fy += legendRowH;
    }
  }
}

export function exportDivisionTimetablePdf(input: DivisionPdfInput): void {
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  renderDivisionOnPage(doc, input);

  const safeClass = (input.classGroupName || 'Class').replace(/[^a-zA-Z0-9_-]/g, '_');
  const safeDiv = (input.divisionName || 'Division').replace(/[^a-zA-Z0-9_-]/g, '_');
  doc.save(`${safeClass}_Division_${safeDiv}_Timetable.pdf`);
}

export function exportComparisonTimetablePdf(
  divisionsToExport: DivisionPdfInput[],
  conflicts: TimetableConflict[],
  presetId?: TimetablePresetId
): void {
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const preset = getPresetById(presetId);
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 10;
  const contentW = pageW - margin * 2;

  divisionsToExport.forEach((divInput, idx) => {
    if (idx > 0) doc.addPage('a4', 'landscape');
    renderDivisionOnPage(doc, { ...divInput, presetId });
  });

  // Append Cross-Division Conflict Audit page if conflicts exist
  if (conflicts.length > 0) {
    doc.addPage('a4', 'landscape');
    let y = margin;

    setFill(doc, preset.headerBg, [15, 23, 42]);
    doc.rect(margin, y, contentW, 13, 'F');
    setTextCol(doc, preset.headerText, [255, 255, 255]);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11.5);
    doc.text('Cross-Division Conflict Audit Report', margin + 4, y + 8);
    y += 17;

    setDraw(doc, preset.gridBorder, [203, 213, 225]);
    setFill(doc, preset.subHeaderBg, [241, 245, 249]);
    doc.rect(margin, y, contentW, 7, 'FD');

    setTextCol(doc, preset.subHeaderText, [15, 23, 42]);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.text('Type', margin + 3, y + 4.8);
    doc.text('Day & Time', margin + 32, y + 4.8);
    doc.text('Resource', margin + 85, y + 4.8);
    doc.text('Clashing Schedules', margin + 135, y + 4.8);
    y += 7;

    for (const c of conflicts) {
      if (y + 6.5 > pageH - margin) {
        doc.addPage('a4', 'landscape');
        y = margin;
      }
      setFill(doc, '#ffffff');
      setDraw(doc, preset.gridBorder, [203, 213, 225]);
      doc.rect(margin, y, contentW, 6.5, 'FD');

      setTextCol(doc, '#b91c1c');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.text(c.type === 'faculty' ? 'Faculty' : 'Room', margin + 3, y + 4.4);

      setTextCol(doc, '#0f172a');
      doc.setFont('helvetica', 'normal');
      doc.text(`${FULL_DAYS[c.dayOfWeek] || ''} (${c.startTime}-${c.endTime})`, margin + 32, y + 4.4, {
        maxWidth: 50,
      });
      doc.setFont('helvetica', 'bold');
      doc.text(pdfSafeText(c.entityName), margin + 85, y + 4.4, { maxWidth: 46 });

      doc.setFont('helvetica', 'normal');
      doc.text(
        pdfSafeText(`${c.divAName} (${c.subjectAName})  vs  ${c.divBName} (${c.subjectBName})`),
        margin + 135,
        y + 4.4,
        { maxWidth: contentW - 138 }
      );

      y += 6.5;
    }
  }

  doc.save('Timetable_Comparison_Report.pdf');
}
