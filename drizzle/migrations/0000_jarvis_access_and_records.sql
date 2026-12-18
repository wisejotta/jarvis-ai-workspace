create type public.app_role as enum ('owner', 'administrator', 'operator', 'manager', 'member', 'super_admin');

create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
grant select on public.organizations to authenticated;
grant all on public.organizations to service_role;
alter table public.organizations enable row level security;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  organization_id uuid not null references public.organizations(id) on delete restrict,
  email text not null default '',
  display_name text not null default '',
  access_status text not null default 'pending' check (access_status in ('pending', 'approved', 'rejected')),
  decided_by uuid,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index profiles_organization_id_idx on public.profiles (organization_id, created_at desc);
grant select on public.profiles to authenticated;
grant all on public.profiles to service_role;
alter table public.profiles enable row level security;

create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.app_role not null,
  created_at timestamptz not null default now(),
  unique (user_id, role)
);
grant select on public.user_roles to authenticated;
grant all on public.user_roles to service_role;
alter table public.user_roles enable row level security;

create table public.jarvis_records (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  kind text not null check (kind in ('objective', 'task', 'approval', 'escalation', 'audit')),
  id text not null,
  status text not null default '',
  sub_status text not null default '',
  objective_id text,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (organization_id, kind, id)
);
create index jarvis_records_recent_idx on public.jarvis_records (organization_id, kind, created_at desc);
create index jarvis_records_status_idx on public.jarvis_records (organization_id, kind, status);
create index jarvis_records_objective_idx on public.jarvis_records (organization_id, objective_id);
grant select on public.jarvis_records to authenticated;
grant all on public.jarvis_records to service_role;
alter table public.jarvis_records enable row level security;

create or replace function public.has_role(_user_id uuid, _role public.app_role)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.user_roles where user_id = _user_id and role = _role)
$$;

-- Organisation of the signed-in user, only once their access is approved.
create or replace function public.current_org_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select organization_id from public.profiles where id = auth.uid() and access_status = 'approved'
$$;

-- Organisation the signed-in user may manage people in (approved owner or administrator).
create or replace function public.managed_org_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select p.organization_id
  from public.profiles p
  where p.id = auth.uid()
    and p.access_status = 'approved'
    and exists (
      select 1 from public.user_roles r
      where r.user_id = p.id and r.role in ('owner', 'administrator')
    )
$$;

revoke execute on function public.has_role(uuid, public.app_role) from public, anon;
grant execute on function public.has_role(uuid, public.app_role) to authenticated, service_role;
revoke execute on function public.current_org_id() from public, anon;
grant execute on function public.current_org_id() to authenticated, service_role;
revoke execute on function public.managed_org_id() from public, anon;
grant execute on function public.managed_org_id() to authenticated, service_role;

create policy "Members read their organization" on public.organizations
  for select to authenticated
  using (id = (select public.current_org_id()));

create policy "Read own profile or managed organization" on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or organization_id = (select public.managed_org_id()));

create policy "Read own roles or managed organization" on public.user_roles
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or user_id in (select p.id from public.profiles p where p.organization_id = (select public.managed_org_id()))
  );

create policy "Approved members read their organization records" on public.jarvis_records
  for select to authenticated
  using (organization_id = (select public.current_org_id()));

-- First account becomes the approved owner; every later account waits for approval.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  _org_id uuid;
  _is_first boolean;
  _name text;
begin
  perform pg_advisory_xact_lock(hashtext('jarvis_first_account'));
  select id into _org_id from public.organizations order by created_at asc limit 1;
  _is_first := _org_id is null;
  if _is_first then
    insert into public.organizations (name) values ('WiseWorks') returning id into _org_id;
  end if;

  _name := coalesce(nullif(new.raw_user_meta_data ->> 'display_name', ''), nullif(new.raw_user_meta_data ->> 'full_name', ''), split_part(coalesce(new.email, ''), '@', 1));

  insert into public.profiles (id, organization_id, email, display_name, access_status, decided_at)
  values (
    new.id,
    _org_id,
    coalesce(new.email, ''),
    left(coalesce(_name, ''), 120),
    case when _is_first then 'approved' else 'pending' end,
    case when _is_first then now() else null end
  );

  if _is_first then
    insert into public.user_roles (user_id, role) values (new.id, 'owner'), (new.id, 'super_admin');
  end if;
  return new;
end;
$$;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();