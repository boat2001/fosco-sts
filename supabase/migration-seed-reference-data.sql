insert into public.departments (id, name, code) values
  ('dept-1', 'Languages', 'LNG'),
  ('dept-2', 'Mathematics & ICT', 'MICT'),
  ('dept-3', 'Social Sciences', 'SOC'),
  ('dept-4', 'Education Studies', 'EDS'),
  ('dept-5', 'Vocational Skills', 'VOC'),
  ('dept-6', 'Creative Arts', 'CRA'),
  ('dept-7', 'Science', 'SCI')
on conflict (id) do update set
  name = excluded.name,
  code = excluded.code;

insert into public.programmes (id, department_id, name, code) values
 
  ('prog-1', 'dept-1', 'English Literacy & Ghanaian Language', 'EL-GL'),
  ('prog-2', 'dept-1', 'English Literacy & Performing Arts', 'EL-PA'),
  ('prog-3', 'dept-1', 'English Literacy & Physical Education', 'EL-PE'),
  ('prog-4', 'dept-1', 'English Literacy & R.M.E', 'EL-RM'),
  ('prog-5', 'dept-1', 'English Literacy & Social Studies', 'EL-SS'),
  ('prog-6', 'dept-1', 'French & English Literacy', 'FR-EL'),
  ('prog-7', 'dept-1', 'French & Ghanaian Language', 'FR-GL'),
  ('prog-8', 'dept-1', 'French & R.M.E', 'FR-RM'),
  ('prog-9', 'dept-1', 'French & Social Studies', 'FR-SS'),
  ('prog-10', 'dept-1', 'Ghanaian Language & English Literacy', 'GL-EL'),
  ('prog-11', 'dept-1', 'Ghanaian Language & Performing Arts', 'GL-PA'),
  ('prog-12', 'dept-1', 'Ghanaian Language & Physical Education', 'GL-PE'),
  ('prog-13', 'dept-1', 'Ghanaian Language & R.M.E', 'GL-RM'),
  ('prog-14', 'dept-1', 'Ghanaian Language & Social Studies', 'GL-SS'),

  ('prog-15', 'dept-2', 'I.C.T & Mathematics', 'ICT-MA'),
  ('prog-16', 'dept-2', 'I.C.T & Science', 'ICT-SC'),
  ('prog-17', 'dept-2', 'I.C.T & Technical Skills', 'ICT-TS'),
  ('prog-18', 'dept-2', 'Mathematics & I.C.T', 'MA-ICT'),
  ('prog-19', 'dept-2', 'Mathematics & Science', 'MA-SC'),
  ('prog-20', 'dept-2', 'Mathematics & Technical Skills', 'MA-TS'),
  ('prog-21', 'dept-7', 'Science & I.C.T', 'SC-ICT'),
  ('prog-22', 'dept-7', 'Science & Mathematics', 'SC-MA'),
  ('prog-23', 'dept-7', 'Science & Technical Skills', 'SC-TS'),
  ('prog-24', 'dept-5', 'Technical Skills & I.C.T', 'TS-ICT'),
  ('prog-25', 'dept-5', 'Technical Skills & Mathematics', 'TS-MA'),
  ('prog-26', 'dept-5', 'Technical Skills & Science', 'TS-SC'),
  ('prog-27', 'dept-5', 'Technical Skills & Visual Arts', 'TS-VA'),
  ('prog-28', 'dept-6', 'Visual Arts & I.C.T', 'VA-ICT'),
  ('prog-29', 'dept-6', 'Visual Arts & Mathematics', 'VA-MA'),
  ('prog-30', 'dept-6', 'Visual Arts & Science', 'VA-SC'),
  ('prog-31', 'dept-6', 'Visual Arts & Technical Skills', 'VA-TS'),

 
  ('prog-32', 'dept-3', 'R.M.E & English Literacy', 'RM-EL'),
  ('prog-33', 'dept-3', 'R.M.E & Ghanaian Language', 'RM-GL'),
  ('prog-34', 'dept-3', 'R.M.E', 'RME'),
  ('prog-35', 'dept-3', 'R.M.E & Physical Education', 'RM-PE'),
  ('prog-36', 'dept-3', 'R.M.E & Social Studies', 'RM-SS'),
  ('prog-37', 'dept-3', 'Social Studies & English Literacy', 'SS-EL'),
  ('prog-38', 'dept-3', 'Social Studies & Ghanaian Language', 'SS-GL'),
  ('prog-39', 'dept-3', 'Social Studies & Performing Arts', 'SS-PA'),
  ('prog-40', 'dept-3', 'Social Studies & Physical Education', 'SS-PE'),
  ('prog-41', 'dept-3', 'Social Studies & R.M.E', 'SS-RM'),

  
  ('prog-42', 'dept-7', 'Agricultural Science & I.C.T', 'AS-ICT'),
  ('prog-43', 'dept-7', 'Agricultural Science & Mathematics', 'AS-MA'),
  ('prog-44', 'dept-7', 'Agricultural Science & Technical Skills', 'AS-TS'),
  ('prog-45', 'dept-5', 'Home Economics', 'HE'),

  
  ('prog-46', 'dept-6', 'Performing Arts & English Literacy', 'PA-EL'),
  ('prog-47', 'dept-6', 'Performing Arts & Ghanaian Language', 'PA-GL'),
  ('prog-48', 'dept-6', 'Performing Arts & Physical Education', 'PA-PE'),
  ('prog-49', 'dept-6', 'Performing Arts & R.M.E', 'PA-RM'),
  ('prog-50', 'dept-6', 'Performing Arts & Social Studies', 'PA-SS'),
  ('prog-51', 'dept-7', 'Physical Education & English Literacy', 'PE-EL'),
  ('prog-52', 'dept-7', 'Physical Education & Ghanaian Language', 'PE-GL'),
  ('prog-53', 'dept-7', 'Physical Education & Performing Arts', 'PE-PA'),
  ('prog-54', 'dept-7', 'Physical Education & R.M.E', 'PE-RM'),
  ('prog-55', 'dept-7', 'Physical Education & Social Studies', 'PE-SS')
on conflict (id) do update set
  department_id = excluded.department_id,
  name = excluded.name,
  code = excluded.code;

