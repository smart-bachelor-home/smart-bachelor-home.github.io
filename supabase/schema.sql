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
--   * বর্ডার portal: username (নামের শেষ অংশ + ফ্ল্যাট + রুম) + common PIN,
--     যাচাই database-এর ভিতরে (RPC),
--     শুধু ওই বর্ডারের হিসাবই ফেরত আসে। PIN যাচাই bcrypt hash-এ হয়।
--   * anon (login ছাড়া) শুধু public_settings / portal_login /
--     portal_submit_ticket / portal_submit_money_request /
--     portal_submit_meal RPC
--     চালাতে পারে — কোনো table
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

-- বর্ডার portal-এর common PIN। যাচাই bcrypt hash দিয়ে হয়; পাশাপাশি
-- pin_plain-এ অঙ্কটাও থাকে শুধু login করা Admin/Moderator-কে
-- Settings-এর PIN ঘরে দেখানোর জন্য (মালিকের নির্দেশ 2026-12-30:
-- "PIN set করা আছে না বরং PINটাই show করে", যাতে আরেকজন Admin
-- এসে নতুন PIN set না করেন)। pin_plain কখনো public/portal RPC,
-- app_state, backup বা log-এ যায় না — শুধু get_portal_pin RPC
-- (editor-only) দিয়ে আসে। পুরনো PIN-এর pin_plain খালি থাকবে
-- (hash থেকে অঙ্ক বের করা যায় না) — একবার নতুন করে set করলেই
-- তারপর থেকে অঙ্ক দেখাবে।
create table if not exists public.portal_pin (
  id int primary key check (id = 1),
  pin_hash text,
  pin_plain text,
  updated_at timestamptz,
  updated_by text
);
alter table public.portal_pin add column if not exists pin_plain text;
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

  -- settings.pin সবসময় মুছে রাখা হয় (PIN থাকে portal_pin-এ, state-এ নয়)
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

-- Portal PIN বসানো/বদলানো (Admin ও Moderator দুজনেই; যাচাইয়ের
-- জন্য bcrypt hash, Settings-এ দেখানোর জন্য pin_plain-ও রাখা হয়)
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
         pin_plain = p_pin,
         updated_at = now(),
         updated_by = coalesce(auth.jwt() ->> 'email', '')
   where id = 1;
  delete from public.portal_attempts where true;
end;
$$;

-- বর্তমান PIN-এর অঙ্ক (শুধু login করা Admin/Moderator; Settings-এর
-- PIN ঘরে watermark আকারে দেখানোর জন্য)। পুরনো নিয়মে set করা
-- PIN-এর অঙ্ক জানা নেই বলে null ফেরত আসবে — একবার নতুন করে
-- set করলেই তারপর থেকে অঙ্ক আসবে।
create or replace function public.get_portal_pin()
returns text
language plpgsql stable security definer set search_path = public
as $$
declare
  v_pin text;
begin
  if not public.is_editor() then
    raise exception 'not_an_editor' using errcode = '42501';
  end if;
  select pin_plain into v_pin from public.portal_pin where id = 1;
  return v_pin;
end;
$$;

-- ---------------------------------------------------------------------
-- Public / portal RPCs (anon চালাতে পারে, কিন্তু সীমিত তথ্যই পায়)
-- ---------------------------------------------------------------------

-- Public পেজের যোগাযোগের তথ্য (ব্যক্তিগত হিসাব নয়)।
-- খালি সিট auto হিসাবের জন্য মোট সিট ও সক্রিয় বর্ডার সংখ্যা —
-- শুধু সংখ্যা দুটো, কারো নাম নয়। খালি = মোট − সক্রিয়।
create or replace function public.public_settings()
returns jsonb
language sql stable security definer set search_path = public
as $$
  select jsonb_build_object(
    'address', coalesce(s.data -> 'settings' ->> 'address', ''),
    'phone', coalesce(s.data -> 'settings' ->> 'phone', ''),
    'whatsapp', coalesce(s.data -> 'settings' ->> 'whatsapp', ''),
    'totalSeats', coalesce((s.data -> 'settings' ->> 'totalSeats')::int, 0),
    'activeBoarders', (
      select count(*)::int
      from jsonb_array_elements(coalesce(s.data -> 'boarders', '[]'::jsonb)) b
      where coalesce(b ->> 'status', 'active') = 'active'
    ),
    'pinSet', (select pin_hash is not null from public.portal_pin where id = 1)
  )
  from public.app_state s where s.id = 1;
$$;

-- বর্ডার username: নামের শেষ অংশ + ফ্ল্যাট নম্বর + রুম (A/B/C)।
-- যেমন "রহিম উদ্দিন", ফ্ল্যাট 603, রুম B → উদ্দিন603B।
-- তুলনার সময় বড়/ছোট হাতের অক্ষর, ফাঁকা জায়গা আর বাংলা সংখ্যা
-- উপেক্ষা করা হয়। Website-এর lib/utils.ts হুবহু একই নিয়ম ব্যবহার
-- করে — একটা বদলালে অন্যটাও বদলাতে হবে।
-- আগের নাম-বাছার তালিকা (portal_boarders) আর নেই: সবার নাম প্রকাশ
-- পায় না, বর্ডার নিজের username + common PIN দিয়ে ঢোকেন।
drop function if exists public.portal_boarders();

create or replace function public.portal_normalize_username(p_value text)
returns text
language sql immutable
as $$
  select translate(
    lower(regexp_replace(coalesce(p_value, ''), '\s+', '', 'g')),
    '০১২৩৪৫৬৭৮৯', '0123456789');
$$;
revoke all on function public.portal_normalize_username(text)
  from public, anon, authenticated;

-- একজন বর্ডারের মূল username (duplicate বাদে), তুলনার রূপে
create or replace function public.portal_username_base(p_boarder jsonb)
returns text
language sql immutable
as $$
  select public.portal_normalize_username(
    regexp_replace(coalesce(
      (regexp_split_to_array(trim(coalesce(p_boarder ->> 'name', '')), '\s+'))
        [array_length(regexp_split_to_array(trim(coalesce(p_boarder ->> 'name', '')), '\s+'), 1)],
      ''), '[.,।]+$', '')
    || coalesce(p_boarder ->> 'flatNumber', '')
    || upper(trim(coalesce(p_boarder ->> 'roomName', ''))));
$$;
revoke all on function public.portal_username_base(jsonb)
  from public, anon, authenticated;

-- Username দিয়ে সক্রিয় বর্ডারের id। একই মূল username দুজনের হলে
-- যোগদানের তারিখ → code → id ক্রমে প্রথমজন মূলটা, পরেরজনদের শেষে
-- 2, 3… (website-এর boarderUsernames-এর সঙ্গে মিলিয়ে)।
-- চলে যাওয়া বর্ডারও ক্রমে থাকে, যাতে কারো username হঠাৎ বদলে না যায়;
-- কিন্তু login শুধু সক্রিয় বর্ডারেরই হবে। নমুনা বর্ডার (sample- id)
-- সবার পরে — নমুনা যোগে আসল বর্ডারের username বদলাবে না।
create or replace function public.portal_boarder_id(p_username text)
returns text
language plpgsql stable security definer set search_path = public
as $$
declare
  target text := public.portal_normalize_username(p_username);
  found_id text;
begin
  if target = '' then
    return null;
  end if;
  with boarders as (
    select b
    from public.app_state s,
         jsonb_array_elements(coalesce(s.data -> 'boarders', '[]'::jsonb)) b
    where s.id = 1
  ),
  ranked as (
    select b,
           public.portal_username_base(b) as base,
           row_number() over (
             partition by public.portal_username_base(b)
             order by case when coalesce(b ->> 'id', '') like 'sample-%'
                           then 1 else 0 end,
                      coalesce(b ->> 'joinDate', ''),
                      coalesce(b ->> 'code', ''),
                      coalesce(b ->> 'id', '')
           ) as rn
    from boarders
  )
  select b ->> 'id' into found_id
  from ranked
  where coalesce(b ->> 'status', 'active') = 'active'
    and base || case when rn > 1 then rn::text else '' end = target
  limit 1;
  return found_id;
end;
$$;
revoke all on function public.portal_boarder_id(text)
  from public, anon, authenticated;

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
  -- একই বর্ডারের PIN যাচাই একে একে চলবে — parallel চেষ্টায়
  -- lockout bypass হবে না (recheck 2026-12-28)
  perform pg_advisory_xact_lock(hashtext('portal_pin:' || coalesce(p_boarder_id, '')));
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

-- Auto মিল জমা (মালিকের নির্দেশ 2026-12-30): 2026-12-30 থেকে
-- ডাইনিং চালু বর্ডারের প্রতিদিন দুপুর+রাত (২ মিল) নিজে থেকে
-- হিসাবে জমে; বর্ডার পোর্টালে শুধু দুপুর/রাত আলাদা বন্ধ করেন।
-- আগাম বন্ধ করা দিনের entry থাকলে ওই দিন এলে তার count-ই যোগ
-- হয়। শুধু বদলটুকু (delta) মিল সংখ্যায় যোগ হয়, তাই Admin
-- হাতে বসানো মিল সংখ্যা (অতিরিক্ত/guest মিলসহ) মুছে যায় না।
-- ডাইনিং বন্ধ/বিদায়ী বর্ডার, লক মাস, যোগদানের আগের দিন বাদ।
-- মাস/হিসাব তৈরি না থাকলে entry জমা থাকে (accrued নয়) — হিসাব
-- তৈরির সময় website মোটটা বসিয়ে দেয়। শুধু ভিতরের কাজে,
-- বাইরে থেকে চালানো যায় না।
create or replace function public.accrue_auto_meals(
  p_state jsonb, p_boarder_id text
)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  state jsonb := p_state;
  me jsonb;
  v_month jsonb;
  v_entry jsonb;
  v_existing jsonb;
  v_today date := (now() at time zone 'Asia/Dhaka')::date;
  v_from date;
  d date;
  v_now text := to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
begin
  if v_today < date '2026-12-30' then
    return state;
  end if;
  select b into me
  from jsonb_array_elements(coalesce(state -> 'boarders', '[]'::jsonb)) b
  where b ->> 'id' = p_boarder_id
  limit 1;
  if me is null
     or coalesce(me ->> 'status', 'active') = 'left'
     or not coalesce((me ->> 'dining')::boolean, false) then
    return state;
  end if;
  v_from := date '2026-12-30';
  if coalesce(me ->> 'joinDate', '') ~ '^\d{4}-\d{2}-\d{2}$' then
    v_from := greatest(v_from, (me ->> 'joinDate')::date);
  end if;
  if coalesce(me ->> 'mealAutoFrom', '') ~ '^\d{4}-\d{2}-\d{2}$' then
    v_from := greatest(v_from, (me ->> 'mealAutoFrom')::date);
  end if;

  d := v_from;
  while d <= v_today loop
    select m into v_month
    from jsonb_array_elements(coalesce(state -> 'months', '[]'::jsonb)) m
    where (m ->> 'year')::int = extract(year from d)::int
      and (m ->> 'month')::int = extract(month from d)::int
    limit 1;
    if v_month is null
       or not coalesce((v_month ->> 'locked')::boolean, false) then
      v_entry := null;
      if v_month is not null then
        select e into v_entry
        from jsonb_array_elements(coalesce(state -> 'entries', '[]'::jsonb)) e
        where e ->> 'monthId' = v_month ->> 'id'
          and e ->> 'boarderId' = p_boarder_id
        limit 1;
      end if;
      if v_entry is null
         or coalesce((v_entry ->> 'diningEnabled')::boolean, true) then
        select x into v_existing
        from jsonb_array_elements(coalesce(state -> 'mealEntries', '[]'::jsonb)) x
        where x ->> 'boarderId' = p_boarder_id
          and x ->> 'date' = to_char(d, 'YYYY-MM-DD')
        limit 1;
        if v_existing is null then
          state := jsonb_set(state, '{mealEntries}',
            jsonb_build_array(jsonb_build_object(
              'id', gen_random_uuid()::text,
              'boarderId', p_boarder_id,
              'date', to_char(d, 'YYYY-MM-DD'),
              'count', 2,
              'lunch', true,
              'dinner', true,
              'accrued', v_entry is not null,
              'createdAt', v_now,
              'updatedAt', v_now
            )) || coalesce(state -> 'mealEntries', '[]'::jsonb));
          if v_entry is not null then
            state := jsonb_set(state, '{entries}', coalesce((
              select jsonb_agg(
                case when e ->> 'id' = v_entry ->> 'id'
                  then jsonb_set(e, '{mealCount}',
                    to_jsonb(greatest(0, coalesce((e ->> 'mealCount')::int, 0) + 2)))
                  else e end)
              from jsonb_array_elements(coalesce(state -> 'entries', '[]'::jsonb)) e
            ), '[]'::jsonb));
          end if;
        elsif (v_existing ->> 'accrued') = 'false' and v_entry is not null then
          state := jsonb_set(state, '{entries}', coalesce((
            select jsonb_agg(
              case when e ->> 'id' = v_entry ->> 'id'
                then jsonb_set(e, '{mealCount}',
                  to_jsonb(greatest(0,
                    coalesce((e ->> 'mealCount')::int, 0)
                    + coalesce((v_existing ->> 'count')::int, 0))))
                else e end)
            from jsonb_array_elements(coalesce(state -> 'entries', '[]'::jsonb)) e
          ), '[]'::jsonb));
          state := jsonb_set(state, '{mealEntries}', coalesce((
            select jsonb_agg(
              case when x ->> 'id' = v_existing ->> 'id'
                then x || jsonb_build_object('accrued', true, 'updatedAt', v_now)
                else x end)
            from jsonb_array_elements(state -> 'mealEntries') x
          ), '[]'::jsonb));
        end if;
      end if;
    end if;
    d := d + 1;
  end loop;
  return state;
end;
$$;
revoke all on function public.accrue_auto_meals(jsonb, text)
  from public, anon, authenticated;

-- বর্ডারের নিজের হিসাব (username + PIN ঠিক হলেই; অন্য কারো তথ্য আসে না।
-- ভুল username আর ভুল PIN-এর ফল একই — কোনটা ভুল তা জানা যায় না)
create or replace function public.portal_login(p_username text, p_pin text)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  state jsonb;
  v_new_state jsonb;
  me jsonb;
  v_boarder_id text := public.portal_boarder_id(p_username);
begin
  if v_boarder_id is null then
    -- অজানা username-এও PIN চেষ্টার lockout হিসাব চলবে
    perform public.verify_portal_pin(
      'username:' || public.portal_normalize_username(p_username), p_pin);
    return null;
  end if;
  if not public.verify_portal_pin(v_boarder_id, p_pin) then
    return null;
  end if;
  select data into state from public.app_state where id = 1 for update;
  if state is null then
    return null;
  end if;

  select b into me
  from jsonb_array_elements(coalesce(state -> 'boarders', '[]'::jsonb)) b
  where b ->> 'id' = v_boarder_id
  limit 1;
  if me is null then
    return null;
  end if;

  -- Auto মিল (দুপুর+রাত) আজ পর্যন্ত হিসাবে জমা — পোর্টালে
  -- ঢুকলেই বর্ডার নিজের হালনাগাদ মিল/চার্জ দেখবেন।
  v_new_state := public.accrue_auto_meals(state, v_boarder_id);
  if v_new_state is distinct from state then
    update public.app_state
       set data = v_new_state, version = version + 1, updated_at = now(),
           updated_by = 'বর্ডার পোর্টাল'
     where id = 1;
    state := v_new_state;
  end if;

  return jsonb_build_object(
    'version', coalesce((state ->> 'version')::int, 2),
    'settings', jsonb_build_object(
      'address', coalesce(state -> 'settings' ->> 'address', ''),
      'phone', coalesce(state -> 'settings' ->> 'phone', ''),
      'whatsapp', coalesce(state -> 'settings' ->> 'whatsapp', ''),
      'pin', '',
      'pinSet', true,
      'totalSeats', coalesce((state -> 'settings' ->> 'totalSeats')::int, 0)
    ),
    'boarders', jsonb_build_array(jsonb_build_object(
      'id', me ->> 'id', 'code', coalesce(me ->> 'code', ''),
      'name', coalesce(me ->> 'name', ''),
      'flatNumber', coalesce(me ->> 'flatNumber', ''),
      'roomName', coalesce(me ->> 'roomName', ''),
      'rent', coalesce((me ->> 'rent')::numeric, 0),
      'wifi', coalesce((me ->> 'wifi')::boolean, false),
      'dining', coalesce((me ->> 'dining')::boolean, false),
      'joinDate', coalesce(me ->> 'joinDate', ''),
      'mealAutoFrom', coalesce(me ->> 'mealAutoFrom', ''),
      'status', coalesce(me ->> 'status', 'active'),
      'photo', coalesce(me ->> 'photo', '')
    )),
    'months', coalesce(state -> 'months', '[]'::jsonb),
    'entries', coalesce((
      select jsonb_agg(e) from jsonb_array_elements(coalesce(state -> 'entries', '[]'::jsonb)) e
      where e ->> 'boarderId' = v_boarder_id
    ), '[]'::jsonb),
    'payments', coalesce((
      select jsonb_agg(p) from jsonb_array_elements(coalesce(state -> 'payments', '[]'::jsonb)) p
      where p ->> 'boarderId' = v_boarder_id
    ), '[]'::jsonb),
    'notices', coalesce(state -> 'notices', '[]'::jsonb),
    'tickets', coalesce((
      select jsonb_agg(t) from jsonb_array_elements(coalesce(state -> 'tickets', '[]'::jsonb)) t
      where t ->> 'boarderId' = v_boarder_id
    ), '[]'::jsonb),
    'moneyRequests', coalesce((
      select jsonb_agg(r) from jsonb_array_elements(coalesce(state -> 'moneyRequests', '[]'::jsonb)) r
      where r ->> 'boarderId' = v_boarder_id
    ), '[]'::jsonb),
    'mealEntries', coalesce((
      select jsonb_agg(x) from jsonb_array_elements(coalesce(state -> 'mealEntries', '[]'::jsonb)) x
      where x ->> 'boarderId' = v_boarder_id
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
  p_username text, p_pin text, p_category text, p_description text
)
returns boolean
language plpgsql security definer set search_path = public
as $$
declare
  state jsonb;
  me jsonb;
  ticket jsonb;
  audit_entry jsonb;
  v_boarder_id text := public.portal_boarder_id(p_username);
begin
  if p_description is null or length(trim(p_description)) = 0
     or length(p_description) > 2000 then
    return false;
  end if;
  if v_boarder_id is null then
    perform public.verify_portal_pin(
      'username:' || public.portal_normalize_username(p_username), p_pin);
    return false;
  end if;
  if not public.verify_portal_pin(v_boarder_id, p_pin) then
    return false;
  end if;

  select data into state from public.app_state where id = 1 for update;
  if state is null then
    return false;
  end if;
  select b into me
  from jsonb_array_elements(coalesce(state -> 'boarders', '[]'::jsonb)) b
  where b ->> 'id' = v_boarder_id
  limit 1;
  if me is null then
    return false;
  end if;

  ticket := jsonb_build_object(
    'id', gen_random_uuid()::text,
    'boarderId', v_boarder_id,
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


-- Portal থেকে Send Money Request (মালিকের নির্দেশ 2026-12-26):
-- বর্ডার বিকাশ/নগদে টাকা পাঠিয়ে transaction ID দিয়ে Admin-দের
-- জানান। PIN যাচাইসহ request online হিসাবের moneyRequests তালিকায়
-- জমা হয় (অভিযোগের মতোই, version বাড়ে) — Admin panel-এর চিঠি বক্স
-- page-এ approve-এর জন্য আসে; approve website থেকেই হয়, তখন
-- আদায় + রশিদ তৈরি হয়। একই transaction ID আগেই কোনো আদায় বা
-- অপেক্ষমাণ/অনুমোদিত request-এ থাকলে 'duplicate' ফেরত আসে,
-- দ্বিতীয়বার জমা হয় না (বাতিল request ধরা হয় না — ঠিক করে
-- আবার পাঠানো যাবে)। ফেরত: 'ok' | 'duplicate' | 'invalid' | 'auth'।
create or replace function public.portal_submit_money_request(
  p_username text, p_pin text, p_amount numeric, p_method text,
  p_trx_id text, p_sender_number text, p_note text
)
returns text
language plpgsql security definer set search_path = public
as $$
declare
  state jsonb;
  me jsonb;
  request jsonb;
  audit_entry jsonb;
  v_boarder_id text := public.portal_boarder_id(p_username);
  v_trx text := upper(regexp_replace(trim(coalesce(p_trx_id, '')), '\s+', '', 'g'));
  -- পাঠানো নম্বর বাংলা সংখ্যায় লিখলেও চলবে — ইংরেজিতে বদলে রাখা হয়
  v_sender text := translate(trim(coalesce(p_sender_number, '')),
    '০১২৩৪৫৬৭৮৯', '0123456789');
  v_note text := trim(coalesce(p_note, ''));
begin
  if p_amount is null or p_amount <= 0 or p_amount > 10000000
     or p_method not in ('bkash', 'nagad')
     or length(v_trx) < 4 or length(v_trx) > 64
     or length(regexp_replace(v_sender, '\D', '', 'g')) < 6
     or length(v_sender) > 30 or length(v_note) > 500 then
    return 'invalid';
  end if;
  if v_boarder_id is null then
    perform public.verify_portal_pin(
      'username:' || public.portal_normalize_username(p_username), p_pin);
    return 'auth';
  end if;
  if not public.verify_portal_pin(v_boarder_id, p_pin) then
    return 'auth';
  end if;

  select data into state from public.app_state where id = 1 for update;
  if state is null then
    return 'invalid';
  end if;
  select b into me
  from jsonb_array_elements(coalesce(state -> 'boarders', '[]'::jsonb)) b
  where b ->> 'id' = v_boarder_id
  limit 1;
  if me is null then
    return 'auth';
  end if;

  -- একই transaction ID দুইবার নয়: আগের আদায় বা বাতিল ছাড়া
  -- অন্য request-এ থাকলে আটকে যাবে।
  if exists (
    select 1
    from jsonb_array_elements(coalesce(state -> 'payments', '[]'::jsonb)) pay
    where upper(regexp_replace(trim(coalesce(pay ->> 'trxId', '')), '\s+', '', 'g')) = v_trx
  ) or exists (
    select 1
    from jsonb_array_elements(coalesce(state -> 'moneyRequests', '[]'::jsonb)) r
    where coalesce(r ->> 'status', 'pending') <> 'rejected'
      and upper(regexp_replace(trim(coalesce(r ->> 'trxId', '')), '\s+', '', 'g')) = v_trx
  ) then
    return 'duplicate';
  end if;

  request := jsonb_build_object(
    'id', gen_random_uuid()::text,
    'boarderId', v_boarder_id,
    'locationSnapshot', 'ফ্ল্যাট ' || coalesce(me ->> 'flatNumber', '')
      || ' · রুম ' || coalesce(me ->> 'roomName', ''),
    'amount', p_amount,
    'method', p_method,
    'trxId', trim(p_trx_id),
    'senderNumber', v_sender,
    'note', v_note,
    'status', 'pending',
    'createdAt', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'updatedAt', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'reviewedBy', '',
    'reviewedAt', '',
    'receiptNo', '',
    'monthId', ''
  );
  audit_entry := jsonb_build_object(
    'id', gen_random_uuid()::text,
    'at', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'actor', coalesce(me ->> 'name', 'বর্ডার'),
    'summary', 'Send Money Request: ' || coalesce(me ->> 'name', '')
      || ' ৳' || trim(to_char(p_amount, 'FM999999999'))
      || ' (' || case when p_method = 'bkash' then 'বিকাশ' else 'নগদ (Nagad)' end
      || ', TrxID ' || trim(p_trx_id) || ')',
    'oldValue', '',
    'newValue', ''
  );

  state := jsonb_set(state, '{moneyRequests}',
    jsonb_build_array(request) || coalesce(state -> 'moneyRequests', '[]'::jsonb));
  state := jsonb_set(state, '{audit}',
    (jsonb_build_array(audit_entry) || coalesce(state -> 'audit', '[]'::jsonb)));

  update public.app_state
     set data = state, version = version + 1, updated_at = now(),
         updated_by = 'বর্ডার পোর্টাল'
   where id = 1;
  return 'ok';
end;
$$;


-- Portal থেকে মিল বন্ধ/চালু (মালিকের নির্দেশ 2026-12-30): মিল
-- auto চালু থাকে (প্রতিদিন দুপুর+রাত), বর্ডার শুধু তারিখ বেছে
-- দুপুর আলাদা, রাত আলাদা বন্ধ বা আবার চালু করেন — আজকের বা
-- সামনের তারিখে (সর্বোচ্চ ৬২ দিন আগাম), বিগত তারিখ বদলানো
-- যায় না। PIN যাচাইসহ অবস্থা mealEntries-এ জমা হয় (lunch/
-- dinner কোনটা বন্ধ তা থাকে), আজকের বদলটুকু (delta) মাসের মিল
-- সংখ্যায় যোগ/বিয়োগ হয় — Admin হাতে বসানো মিল সংখ্যা
-- (অতিরিক্ত/guest মিলসহ) মুছে যায় না। সামনের তারিখের বন্ধ
-- আগাম জমা থাকে, ওই দিন এলে auto জমায় কম মিলটাই যোগ হয়।
-- মাস লক বা ডাইনিং বন্ধ থাকলে বন্ধ/চালু করা যাবে না।
-- ফেরত: 'ok' | 'locked' | 'dining_off' | 'invalid' | 'auth'।
drop function if exists public.portal_submit_meal(text, text, date, int);
create or replace function public.portal_submit_meal(
  p_username text, p_pin text, p_date date,
  p_lunch boolean, p_dinner boolean
)
returns text
language plpgsql security definer set search_path = public
as $$
declare
  state jsonb;
  me jsonb;
  v_month jsonb;
  v_entry jsonb;
  v_existing jsonb;
  audit_entry jsonb;
  v_boarder_id text := public.portal_boarder_id(p_username);
  v_today date := (now() at time zone 'Asia/Dhaka')::date;
  v_count int;
  v_delta int := 0;
  v_off_text text;
  v_now text := to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
begin
  if p_lunch is null or p_dinner is null
     or p_date is null
     or p_date < v_today
     or p_date > v_today + 62 then
    return 'invalid';
  end if;
  if v_boarder_id is null then
    perform public.verify_portal_pin(
      'username:' || public.portal_normalize_username(p_username), p_pin);
    return 'auth';
  end if;
  if not public.verify_portal_pin(v_boarder_id, p_pin) then
    return 'auth';
  end if;

  select data into state from public.app_state where id = 1 for update;
  if state is null then
    return 'invalid';
  end if;
  select b into me
  from jsonb_array_elements(coalesce(state -> 'boarders', '[]'::jsonb)) b
  where b ->> 'id' = v_boarder_id
  limit 1;
  if me is null then
    return 'auth';
  end if;
  if not coalesce((me ->> 'dining')::boolean, false) then
    return 'dining_off';
  end if;

  select m into v_month
  from jsonb_array_elements(coalesce(state -> 'months', '[]'::jsonb)) m
  where (m ->> 'year')::int = extract(year from p_date)::int
    and (m ->> 'month')::int = extract(month from p_date)::int
  limit 1;
  if v_month is not null and coalesce((v_month ->> 'locked')::boolean, false) then
    return 'locked';
  end if;
  if v_month is not null then
    select e into v_entry
    from jsonb_array_elements(coalesce(state -> 'entries', '[]'::jsonb)) e
    where e ->> 'monthId' = v_month ->> 'id'
      and e ->> 'boarderId' = v_boarder_id
    limit 1;
    if v_entry is not null
       and not coalesce((v_entry ->> 'diningEnabled')::boolean, true) then
      return 'dining_off';
    end if;
  end if;

  -- আগে আজ পর্যন্ত auto মিল জমা, তারপর বন্ধ/চালুর delta
  state := public.accrue_auto_meals(state, v_boarder_id);

  v_count := (case when p_lunch then 1 else 0 end)
           + (case when p_dinner then 1 else 0 end);
  v_off_text := case
    when not p_lunch and not p_dinner then 'দুপুর+রাত দুটোই বন্ধ'
    when not p_lunch then 'দুপুর বন্ধ, রাত চালু'
    when not p_dinner then 'রাত বন্ধ, দুপুর চালু'
    else 'দুপুর+রাত দুটোই চালু' end;

  select x into v_existing
  from jsonb_array_elements(coalesce(state -> 'mealEntries', '[]'::jsonb)) x
  where x ->> 'boarderId' = v_boarder_id
    and x ->> 'date' = to_char(p_date, 'YYYY-MM-DD')
  limit 1;
  if p_date = v_today and (v_existing ->> 'accrued') = 'true' then
    v_delta := v_count - coalesce((v_existing ->> 'count')::int, 0);
  end if;

  if v_existing is null then
    state := jsonb_set(state, '{mealEntries}',
      jsonb_build_array(jsonb_build_object(
        'id', gen_random_uuid()::text,
        'boarderId', v_boarder_id,
        'date', to_char(p_date, 'YYYY-MM-DD'),
        'count', v_count,
        'lunch', p_lunch,
        'dinner', p_dinner,
        'accrued', false,
        'createdAt', v_now,
        'updatedAt', v_now
      )) || coalesce(state -> 'mealEntries', '[]'::jsonb));
  else
    state := jsonb_set(state, '{mealEntries}', coalesce((
      select jsonb_agg(
        case when x ->> 'id' = v_existing ->> 'id'
          then x || jsonb_build_object(
            'count', v_count, 'lunch', p_lunch, 'dinner', p_dinner,
            'updatedAt', v_now)
          else x end)
      from jsonb_array_elements(state -> 'mealEntries') x
    ), '[]'::jsonb));
  end if;

  if v_month is not null and v_delta <> 0 then
    state := jsonb_set(state, '{entries}', coalesce((
      select jsonb_agg(
        case when e ->> 'monthId' = v_month ->> 'id'
              and e ->> 'boarderId' = v_boarder_id
          then jsonb_set(e, '{mealCount}',
            to_jsonb(greatest(0, coalesce((e ->> 'mealCount')::int, 0) + v_delta)))
          else e end)
      from jsonb_array_elements(coalesce(state -> 'entries', '[]'::jsonb)) e
    ), '[]'::jsonb));
  end if;

  audit_entry := jsonb_build_object(
    'id', gen_random_uuid()::text,
    'at', v_now,
    'actor', coalesce(me ->> 'name', 'বর্ডার'),
    'summary', 'পোর্টাল থেকে মিল: ' || coalesce(me ->> 'name', '')
      || ' — ' || to_char(p_date, 'DD/MM/YYYY') || ' ' || v_off_text
      || ' (' || v_count || ' মিল)',
    'oldValue', '',
    'newValue', ''
  );
  state := jsonb_set(state, '{audit}',
    (jsonb_build_array(audit_entry) || coalesce(state -> 'audit', '[]'::jsonb)));

  update public.app_state
     set data = state, version = version + 1, updated_at = now(),
         updated_by = 'বর্ডার পোর্টাল'
   where id = 1;
  return 'ok';
end;
$$;


-- বর্ডার registration request (মালিকের নির্দেশ 2026-12-26): নতুন
-- বর্ডার বর্ডার পোর্টালের ভিতর থেকে "স্মার্ট হোমে যোগ দিন" form-এর
-- সব ঘর পূরণ করে request পাঠান; request online হিসাবের
-- registrationRequests তালিকায় জমা হয় (চিঠি বক্সে approve-এর
-- জন্য আসে)। Registration-এ কোনো ঘর skip করা যায় না — শুধু ছবি
-- ঐচ্ছিক (ছোট JPEG data URL), বাকি সব ঘরে আসল তথ্য লাগবে
-- (-/+ চিহ্নমাত্র চলবে না; আসল WhatsApp নম্বর, NID, Facebook,
-- ফ্ল্যাট/রুম, ভাড়া, অভিভাবকের নাম ও মোবাইল যাচাই হয়)। Admin
-- panel-এর "বর্ডার যোগ করুন" form-এ skip নিয়ম আগের মতোই, সেটা
-- এই RPC-র আওতায় নয়। একই NID বা
-- WhatsApp নম্বরে সক্রিয় বর্ডার থাকলে, কিংবা অপেক্ষমাণ request
-- থাকলে duplicate আটকে যাবে (বাতিল request আটকাবে না — ঠিক
-- করে আবার পাঠানো যাবে)। চলে যাওয়া (বিদায়ী) বর্ডার আবার
-- registration করতে পারবেন — তাঁর পুরনো অনুমোদিত request-ও
-- আটকাবে না; অনুমোদিত request শুধু ওই বর্ডার এখনো সক্রিয়
-- থাকলেই আটকায়। সংরক্ষিত নম্বর বাংলা সংখ্যায় লেখা থাকলেও
-- ইংরেজিতে বদলে মেলানো হয়। অপব্যবহার ঠেকাতে
-- অপেক্ষমাণ request-এর ঊর্ধ্বসীমা আছে। PIN এখানে কোথাও নেই।
-- ফেরত: 'ok' | 'duplicate' | 'invalid'।
create or replace function public.portal_submit_registration(p_data jsonb)
returns text
language plpgsql security definer set search_path = public
as $$
declare
  state jsonb;
  request jsonb;
  audit_entry jsonb;
  v_name text := btrim(coalesce(p_data ->> 'name', ''));
  v_mobile text := btrim(coalesce(p_data ->> 'mobile', ''));
  v_facebook text := btrim(coalesce(p_data ->> 'facebook', ''));
  v_nid text := btrim(coalesce(p_data ->> 'nid', ''));
  v_photo text := coalesce(p_data ->> 'photo', '');
  v_emergency text := btrim(coalesce(p_data ->> 'emergency', ''));
  v_join_date text := btrim(coalesce(p_data ->> 'joinDate', ''));
  v_flat text := btrim(coalesce(p_data ->> 'flatNumber', ''));
  v_room text := upper(btrim(coalesce(p_data ->> 'roomName', '')));
  v_remarks text := btrim(coalesce(p_data ->> 'remarks', ''));
  -- বাংলা সংখ্যাও চলবে, যাচাইয়ের আগে ইংরেজি সংখ্যায় বদলে নেওয়া হয়
  v_mobile_digits text := regexp_replace(
    translate(v_mobile, '০১২৩৪৫৬৭৮৯', '0123456789'), '\D', '', 'g');
  v_nid_digits text := regexp_replace(
    translate(v_nid, '০১২৩৪৫৬৭৮৯', '0123456789'), '\D', '', 'g');
  v_emergency_digits text := regexp_replace(
    translate(v_emergency, '০১২৩৪৫৬৭৮৯', '0123456789'), '\D', '', 'g');
  v_flat_en text := translate(v_flat, '০১২৩৪৫৬৭৮৯', '0123456789');
  v_now text := to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  k text;
begin
  if p_data is null or jsonb_typeof(p_data) <> 'object' then
    return 'invalid';
  end if;
  -- সব ঘর mandatory, skip নেই (মালিকের নির্দেশ 2026-12-26):
  -- শুধু ছবি ঐচ্ছিক, বাকি সব ঘরে আসল তথ্য লাগবে — -/+ চিহ্নমাত্র
  -- বা ফাঁকা জায়গা দিলে চলবে না। form-এর যাচাইয়ের পাশাপাশি
  -- এখানেও একই যাচাই, যাতে বাইরে থেকে skip তথ্য ঢুকতে না পারে।
  foreach k in array array['name','mobile','facebook','nid','emergency',
      'joinDate','flatNumber','roomName','remarks'] loop
    if btrim(coalesce(p_data ->> k, '')) = ''
       or length(p_data ->> k) > 500 then
      return 'invalid';
    end if;
  end loop;
  if length(v_name) < 3
     or length(regexp_replace(v_name, '[^A-Za-zঅ-৿]', '', 'g')) < 2
     or v_mobile_digits !~ '^(880|00880)?01[3-9][0-9]{8}$'
     or not (
       v_facebook ~* '^https?://(www\.|m\.)?(facebook|fb)\.com/(profile\.php\?id=[0-9]+|[A-Za-z0-9._]{3,}.*)$'
       or v_facebook ~* '^(www\.|m\.)?(facebook|fb)\.com/(profile\.php\?id=[0-9]+|[A-Za-z0-9._]{3,}.*)$'
       or v_facebook ~ '^[A-Za-z0-9][A-Za-z0-9.]{4,}$')
     or length(v_nid_digits) not in (10, 13, 17)
     or v_flat_en !~ '^[1-9][0-9]*([/-][A-Za-z0-9]+)?$'
     or v_room !~ '^[A-Z0-9]{1,3}$'
     or length(regexp_replace(v_emergency, '[^A-Za-zঅ-৿]', '', 'g')) < 2
     or v_emergency_digits !~ '(880|00880)?01[3-9][0-9]{8}'
     or length(v_remarks) < 3
     or length(regexp_replace(v_remarks, '[^A-Za-zঅ-৿]', '', 'g')) < 2 then
    return 'invalid';
  end if;
  -- যোগদানের তারিখ আসল তারিখ হতে হবে (2026-02-30 চলবে না)
  begin
    perform v_join_date::date;
  exception when others then
    return 'invalid';
  end;
  if coalesce(p_data ->> 'rent', '') !~ '^[0-9]+(\.[0-9]+)?$'
     or coalesce(p_data ->> 'deposit', '') !~ '^[0-9]+(\.[0-9]+)?$'
     or coalesce(p_data ->> 'wifi', 'false') not in ('true', 'false')
     or coalesce(p_data ->> 'dining', 'false') not in ('true', 'false') then
    return 'invalid';
  end if;
  if length(v_name) > 200
     or v_join_date !~ '^\d{4}-\d{2}-\d{2}$'
     or coalesce((p_data ->> 'rent')::numeric, 0) <= 0
     or coalesce((p_data ->> 'rent')::numeric, 0) > 10000000
     or coalesce((p_data ->> 'deposit')::numeric, -1) < 0
     or coalesce((p_data ->> 'deposit')::numeric, 0) > 100000000
     or (v_photo <> '' and (v_photo not like 'data:image/jpeg;base64,%'
         or length(v_photo) > 60000)) then
    return 'invalid';
  end if;

  select data into state from public.app_state where id = 1 for update;
  if state is null then
    return 'invalid';
  end if;

  -- অপেক্ষমাণ request অনেক জমে গেলে নতুন request থামবে
  -- (public form-এর অপব্যবহারে হিসাব ভারী হওয়া ঠেকাতে)।
  if (select count(*) from jsonb_array_elements(
        coalesce(state -> 'registrationRequests', '[]'::jsonb)) r
      where coalesce(r ->> 'status', 'pending') = 'pending') >= 200 then
    return 'invalid';
  end if;

  -- একই NID/WhatsApp duplicate আটকানো হয় (ওপরে আসল নম্বর
  -- যাচাই হয়ে গেছে, তাই সবসময় অর্থবহ সংখ্যা থাকবে)। সংরক্ষিত
  -- নম্বর বাংলা সংখ্যায় থাকলেও translate করে ইংরেজিতে বদলে
  -- মেলানো হয়। বিদায়ী (left) বর্ডার আটকায় না — তিনি আবার
  -- registration করতে পারবেন; অনুমোদিত পুরনো request-ও শুধু
  -- ওই বর্ডার এখনো সক্রিয় থাকলেই আটকায়।
  if exists (
    select 1 from jsonb_array_elements(coalesce(state -> 'boarders', '[]'::jsonb)) b
    where coalesce(b ->> 'status', 'active') <> 'left'
      and ((length(v_nid_digits) >= 6
          and regexp_replace(
                translate(coalesce(b ->> 'nid', ''), '০১২৩৪৫৬৭৮৯', '0123456789'),
                '\D', '', 'g') = v_nid_digits)
       or (length(v_mobile_digits) >= 11
          and right(regexp_replace(
                translate(coalesce(b ->> 'mobile', ''), '০১২৩৪৫৬৭৮৯', '0123456789'),
                '\D', '', 'g'), 11)
              = right(v_mobile_digits, 11)))
  ) or exists (
    select 1 from jsonb_array_elements(
        coalesce(state -> 'registrationRequests', '[]'::jsonb)) r
    where (coalesce(r ->> 'status', 'pending') = 'pending'
        or (r ->> 'status' = 'approved'
            and exists (
              select 1 from jsonb_array_elements(
                  coalesce(state -> 'boarders', '[]'::jsonb)) ab
              where ab ->> 'id' = r ->> 'boarderId'
                and coalesce(ab ->> 'status', 'active') <> 'left')))
      and ((length(v_nid_digits) >= 6
          and regexp_replace(
                translate(coalesce(r ->> 'nid', ''), '০১২৩৪৫৬৭৮৯', '0123456789'),
                '\D', '', 'g') = v_nid_digits)
        or (length(v_mobile_digits) >= 11
          and right(regexp_replace(
                translate(coalesce(r ->> 'mobile', ''), '০১২৩৪৫৬৭৮৯', '0123456789'),
                '\D', '', 'g'), 11)
              = right(v_mobile_digits, 11)))
  ) then
    return 'duplicate';
  end if;

  request := jsonb_build_object(
    'id', gen_random_uuid()::text,
    'name', v_name,
    'mobile', v_mobile,
    'facebook', v_facebook,
    'nid', v_nid,
    'photo', v_photo,
    'emergency', v_emergency,
    'joinDate', v_join_date,
    'flatNumber', v_flat_en,
    'roomName', v_room,
    'rent', coalesce((p_data ->> 'rent')::numeric, 0),
    'wifi', coalesce((p_data ->> 'wifi')::boolean, false),
    'dining', coalesce((p_data ->> 'dining')::boolean, false),
    'deposit', coalesce((p_data ->> 'deposit')::numeric, 0),
    'remarks', v_remarks,
    'status', 'pending',
    'createdAt', v_now,
    'updatedAt', v_now,
    'reviewedBy', '',
    'reviewedAt', '',
    'boarderId', ''
  );
  audit_entry := jsonb_build_object(
    'id', gen_random_uuid()::text,
    'at', v_now,
    'actor', v_name,
    'summary', 'নতুন registration request: ' || v_name
      || ' (ফ্ল্যাট ' || v_flat_en
      || ' · রুম ' || v_room || ')',
    'oldValue', '',
    'newValue', ''
  );

  state := jsonb_set(state, '{registrationRequests}',
    jsonb_build_array(request)
      || coalesce(state -> 'registrationRequests', '[]'::jsonb));
  state := jsonb_set(state, '{audit}',
    (jsonb_build_array(audit_entry) || coalesce(state -> 'audit', '[]'::jsonb)));

  update public.app_state
     set data = state, version = version + 1, updated_at = now(),
         updated_by = 'Registration request'
   where id = 1;
  return 'ok';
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

-- নতুন Admin/Moderator নিয়োগ বা বিদ্যমানের নাম/ভূমিকা বদল।
-- নতুন যোগ করলে সক্রিয় হয়; কিন্তু বন্ধ (deactivate) করা
-- সদস্যের নাম/ভূমিকা Save করলে তিনি নিজে থেকে আবার চালু হবেন
-- না — চালু করতে set_editor_active আলাদা করে চালাতে হবে।
create or replace function public.upsert_editor(p_email text, p_name text, p_role text)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  clean_email text := lower(trim(coalesce(p_email, '')));
  existing public.editors%rowtype;
  active_admins int;
  v_active boolean;
begin
  perform pg_advisory_xact_lock(hashtext('editors_admin_guard'));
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
  -- নতুন নিয়োগে Name বাধ্যতামূলক
  if existing.email is null and trim(coalesce(p_name, '')) = '' then
    raise exception 'bad_name' using errcode = '22023';
  end if;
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
    -- বিদ্যমান সদস্যের চালু/বন্ধ অবস্থা আগেরটাই থাকবে
    set name = excluded.name, role_label = excluded.role_label,
        is_active = editors.is_active
  returning is_active into v_active;
  return jsonb_build_object('email', clean_email,
    'name', coalesce(trim(p_name), ''), 'role', p_role,
    'is_active', coalesce(v_active, true));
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
  perform pg_advisory_xact_lock(hashtext('editors_admin_guard'));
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

revoke all on function public.get_portal_pin() from public, anon;
grant execute on function public.get_portal_pin() to authenticated;

revoke all on function public.list_editors() from public, anon;
grant execute on function public.list_editors() to authenticated;

revoke all on function public.upsert_editor(text, text, text) from public, anon;
grant execute on function public.upsert_editor(text, text, text) to authenticated;

revoke all on function public.set_editor_active(text, boolean) from public, anon;
grant execute on function public.set_editor_active(text, boolean) to authenticated;

grant execute on function public.public_settings() to anon, authenticated;
grant execute on function public.portal_login(text, text) to anon, authenticated;
grant execute on function public.portal_submit_ticket(text, text, text, text) to anon, authenticated;
grant execute on function public.portal_submit_money_request(text, text, numeric, text, text, text, text) to anon, authenticated;
grant execute on function public.portal_submit_meal(text, text, date, boolean, boolean) to anon, authenticated;
grant execute on function public.portal_submit_registration(jsonb) to anon, authenticated;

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
