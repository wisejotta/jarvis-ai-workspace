create table public.account_access (
 user_id uuid primary key,
 organization_id uuid not null references public.organizations(id),
 email text not null,
 access_status text not null default 'pending' check (access_status in ('pending','approved','rejected')),
 decided_by uuid,
 decided_at timestamptz,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index account_access_org_idx on public.account_access (organization_id,created_at desc);
grant select on public.account_access to authenticated;
grant all on public.account_access to service_role;
alter table public.account_access enable row level security;
insert into public.account_access (user_id,organization_id,email,access_status,created_at,updated_at) select id,organization_id,email,access_status,created_at,updated_at from public.profiles;
create or replace function public.current_org_id() returns uuid language sql stable security definer set search_path = public as $$ select organization_id from public.account_access where user_id=auth.uid() and access_status='approved' $$;
create or replace function public.managed_org_id() returns uuid language sql stable security definer set search_path=public as $$ select a.organization_id from public.account_access a where a.user_id=auth.uid() and a.access_status='approved' and exists (select 1 from public.user_roles r where r.user_id=a.user_id and r.role in ('owner','administrator')) $$;
create policy "Read own access or managed requests" on public.account_access for select to authenticated using (user_id=(select auth.uid()) or organization_id=(select public.managed_org_id()));
create or replace function public.handle_new_user() returns trigger language plpgsql security definer set search_path=public as $$
declare _org uuid;
begin
 perform pg_advisory_xact_lock(hashtext('jarvis_first_account'));
 select id into _org from public.organizations order by created_at limit 1;
 if _org is null then insert into public.organizations(name) values('WiseWorks') returning id into _org; end if;
 insert into public.account_access(user_id,organization_id,email) values(new.id,_org,coalesce(new.email,'')) on conflict(user_id) do nothing;
 if lower(coalesce(new.email,''))='enilson.mvc@gmail.com' and new.email_confirmed_at is not null then
 update public.account_access set access_status='approved',decided_at=now(),updated_at=now() where user_id=new.id;
 insert into public.user_roles(user_id,role) values(new.id,'owner'),(new.id,'super_admin') on conflict(user_id,role) do nothing;
 end if;
 return new;
end; $$;
create trigger on_owner_email_confirmed after update of email_confirmed_at on auth.users for each row execute function public.handle_new_user();
revoke execute on function public.handle_new_user() from public,anon,authenticated;
comment on table public.profiles is 'DEPRECATED: JARVIS uses email-only accounts; access records moved to account_access.';