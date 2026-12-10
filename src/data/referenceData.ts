/**
 * STS Management System
 * Client-Side Reference Data (Fallback)
 *
 * Mirrors the server-side INITIAL_DEPARTMENTS / INITIAL_PROGRAMMES so the
 * registration form works even when the backend API (/api/departments-programmes)
 * is unavailable (e.g. Cloud Functions not deployed / Spark plan).
 */

import { Department, Programme } from '../types';

export const FALLBACK_DEPARTMENTS: Department[] = [
  { id: 'dept-1', name: 'Languages', code: 'LNG' },
  { id: 'dept-2', name: 'Mathematics & ICT', code: 'MICT' },
  { id: 'dept-3', name: 'Social Sciences', code: 'SOC' },
  { id: 'dept-4', name: 'Education Studies', code: 'EDS' },
  { id: 'dept-5', name: 'Vocational Skills', code: 'VOC' },
  { id: 'dept-6', name: 'Creative Arts', code: 'CRA' },
  { id: 'dept-7', name: 'Science', code: 'SCI' },
];

export const FALLBACK_PROGRAMMES: Programme[] = [
  { id: 'prog-1', departmentId: 'dept-1', name: 'English Literacy & Ghanaian Language', code: 'EL-GL' },
  { id: 'prog-2', departmentId: 'dept-1', name: 'English Literacy & Performing Arts', code: 'EL-PA' },
  { id: 'prog-3', departmentId: 'dept-1', name: 'English Literacy & Physical Education', code: 'EL-PE' },
  { id: 'prog-4', departmentId: 'dept-1', name: 'English Literacy & R.M.E', code: 'EL-RM' },
  { id: 'prog-5', departmentId: 'dept-1', name: 'English Literacy & Social Studies', code: 'EL-SS' },
  { id: 'prog-6', departmentId: 'dept-1', name: 'French & English Literacy', code: 'FR-EL' },
  { id: 'prog-7', departmentId: 'dept-1', name: 'French & Ghanaian Language', code: 'FR-GL' },
  { id: 'prog-8', departmentId: 'dept-1', name: 'French & R.M.E', code: 'FR-RM' },
  { id: 'prog-9', departmentId: 'dept-1', name: 'French & Social Studies', code: 'FR-SS' },
  { id: 'prog-10', departmentId: 'dept-1', name: 'Ghanaian Language & English Literacy', code: 'GL-EL' },
  { id: 'prog-11', departmentId: 'dept-1', name: 'Ghanaian Language & Performing Arts', code: 'GL-PA' },
  { id: 'prog-12', departmentId: 'dept-1', name: 'Ghanaian Language & Physical Education', code: 'GL-PE' },
  { id: 'prog-13', departmentId: 'dept-1', name: 'Ghanaian Language & R.M.E', code: 'GL-RM' },
  { id: 'prog-14', departmentId: 'dept-1', name: 'Ghanaian Language & Social Studies', code: 'GL-SS' },

  { id: 'prog-15', departmentId: 'dept-2', name: 'I.C.T & Mathematics', code: 'ICT-MA' },
  { id: 'prog-16', departmentId: 'dept-2', name: 'I.C.T & Science', code: 'ICT-SC' },
  { id: 'prog-17', departmentId: 'dept-2', name: 'I.C.T & Technical Skills', code: 'ICT-TS' },
  { id: 'prog-18', departmentId: 'dept-2', name: 'Mathematics & I.C.T', code: 'MA-ICT' },
  { id: 'prog-19', departmentId: 'dept-2', name: 'Mathematics & Science', code: 'MA-SC' },
  { id: 'prog-20', departmentId: 'dept-2', name: 'Mathematics & Technical Skills', code: 'MA-TS' },
  { id: 'prog-21', departmentId: 'dept-7', name: 'Science & I.C.T', code: 'SC-ICT' },
  { id: 'prog-22', departmentId: 'dept-7', name: 'Science & Mathematics', code: 'SC-MA' },
  { id: 'prog-23', departmentId: 'dept-7', name: 'Science & Technical Skills', code: 'SC-TS' },
  { id: 'prog-24', departmentId: 'dept-5', name: 'Technical Skills & I.C.T', code: 'TS-ICT' },
  { id: 'prog-25', departmentId: 'dept-5', name: 'Technical Skills & Mathematics', code: 'TS-MA' },
  { id: 'prog-26', departmentId: 'dept-5', name: 'Technical Skills & Science', code: 'TS-SC' },
  { id: 'prog-27', departmentId: 'dept-5', name: 'Technical Skills & Visual Arts', code: 'TS-VA' },
  { id: 'prog-28', departmentId: 'dept-6', name: 'Visual Arts & I.C.T', code: 'VA-ICT' },
  { id: 'prog-29', departmentId: 'dept-6', name: 'Visual Arts & Mathematics', code: 'VA-MA' },
  { id: 'prog-30', departmentId: 'dept-6', name: 'Visual Arts & Science', code: 'VA-SC' },
  { id: 'prog-31', departmentId: 'dept-6', name: 'Visual Arts & Technical Skills', code: 'VA-TS' },

  { id: 'prog-32', departmentId: 'dept-3', name: 'R.M.E & English Literacy', code: 'RM-EL' },
  { id: 'prog-33', departmentId: 'dept-3', name: 'R.M.E & Ghanaian Language', code: 'RM-GL' },
  { id: 'prog-34', departmentId: 'dept-3', name: 'R.M.E', code: 'RME' },
  { id: 'prog-35', departmentId: 'dept-3', name: 'R.M.E & Physical Education', code: 'RM-PE' },
  { id: 'prog-36', departmentId: 'dept-3', name: 'R.M.E & Social Studies', code: 'RM-SS' },
  { id: 'prog-37', departmentId: 'dept-3', name: 'Social Studies & English Literacy', code: 'SS-EL' },
  { id: 'prog-38', departmentId: 'dept-3', name: 'Social Studies & Ghanaian Language', code: 'SS-GL' },
  { id: 'prog-39', departmentId: 'dept-3', name: 'Social Studies & Performing Arts', code: 'SS-PA' },
  { id: 'prog-40', departmentId: 'dept-3', name: 'Social Studies & Physical Education', code: 'SS-PE' },
  { id: 'prog-41', departmentId: 'dept-3', name: 'Social Studies & R.M.E', code: 'SS-RM' },

  { id: 'prog-42', departmentId: 'dept-7', name: 'Agricultural Science & I.C.T', code: 'AS-ICT' },
  { id: 'prog-43', departmentId: 'dept-7', name: 'Agricultural Science & Mathematics', code: 'AS-MA' },
  { id: 'prog-44', departmentId: 'dept-7', name: 'Agricultural Science & Technical Skills', code: 'AS-TS' },
  { id: 'prog-45', departmentId: 'dept-5', name: 'Home Economics', code: 'HE' },

  { id: 'prog-46', departmentId: 'dept-6', name: 'Performing Arts & English Literacy', code: 'PA-EL' },
  { id: 'prog-47', departmentId: 'dept-6', name: 'Performing Arts & Ghanaian Language', code: 'PA-GL' },
  { id: 'prog-48', departmentId: 'dept-6', name: 'Performing Arts & Physical Education', code: 'PA-PE' },
  { id: 'prog-49', departmentId: 'dept-6', name: 'Performing Arts & R.M.E', code: 'PA-RM' },
  { id: 'prog-50', departmentId: 'dept-6', name: 'Performing Arts & Social Studies', code: 'PA-SS' },
  { id: 'prog-51', departmentId: 'dept-7', name: 'Physical Education & English Literacy', code: 'PE-EL' },
  { id: 'prog-52', departmentId: 'dept-7', name: 'Physical Education & Ghanaian Language', code: 'PE-GL' },
  { id: 'prog-53', departmentId: 'dept-7', name: 'Physical Education & Performing Arts', code: 'PE-PA' },
  { id: 'prog-54', departmentId: 'dept-7', name: 'Physical Education & R.M.E', code: 'PE-RM' },
  { id: 'prog-55', departmentId: 'dept-7', name: 'Physical Education & Social Studies', code: 'PE-SS' },
];

