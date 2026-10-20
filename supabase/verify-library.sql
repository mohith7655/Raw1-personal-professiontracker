-- Run in the SQL editor as postgres. Every fixture is rolled back.
begin;
do $$
declare
  owner_id uuid;
  other_id uuid;
  entry_id uuid := gen_random_uuid();
  shared_id uuid := gen_random_uuid();
  sample_id uuid;
  affected integer;
begin
  select id into owner_id from auth.users order by created_at limit 1;
  select id into other_id from auth.users where id <> owner_id order by created_at limit 1;
  if owner_id is null or other_id is null then
    raise exception 'Two existing accounts are needed to verify account isolation';
  end if;
  select id into sample_id from public.tracker_library_items
    where author_id is null and source_id='sample-template-meeting';
  if sample_id is null then raise exception 'Apply seed-library.sql before verifying the public catalogue'; end if;

  perform set_config('request.jwt.claims', json_build_object('sub',owner_id,'role','authenticated','is_anonymous',false)::text,true);
  set local role authenticated;
  update public.tracker_library_items set title='QA: unauthorized sample edit' where id=sample_id;
  get diagnostics affected = row_count;
  if affected <> 0 then raise exception 'An app user can edit the starter catalogue'; end if;
  delete from public.tracker_library_items where id=sample_id;
  get diagnostics affected = row_count;
  if affected <> 0 then raise exception 'An app user can delete the starter catalogue'; end if;
  begin
    insert into public.tracker_library_items(author_id,kind,source_id,title,payload)
      values(null,'template','QA: false starter','QA: false starter','{}');
    raise exception 'An app user can create an administrator-owned starter';
  exception when insufficient_privilege then null;
  end;
  insert into public.tracker_ideas(id,text) values(entry_id,'QA: private save');
  update public.tracker_ideas set text='QA: updated private save' where id=entry_id;
  if not exists(select 1 from public.tracker_ideas where id=entry_id and text='QA: updated private save') then
    raise exception 'Owner cannot save and read their entry';
  end if;
  insert into public.tracker_profiles(user_id,display_name) values(owner_id,'QA author') on conflict(user_id) do nothing;
  insert into public.tracker_library_items(id,kind,source_id,title,payload)
    values(shared_id,'routine',shared_id::text,'QA: public routine',
      '{"label":"QA routine","blocks":[{"label":"Stretch","time":"08:00"}],"questions":[]}'::jsonb);

  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub',other_id,'role','authenticated','is_anonymous',false)::text,true);
  set local role authenticated;
  if exists(select 1 from public.tracker_ideas where id=entry_id) then
    raise exception 'Another account can read a private entry';
  end if;
  update public.tracker_library_items set title='QA: unauthorized edit' where id=shared_id;
  get diagnostics affected = row_count;
  if affected <> 0 then raise exception 'Another account can edit the author''s published routine'; end if;
  if not exists(select 1 from public.tracker_library_items where id=shared_id) then
    raise exception 'Another account cannot browse a published routine';
  end if;

  reset role;
  perform set_config('request.jwt.claims','{}',true);
  set local role anon;
  begin
    if exists(select 1 from public.tracker_ideas where id=entry_id) then
      raise exception 'A signed-out visitor can read a private entry';
    end if;
  exception when insufficient_privilege then null;
  end;
  if not exists(select 1 from public.tracker_library_items where id=shared_id) then
    raise exception 'Public browsing incorrectly requires sign-in';
  end if;
  begin
    insert into public.tracker_library_items(kind,source_id,title,payload)
      values('routine','QA: refused','QA: refused','{}');
    raise exception 'A signed-out visitor can publish';
  exception when insufficient_privilege or not_null_violation then null;
  end;

  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub',owner_id,'role','authenticated','is_anonymous',true)::text,true);
  set local role authenticated;
  begin
    insert into public.tracker_library_items(kind,source_id,title,payload)
      values('routine','QA: guest refused','QA: guest refused','{}');
    raise exception 'An anonymous guest can publish';
  exception when insufficient_privilege then null;
  end;
  reset role;
end $$;
select 'PASS' as result,
  'Owner save/update; account isolation; signed-out public browse; protected starter catalogue; owner-only editing; visitor and guest publish refusal' as checks;
rollback;
