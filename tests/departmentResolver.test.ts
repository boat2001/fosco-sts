import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { resolveDepartmentId } from '../src/utils/departmentResolver';

describe('resolveDepartmentId', () => {
  it('uses the programme id when it is known', () => {
    assert.equal(resolveDepartmentId({ programmeId: 'prog-51' }), 'dept-7'); // PE & English Literacy -> Science
  });

  it('matches spreadsheet programme text loosely', () => {
    assert.equal(resolveDepartmentId({ programmeName: 'Mathematics and I.C.T' }), 'dept-2');
    assert.equal(resolveDepartmentId({ programmeName: 'B.Ed JHS - French & Social Studies' }), 'dept-1');
    assert.equal(resolveDepartmentId({ programmeName: 'Agricultural Science & Mathematics' }), 'dept-7');
    assert.equal(resolveDepartmentId({ programmeName: 'Home Economics' }), 'dept-5');
    assert.equal(resolveDepartmentId({ programmeName: 'Visual Arts and Science' }), 'dept-6');
    assert.equal(resolveDepartmentId({ programmeName: 'Social Studies & R.M.E' }), 'dept-3');
  });

  it('falls back to department names, including the old ones', () => {
    assert.equal(resolveDepartmentId({ departmentName: 'Creative & Performing Arts' }), 'dept-6');
    assert.equal(resolveDepartmentId({ departmentName: 'Department of Science' }), 'dept-7');
    assert.equal(resolveDepartmentId({ departmentName: 'Education & Pedagogy' }), 'dept-4');
  });

  it('returns null when nothing identifies a department', () => {
    assert.equal(resolveDepartmentId({}), null);
    assert.equal(resolveDepartmentId({ programmeName: 'JHS' }), null);
  });
});
