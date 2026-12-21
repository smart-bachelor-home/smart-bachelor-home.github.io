-- স্মার্ট ব্যাচেলর হোম — Supabase schema (পরবর্তী ধাপ: multi-device)
-- Supabase Dashboard → SQL Editor-এ পুরো ফাইলটি চালান।
-- Editor অ্যাকাউন্ট: Authentication-এ ব্যবহারকারী তৈরি করে editors টেবিলে সারি যোগ করুন।
-- Boarder পোর্টাল: প্রত্যেক বর্ডারের জন্য auth ব্যবহারকারী তৈরি করে boarders.auth_user_id বসান।

create extension if not exists pgcrypto;

create table if not exists public.editors (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null,
  email text not null unique,
  role_label text not null check (role_label in ('Super Admin', 'Editor 1', 'Editor 2')),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.rooms (
  id uuid primary key default gen_random_uuid(),
  room_number text not null unique,
  name text not null default '',
  type text not null default 'সাধারণ রুম',
  whole_room boolean not null default false,
  attached_bath boolean not null default false,
  balcony boolean not null default false,
  furnished text not null default '',
  notes text not null default '',
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.seats (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms (id) on delete cascade,
  label text not null,
  rent numeric(12,2) not null default 0 check (rent >= 0),
  created_at timestamptz not null default now()
);

create table if not exists public.boarders (
  id uuid primary key default gen_random_uuid(),
  boarder_id text not null unique,
  auth_user_id uuid unique references auth.users (id) on delete set null,
  full_name text not null,
  phone text not null default '',
  emergency_contact text not null default '',
  room_id uuid references public.rooms (id) on delete set null,
  seat_id uuid unique references public.seats (id) on delete set null,
  monthly_rent numeric(12,2) not null default 0 check (monthly_rent >= 0),
  wifi boolean not null default true,
  dining boolean not null default true,
  security_deposit numeric(12,2) not null default 0 check (security_deposit >= 0),
  join_date date,
  leave_date date,
  status text not null default 'active' check (status in ('active', 'left')),
  remarks text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.billing_months (
  id uuid primary key default gen_random_uuid(),
  year int not null,
  month_num int not null check (month_num between 1 and 12),
  meal_rate numeric(12,2) not null default 0 check (meal_rate >= 0),
  wifi_amount numeric(12,2) not null default 0 check (wifi_amount >= 0),
  due_date date,
  is_locked boolean not null default false,
  created_by uuid references public.editors (id),
  created_at timestamptz not null default now(),
  unique (year, month_num)
);

create table if not exists public.billing_entries (
  id uuid primary key default gen_random_uuid(),
  month_id uuid not null references public.billing_months (id) on delete cascade,
  boarder_id uuid not null references public.boarders (id) on delete cascade,
  room_number_snapshot text not null default '',
  seat_label_snapshot text not null default '',
  previous_due numeric(12,2) not null default 0,
  running_rent numeric(12,2) not null default 0,
  wifi_bill numeric(12,2) not null default 0,
  meal_count numeric(8,2) not null default 0 check (meal_count >= 0),
  remarks text not null default '',
  signature text not null default '',
  signed_by text not null default '',
  signed_at timestamptz,
  updated_by uuid references public.editors (id),
  updated_at timestamptz not null default now(),
  unique (month_id, boarder_id)
);

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  month_id uuid not null references public.billing_months (id) on delete cascade,
  boarder_id uuid not null references public.boarders (id) on delete cascade,
  paid_on date not null default current_date,
  amount numeric(12,2) not null check (amount > 0),
  method text not null default 'cash' check (method in ('cash', 'bkash', 'nagad')),
  trx_id text not null default '',
  received_by text not null default '',
  receipt_no text not null unique,
  created_by uuid references public.editors (id),
  created_at timestamptz not null default now()
);

create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  editor_id uuid references public.editors (id),
  actor_label text not null default '',
  summary_bn text not null,
  old_values jsonb,
  new_values jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.notices (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text not null default '',
  created_by uuid references public.editors (id),
  created_at timestamptz not null default now()
);

create table if not exists public.issue_tickets (
  id uuid primary key default gen_random_uuid(),
  boarder_id uuid not null references public.boarders (id) on delete cascade,
  room_number text not null default '',
  category text not null default 'রক্ষণাবেক্ষণ',
  description text not null,
  status text not null default 'pending' check (status in ('pending', 'ongoing', 'resolved')),
  editor_note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.settings (
  id int primary key check (id = 1),
  address text not null default '',
  phone text not null default '',
  whatsapp text not null default ''
);
insert into public.settings (id) values (1) on conflict (id) do nothing;

-- ---------- Row Level Security ----------
alter table public.editors enable row level security;
alter table public.rooms enable row level security;
alter table public.seats enable row level security;
alter table public.boarders enable row level security;
alter table public.billing_months enable row level security;
alter table public.billing_entries enable row level security;
alter table public.payments enable row level security;
alter table public.audit_logs enable row level security;
alter table public.notices enable row level security;
alter table public.issue_tickets enable row level security;
alter table public.settings enable row level security;

create or replace function public.is_editor()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.editors where id = auth.uid() and is_active);
$$;

create or replace function public.is_super_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.editors
    where id = auth.uid() and is_active and role_label = 'Super Admin'
  );
$$;

create or replace function public.my_boarder_id()
returns uuid language sql stable security definer set search_path = public as $$
  select id from public.boarders where auth_user_id = auth.uid();
$$;

-- Editors: পূর্ণ অধিকার (মুছে ফেলা শুধু Super Admin)
do $$
declare t text;
begin
  foreach t in array array[
    'rooms','seats','boarders','billing_months','billing_entries',
    'payments','notices','issue_tickets','settings'
  ] loop
    execute format('drop policy if exists editor_all on public.%I', t);
    execute format(
      'create policy editor_all on public.%I for all to authenticated
       using (public.is_editor()) with check (public.is_editor())', t);
  end loop;
end $$;

drop policy if exists editors_read on public.editors;
create policy editors_read on public.editors
  for select to authenticated using (public.is_editor());

drop policy if exists audit_editor on public.audit_logs;
create policy audit_editor on public.audit_logs
  for all to authenticated
  using (public.is_editor()) with check (public.is_editor());

-- Public: রুম/সিটের খালি অবস্থা ও যোগাযোগের তথ্য (কোনো ব্যক্তিগত তথ্য নয়)
drop policy if exists public_rooms on public.rooms;
create policy public_rooms on public.rooms
  for select to anon, authenticated using (is_active);

drop policy if exists public_seats on public.seats;
create policy public_seats on public.seats
  for select to anon, authenticated using (true);

drop policy if exists public_settings on public.settings;
create policy public_settings on public.settings
  for select to anon, authenticated using (true);

drop policy if exists public_notices on public.notices;
create policy public_notices on public.notices
  for select to authenticated using (true);

-- Boarder: শুধু নিজের তথ্য, read-only (নিজের ticket তৈরি করা যাবে)
drop policy if exists boarder_own_profile on public.boarders;
create policy boarder_own_profile on public.boarders
  for select to authenticated using (auth_user_id = auth.uid());

drop policy if exists boarder_own_entries on public.billing_entries;
create policy boarder_own_entries on public.billing_entries
  for select to authenticated using (boarder_id = public.my_boarder_id());

drop policy if exists boarder_own_payments on public.payments;
create policy boarder_own_payments on public.payments
  for select to authenticated using (boarder_id = public.my_boarder_id());

drop policy if exists boarder_own_months on public.billing_months;
create policy boarder_own_months on public.billing_months
  for select to authenticated using (public.my_boarder_id() is not null);

drop policy if exists boarder_own_tickets_read on public.issue_tickets;
create policy boarder_own_tickets_read on public.issue_tickets
  for select to authenticated using (boarder_id = public.my_boarder_id());

drop policy if exists boarder_own_tickets_insert on public.issue_tickets;
create policy boarder_own_tickets_insert on public.issue_tickets
  for insert to authenticated with check (boarder_id = public.my_boarder_id());
