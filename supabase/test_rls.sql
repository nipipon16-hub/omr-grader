-- ทดสอบ RLS (รันบน Postgres ที่จำลอง auth ของ Supabase)
\set ON_ERROR_STOP 1
insert into auth.users values
 ('11111111-1111-1111-1111-111111111111','somsri@x.th','{"name":"ครูสมศรี","school":"ร.ร.ทดสอบ"}'),
 ('22222222-2222-2222-2222-222222222222','wichai@x.th','{"name":"ครูวิชัย"}');
select name, school from profiles order by name;   -- trigger สร้างโปรไฟล์ให้

-- ครูสมศรีสร้างการสอบ + ผลตรวจ
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
insert into exams (name, num_questions) values ('คณิต ม.2/3', 40);
insert into submissions (exam_id, student_id, score, max_score)
  select id, '40213', 34, 40 from exams;
select 'somsri sees', count(*) from exams;

-- ครูวิชัยต้องมองไม่เห็นและแก้ไม่ได้
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
do $$ begin
  if (select count(*) from exams) <> 0 then raise exception 'LEAK: wichai sees exams'; end if;
  if (select count(*) from submissions) <> 0 then raise exception 'LEAK: wichai sees submissions'; end if;
  if (select count(*) from profiles) <> 1 then raise exception 'LEAK: wichai sees other profiles'; end if;
  update exams set name = 'hacked';
  delete from submissions;
end $$;
-- ห้ามแอบใส่ผลตรวจเข้าไปในการสอบของคนอื่น
do $$ begin
  begin
    insert into submissions (exam_id, student_id) select 1, '99999';
    raise exception 'LEAK: wichai inserted into somsri exam';
  exception when insufficient_privilege then null; end;
  begin
    insert into exams (teacher_id, name, num_questions) values ('11111111-1111-1111-1111-111111111111', 'x', 1);
    raise exception 'LEAK: wichai created exam for somsri';
  exception when insufficient_privilege then null; end;
end $$;
-- ไม่ล็อกอิน (anon) เห็นอะไรไม่ได้
reset request.jwt.claim.sub; set role anon;
do $$ begin
  if (select count(*) from exams) <> 0 then raise exception 'LEAK: anon sees exams'; end if;
end $$;

-- ของสมศรียังอยู่ครบ
reset role; set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
do $$ begin
  if (select name from exams) <> 'คณิต ม.2/3' then raise exception 'exam was modified'; end if;
  if (select count(*) from submissions) <> 1 then raise exception 'submission was deleted'; end if;
end $$;
-- ลบบัญชีตัวเอง → ข้อมูลหายหมด
select delete_my_account();
reset role;
do $$ begin
  if (select count(*) from exams) <> 0 or (select count(*) from submissions) <> 0
     or (select count(*) from profiles) <> 1 then raise exception 'cascade delete failed'; end if;
end $$;
select 'RLS tests passed' as result;
