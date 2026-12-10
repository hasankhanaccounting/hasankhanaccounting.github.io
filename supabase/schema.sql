-- Hasan Accounting Portal: initial secure database schema
-- Run this in Supabase SQL Editor. Review before production use.

create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  role text not null default 'client' check (role in ('client', 'admin')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function public.is_portal_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin'
  );
$$;

revoke all on function public.is_portal_admin() from public;
grant execute on function public.is_portal_admin() to authenticated;

create or replace function public.handle_new_portal_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', ''));
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_portal on auth.users;
create trigger on_auth_user_created_portal
  after insert on auth.users
  for each row execute procedure public.handle_new_portal_user();

create table if not exists public.client_documents (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.profiles(id) on delete cascade,
  file_name text not null,
  storage_path text not null unique,
  document_category text not null default 'Other',
  notes text,
  review_status text not null default 'new'
    check (review_status in ('new', 'in_review', 'needs_information', 'complete')),
  uploaded_at timestamptz not null default now()
);

create table if not exists public.tax_returns (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.profiles(id) on delete cascade,
  tax_year integer not null,
  return_type text not null default 'Individual',
  status text not null default 'not_started'
    check (status in ('not_started', 'in_progress', 'waiting_on_client', 'ready_for_review', 'completed')),
  status_note text,
  updated_at timestamptz not null default now(),
  unique (client_id, tax_year, return_type)
);

create table if not exists public.client_messages (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.profiles(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  message text not null check (char_length(message) between 1 and 5000),
  created_at timestamptz not null default now(),
  read_at timestamptz
);

create table if not exists public.tax_organizers (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.profiles(id) on delete cascade,
  tax_year integer not null,
  answers jsonb not null default '{}'::jsonb,
  submitted_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (client_id, tax_year)
);

alter table public.profiles enable row level security;
alter table public.client_documents enable row level security;
alter table public.tax_returns enable row level security;
alter table public.client_messages enable row level security;
alter table public.tax_organizers enable row level security;

-- Profiles: clients can read/update only their own profile; role cannot be changed by clients.
drop policy if exists "Profiles: read own or admin" on public.profiles;
create policy "Profiles: read own or admin" on public.profiles
  for select to authenticated using (id = auth.uid() or public.is_portal_admin());

drop policy if exists "Profiles: update own details" on public.profiles;
create policy "Profiles: update own details" on public.profiles
  for update to authenticated
  using (id = auth.uid() and role = 'client')
  with check (id = auth.uid() and role = 'client');

drop policy if exists "Profiles: admin update" on public.profiles;
create policy "Profiles: admin update" on public.profiles
  for update to authenticated
  using (public.is_portal_admin())
  with check (public.is_portal_admin());

-- Documents: each client sees/inserts only their own records; admins manage all.
drop policy if exists "Documents: client read own or admin" on public.client_documents;
create policy "Documents: client read own or admin" on public.client_documents
  for select to authenticated using (client_id = auth.uid() or public.is_portal_admin());

drop policy if exists "Documents: client insert own" on public.client_documents;
create policy "Documents: client insert own" on public.client_documents
  for insert to authenticated with check (client_id = auth.uid());

drop policy if exists "Documents: admin manage" on public.client_documents;
create policy "Documents: admin manage" on public.client_documents
  for all to authenticated using (public.is_portal_admin())
  with check (public.is_portal_admin());

drop policy if exists "Documents: client delete own" on public.client_documents;
create policy "Documents: client delete own" on public.client_documents
  for delete to authenticated using (client_id = auth.uid());

-- Returns: clients can view their own progress; admins manage all.
drop policy if exists "Returns: client read own or admin" on public.tax_returns;
create policy "Returns: client read own or admin" on public.tax_returns
  for select to authenticated using (client_id = auth.uid() or public.is_portal_admin());

drop policy if exists "Returns: admin manage" on public.tax_returns;
create policy "Returns: admin manage" on public.tax_returns
  for all to authenticated using (public.is_portal_admin())
  with check (public.is_portal_admin());

-- Messages: clients read their own thread and may send as themselves; admins manage all.
drop policy if exists "Messages: read own or admin" on public.client_messages;
create policy "Messages: read own or admin" on public.client_messages
  for select to authenticated using (client_id = auth.uid() or public.is_portal_admin());

drop policy if exists "Messages: client send own" on public.client_messages;
create policy "Messages: client send own" on public.client_messages
  for insert to authenticated
  with check (client_id = auth.uid() and sender_id = auth.uid());

drop policy if exists "Messages: admin manage" on public.client_messages;
create policy "Messages: admin manage" on public.client_messages
  for all to authenticated using (public.is_portal_admin())
  with check (public.is_portal_admin());

-- Organizer: clients manage only their own organizer; admins can review/manage all.
drop policy if exists "Organizers: read own or admin" on public.tax_organizers;
create policy "Organizers: read own or admin" on public.tax_organizers
  for select to authenticated using (client_id = auth.uid() or public.is_portal_admin());

drop policy if exists "Organizers: client insert own" on public.tax_organizers;
create policy "Organizers: client insert own" on public.tax_organizers
  for insert to authenticated with check (client_id = auth.uid());

drop policy if exists "Organizers: client update own" on public.tax_organizers;
create policy "Organizers: client update own" on public.tax_organizers
  for update to authenticated using (client_id = auth.uid())
  with check (client_id = auth.uid());

drop policy if exists "Organizers: admin manage" on public.tax_organizers;
create policy "Organizers: admin manage" on public.tax_organizers
  for all to authenticated using (public.is_portal_admin())
  with check (public.is_portal_admin());

-- Private document bucket. Files are never publicly readable.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'client-documents',
  'client-documents',
  false,
  26214400,
  array[
    'application/pdf',
    'image/jpeg',
    'image/png',
    'image/heic',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  ]
)
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Private files: client upload own folder" on storage.objects;
create policy "Private files: client upload own folder" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'client-documents'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Private files: client read own or admin" on storage.objects;
create policy "Private files: client read own or admin" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'client-documents'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.is_portal_admin()
    )
  );

drop policy if exists "Private files: client delete own or admin" on storage.objects;
create policy "Private files: client delete own or admin" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'client-documents'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.is_portal_admin()
    )
  );

-- Storage object updates are intentionally not allowed to clients in this first version.
