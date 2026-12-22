\set ON_ERROR_STOP 1
reset role; truncate public.grade_settings;
set role authenticated; set request.jwt.claim.sub = 'cccccccc-0000-0000-0000-000000000003';
insert into grade_settings (subject, class_name, term, config) values ('คณิต','ม.2/1','2/2569','{"a":1}');
update grade_settings set config = '{"a":2}' where subject = 'คณิต';
set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000001';   -- แอดมินก็ไม่เห็นของครูคนอื่น
do $$ begin if (select count(*) from grade_settings) <> 0 then raise exception 'LEAK: other teacher sees settings'; end if; end $$;
do $$ begin
  insert into grade_settings (teacher_id, subject) values ('cccccccc-0000-0000-0000-000000000003','x');
  raise exception 'LEAK: wrote for other teacher';
exception when insufficient_privilege then null; when others then if sqlerrm like 'LEAK%' then raise; end if; end $$;
reset role;
do $$ begin if (select config->>'a' from grade_settings) <> '2' then raise exception 'owner update failed'; end if; end $$;
select 'grades tests passed';
