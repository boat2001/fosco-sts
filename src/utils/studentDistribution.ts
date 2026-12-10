import { normalizeIndexNumber } from './identityValidation';

export interface DistributionSchool {
  id: string;
  name: string;
  active?: boolean;
  rules?: Array<{ programmeCategory?: string; programmeId?: string; programmeName?: string; level?: number }>; 
  levelCapacity?: Record<number, { minimumCapacity?: number; overflowCapacity?: number; capacity?: number }>;
  currentLevelCounts?: Record<number, number>;
}

export interface DistributionStudent {
  fullName: string;
  indexNumber: string;
  departmentName?: string;
  programmeName?: string;
  programmeId?: string;
  programmeCategory?: string;
  gender?: 'Male' | 'Female' | null;
  level?: number;
}

export interface DistributionResult {
  student: DistributionStudent;
  schoolId?: string;
  schoolName?: string;
  reason?: string;
}

export function inferProgrammeCategory(indexNumber: string): string | undefined {
  const normalized = normalizeIndexNumber(indexNumber);
  const segments = normalized.split('/').filter(Boolean);
  if (segments.length < 3) return undefined;
  return segments[1]?.trim().toUpperCase() || undefined;
}

export function distributeStudents(
  students: DistributionStudent[],
  schools: DistributionSchool[],
  options: { ignoreEligibilityRules?: boolean; ignoreCapacity?: boolean } = {}
): DistributionResult[] {
  const counts = new Map<string, Record<number, number>>(
    schools.map(school => [school.id, { ...(school.currentLevelCounts || {}) }])
  );

  return students.map(student => {
    const indexCategory = inferProgrammeCategory(student.indexNumber);
    const category = (student.programmeCategory || indexCategory || '').trim().toUpperCase();
    const level = Number(student.level);
    const name = student.fullName.trim();

    if (!name) return { student, reason: 'Missing student name' };
    if (!normalizeIndexNumber(student.indexNumber)) return { student, reason: 'Invalid Index Number' };
    if (!category) return { student, reason: 'Missing programme category' };
    if (![100, 200, 300, 400].includes(level)) return { student, reason: 'Missing or invalid level' };

    const eligible = schools.filter(school => {
      if (school.active === false) return false;
      if (options.ignoreEligibilityRules) return true;
      if (!school.rules?.length) return false;
      return school.rules.some(rule => {
        if (!rule || (rule.level && Number(rule.level) !== level)) return false;
        const categoryMatch = !rule.programmeCategory || rule.programmeCategory.trim().toUpperCase() === category;
        const programmeMatch = !rule.programmeId && !rule.programmeName || (
          (!rule.programmeId || rule.programmeId === student.programmeId) &&
          (!rule.programmeName || rule.programmeName.trim().toLowerCase() === (student.programmeName || '').trim().toLowerCase())
        );
        return categoryMatch && programmeMatch;
      });
    });

    if (!eligible.length) return { student, reason: 'No eligible school found' };

    const available = eligible
      .map(school => {
        const schoolCounts = counts.get(school.id) || {};
        const assignedCount = schoolCounts[level] || 0;
        const levelRule = school.levelCapacity?.[level];
        const minimum = levelRule?.minimumCapacity ?? 13;
        const overflow = levelRule?.overflowCapacity ?? 14;
        const configured = levelRule?.capacity;
        const limit = options.ignoreCapacity ? Number.POSITIVE_INFINITY : configured ?? (assignedCount >= minimum ? overflow : minimum);
        return { school, assignedCount, limit };
      })
      .filter(entry => entry.assignedCount < entry.limit)
      .sort((a, b) => a.assignedCount - b.assignedCount || a.school.name.localeCompare(b.school.name));

    if (!available.length) return { student, reason: 'School capacity reached' };

    const chosen = available[0].school;
    const schoolCounts = counts.get(chosen.id) || {};
    schoolCounts[level] = (schoolCounts[level] || 0) + 1;
    counts.set(chosen.id, schoolCounts);

    return { student, schoolId: chosen.id, schoolName: chosen.name };
  });
}
