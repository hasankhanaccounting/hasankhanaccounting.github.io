alter table public.profiles add column if not exists email text;
update public.profiles p set email=u.email from auth.users u where u.id=p.id and p.email is distinct from u.email;
create unique index if not exists profiles_email_lower_idx on public.profiles(lower(email)) where email is not null;
create or replace function public.handle_new_portal_user() returns trigger language plpgsql security definer set search_path=public as $$
begin
 insert into public.profiles(id,full_name,email) values(new.id,coalesce(new.raw_user_meta_data->>'full_name',''),new.email)
 on conflict(id) do update set email=excluded.email;
 return new;
end; $$;
create or replace function public.sync_portal_profile_email() returns trigger language plpgsql security definer set search_path=public as $$
begin update public.profiles set email=new.email,updated_at=now() where id=new.id; return new; end; $$;
drop trigger if exists on_auth_user_email_updated_portal on auth.users;
create trigger on_auth_user_email_updated_portal after update of email on auth.users for each row when(old.email is distinct from new.email) execute procedure public.sync_portal_profile_email();

-- Ensure every newly registered auth user receives a client profile.
-- Existing administrator profiles are preserved by ON CONFLICT DO NOTHING.
drop trigger if exists on_auth_user_created_portal on auth.users;
create trigger on_auth_user_created_portal
after insert on auth.users
for each row execute procedure public.handle_new_portal_user();

-- Backfill profiles for accounts created before the trigger was installed.
insert into public.profiles (id, full_name, email)
select u.id, coalesce(u.raw_user_meta_data->>'full_name',''), u.email
from auth.users u
on conflict (id) do nothing;


-- Allow clients to delete only their own document records.
drop policy if exists "Documents: client delete own" on public.client_documents;
create policy "Documents: client delete own" on public.client_documents
  for delete to authenticated using (client_id = auth.uid());
