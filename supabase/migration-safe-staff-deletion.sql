-- Preserve assessment history while allowing staff and supervisor accounts to be deleted.
alter table public.weekly_report_assessments
  alter column supervisor_id drop not null;
alter table public.weekly_report_assessments
  drop constraint if exists weekly_report_assessments_supervisor_id_fkey;
alter table public.weekly_report_assessments
  add constraint weekly_report_assessments_supervisor_id_fkey
  foreign key (supervisor_id) references public.users(id) on delete set null;

alter table public.supervisor_assessment_submissions
  alter column supervisor_id drop not null;
alter table public.supervisor_assessment_submissions
  drop constraint if exists supervisor_assessment_submissions_supervisor_id_fkey;
alter table public.supervisor_assessment_submissions
  add constraint supervisor_assessment_submissions_supervisor_id_fkey
  foreign key (supervisor_id) references public.users(id) on delete set null;

alter table public.supervisor_assessment_audit
  drop constraint if exists supervisor_assessment_audit_actor_id_fkey;
alter table public.supervisor_assessment_audit
  add constraint supervisor_assessment_audit_actor_id_fkey
  foreign key (actor_id) references public.users(id) on delete set null;

alter table public.users
  alter column promoted_by_id drop not null;
alter table public.users
  drop constraint if exists users_promoted_by_id_fkey;
alter table public.users
  add constraint users_promoted_by_id_fkey
  foreign key (promoted_by_id) references public.users(id) on delete set null;

alter table public.supervisor_school_assignments
  drop constraint if exists supervisor_school_assignments_supervisor_id_fkey;
alter table public.supervisor_school_assignments
  add constraint supervisor_school_assignments_supervisor_id_fkey
  foreign key (supervisor_id) references public.users(id) on delete cascade;

alter table public.presentation_results
  alter column staff_id drop not null;
alter table public.presentation_results
  drop constraint if exists presentation_results_staff_id_fkey;
alter table public.presentation_results
  add constraint presentation_results_staff_id_fkey
  foreign key (staff_id) references public.users(id) on delete set null;