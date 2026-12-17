-- ทดสอบทะเบียนนักเรียน (รันหลัง test_admin.sql: admin@x.th = แอดมิน, t1 ถูกปิดบัญชี, t2 = ครู)
\set ON_ERROR_STOP 1
reset role;
truncate public.students;
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000001';   -- แอดมิน
insert into students (student_id, name, class_name, number) values ('20001','นายเอ','ม.2/3',1), ('20002','นางสาวบี','ม.2/3',2);
update students set name = 'นายเอ ใจดี' where student_id = '20001';
do $$ begin
  begin insert into students (student_id) values ('12ab'); raise exception 'LEAK: bad id';
  exception when check_violation then null; end;
end $$;
set request.jwt.claim.sub = 'cccccccc-0000-0000-0000-000000000003';   -- ครู (ใช้งานอยู่)
do $$ declare n int; begin
  if (select count(*) from students) <> 2 then raise exception 'teacher cannot read roster'; end if;
  insert into students (student_id, name) values ('99999','hack');
  raise exception 'LEAK: teacher inserted';
exception when insufficient_privilege then null; when others then if sqlerrm like 'LEAK%' then raise; end if; end $$;
do $$ begin
  update students set name = 'hack' where student_id = '20001';
  delete from students where student_id = '20002';
end $$;
reset role;
do $$ begin
  if (select name from students where student_id = '20001') <> 'นายเอ ใจดี' then raise exception 'LEAK: teacher updated'; end if;
  if (select count(*) from students) <> 2 then raise exception 'LEAK: teacher deleted'; end if;
end $$;
set role authenticated;
set request.jwt.claim.sub = 'bbbbbbbb-0000-0000-0000-000000000002';   -- ครูที่ถูกปิดบัญชี
do $$ begin if (select count(*) from students) <> 0 then raise exception 'LEAK: suspended reads roster'; end if; end $$;
set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000001';
delete from students where class_name = 'ม.2/3';
reset role;
do $$ begin if (select count(*) from students) <> 0 then raise exception 'admin delete failed'; end if; end $$;
select 'students tests passed';
