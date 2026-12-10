import test from 'node:test';
import assert from 'node:assert/strict';
import { distributeStudents, inferProgrammeCategory } from '../src/utils/studentDistribution';
import { normalizeIndexNumber } from '../src/utils/identityValidation';

test('normalizes imported index numbers regardless of letter case', () => {
  assert.equal(normalizeIndexNumber(' fsce/pri/25/0022 '), 'FSCE/PRI/25/0022');
});

test('infers PRI and JHS categories from index numbers', () => {
  assert.equal(inferProgrammeCategory('FSCE/PRI/25/0022'), 'PRI');
  assert.equal(inferProgrammeCategory('FSCE/JHS/25/0022'), 'JHS');
});

test('does not place JHS student in PRI-only school', () => {
  const result = distributeStudents([
    { fullName: 'JHS Student', indexNumber: 'FSCE/JHS/25/0022', level: 100 }
  ], [
    { id: 'pri', name: 'PRI School', active: true, rules: [{ programmeCategory: 'PRI', level: 100 }] },
  ]);
  assert.equal(result[0].schoolId, undefined);
  assert.equal(result[0].reason, 'No eligible school found');
});

test('balances eligible students and allows 14 per level overflow', () => {
  const schools = [
    { id: 'a', name: 'A', active: true, rules: [{ programmeCategory: 'PRI', level: 100 }] },
    { id: 'b', name: 'B', active: true, rules: [{ programmeCategory: 'PRI', level: 100 }] }
  ];
  const students = Array.from({ length: 28 }, (_, index) => ({
    fullName: `Student ${index + 1}`,
    indexNumber: `FSCE/PRI/25/${String(index + 1).padStart(4, '0')}`,
    level: 100
  }));
  const result = distributeStudents(students, schools);
  const counts = result.reduce<Record<string, number>>((acc, item) => {
    if (item.schoolId) acc[item.schoolId] = (acc[item.schoolId] || 0) + 1;
    return acc;
  }, {});
  assert.equal(counts.a, 14);
  assert.equal(counts.b, 14);
});

test('can distribute imported students across active schools without optional eligibility tables', () => {
  const result = distributeStudents([
    { fullName: 'Imported Student', indexNumber: 'FSCE/PRI/25/0022', level: 100 }
  ], [
    { id: 'a', name: 'A', active: true },
    { id: 'b', name: 'B', active: true }
  ], { ignoreEligibilityRules: true, ignoreCapacity: true });

  assert.ok(['a', 'b'].includes(result[0].schoolId || ''));
});
