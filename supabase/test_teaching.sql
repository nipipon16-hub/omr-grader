-- ทดสอบ teaching (รันหลัง test_admin.sql: aaaa = แอดมิน, bbbb = ครูถูกปิด, cccc = ครู)
\set ON_ERROR_STOP 1
reset role; truncate public.teaching;
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000001';
insert into teaching (teacher_id, subject_code, subject, class_name) values
  ('cccccccc-0000-0000-0000-000000000003','ค22101','คณิตศาสตร์','ม.2/1'), ('cccccccc-0000-0000-0000-000000000003','ค22101','คณิตศาสตร์','ม.2/2'),
  ('bbbbbbbb-0000-0000-0000-000000000002','ว22101','วิทยาศาสตร์','ม.2/1');
do $$ begin if (select count(*) from teaching) <> 3 then raise exception 'admin cannot read all'; end if; end $$;
set request.jwt.claim.sub = 'cccccccc-0000-0000-0000-000000000003';
do $$ begin if (select count(*) from teaching) <> 2 then raise exception 'LEAK: teacher sees others'; end if; end $$;
do $$ begin
  insert into teaching (teacher_id, subject, class_name) values ('cccccccc-0000-0000-0000-000000000003','x','ม.6/9');
  raise exception 'LEAK: teacher inserted';
exception when insufficient_privilege then null; when others then if sqlerrm like 'LEAK%' then raise; end if; end $$;
delete from teaching; update teaching set class_name = 'ม.6/6';
reset role;
do $$ begin if (select count(*) from teaching where class_name like 'ม.2/%') <> 3 then raise exception 'LEAK: teacher changed rows'; end if; end $$;
set role authenticated; set request.jwt.claim.sub = 'bbbbbbbb-0000-0000-0000-000000000002';
do $$ begin if (select count(*) from teaching) <> 0 then raise exception 'LEAK: suspended reads'; end if; end $$;
reset role; select 'teaching tests passed';
