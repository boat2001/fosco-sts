/**
 * STS Management System
 * Works out which FOSCO department a student belongs to from whatever is on their
 * record. Bulk-imported students only carry free text from the spreadsheet (no ids),
 * so names are matched loosely: case, "&" vs "and", dotted abbreviations (I.C.T),
 * B.Ed./JHS/Primary prefixes, subject keywords, and the pre-2026 department names.
 */

import { FALLBACK_DEPARTMENTS, FALLBACK_PROGRAMMES } from '../data/referenceData';

type StudentDepartmentFields = {
  programmeId?: string | null;
  programmeName?: string | null;
  departmentId?: string | null;
  departmentName?: string | null;
};

const normalize = (value: string) =>
  value
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/\./g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\b(bed|b ed|bachelor of education|in|jhs|junior high( school)?|primary|upper primary|early grade|education programme)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const programmeById = new Map(FALLBACK_PROGRAMMES.map(p => [p.id, p.departmentId]));
const programmeByName = new Map(FALLBACK_PROGRAMMES.map(p => [normalize(p.name), p.departmentId]));
const knownDepartmentIds = new Set(FALLBACK_DEPARTMENTS.map(d => d.id));

/** Department of the first (major) subject in a programme name. */
const SUBJECT_KEYWORDS: Array<[RegExp, string]> = [
  [/^(english|french|ghanaian|language|literacy)/, 'dept-1'],
  [/^(ict|information|computing|computer|math)/, 'dept-2'],
  [/^(rme|religious|social studies)/, 'dept-3'],
  [/^(technical|home economics|vocational)/, 'dept-5'],
  [/^(visual art|performing art|creative art|music|art\b)/, 'dept-6'],
  [/^(science|integrated science|agric|physical education|pe\b)/, 'dept-7']
];

const DEPARTMENT_NAME_ALIASES: Array<[RegExp, string]> = [
  [/^languages?$/, 'dept-1'],
  [/^(mathematics and ict|maths? and ict|mathematics|ict)$/, 'dept-2'],
  [/^social sciences?( and humanities)?$/, 'dept-3'],
  [/^(education studies|education and pedagogy|education|pedagogy)$/, 'dept-4'],
  [/^vocational( skills)?$/, 'dept-5'],
  [/^(creative arts|creative and performing arts)$/, 'dept-6'],
  [/^sciences?$/, 'dept-7']
];

export function resolveDepartmentId(student: StudentDepartmentFields): string | null {
  if (student.programmeId && programmeById.has(student.programmeId)) {
    return programmeById.get(student.programmeId)!;
  }

  if (student.programmeName?.trim()) {
    const name = normalize(student.programmeName);
    const exact = programmeByName.get(name);
    if (exact) return exact;
    const firstSubject = name.split(/ and | with |\//)[0].trim();
    for (const [pattern, departmentId] of SUBJECT_KEYWORDS) {
      if (pattern.test(firstSubject)) return departmentId;
    }
  }

  if (student.departmentName?.trim()) {
    const name = normalize(student.departmentName.replace(/^department of /i, ''));
    for (const [pattern, departmentId] of DEPARTMENT_NAME_ALIASES) {
      if (pattern.test(name)) return departmentId;
    }
  }

  if (student.departmentId && knownDepartmentIds.has(student.departmentId)) {
    return student.departmentId;
  }

  return null;
}
