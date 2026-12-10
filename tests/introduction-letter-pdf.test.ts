import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { describe, it } from 'node:test';
import { PDFDocument } from 'pdf-lib';
import { createIntroductionLetterPdf } from '../src/utils/introductionLetterPdf';

describe('STS introduction letter PDF assembly', () => {
  it('generates an A4 headed letter and paginates a long printable checklist', async () => {
    const students = Array.from({ length: 115 }, (_, index) => ({
      fullName: `Student ${index + 1} with a longer full name`,
      programmeName: 'English Literacy and Ghanaian Language',
      indexNumber: `FSCE/JHS/26/${String(index + 1).padStart(4, '0')}`
    }));

    const logoBytes = new Uint8Array(await readFile('public/logo.png'));
    const output = await createIntroductionLetterPdf({
      letterText: 'Approved official letter wording\n\nPlease receive the assigned STS mentees.',
      sourceType: 'TEXT',
      schoolName: 'Assigned School',
      level: 100,
      students,
      logoBytes,
      signatoryName: 'Approved Coordinator',
      signatoryDesignation: 'STS Coordinator'
    });
    const document = await PDFDocument.load(output);
    assert.ok(document.getPageCount() > 3, 'long checklist should continue onto multiple A4 pages after the letter');
    assert.equal(document.getPage(0).getWidth(), 595.28);
    assert.equal(document.getPage(0).getHeight(), 841.89);
  });

  it('creates a checklist page and total for an empty assigned cohort', async () => {
    const logoBytes = new Uint8Array(await readFile('public/logo.png'));
    const output = await createIntroductionLetterPdf({
      letterText: 'Approved text',
      sourceType: 'TEXT',
      schoolName: 'Assigned School',
      level: 200,
      students: [],
      logoBytes
    });
    const document = await PDFDocument.load(output);
    assert.equal(document.getPageCount(), 2);
  });
});