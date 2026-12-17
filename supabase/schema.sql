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
