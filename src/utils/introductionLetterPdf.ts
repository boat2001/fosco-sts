import { PDFDocument, PDFFont, PDFPage, StandardFonts, rgb } from 'pdf-lib';
import { StudyLevel } from '../types';

export interface IntroductionLetterStudentRow {
  fullName: string;
  programmeName: string;
  indexNumber: string;
}

export interface IntroductionLetterPdfInput {
  sourceType: 'TEXT' | 'PDF';
  letterText?: string;
  sourcePdfBytes?: Uint8Array;
  schoolName: string;
  level: StudyLevel;
  students: IntroductionLetterStudentRow[];
  logoBytes?: Uint8Array;
  signatoryName?: string;
  signatoryDesignation?: string;
}

const PAGE_WIDTH = 595.28;
const PAGE_HEIGHT = 841.89;
const MARGIN = 42;
const COLUMN_WIDTHS = [32, 180, 176, 123];
const TABLE_WIDTH = COLUMN_WIDTHS.reduce((total, width) => total + width, 0);
const GREEN = rgb(0.02, 0.31, 0.23);
const PALE_GREEN = rgb(0.92, 0.96, 0.94);
const BORDER = rgb(0.72, 0.78, 0.75);
const DARK = rgb(0.12, 0.16, 0.14);

function pdfSafeText(value: string): string {
  return String(value || '—')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u00a0/g, ' ')
    .replace(/[^\x20-\x7e]/g, '?');
}

function wrapText(value: string, font: PDFFont, fontSize: number, maxWidth: number): string[] {
  const words = pdfSafeText(value).trim().split(/\s+/).filter(Boolean);
  if (!words.length) return ['—'];
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (line && font.widthOfTextAtSize(candidate, fontSize) > maxWidth) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  return lines;
}

export async function createIntroductionLetterPdf(input: IntroductionLetterPdfInput): Promise<Uint8Array> {
  const sourceType = input.sourceType ?? 'TEXT';
  if (sourceType === 'PDF' && !input.sourcePdfBytes) throw new Error('The approved source PDF is unavailable.');
  if (sourceType === 'TEXT' && (!input.letterText?.trim() || !input.logoBytes)) throw new Error('Approved letter text or the STS logo is missing.');
  const document = sourceType === 'PDF'
    ? await PDFDocument.load(input.sourcePdfBytes!)
    : await PDFDocument.create();
  const regular = await document.embedFont(StandardFonts.Helvetica);
  const bold = await document.embedFont(StandardFonts.HelveticaBold);
  const logo = input.logoBytes ? await document.embedPng(input.logoBytes) : undefined;
  const pages: PDFPage[] = [];
  let currentPage: PDFPage;
  let cursorY = 0;

  const addLetterPage = (continued = false) => {
    currentPage = document.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
    pages.push(currentPage);
    if (continued) {
      currentPage.drawText('STS INTRODUCTION LETTER (CONTINUED)', {
        x: MARGIN, y: PAGE_HEIGHT - MARGIN, size: 10, font: bold, color: GREEN
      });
      cursorY = PAGE_HEIGHT - MARGIN - 28;
      return;
    }

    if (!logo) throw new Error('The STS logo is unavailable.');
    const logoScale = Math.min(64 / logo.width, 64 / logo.height);
    const logoWidth = logo.width * logoScale;
    const logoHeight = logo.height * logoScale;
    currentPage.drawImage(logo, {
      x: MARGIN,
      y: PAGE_HEIGHT - MARGIN - logoHeight,
      width: logoWidth,
      height: logoHeight
    });
    currentPage.drawText('FOSU COLLEGE OF EDUCATION', {
      x: MARGIN + 78, y: PAGE_HEIGHT - MARGIN - 15, size: 13, font: bold, color: GREEN
    });
    currentPage.drawText('STS OUT PROGRAMME', {
      x: MARGIN + 78, y: PAGE_HEIGHT - MARGIN - 33, size: 10, font: bold, color: DARK
    });
    currentPage.drawText('OFFICIAL INTRODUCTION LETTER', {
      x: MARGIN + 78, y: PAGE_HEIGHT - MARGIN - 49, size: 8, font: regular, color: DARK
    });
    currentPage.drawLine({
      start: { x: MARGIN, y: PAGE_HEIGHT - MARGIN - 76 },
      end: { x: PAGE_WIDTH - MARGIN, y: PAGE_HEIGHT - MARGIN - 76 },
      thickness: 1,
      color: GREEN
    });
    currentPage.drawText('STS INTRODUCTION LETTER', {
      x: MARGIN, y: PAGE_HEIGHT - MARGIN - 101, size: 13, font: bold, color: GREEN
    });
    currentPage.drawText(`Assigned school: ${pdfSafeText(input.schoolName)}    Level: ${input.level}`, {
      x: MARGIN, y: PAGE_HEIGHT - MARGIN - 121, size: 9, font: regular, color: DARK
    });
    cursorY = PAGE_HEIGHT - MARGIN - 148;
  };

  if (sourceType === 'TEXT') {
    addLetterPage();
    const paragraphs = input.letterText!.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
    for (const paragraph of paragraphs) {
      if (!paragraph.trim()) {
        cursorY -= 8;
        continue;
      }
      const lines = wrapText(paragraph, regular, 10, PAGE_WIDTH - MARGIN * 2);
      for (const line of lines) {
        if (cursorY < MARGIN + 112) {
          addLetterPage(true);
        }
        currentPage.drawText(line, { x: MARGIN, y: cursorY, size: 10, font: regular, color: DARK });
        cursorY -= 14;
      }
      cursorY -= 5;
    }

    if (cursorY < MARGIN + 112) addLetterPage(true);
    cursorY -= 8;
    currentPage.drawLine({
      start: { x: MARGIN, y: cursorY - 38 },
      end: { x: MARGIN + 190, y: cursorY - 38 },
      thickness: 0.8,
      color: DARK
    });
    currentPage.drawText('Signature', { x: MARGIN, y: cursorY - 52, size: 8, font: regular, color: DARK });
    if (input.signatoryName?.trim()) {
      currentPage.drawText(pdfSafeText(input.signatoryName), { x: MARGIN, y: cursorY - 70, size: 9, font: bold, color: DARK });
    }
    if (input.signatoryDesignation?.trim()) {
      currentPage.drawText(pdfSafeText(input.signatoryDesignation), { x: MARGIN, y: cursorY - 84, size: 8, font: regular, color: DARK });
    }
  }

  const drawTableHeader = () => {
    const headerHeight = 22;
    currentPage.drawRectangle({ x: MARGIN, y: cursorY - headerHeight, width: TABLE_WIDTH, height: headerHeight, color: GREEN });
    const labels = ['No.', 'Student Name', 'Programme', 'Index Number'];
    let x = MARGIN;
    labels.forEach((label, index) => {
      currentPage.drawText(label, { x: x + 5, y: cursorY - 15, size: 8, font: bold, color: rgb(1, 1, 1) });
      x += COLUMN_WIDTHS[index];
    });
    cursorY -= headerHeight;
  };

  const addChecklistPage = () => {
    currentPage = document.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
    pages.push(currentPage);
    cursorY = PAGE_HEIGHT - MARGIN;
    currentPage.drawText('STS STUDENT MEMBERS ASSIGNED TO THIS SCHOOL', {
      x: MARGIN, y: cursorY - 14, size: 12, font: bold, color: GREEN
    });
    cursorY -= 34;
    currentPage.drawText(`School: ${pdfSafeText(input.schoolName)}`, { x: MARGIN, y: cursorY, size: 9, font: bold, color: DARK });
    currentPage.drawText(`Level: ${input.level}`, { x: PAGE_WIDTH - MARGIN - 75, y: cursorY, size: 9, font: bold, color: DARK });
    cursorY -= 14;
    currentPage.drawLine({ start: { x: MARGIN, y: cursorY }, end: { x: MARGIN + TABLE_WIDTH, y: cursorY }, thickness: 0.8, color: BORDER });
    cursorY -= 8;
    drawTableHeader();
  };

  addChecklistPage();
  input.students.forEach((student, index) => {
    const values = [String(index + 1), student.fullName, student.programmeName, student.indexNumber];
    const lines = values.map((value, column) => wrapText(value, regular, 8, COLUMN_WIDTHS[column] - 10));
    const lineCount = Math.max(...lines.map(columnLines => columnLines.length), 1);
    const rowHeight = Math.max(24, lineCount * 10 + 8);
    if (cursorY - rowHeight < MARGIN + 38) addChecklistPage();

    const rowTop = cursorY;
    const rowBottom = cursorY - rowHeight;
    if (index % 2 === 0) {
      currentPage.drawRectangle({ x: MARGIN, y: rowBottom, width: TABLE_WIDTH, height: rowHeight, color: PALE_GREEN });
    }
    currentPage.drawLine({ start: { x: MARGIN, y: rowBottom }, end: { x: MARGIN + TABLE_WIDTH, y: rowBottom }, thickness: 0.45, color: BORDER });

    let columnX = MARGIN;
    lines.forEach((columnLines, column) => {
      columnLines.forEach((line, lineIndex) => {
        currentPage.drawText(line, { x: columnX + 5, y: rowTop - 13 - lineIndex * 10, size: 8, font: regular, color: DARK });
      });
      columnX += COLUMN_WIDTHS[column];
    });
    cursorY = rowBottom;
  });

  if (cursorY - 20 < MARGIN + 35) addChecklistPage();
  cursorY -= 20;
  currentPage.drawText(`Total students listed: ${input.students.length}`, { x: MARGIN, y: cursorY, size: 9, font: bold, color: GREEN });
  const totalPageCount = document.getPageCount();
  const firstListPage = totalPageCount - pages.length;
  pages.forEach((page, index) => {
    page.drawText(`Page ${firstListPage + index + 1} of ${totalPageCount}`, {
      x: PAGE_WIDTH - MARGIN - 105, y: 24, size: 8, font: regular, color: DARK
    });
  });

  return document.save();
}