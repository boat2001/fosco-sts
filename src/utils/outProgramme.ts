import { normalizeIndexNumber } from './identityValidation';

export type OutProgrammeCategory = 'JHS' | 'PRI';

export interface OutProgrammeSchoolControl {
  schoolId: string;
  capacityJhs: number;
  capacityPri: number;
  allowedProgrammeIds: string[];
  locked: boolean;
}

export type OutProgrammeAvailabilityReason = 'LOCKED' | 'FULL' | 'PROGRAMME_NOT_ALLOWED' | 'INVALID_CATEGORY';

export function getOutProgrammeCategory(indexNumber?: string): OutProgrammeCategory | null {
  const normalized = normalizeIndexNumber(indexNumber);
  if (!normalized) return null;
  const category = normalized.split('/')[1];
  return category === 'JHS' || category === 'PRI' ? category : null;
}

export function getOutProgrammeAvailability(input: {
  control: OutProgrammeSchoolControl;
  indexNumber?: string;
  programmeId?: string;
  assignedCount: number;
}): { available: boolean; capacity: number; remaining: number; reason?: OutProgrammeAvailabilityReason } {
  const category = getOutProgrammeCategory(input.indexNumber);
  const capacity = category === 'JHS' ? input.control.capacityJhs : category === 'PRI' ? input.control.capacityPri : 0;
  const remaining = Math.max(0, capacity - input.assignedCount);

  if (!category) return { available: false, capacity, remaining, reason: 'INVALID_CATEGORY' };
  if (input.control.locked) return { available: false, capacity, remaining, reason: 'LOCKED' };
  if (!input.programmeId || !input.control.allowedProgrammeIds.includes(input.programmeId)) {
    return { available: false, capacity, remaining, reason: 'PROGRAMME_NOT_ALLOWED' };
  }
  if (remaining === 0) return { available: false, capacity, remaining, reason: 'FULL' };
  return { available: true, capacity, remaining };
}