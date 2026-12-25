-- স্মার্ট ব্যাচেলর হোম — Supabase schema (database + আসল login)
-- =====================================================================
-- চালানোর নিয়ম: Supabase Dashboard → SQL Editor → পুরো ফাইলটি paste করে Run।
-- একাধিকবার চালালেও নিরাপদ (idempotent)।
--
-- Architecture (pragmatic):
--   * হিসাবের পুরো AppState একটাই সারিতে (app_state.data jsonb) থাকে —
--     website-এর বিদ্যমান কাঠামো অক্ষুণ্ণ রেখে সব Admin/Moderator একই
--     হিসাব দেখেন।
--   * version দিয়ে optimistic concurrency: দুজন একসঙ্গে বদলালে
--     দ্বিতীয়জন conflict সতর্কতা পাবেন, কারো হিসাব নীরবে মুছবে না।
--   * ভূমিকা মাত্র দুইটা, সংখ্যা নির্দিষ্ট নয়: Admin ও Moderator।
--     দুজনেই হিসাবের সব কাজ পারবেন; শুধু Admin নতুন Admin/Moderator
--     নিয়োগ, ভূমিকা বদল ও কাউকে বন্ধ/চালু করতে পারবেন।
--   * Login = Supabase Auth email/password + editors allowlist।
--     allowlist-এ না থাকলে login হলেও কোনো তথ্য পাওয়া যাবে না।
--   * বর্ডার portal: নাম/ID + common PIN, যাচাই database-এর ভিতরে (RPC),
--     শুধু ওই বর্ডারের হিসাবই ফেরত আসে। PIN bcrypt hash-এ থাকে।
--   * anon (login ছাড়া) শুধু public_settings / portal_boarders /
--     portal_login / portal_submit_ticket RPC চালাতে পারে — কোনো table
--     সরাসরি পড়তে পারে না।
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- Tables (RLS চালু, কোনো সরাসরি policy নেই = শুধু RPC দিয়ে প্রবেশ)
-- ---------------------------------------------------------------------

-- Admin/Moderator allowlist: কে কোন ভূমিকা। email দিয়েই মিলিয়ে দেখা
-- হয়, তাই account তৈরির আগেই সারি বসানো যায়। সংখ্যার কোনো সীমা নেই।
create table if not exists public.editors (
  email text primary key,
  name text not null default '',
  role_label text not null check (role_label in ('Admin', 'Moderator')),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- পুরনো তিন-ভূমিকার নাম থেকে migration (আগে schema চালানো থাকলে):
-- পুরনো সর্বোচ্চ ভূমিকা → Admin, বাকি পুরনো ভূমিকা → Moderator।
-- Constraint আগে সরিয়ে তারপর নাম বদলে নতুন constraint বসানো হয়,
-- তাই বারবার চালালেও নিরাপদ।
do $$
declare c record;
begin
  for c in
    select conname from pg_constraint
     where conrelid = 'public.editors'::regclass and contype = 'c'
       and pg_get_constraintdef(oid) like '%role_label%'
  loop
    execute format('alter table public.editors drop constraint %I', c.conname);
  end loop;
  update public.editors
     set role_label = case when role_label like 'Super%' then 'Admin'
                           else 'Moderator' end
   where role_label not in ('Admin', 'Moderator');
  alter table public.editors
    add constraint editors_role_label_check
    check (role_label in ('Admin', 'Moderator'));
end $$;

-- হিসাবের একমাত্র সারি। data null = এখনো online-এ হিসাব তোলা হয়নি।
create table if not exists public.app_state (
  id int primary key check (id = 1),
  data jsonb,
  version bigint not null default 0,
  updated_at timestamptz,
  updated_by text
);
insert into public.app_state (id) values (1) on conflict (id) do nothing;

-- বর্ডার portal-এর common PIN (শুধু bcrypt hash, plain text কখনো নয়)
create table if not exists public.portal_pin (
  id int primary key check (id = 1),
  pin_hash text,
  updated_at timestamptz,
  updated_by text
);
insert into public.portal_pin (id) values (1) on conflict (id) do nothing;

-- PIN ভুল চেষ্টার হিসাব (বারবার চেষ্টা আটকাতে)
create table if not exists public.portal_attempts (
  boarder_id text primary key,
  failed_count int not null default 0,
  locked_until timestamptz,
  last_attempt_at timestamptz not null default now()
);

alter table public.editors enable row level security;
alter table public.app_state enable row level security;
alter table public.portal_pin enable row level security;
alter table public.portal_attempts enable row level security;

-- সরাসরি table প্রবেশ সম্পূর্ণ বন্ধ; সবকিছু নিচের RPC দিয়ে।
revoke all on public.editors, public.app_state, public.portal_pin, public.portal_attempts
  from anon, authenticated;

-- ---------------------------------------------------------------------
-- Helper: বর্তমান login করা ব্যবহারকারী allowlisted Admin/Moderator কিনা
-- ---------------------------------------------------------------------
create or replace function public.current_editor_role()
returns text
language sql stable security definer set search_path = public
as $$
  select e.role_label
  from public.editors e
  where e.is_active
    and lower(e.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  limit 1;
$$;

create or replace function public.is_editor()
returns boolean
language sql stable security definer set search_path = public
as $$ select public.current_editor_role() is not null; $$;

-- Admin কিনা (নিয়োগ/বাদ দেওয়ার ক্ষমতা শুধু Admin-এর)
create or replace function public.is_admin()
returns boolean
language sql stable security definer set search_path = public
as $$ select public.current_editor_role() = 'Admin'; $$;

-- ---------------------------------------------------------------------
-- Admin/Moderator RPCs
-- ---------------------------------------------------------------------

-- Login-এর পর নিজের ভূমিকা জানা (allowlist-এ না থাকলে null)
create or replace function public.my_editor_profile()
returns jsonb
language sql stable security definer set search_path = public
as $$
  select case when e.email is null then null else jsonb_build_object(
    'email', e.email, 'name', e.name, 'role', e.role_label
  ) end
  from (select 1) dummy
  left join public.editors e
    on e.is_active
   and lower(e.email) = lower(coalesce(auth.jwt() ->> 'email', ''));
$$;

-- পুরো হিসাব পড়া (Admin ও Moderator দুজনেই)
create or replace function public.get_app_state()
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  row public.app_state%rowtype;
begin
  if not public.is_editor() then
    raise exception 'not_an_editor' using errcode = '42501';
  end if;
  select * into row from public.app_state where id = 1;
  return jsonb_build_object(
    'data', row.data,
    'version', row.version,
    'updated_at', row.updated_at,
    'updated_by', row.updated_by
  );
end;
$$;

-- হিসাব সংরক্ষণ (Admin ও Moderator দুজনেই, version মিললেই)। PIN কখনো state-এ রাখা হয় না।
create or replace function public.save_app_state(p_data jsonb, p_expected_version bigint)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  current_version bigint;
  clean_data jsonb;
begin
  if not public.is_editor() then
    raise exception 'not_an_editor' using errcode = '42501';
  end if;
  if p_data is null or jsonb_typeof(p_data) <> 'object' then
    raise exception 'bad_state' using errcode = '22023';
  end if;

  -- settings.pin সবসময় মুছে রাখা হয় (PIN থাকে portal_pin hash-এ)
  clean_data := jsonb_set(p_data, '{settings,pin}', '""'::jsonb, true);

  update public.app_state
     set data = clean_data,
         version = version + 1,
         updated_at = now(),
         updated_by = coalesce(auth.jwt() ->> 'email', '')
   where id = 1 and version = p_expected_version
  returning version into current_version;

  if current_version is null then
    select version into current_version from public.app_state where id = 1;
    return jsonb_build_object('ok', false, 'version', current_version);
  end if;
  return jsonb_build_object('ok', true, 'version', current_version);
end;
$$;

-- Portal PIN বসানো/বদলানো (Admin ও Moderator দুজনেই, bcrypt hash)
create or replace function public.set_portal_pin(p_pin text)
returns void
language plpgsql security definer set search_path = public, extensions
as $$
begin
  if not public.is_editor() then
    raise exception 'not_an_editor' using errcode = '42501';
  end if;
  if p_pin is null or p_pin !~ '^[0-9]{4,8}$' then
    raise exception 'bad_pin' using errcode = '22023';
  end if;
  update public.portal_pin
     set pin_hash = crypt(p_pin, gen_salt('bf')),
         updated_at = now(),
         updated_by = coalesce(auth.jwt() ->> 'email', '')
   where id = 1;
  delete from public.portal_attempts;
end;
$$;

-- ---------------------------------------------------------------------
-- Public / portal RPCs (anon চালাতে পারে, কিন্তু সীমিত তথ্যই পায়)
-- ---------------------------------------------------------------------

-- Public পেজের যোগাযোগের তথ্য (ব্যক্তিগত হিসাব নয়)
create or replace function public.public_settings()
returns jsonb
language sql stable security definer set search_path = public
as $$
  select jsonb_build_object(
    'address', coalesce(s.data -> 'settings' ->> 'address', ''),
    'phone', coalesce(s.data -> 'settings' ->> 'phone', ''),
    'whatsapp', coalesce(s.data -> 'settings' ->> 'whatsapp', ''),
    'vacancyInfo', coalesce(s.data -> 'settings' ->> 'vacancyInfo', ''),
    'pinSet', (select pin_hash is not null from public.portal_pin where id = 1)
  )
  from public.app_state s where s.id = 1;
$$;

-- Portal-এ নাম বাছার তালিকা (শুধু সক্রিয় বর্ডারের নাম/ID/ফ্ল্যাট/রুম)
create or replace function public.portal_boarders()
returns jsonb
language sql stable security definer set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', b ->> 'id',
    'code', b ->> 'code',
    'name', b ->> 'name',
    'flatNumber', b ->> 'flatNumber',
    'roomName', b ->> 'roomName'
  ) order by b ->> 'flatNumber', b ->> 'roomName', b ->> 'name'), '[]'::jsonb)
  from public.app_state s,
       jsonb_array_elements(coalesce(s.data -> 'boarders', '[]'::jsonb)) b
  where s.id = 1 and coalesce(b ->> 'status', 'active') = 'active';
$$;

-- PIN যাচাইয়ের ভিতরের কাজ: ঠিক হলে true, ভুল হলে false + lockout হিসাব।
-- বাইরে থেকে সরাসরি চালানো যায় না (execute অধিকার দেওয়া হয়নি)।
create or replace function public.verify_portal_pin(p_boarder_id text, p_pin text)
returns boolean
language plpgsql security definer set search_path = public, extensions
as $$
declare
  stored_hash text;
  attempt public.portal_attempts%rowtype;
begin
  select pin_hash into stored_hash from public.portal_pin where id = 1;
  if stored_hash is null or p_pin is null then
    return false;
  end if;

  select * into attempt from public.portal_attempts where boarder_id = p_boarder_id;
  if attempt.locked_until is not null and attempt.locked_until > now() then
    return false;
  end if;

  if stored_hash = crypt(p_pin, stored_hash) then
    delete from public.portal_attempts where boarder_id = p_boarder_id;
    return true;
  end if;

  insert into public.portal_attempts (boarder_id, failed_count, last_attempt_at)
  values (p_boarder_id, 1, now())
  on conflict (boarder_id) do update
    set failed_count = case
          when public.portal_attempts.last_attempt_at < now() - interval '15 minutes'
            then 1
          else public.portal_attempts.failed_count + 1
        end,
        locked_until = case
          when public.portal_attempts.last_attempt_at >= now() - interval '15 minutes'
           and public.portal_attempts.failed_count + 1 >= 5
            then now() + interval '15 minutes'
          else null
        end,
        last_attempt_at = now();
  return false;
end;
$$;
revoke all on function public.verify_portal_pin(text, text) from public, anon, authenticated;

-- বর্ডারের নিজের হিসাব (PIN ঠিক হলেই; অন্য কারো তথ্য আসে না)
create or replace function public.portal_login(p_boarder_id text, p_pin text)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  state jsonb;
  me jsonb;
begin
  if not public.verify_portal_pin(p_boarder_id, p_pin) then
    return null;
  end if;
  select data into state from public.app_state where id = 1;
  if state is null then
    return null;
  end if;

  select b into me
  from jsonb_array_elements(coalesce(state -> 'boarders', '[]'::jsonb)) b
  where b ->> 'id' = p_boarder_id
  limit 1;
  if me is null then
    return null;
  end if;

  return jsonb_build_object(
    'version', coalesce((state ->> 'version')::int, 2),
    'settings', jsonb_build_object(
      'address', coalesce(state -> 'settings' ->> 'address', ''),
      'phone', coalesce(state -> 'settings' ->> 'phone', ''),
      'whatsapp', coalesce(state -> 'settings' ->> 'whatsapp', ''),
      'pin', '',
      'pinSet', true,
      'vacancyInfo', coalesce(state -> 'settings' ->> 'vacancyInfo', '')
    ),
    'boarders', jsonb_build_array(me),
    'months', coalesce(state -> 'months', '[]'::jsonb),
    'entries', coalesce((
      select jsonb_agg(e) from jsonb_array_elements(coalesce(state -> 'entries', '[]'::jsonb)) e
      where e ->> 'boarderId' = p_boarder_id
    ), '[]'::jsonb),
    'payments', coalesce((
      select jsonb_agg(p) from jsonb_array_elements(coalesce(state -> 'payments', '[]'::jsonb)) p
      where p ->> 'boarderId' = p_boarder_id
    ), '[]'::jsonb),
    'notices', coalesce(state -> 'notices', '[]'::jsonb),
    'tickets', coalesce((
      select jsonb_agg(t) from jsonb_array_elements(coalesce(state -> 'tickets', '[]'::jsonb)) t
      where t ->> 'boarderId' = p_boarder_id
    ), '[]'::jsonb),
    'audit', '[]'::jsonb,
    'boarderCounter', 0,
    'receiptCounter', 0
  );
end;
$$;

-- Portal থেকে অভিযোগ/অনুরোধ (PIN যাচাইসহ; state-এর version বাড়ে,
-- তাই কারো খোলা পেজ পুরনো version দিয়ে overwrite করতে পারবে না)
create or replace function public.portal_submit_ticket(
  p_boarder_id text, p_pin text, p_category text, p_description text
)
returns boolean
language plpgsql security definer set search_path = public
as $$
declare
  state jsonb;
  me jsonb;
  ticket jsonb;
  audit_entry jsonb;
begin
  if p_description is null or length(trim(p_description)) = 0
     or length(p_description) > 2000 then
    return false;
  end if;
  if not public.verify_portal_pin(p_boarder_id, p_pin) then
    return false;
  end if;

  select data into state from public.app_state where id = 1 for update;
  if state is null then
    return false;
  end if;
  select b into me
  from jsonb_array_elements(coalesce(state -> 'boarders', '[]'::jsonb)) b
  where b ->> 'id' = p_boarder_id
  limit 1;
  if me is null then
    return false;
  end if;

  ticket := jsonb_build_object(
    'id', gen_random_uuid()::text,
    'boarderId', p_boarder_id,
    'locationSnapshot', 'ফ্ল্যাট ' || coalesce(me ->> 'flatNumber', '')
      || ' · রুম ' || coalesce(me ->> 'roomName', ''),
    'category', coalesce(nullif(trim(p_category), ''), 'অন্যান্য'),
    'description', trim(p_description),
    'status', 'pending',
    'editorNote', '',
    'createdAt', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'updatedAt', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
  );
  audit_entry := jsonb_build_object(
    'id', gen_random_uuid()::text,
    'at', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'actor', coalesce(me ->> 'name', 'বর্ডার'),
    'summary', 'অভিযোগ/অনুরোধ: ' || coalesce(me ->> 'name', '')
      || ' (' || coalesce(nullif(trim(p_category), ''), 'অন্যান্য') || ')',
    'oldValue', '',
    'newValue', ''
  );

  state := jsonb_set(state, '{tickets}',
    jsonb_build_array(ticket) || coalesce(state -> 'tickets', '[]'::jsonb));
  state := jsonb_set(state, '{audit}',
    (jsonb_build_array(audit_entry) || coalesce(state -> 'audit', '[]'::jsonb)));

  update public.app_state
     set data = state, version = version + 1, updated_at = now(),
         updated_by = 'বর্ডার পোর্টাল'
   where id = 1;
  return true;
end;
$$;

-- ---------------------------------------------------------------------
-- অ্যাডমিন ব্যবস্থাপনা (শুধু Admin, website-এর সেটিংস থেকে)
-- Admin/Moderator সংখ্যা নির্দিষ্ট নয়। শেষ সক্রিয় Admin-কে বন্ধ করা
-- বা Moderator করা যায় না — সবাই lockout হয়ে যাওয়া আটকাতে।
-- ---------------------------------------------------------------------

create or replace function public.list_editors()
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'not_admin' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'email', e.email, 'name', e.name, 'role', e.role_label,
      'is_active', e.is_active
    ) order by case e.role_label when 'Admin' then 0 else 1 end, e.email)
    from public.editors e
  ), '[]'::jsonb);
end;
$$;

-- নতুন Admin/Moderator নিয়োগ বা বিদ্যমানের নাম/ভূমিকা বদল। যোগ করলে সক্রিয় হয়।
create or replace function public.upsert_editor(p_email text, p_name text, p_role text)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  clean_email text := lower(trim(coalesce(p_email, '')));
  existing public.editors%rowtype;
  active_admins int;
begin
  if not public.is_admin() then
    raise exception 'not_admin' using errcode = '42501';
  end if;
  if clean_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'bad_email' using errcode = '22023';
  end if;
  if p_role not in ('Admin', 'Moderator') then
    raise exception 'bad_role' using errcode = '22023';
  end if;

  select * into existing from public.editors where lower(email) = clean_email;
  -- শেষ সক্রিয় Admin-কে Moderator করা যাবে না
  if existing.email is not null and existing.is_active
     and existing.role_label = 'Admin' and p_role <> 'Admin' then
    select count(*) into active_admins from public.editors
     where is_active and role_label = 'Admin';
    if active_admins <= 1 then
      raise exception 'last_admin' using errcode = '23514';
    end if;
  end if;

  insert into public.editors (email, name, role_label, is_active)
  values (clean_email, coalesce(trim(p_name), ''), p_role, true)
  on conflict (email) do update
    set name = excluded.name, role_label = excluded.role_label, is_active = true;
  return jsonb_build_object('email', clean_email,
    'name', coalesce(trim(p_name), ''), 'role', p_role, 'is_active', true);
end;
$$;

-- Admin/Moderator বন্ধ/চালু করা। শেষ সক্রিয় Admin বন্ধ করা যাবে না।
create or replace function public.set_editor_active(p_email text, p_active boolean)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  clean_email text := lower(trim(coalesce(p_email, '')));
  existing public.editors%rowtype;
  active_admins int;
begin
  if not public.is_admin() then
    raise exception 'not_admin' using errcode = '42501';
  end if;
  select * into existing from public.editors where lower(email) = clean_email;
  if existing.email is null then
    raise exception 'editor_not_found' using errcode = 'P0002';
  end if;
  if not coalesce(p_active, false) and existing.is_active
     and existing.role_label = 'Admin' then
    select count(*) into active_admins from public.editors
     where is_active and role_label = 'Admin';
    if active_admins <= 1 then
      raise exception 'last_admin' using errcode = '23514';
    end if;
  end if;
  update public.editors set is_active = coalesce(p_active, false)
   where lower(email) = clean_email;
  return jsonb_build_object('email', existing.email, 'name', existing.name,
    'role', existing.role_label, 'is_active', coalesce(p_active, false));
end;
$$;

-- ---------------------------------------------------------------------
-- Execute অধিকার: যার যেটা দরকার শুধু সেটাই
-- ---------------------------------------------------------------------
revoke all on function public.current_editor_role() from public, anon, authenticated;
revoke all on function public.is_editor() from public, anon, authenticated;
revoke all on function public.is_admin() from public, anon, authenticated;
-- পুরনো সর্বোচ্চ-ভূমিকার helper থাকলে সরিয়ে দেওয়া (নতুন নাম is_admin)
drop function if exists public.is_super_admin();

revoke all on function public.my_editor_profile() from public, anon;
grant execute on function public.my_editor_profile() to authenticated;

revoke all on function public.get_app_state() from public, anon;
grant execute on function public.get_app_state() to authenticated;

revoke all on function public.save_app_state(jsonb, bigint) from public, anon;
grant execute on function public.save_app_state(jsonb, bigint) to authenticated;

revoke all on function public.set_portal_pin(text) from public, anon;
grant execute on function public.set_portal_pin(text) to authenticated;

revoke all on function public.list_editors() from public, anon;
grant execute on function public.list_editors() to authenticated;

revoke all on function public.upsert_editor(text, text, text) from public, anon;
grant execute on function public.upsert_editor(text, text, text) to authenticated;

revoke all on function public.set_editor_active(text, boolean) from public, anon;
grant execute on function public.set_editor_active(text, boolean) to authenticated;

grant execute on function public.public_settings() to anon, authenticated;
grant execute on function public.portal_boarders() to anon, authenticated;
grant execute on function public.portal_login(text, text) to anon, authenticated;
grant execute on function public.portal_submit_ticket(text, text, text, text) to anon, authenticated;

-- ---------------------------------------------------------------------
-- প্রথম Admin বসানোর উদাহরণ (আসল email দিয়ে বদলে চালান; পরে বাকি
-- Admin/Moderator website থেকেই নিয়োগ দেওয়া যাবে, সংখ্যা নির্দিষ্ট নয়):
--
-- insert into public.editors (email, name, role_label) values
--   ('admin@example.com', 'Admin', 'Admin'),
--   ('moderator@example.com', 'Moderator', 'Moderator')
-- on conflict (email) do update
--   set name = excluded.name, role_label = excluded.role_label, is_active = true;
--
-- Login পেজে নতুন account খোলার option নেই। প্রথম Admin-এর account
-- একবার dashboard থেকে তৈরি করুন (Authentication → Users → Invite
-- user: email-এর link থেকে তিনি নিজের password বসাবেন; password
-- reset link দিয়ে নতুন account হয় না)। পরের সব Admin/Moderator-এর
-- account Admin website-এর সেটিংস → অ্যাডমিন ব্যবস্থাপনা থেকে password
-- বসিয়ে তৈরি করবেন, তারপর email+password বুঝিয়ে দেবেন — যাঁদের
-- দেওয়া হবে শুধু তাঁরাই login করতে পারবেন। সেজন্য Authentication →
-- Providers → Email-এ "Allow new users to sign up" চালু রাখুন (বন্ধ
-- থাকলে Admin-এর তৈরি করা account-ও হবে না); "Confirm email" বন্ধ
-- থাকলে নতুন সদস্য সঙ্গে সঙ্গে login করতে পারবেন, চালু থাকলে আগে
-- confirmation link চাপতে হবে। allowlist-এর বাইরের কারো account
-- থাকলেও কোনো হিসাব দেখতে পারবে না (RPC-তে যাচাই হয়)।
-- ---------------------------------------------------------------------
