-- Run as postgres after schema.sql. Fixtures and any temporary replacements
-- of per-user settings are rolled back; no private journal is retained here.
begin;
do $$
declare
  owner_id uuid;
  other_id uuid;
  routine_id uuid := gen_random_uuid();
  block_id uuid := gen_random_uuid();
  ask_id uuid := gen_random_uuid();
  template_id uuid := gen_random_uuid();
  entry_id uuid := gen_random_uuid();
  fixture_date date := '2099-12-30';
  journal jsonb;
  expected_slots jsonb;
  t text;
  visible_rows integer;
  affected integer;
  tables text[] := array['tracker_nights','tracker_day_metrics','tracker_emotions',
    'tracker_meals','tracker_people','tracker_ideas','tracker_tasks',
    'tracker_meetings','tracker_projects','tracker_asks','tracker_break_schedule',
    'tracker_settings','tracker_journal_state'];
begin
  select id into owner_id from auth.users order by created_at limit 1;
  select id into other_id from auth.users where id<>owner_id order by created_at limit 1;
  if owner_id is null or other_id is null then raise exception 'Two existing accounts are required'; end if;
  journal := jsonb_build_object(
    'templates',jsonb_build_array(jsonb_build_object('id',template_id,'label','QA Meeting','questions',jsonb_build_array('What happened?','What next?'))),
    'routines',jsonb_build_array(jsonb_build_object('id',routine_id,'label','QA Workday','enabled',false,'days',jsonb_build_array(1,2,3,4,5))),
    'tags','[]'::jsonb,'places','[]'::jsonb,'triggers','[]'::jsonb);
  expected_slots := jsonb_build_array(jsonb_build_object('id',block_id,'routineId',routine_id,
    'label','QA Focus','time','09:00','startTime','09:00','endTime','12:00',
    'hasEndTime',true,'minutes',0,'kind','focus','askIds',jsonb_build_array(ask_id)));

  perform set_config('request.jwt.claims',json_build_object('sub',owner_id,'role','authenticated','is_anonymous',false)::text,true);
  set local role authenticated;
  insert into public.tracker_nights(user_id,date,total_hours,deep_hours,bed_time,wake_time,extra)
    values(owner_id,fixture_date,7.25,1.5,'23:00','06:15','{"source":"typed"}')
    on conflict(user_id,date) do update set total_hours=excluded.total_hours,deep_hours=excluded.deep_hours,bed_time=excluded.bed_time,wake_time=excluded.wake_time,extra=excluded.extra;
  insert into public.tracker_day_metrics(user_id,date,steps,hrv_ms,spo2,extra)
    values(owner_id,fixture_date,4321,42.5,98.5,'{"qa":true}')
    on conflict(user_id,date) do update set steps=excluded.steps,hrv_ms=excluded.hrv_ms,spo2=excluded.spo2,extra=excluded.extra;
  insert into public.tracker_emotions(user_id,date,tag) values(owner_id,fixture_date,'QA CHECK') on conflict do nothing;
  insert into public.tracker_meals(id,user_id,date,time,text,extra) values(entry_id,owner_id,fixture_date,'13:00','QA meal','{"kind":"lunch"}');
  insert into public.tracker_people(id,user_id,date,time,name,note,followed_up,extra)
    values(entry_id,owner_id,fixture_date,'14:00','QA person','QA note',false,'{"qa":true}');
  insert into public.tracker_ideas(id,user_id,text,extra) values(entry_id,owner_id,'QA idea','{"qa":true}');
  insert into public.tracker_tasks(id,user_id,text,done,extra) values(entry_id,owner_id,'QA task',false,'{"due":"2099-12-31","repeat":"weekdays"}');
  insert into public.tracker_meetings(id,user_id,date,time,title,attended,extra)
    values(entry_id,owner_id,fixture_date,'15:00','QA meeting',false,'{"qa":true}');
  insert into public.tracker_projects(id,user_id,name,progress,extra) values(entry_id,owner_id,'QA project',45,'{"qa":true}');
  insert into public.tracker_asks(id,user_id,time,question,type,enabled,anchor,extra)
    values(ask_id,owner_id,'12:15','QA reflection','idea',true,null,
      jsonb_build_object('routineId',routine_id,'blockAfter',15,'noClock',true,'responseFormat','yesno',
        'flowSteps',jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'question','What next?','condition','if_yes','responseFormat','text'))));
  insert into public.tracker_break_schedule(user_id,enabled,days,slots) values(owner_id,true,array[1,2,3,4,5]::smallint[],expected_slots)
    on conflict(user_id) do update set enabled=excluded.enabled,days=excluded.days,slots=excluded.slots;
  insert into public.tracker_settings(user_id,goals,reminders,hydration,sleep_sync,auto_check_in)
    values(owner_id,'{"steps":9000}','{"morning":"07:30","evening":"21:00"}',jsonb_build_object(fixture_date::text,1750),'{}',true)
    on conflict(user_id) do update set goals=excluded.goals,reminders=excluded.reminders,hydration=excluded.hydration,sleep_sync=excluded.sleep_sync,auto_check_in=excluded.auto_check_in;
  insert into public.tracker_journal_state(user_id,data) values(owner_id,journal)
    on conflict(user_id) do update set data=excluded.data;

  if not exists(select 1 from public.tracker_journal_state where user_id=owner_id and data=journal)
    or not exists(select 1 from public.tracker_break_schedule bs where user_id=owner_id and bs.slots=expected_slots)
    or not exists(select 1 from public.tracker_asks where id=ask_id and extra->>'routineId'=routine_id::text and extra->>'blockAfter'='15')
    or not exists(select 1 from public.tracker_nights where user_id=owner_id and date=fixture_date and total_hours=7.25)
    or not exists(select 1 from public.tracker_day_metrics where user_id=owner_id and date=fixture_date and hrv_ms=42.5)
    or not exists(select 1 from public.tracker_settings where user_id=owner_id and goals->>'steps'='9000')
    or not exists(select 1 from public.tracker_tasks where id=entry_id and extra->>'repeat'='weekdays') then
    raise exception 'A saved field, template, routine, question link or extra JSON did not read back';
  end if;
  foreach t in array tables loop
    execute format('select count(*) from public.%I where user_id=$1',t) into visible_rows using owner_id;
    if visible_rows=0 then raise exception 'Owner cannot read saved rows in %',t; end if;
  end loop;
  update public.tracker_ideas set text='QA updated idea' where id=entry_id and user_id=owner_id;
  if not exists(select 1 from public.tracker_ideas where id=entry_id and text='QA updated idea') then raise exception 'Owner update failed'; end if;
  begin
    insert into public.tracker_ideas(user_id,text) values(other_id,'QA refused impersonation');
    raise exception 'Owner can write another user''s journal';
  exception when insufficient_privilege then null;
  end;

  reset role;
  perform set_config('request.jwt.claims',json_build_object('sub',other_id,'role','authenticated','is_anonymous',false)::text,true);
  set local role authenticated;
  foreach t in array tables loop
    execute format('select count(*) from public.%I where user_id=$1',t) into visible_rows using owner_id;
    if visible_rows<>0 then raise exception 'Private data exposed by %',t; end if;
  end loop;
  update public.tracker_ideas set text='QA unauthorized change' where id=entry_id and user_id=owner_id;
  get diagnostics affected=row_count;
  if affected<>0 then raise exception 'Another user can update a private row'; end if;
  delete from public.tracker_ideas where id=entry_id and user_id=owner_id;
  get diagnostics affected=row_count;
  if affected<>0 then raise exception 'Another user can delete a private row'; end if;
  reset role;
end $$;
select 'PASS' as result, '13 private tables save/read; rich template and routine JSON; question/block links; owner update; cross-account isolation' as checks;
rollback;
