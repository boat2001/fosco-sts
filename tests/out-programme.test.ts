import test from 'node:test';
import assert from 'node:assert/strict';
import { getOutProgrammeAvailability, getOutProgrammeCategory, OutProgrammeSchoolControl } from '../src/utils/outProgramme';

const control: OutProgrammeSchoolControl = {
  schoolId: 'school-1',
  capacityJhs: 2,
  capacityPri: 1,
  allowedProgrammeIds: ['programme-1'],
  locked: false
};

test('identifies JHS and PRI students from normalized index numbers', () => {
  assert.equal(getOutProgrammeCategory('fsce/jhs/25/0022'), 'JHS');
  assert.equal(getOutProgrammeCategory('FSCE/PRI/25/0022'), 'PRI');
  assert.equal(getOutProgrammeCategory('invalid'), null);
});

test('uses the matching JHS or PRI capacity and rejects a full school', () => {
  assert.deepEqual(getOutProgrammeAvailability({ control, indexNumber: 'FSCE/JHS/25/0022', programmeId: 'programme-1', assignedCount: 1 }), {
    available: true,
    capacity: 2,
    remaining: 1
  });
  assert.equal(getOutProgrammeAvailability({ control, indexNumber: 'FSCE/PRI/25/0022', programmeId: 'programme-1', assignedCount: 1 }).reason, 'FULL');
});

test('rejects locked schools and programmes the administrator did not allow', () => {
  assert.equal(getOutProgrammeAvailability({ control: { ...control, locked: true }, indexNumber: 'FSCE/JHS/25/0022', programmeId: 'programme-1', assignedCount: 0 }).reason, 'LOCKED');
  assert.equal(getOutProgrammeAvailability({ control, indexNumber: 'FSCE/JHS/25/0022', programmeId: 'programme-2', assignedCount: 0 }).reason, 'PROGRAMME_NOT_ALLOWED');
});