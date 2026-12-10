-- STS Management System
-- Align departments with Foso College of Education's current academic departments
-- (Science, Languages, Creative Arts, Social Sciences, Vocational Skills,
--  Education Studies, Mathematics & ICT) and move programmes to match.
--
-- Department ids dept-1..dept-6 are kept so existing references stay valid;
-- dept-7 (Science) is new. Programmes are filed by their first subject.
-- Historical records (programme_history, student_assignments) are left untouched.
-- Safe to run more than once.

begin;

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

-- Re-file programmes by the first subject in their code (e.g. 'PE-EL' -> PE).
update public.programmes set department_id = case split_part(code, '-', 1)
    when 'EL'  then 'dept-1'
    when 'FR'  then 'dept-1'
    when 'GL'  then 'dept-1'
    when 'ICT' then 'dept-2'
    when 'MA'  then 'dept-2'
    when 'RM'  then 'dept-3'
    when 'RME' then 'dept-3'
    when 'SS'  then 'dept-3'
    when 'TS'  then 'dept-5'
    when 'HE'  then 'dept-5'
    when 'VA'  then 'dept-6'
    when 'PA'  then 'dept-6'
    when 'SC'  then 'dept-7'
    when 'AS'  then 'dept-7'
    when 'PE'  then 'dept-7'
    else department_id
  end;

-- Keep each user's department in step with their programme.
update public.users u
set department_id = p.department_id,
    department_name = d.name
from public.programmes p
join public.departments d on d.id = p.department_id
where u.programme_id = p.id
  and (u.department_id is distinct from p.department_id or u.department_name is distinct from d.name);

-- Users without a programme: refresh the display name for their department id.
update public.users u
set department_name = d.name
from public.departments d
where u.programme_id is null
  and u.department_id = d.id
  and u.department_name is distinct from d.name;

-- Schools keep their department id; refresh the stored display name.
update public.schools s
set department_name = d.name
from public.departments d
where s.department_id = d.id
  and s.department_name is distinct from d.name;

commit;
