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


-- Admin-visible audit trail for document uploads, deletions, and review-status changes.
create table if not exists public.portal_activity_logs (
 id uuid primary key default gen_random_uuid(), client_id uuid, actor_id uuid,
 client_email text, action text not null, file_name text, details text,
 created_at timestamptz not null default now()
);
alter table public.portal_activity_logs enable row level security;
drop policy if exists "Activity logs: admins read" on public.portal_activity_logs;
create policy "Activity logs: admins read" on public.portal_activity_logs
 for select to authenticated using (public.is_portal_admin());

create or replace function public.log_portal_document_activity()
returns trigger language plpgsql security definer set search_path=public as $$
declare v_client_id uuid; v_file_name text; v_action text; v_actor uuid; v_email text; v_details text;
begin
 if TG_OP='DELETE' then
  v_client_id:=old.client_id; v_file_name:=old.file_name; v_action:='document_deleted'; v_actor:=auth.uid();
 elsif TG_OP='INSERT' then
  v_client_id:=new.client_id; v_file_name:=new.file_name; v_action:='document_uploaded'; v_actor:=auth.uid();
 else
  if old.review_status is not distinct from new.review_status then return new; end if;
  v_client_id:=new.client_id; v_file_name:=new.file_name; v_action:='review_status_changed'; v_actor:=auth.uid();
  v_details:=old.review_status || ' → ' || new.review_status;
 end if;
 select email into v_email from public.profiles where id=v_client_id;
 insert into public.portal_activity_logs(client_id,actor_id,client_email,action,file_name,details)
 values(v_client_id,v_actor,v_email,v_action,v_file_name,v_details);
 if TG_OP='DELETE' then return old; else return new; end if;
end; $$;
drop trigger if exists portal_document_activity on public.client_documents;
create trigger portal_document_activity after insert or update of review_status or delete
on public.client_documents for each row execute function public.log_portal_document_activity();
