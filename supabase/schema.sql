-- =====================================================================
-- แอปตรวจข้อสอบ — โครงสร้างฐานข้อมูล Supabase
-- วิธีใช้: Supabase Dashboard → SQL Editor → New query → วางทั้งไฟล์ → Run
-- ครูแต่ละคนเห็น/แก้ได้เฉพาะข้อมูลของตัวเอง (Row Level Security)
-- =====================================================================

-- ---------- โปรไฟล์ครู (สร้างอัตโนมัติเมื่อสมัคร) ----------
create table if not exists public.profiles (
  id         uuid primary key references auth.users(id) on delete cascade,
  name       text not null default '',
  school     text not null default '',
  created_at timestamptz not null default now()
);

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, name, school)
  values (new.id,
          coalesce(new.raw_user_meta_data->>'name', split_part(new.email, '@', 1)),
          coalesce(new.raw_user_meta_data->>'school', ''));
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- การสอบ ----------
create table if not exists public.exams (
  id            bigint generated always as identity primary key,
  teacher_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name          text not null check (char_length(name) between 1 and 200),
  num_questions int  not null check (num_questions between 1 and 100),
  num_choices   int  not null default 4 check (num_choices between 2 and 5),
  num_sets      int  not null default 1 check (num_sets between 1 and 4),
  answer_key    jsonb not null default '{}'::jsonb,   -- {"A": [[0],[1,2],...]}
  points        jsonb,                                -- [1,1,2,...] หรือ null = ข้อละ 1
  dropped       jsonb not null default '[]'::jsonb,   -- เลขข้อ (เริ่ม 1) ที่ให้คะแนนฟรี
  created_at    timestamptz not null default now()
);
create index if not exists exams_teacher_idx on public.exams (teacher_id, created_at desc);
-- วิชา / ห้อง (เพิ่มภายหลัง — รันซ้ำได้)
alter table public.exams add column if not exists subject    text not null default '';
alter table public.exams add column if not exists class_name text not null default '';
alter table public.exams add column if not exists subject_code text not null default '';
-- ตราโรงเรียนของครู (รูปเล็ก data URL) พิมพ์บนกระดาษคำตอบ
alter table public.profiles add column if not exists logo text check (logo is null or char_length(logo) < 400000);

-- ---------- ผลตรวจ ----------
create table if not exists public.submissions (
  id           bigint generated always as identity primary key,
  exam_id      bigint not null references public.exams(id) on delete cascade,
  teacher_id   uuid not null default auth.uid() references auth.users(id) on delete cascade,
  student_id   text not null check (char_length(student_id) between 1 and 20),
  exam_set     text not null default 'A',
  score        numeric not null default 0,
  max_score    numeric not null default 0,
  chosen       jsonb not null default '[]'::jsonb,
  correct      jsonb not null default '[]'::jsonb,
  read         jsonb not null default '{}'::jsonb,   -- สิ่งที่ OMR อ่านได้ (ไว้คิดคะแนนใหม่)
  overrides    jsonb not null default '{}'::jsonb,   -- ครูแก้ {"6": 1}
  flags        jsonb not null default '[]'::jsonb,
  needs_review boolean not null default false,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (exam_id, student_id)
);
create index if not exists submissions_exam_idx on public.submissions (exam_id, student_id);

-- ---------- Row Level Security: เห็นเฉพาะของตัวเอง ----------
alter table public.profiles    enable row level security;
alter table public.exams       enable row level security;
alter table public.submissions enable row level security;

drop policy if exists "own profile" on public.profiles;
create policy "own profile" on public.profiles
  for all using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists "own exams" on public.exams;
create policy "own exams" on public.exams
  for all using (teacher_id = auth.uid()) with check (teacher_id = auth.uid());

drop policy if exists "own submissions" on public.submissions;
create policy "own submissions" on public.submissions
  for all using (teacher_id = auth.uid())
  with check (
    teacher_id = auth.uid()
    and exists (select 1 from public.exams e where e.id = exam_id and e.teacher_id = auth.uid())
  );

-- ---------- ลบบัญชีตัวเอง (สิทธิ์ตาม PDPA) ----------
create or replace function public.delete_my_account()
returns void language sql security definer set search_path = public as $$
  delete from auth.users where id = auth.uid();
$$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

-- =====================================================================
-- v3: ภาคเรียน · ถังขยะ · รหัสบนกระดาษ · แอดมิน/ปิดบัญชี · ตั้งค่ากลางโรงเรียน  (รันซ้ำได้)
-- =====================================================================
alter table public.exams add column if not exists term text not null default '';
alter table public.exams add column if not exists sheet_code int;          -- รหัสที่พิมพ์บนกระดาษ (คงเดิมแม้กู้จากแบ็กอัพ)
alter table public.exams add column if not exists deleted_at timestamptz;  -- อยู่ในถังขยะ
update public.exams set sheet_code = (id % 65536)::int where sheet_code is null;
create or replace function public.exam_sheet_code() returns trigger language plpgsql as $$
begin new.sheet_code := coalesce(new.sheet_code, (new.id % 65536)::int); return new; end $$;
drop trigger if exists exam_sheet_code on public.exams;
create trigger exam_sheet_code before insert on public.exams for each row execute function public.exam_sheet_code();

alter table public.profiles add column if not exists role   text    not null default 'teacher';
alter table public.profiles add column if not exists active boolean not null default true;
alter table public.profiles add column if not exists email  text    not null default '';
do $$ begin
  alter table public.profiles add constraint profiles_role_chk check (role in ('teacher', 'admin'));
exception when duplicate_object then null; end $$;
update public.profiles p set email = u.email from auth.users u where u.id = p.id and p.email = '';

-- สมัครใหม่: เก็บอีเมลด้วย, ถ้ายังไม่มีแอดมินเลย คนแรกเป็นแอดมิน
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, name, school, email, role)
  values (new.id,
          coalesce(new.raw_user_meta_data->>'name', new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)),
          coalesce(new.raw_user_meta_data->>'school', ''),
          coalesce(new.email, ''),
          case when exists (select 1 from public.profiles where role = 'admin') then 'teacher' else 'admin' end);
  return new;
end $$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin' and active);
$$;
create or replace function public.is_active() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select active from public.profiles where id = auth.uid()), false);
$$;

-- ครูแก้บทบาท/สถานะตัวเองไม่ได้ และต้องเหลือแอดมินอย่างน้อย 1 คน
create or replace function public.guard_profile() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_admin()
     and (new.role is distinct from old.role or new.active is distinct from old.active or new.email is distinct from old.email) then
    raise exception 'เฉพาะแอดมินเท่านั้นที่เปลี่ยนบทบาท/สถานะบัญชีได้';
  end if;
  if old.role = 'admin' and old.active and (new.role <> 'admin' or not new.active)
     and not exists (select 1 from public.profiles where role = 'admin' and active and id <> old.id) then
    raise exception 'ต้องมีแอดมินที่ใช้งานอยู่อย่างน้อย 1 คน';
  end if;
  return new;
end $$;
drop trigger if exists guard_profile on public.profiles;
create trigger guard_profile before update on public.profiles for each row execute function public.guard_profile();

-- นโยบายใหม่: แอดมินเห็น/แก้โปรไฟล์ครูได้ (ไม่เห็นคะแนน) · บัญชีที่ถูกปิดเข้าถึงข้อมูลไม่ได้
drop policy if exists "own profile" on public.profiles;
drop policy if exists "profiles read" on public.profiles;
drop policy if exists "profiles update" on public.profiles;
create policy "profiles read" on public.profiles for select using (id = auth.uid() or public.is_admin());
create policy "profiles update" on public.profiles for update
  using (id = auth.uid() or public.is_admin()) with check (id = auth.uid() or public.is_admin());

drop policy if exists "own exams" on public.exams;
create policy "own exams" on public.exams
  for all using (teacher_id = auth.uid() and public.is_active())
  with check (teacher_id = auth.uid() and public.is_active());

drop policy if exists "own submissions" on public.submissions;
create policy "own submissions" on public.submissions
  for all using (teacher_id = auth.uid() and public.is_active())
  with check (
    teacher_id = auth.uid() and public.is_active()
    and exists (select 1 from public.exams e where e.id = exam_id and e.teacher_id = auth.uid())
  );

-- ตั้งค่ากลางของโรงเรียน (แถวเดียว)
create table if not exists public.school_settings (
  id         int primary key default 1 check (id = 1),
  name       text not null default '',
  logo       text check (logo is null or char_length(logo) < 400000),
  updated_at timestamptz not null default now()
);
insert into public.school_settings (id) values (1) on conflict do nothing;
alter table public.school_settings enable row level security;
drop policy if exists "school read" on public.school_settings;
drop policy if exists "school write" on public.school_settings;
create policy "school read" on public.school_settings for select to authenticated using (true);
create policy "school write" on public.school_settings for update using (public.is_admin()) with check (public.is_admin());

-- สถิติรายครูสำหรับแอดมิน (นับจำนวนเท่านั้น ไม่เปิดเผยคะแนน)
create or replace function public.admin_teacher_stats()
returns table (teacher_id uuid, exams bigint, scanned bigint)
language sql stable security definer set search_path = public as $$
  select p.id,
         (select count(*) from public.exams e where e.teacher_id = p.id and e.deleted_at is null),
         (select count(*) from public.submissions s where s.teacher_id = p.id)
  from public.profiles p where public.is_admin();
$$;
revoke all on function public.admin_teacher_stats() from public, anon;
grant execute on function public.admin_teacher_stats() to authenticated;

-- ===== v4: ห้องที่นักเรียนฝนบนกระดาษ (ชั้น ม.1-6 + ห้อง 1-99) =====
alter table public.submissions add column if not exists room text not null default '';

-- ===== v5: ทะเบียนนักเรียนของโรงเรียน (แอดมินเพิ่ม/แก้ · ครูทุกคนที่ใช้งานอยู่ดูได้) =====
create table if not exists public.students (
  student_id text primary key check (student_id ~ '^[0-9]{1,20}$'),
  name       text not null default '' check (length(name) <= 200),
  class_name text not null default '' check (length(class_name) <= 40),
  number     int check (number between 0 and 999),
  updated_at timestamptz not null default now()
);
create index if not exists students_class_idx on public.students (class_name, number);
alter table public.students enable row level security;
drop policy if exists "students read" on public.students;
create policy "students read" on public.students for select using (public.is_active());
drop policy if exists "students admin insert" on public.students;
create policy "students admin insert" on public.students for insert with check (public.is_admin());
drop policy if exists "students admin update" on public.students;
create policy "students admin update" on public.students for update using (public.is_admin()) with check (public.is_admin());
drop policy if exists "students admin delete" on public.students;
create policy "students admin delete" on public.students for delete using (public.is_admin());

-- ===== v6: วิชา/ห้องที่ครูแต่ละคนสอน (แอดมินกำหนด · ครูเห็นของตัวเอง) =====
create table if not exists public.teaching (
  id           bigserial primary key,
  teacher_id   uuid not null references public.profiles(id) on delete cascade,
  subject_code text not null default '' check (length(subject_code) <= 30),
  subject      text not null check (length(subject) between 1 and 120),
  class_name   text not null check (length(class_name) between 1 and 40),
  created_at   timestamptz not null default now(),
  unique (teacher_id, subject_code, subject, class_name)
);
create index if not exists teaching_teacher_idx on public.teaching (teacher_id);
alter table public.teaching enable row level security;
drop policy if exists "teaching read" on public.teaching;
create policy "teaching read" on public.teaching for select using (public.is_admin() or (teacher_id = auth.uid() and public.is_active()));
drop policy if exists "teaching admin insert" on public.teaching;
create policy "teaching admin insert" on public.teaching for insert with check (public.is_admin());
drop policy if exists "teaching admin update" on public.teaching;
create policy "teaching admin update" on public.teaching for update using (public.is_admin()) with check (public.is_admin());
drop policy if exists "teaching admin delete" on public.teaching;
create policy "teaching admin delete" on public.teaching for delete using (public.is_admin());

-- ===== v7: การตัดเกรด (สัดส่วนคะแนน + เกณฑ์) ต่อ ครู × วิชา × ห้อง × ภาคเรียน =====
create table if not exists public.grade_settings (
  teacher_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  subject    text not null default '' check (length(subject) <= 120),
  class_name text not null default '' check (length(class_name) <= 40),
  term       text not null default '' check (length(term) <= 20),
  config     jsonb not null default '{}'::jsonb check (octet_length(config::text) < 20000),
  updated_at timestamptz not null default now(),
  primary key (teacher_id, subject, class_name, term)
);
alter table public.grade_settings enable row level security;
drop policy if exists "own grade settings" on public.grade_settings;
create policy "own grade settings" on public.grade_settings for all
  using (teacher_id = auth.uid() and public.is_active()) with check (teacher_id = auth.uid() and public.is_active());
