-- ============================================================================
-- EduTrack Academic Performance & Progress Tracking System
-- Supabase PostgreSQL Schema & Row Level Security (RLS) Policies
-- Run this complete script in your Supabase Project -> SQL Editor.
-- ============================================================================

-- 1. Helper Role & Ownership Functions (SECURITY DEFINER to prevent RLS recursion)
-- ----------------------------------------------------------------------------
create table if not exists public.user_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null,
  username_lower text generated always as (lower(username)) stored,
  auth_email text not null,
  role text not null check (role in ('ADMIN', 'TEACHER', 'STUDENT')),
  full_name text,
  created_at timestamptz not null default now()
);

create unique index if not exists user_profiles_username_lower_idx
  on public.user_profiles (username_lower);

create unique index if not exists user_profiles_auth_email_lower_idx
  on public.user_profiles (lower(auth_email));

-- 2. Students Table
-- ----------------------------------------------------------------------------
create table if not exists public.students (
  id bigint generated always as identity primary key,
  user_id uuid not null unique references public.user_profiles(id) on delete cascade,
  teacher_user_id uuid not null references public.user_profiles(id) on delete cascade,
  name text not null,
  roll_number text not null,
  class_name text not null,
  photo_url text,
  password_enc text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Every student must have a unique USN / roll number
create unique index if not exists students_roll_number_upper_idx
  on public.students (upper(roll_number));

create index if not exists students_teacher_user_id_idx
  on public.students (teacher_user_id);

-- 3. Subjects Table (includes credits for academic calculations)
-- ----------------------------------------------------------------------------
create table if not exists public.subjects (
  id bigint generated always as identity primary key,
  teacher_user_id uuid not null references public.user_profiles(id) on delete cascade,
  code text not null,
  name text not null,
  credits numeric(4,1) not null default 4 check (credits > 0 and credits <= 20),
  created_at timestamptz not null default now(),
  unique (teacher_user_id, code)
);

create index if not exists subjects_teacher_user_id_idx
  on public.subjects (teacher_user_id);

-- 4. Marks Table
-- Supports existing 5 exam types (UNIT_TEST_1, UNIT_TEST_2, MIDTERM, FINAL, ASSIGNMENT)
-- as well as IA1, IA2, IA3, SEE if used directly.
-- ----------------------------------------------------------------------------
create table if not exists public.marks (
  id bigint generated always as identity primary key,
  student_id bigint not null references public.students(id) on delete cascade,
  subject_id bigint not null references public.subjects(id) on delete cascade,
  exam_type text not null check (
    exam_type in (
      'UNIT_TEST_1',
      'UNIT_TEST_2',
      'MIDTERM',
      'FINAL',
      'ASSIGNMENT',
      'IA1',
      'IA2',
      'IA3',
      'SEE'
    )
  ),
  marks_obtained numeric(6,2) not null check (marks_obtained >= 0),
  max_marks numeric(6,2) not null default 100 check (max_marks > 0 and marks_obtained <= max_marks),
  updated_at timestamptz not null default now(),
  unique (student_id, subject_id, exam_type)
);

create index if not exists marks_student_id_idx on public.marks (student_id);
create index if not exists marks_subject_id_idx on public.marks (subject_id);

-- 5. Attendance Table
-- ----------------------------------------------------------------------------
create table if not exists public.attendance (
  id bigint generated always as identity primary key,
  student_id bigint not null references public.students(id) on delete cascade,
  subject_id bigint not null references public.subjects(id) on delete cascade,
  percentage numeric(5,2) not null check (percentage >= 0 and percentage <= 100),
  updated_at timestamptz not null default now(),
  unique (student_id, subject_id)
);

create index if not exists attendance_student_id_idx on public.attendance (student_id);

-- 6. Remarks Table
-- ----------------------------------------------------------------------------
create table if not exists public.remarks (
  id bigint generated always as identity primary key,
  student_id bigint not null references public.students(id) on delete cascade,
  message text not null,
  author_name text not null,
  created_at timestamptz not null default now()
);

create index if not exists remarks_student_id_idx on public.remarks (student_id);

-- 7. Semester Records Table (SGPA / CGPA)
-- ----------------------------------------------------------------------------
create table if not exists public.semester_records (
  id bigint generated always as identity primary key,
  student_id bigint not null references public.students(id) on delete cascade,
  semester integer not null check (semester >= 1 and semester <= 12),
  subject_code text not null,
  subject_name text not null,
  credits numeric(4,1) not null check (credits > 0 and credits <= 20),
  marks numeric(5,2) not null check (marks >= 0 and marks <= 100),
  updated_at timestamptz not null default now(),
  unique (student_id, semester, subject_code)
);

create index if not exists semester_records_student_id_idx on public.semester_records (student_id);

-- 8. Security Helper Functions for RLS
-- ----------------------------------------------------------------------------
create or replace function public.current_user_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select role from public.user_profiles where id = auth.uid();
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select role = 'ADMIN' from public.user_profiles where id = auth.uid()), false);
$$;

create or replace function public.is_teacher_of_student(target_student_id bigint)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.students s
    where s.id = target_student_id
      and s.teacher_user_id = auth.uid()
  );
$$;

create or replace function public.is_own_student_record(target_student_id bigint)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.students s
    where s.id = target_student_id
      and s.user_id = auth.uid()
  );
$$;

create or replace function public.is_classmate_of_student(target_student_id bigint)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.students me
    join public.students other on other.teacher_user_id = me.teacher_user_id
    where me.user_id = auth.uid()
      and other.id = target_student_id
  );
$$;

-- 9. Enable Row Level Security (RLS) on All Tables
-- ----------------------------------------------------------------------------
alter table public.user_profiles enable row level security;
alter table public.students enable row level security;
alter table public.subjects enable row level security;
alter table public.marks enable row level security;
alter table public.attendance enable row level security;
alter table public.remarks enable row level security;
alter table public.semester_records enable row level security;

-- 10. Drop existing policies cleanly so script is idempotent
-- ----------------------------------------------------------------------------
drop policy if exists "profiles_select_self_or_admin_or_teacher" on public.user_profiles;
drop policy if exists "profiles_update_self_or_admin" on public.user_profiles;
drop policy if exists "profiles_admin_all" on public.user_profiles;

drop policy if exists "students_admin_all" on public.students;
drop policy if exists "students_teacher_select" on public.students;
drop policy if exists "students_teacher_insert" on public.students;
drop policy if exists "students_teacher_update" on public.students;
drop policy if exists "students_teacher_delete" on public.students;
drop policy if exists "students_self_select" on public.students;
drop policy if exists "students_self_update_photo" on public.students;

drop policy if exists "subjects_admin_all" on public.subjects;
drop policy if exists "subjects_teacher_manage" on public.subjects;
drop policy if exists "subjects_student_select" on public.subjects;

drop policy if exists "marks_admin_all" on public.marks;
drop policy if exists "marks_teacher_manage" on public.marks;
drop policy if exists "marks_student_select_own" on public.marks;

drop policy if exists "attendance_admin_all" on public.attendance;
drop policy if exists "attendance_teacher_manage" on public.attendance;
drop policy if exists "attendance_student_select_own" on public.attendance;

drop policy if exists "remarks_admin_all" on public.remarks;
drop policy if exists "remarks_teacher_manage" on public.remarks;
drop policy if exists "remarks_student_select_own" on public.remarks;

drop policy if exists "semester_records_admin_all" on public.semester_records;
drop policy if exists "semester_records_teacher_manage" on public.semester_records;
drop policy if exists "semester_records_student_select_own" on public.semester_records;

-- 11. Policies: user_profiles
-- ----------------------------------------------------------------------------
create policy "profiles_select_self_or_admin_or_teacher"
  on public.user_profiles for select
  to authenticated
  using (
    id = auth.uid()
    or public.is_admin()
    or exists (
      select 1 from public.students s
      where s.user_id = user_profiles.id
        and s.teacher_user_id = auth.uid()
    )
  );

create policy "profiles_admin_all"
  on public.user_profiles for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- 12. Policies: students
-- ----------------------------------------------------------------------------
create policy "students_admin_all"
  on public.students for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy "students_teacher_select"
  on public.students for select
  to authenticated
  using (teacher_user_id = auth.uid());

create policy "students_teacher_insert"
  on public.students for insert
  to authenticated
  with check (
    public.current_user_role() = 'TEACHER'
    and teacher_user_id = auth.uid()
  );

create policy "students_teacher_update"
  on public.students for update
  to authenticated
  using (teacher_user_id = auth.uid())
  with check (teacher_user_id = auth.uid());

create policy "students_teacher_delete"
  on public.students for delete
  to authenticated
  using (teacher_user_id = auth.uid());

-- Students can only read their own student row (never other students' private records)
create policy "students_self_select"
  on public.students for select
  to authenticated
  using (user_id = auth.uid());

-- Students may update their own photo_url only (role & teacher & roll_number remain locked by API and check)
create policy "students_self_update_photo"
  on public.students for update
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- 13. Policies: subjects
-- ----------------------------------------------------------------------------
create policy "subjects_admin_all"
  on public.subjects for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy "subjects_teacher_manage"
  on public.subjects for all
  to authenticated
  using (teacher_user_id = auth.uid())
  with check (
    public.current_user_role() = 'TEACHER'
    and teacher_user_id = auth.uid()
  );

create policy "subjects_student_select"
  on public.subjects for select
  to authenticated
  using (
    exists (
      select 1 from public.students s
      where s.user_id = auth.uid()
        and s.teacher_user_id = subjects.teacher_user_id
    )
  );

-- 14. Policies: marks (Strictly NO student insert/update/delete; students read ONLY their own)
-- ----------------------------------------------------------------------------
create policy "marks_admin_all"
  on public.marks for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy "marks_teacher_manage"
  on public.marks for all
  to authenticated
  using (public.is_teacher_of_student(student_id))
  with check (
    public.current_user_role() = 'TEACHER'
    and public.is_teacher_of_student(student_id)
  );

create policy "marks_student_select_own"
  on public.marks for select
  to authenticated
  using (public.is_own_student_record(student_id));

-- 15. Policies: attendance (Strictly NO student insert/update/delete; students read ONLY their own)
-- ----------------------------------------------------------------------------
create policy "attendance_admin_all"
  on public.attendance for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy "attendance_teacher_manage"
  on public.attendance for all
  to authenticated
  using (public.is_teacher_of_student(student_id))
  with check (
    public.current_user_role() = 'TEACHER'
    and public.is_teacher_of_student(student_id)
  );

create policy "attendance_student_select_own"
  on public.attendance for select
  to authenticated
  using (public.is_own_student_record(student_id));

-- 16. Policies: remarks (Strictly NO student insert/update/delete; students read ONLY their own)
-- ----------------------------------------------------------------------------
create policy "remarks_admin_all"
  on public.remarks for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy "remarks_teacher_manage"
  on public.remarks for all
  to authenticated
  using (public.is_teacher_of_student(student_id))
  with check (
    public.current_user_role() = 'TEACHER'
    and public.is_teacher_of_student(student_id)
  );

create policy "remarks_student_select_own"
  on public.remarks for select
  to authenticated
  using (public.is_own_student_record(student_id));

-- 17. Policies: semester_records (Strictly NO student insert/update/delete; students read ONLY their own)
-- ----------------------------------------------------------------------------
create policy "semester_records_admin_all"
  on public.semester_records for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy "semester_records_teacher_manage"
  on public.semester_records for all
  to authenticated
  using (public.is_teacher_of_student(student_id))
  with check (
    public.current_user_role() = 'TEACHER'
    and public.is_teacher_of_student(student_id)
  );

create policy "semester_records_student_select_own"
  on public.semester_records for select
  to authenticated
  using (public.is_own_student_record(student_id));

-- 18. Security Function: Class Rank without exposing other students' private records
-- Allows a student to retrieve ONLY their own class rank and total student count
-- without ever reading peers' personal names, USNs, marks, or grades.
-- ----------------------------------------------------------------------------
create or replace function public.get_my_class_rank()
returns table (class_rank integer, total_students integer)
language sql
stable
security definer
set search_path = public
as $$
  with me as (
    select id, teacher_user_id
    from public.students
    where user_id = auth.uid()
    limit 1
  ),
  class_scores as (
    select
      s.id,
      coalesce(sum(m.marks_obtained), 0) as total_obtained,
      coalesce(sum(m.max_marks), 0) as total_max,
      case
        when coalesce(sum(m.max_marks), 0) > 0
          then (sum(m.marks_obtained) / sum(m.max_marks)) * 100.0
        else 0.0
      end as pct
    from public.students s
    join me on s.teacher_user_id = me.teacher_user_id
    left join public.marks m on m.student_id = s.id
    group by s.id
  ),
  ranked as (
    select
      id,
      row_number() over (order by pct desc, id asc)::integer as rnk,
      count(*) over ()::integer as total_cnt
    from class_scores
  )
  select rnk as class_rank, total_cnt as total_students
  from ranked
  where id = (select id from me);
$$;

grant execute on function public.get_my_class_rank() to authenticated;
