-- ทดสอบแอดมิน / ปิดบัญชี / ตั้งค่ากลาง (หลัง test_rls.sql หรือฐานว่าง)
\set ON_ERROR_STOP 1
reset role;
truncate auth.users cascade;
insert into auth.users values
 ('aaaaaaaa-0000-0000-0000-000000000001','admin@x.th','{"name":"แอดมิน"}'),
 ('bbbbbbbb-0000-0000-0000-000000000002','t1@x.th','{"name":"ครู1"}'),
 ('cccccccc-0000-0000-0000-000000000003','t2@x.th','{"name":"ครู2"}');
do $$ begin
  if (select role from profiles where email = 'admin@x.th') <> 'admin' then raise exception 'first user should be admin'; end if;
  if (select role from profiles where email = 't1@x.th') <> 'teacher' then raise exception 'second user should be teacher'; end if;
end $$;

set role authenticated;
-- ครู1: เห็นเฉพาะโปรไฟล์ตัวเอง, ตั้งตัวเองเป็นแอดมินไม่ได้, เขียนตั้งค่ากลางไม่ได้
set request.jwt.claim.sub = 'bbbbbbbb-0000-0000-0000-000000000002';
insert into exams (name, num_questions) values ('ข้อสอบครู1', 10);
do $$ begin
  if (select count(*) from profiles) <> 1 then raise exception 'teacher sees other profiles'; end if;
  begin update profiles set role = 'admin' where id = auth.uid(); raise exception 'LEAK: self promote';
  exception when raise_exception then if sqlerrm like 'LEAK%' then raise; end if; end;
  update profiles set name = 'ครูหนึ่ง' where id = auth.uid();          -- แก้ชื่อตัวเองได้
  update school_settings set name = 'hack';
  if (select name from school_settings) = 'hack' then raise exception 'LEAK: teacher wrote settings'; end if;
  if (select count(*) from admin_teacher_stats()) <> 0 then raise exception 'LEAK: stats for teacher'; end if;
end $$;

-- แอดมิน: เห็นครูทุกคน, ไม่เห็นข้อสอบครู, ปิดบัญชีครู1, ตั้งค่ากลางได้
set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000001';
do $$ begin
  if (select count(*) from profiles) <> 3 then raise exception 'admin should see all profiles'; end if;
  if (select count(*) from exams) <> 0 then raise exception 'LEAK: admin sees teacher exams'; end if;
  update profiles set active = false where email = 't1@x.th';
  update profiles set role = 'admin' where email = 't2@x.th';
  update school_settings set name = 'โรงเรียนทดสอบ';
  if (select exams from admin_teacher_stats() where teacher_id = 'bbbbbbbb-0000-0000-0000-000000000002') <> 1 then raise exception 'stats wrong'; end if;
end $$;

-- ครู1 ถูกปิด: เห็น/เพิ่มข้อสอบไม่ได้
set request.jwt.claim.sub = 'bbbbbbbb-0000-0000-0000-000000000002';
do $$ begin
  if (select count(*) from exams) <> 0 then raise exception 'LEAK: disabled teacher reads exams'; end if;
  begin insert into exams (name, num_questions) values ('x', 1); raise exception 'LEAK: disabled teacher inserts';
  exception when insufficient_privilege then null; end;
  if (select name from school_settings) <> 'โรงเรียนทดสอบ' then raise exception 'settings not readable'; end if;
end $$;

-- ต้องเหลือแอดมินอย่างน้อย 1 คน
set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000001';
update profiles set role = 'teacher' where email = 't2@x.th';
do $$ begin
  begin update profiles set role = 'teacher' where email = 'admin@x.th'; raise exception 'LEAK: removed last admin';
  exception when raise_exception then if sqlerrm like 'LEAK%' then raise; end if; end;
end $$;
reset role;
select 'admin tests passed' as result;
