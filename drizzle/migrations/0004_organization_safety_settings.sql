create table public.organization_settings (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  operating_mode text not null default 'demo',
  autonomy_level text not null default 'supervised',
  emergency_stop boolean not null default false,
  emergency_stop_changed_by uuid,
  emergency_stop_changed_at timestamptz,
  max_steps integer not null default 12,
  max_tool_calls integer not null default 8,
  max_tokens integer not null default 60000,
  max_cost_usd numeric(8,2) not null default 1.00,
  tool_modes jsonb not null default '{"searchWeb":"simulated","queryCRM":"simulated","createTask":"simulated","createLead":"simulated","createGitHubIssue":"simulated","sendEmail":"simulated","sendWhatsApp":"simulated","scheduleMeeting":"simulated","deployProduction":"simulated","getLunoBalance":"simulated","placeLunoOrder":"simulated"}'::jsonb,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid,
  constraint organization_settings_mode_check check (operating_mode in ('demo','live')),
  constraint organization_settings_autonomy_check check (autonomy_level in ('manual','assisted','supervised','autonomous')),
  constraint organization_settings_steps_check check (max_steps between 1 and 50),
  constraint organization_settings_tool_calls_check check (max_tool_calls between 1 and 40),
  constraint organization_settings_tokens_check check (max_tokens between 1000 and 500000),
  constraint organization_settings_cost_check check (max_cost_usd between 0.05 and 25),
  constraint organization_settings_tool_keys_check check (
    tool_modes ?& array['searchWeb','queryCRM','createTask','createLead','createGitHubIssue','sendEmail','sendWhatsApp','scheduleMeeting','deployProduction','getLunoBalance','placeLunoOrder']
    and (tool_modes - array['searchWeb','queryCRM','createTask','createLead','createGitHubIssue','sendEmail','sendWhatsApp','scheduleMeeting','deployProduction','getLunoBalance','placeLunoOrder']) = '{}'::jsonb
  ),
  constraint organization_settings_tool_values_check check (
    not jsonb_path_exists(tool_modes, '$.* ? (@ != "simulated" && @ != "live" && @ != "disabled")')
  ),
  constraint organization_settings_no_live_tool_in_demo check (
    operating_mode = 'live' or not jsonb_path_exists(tool_modes, '$.* ? (@ == "live")')
  )
);

grant select on public.organization_settings to authenticated;
grant all on public.organization_settings to service_role;

alter table public.organization_settings enable row level security;

create policy "Approved members read their organization settings"
  on public.organization_settings for select to authenticated
  using (organization_id = (select public.current_org_id()));

create or replace function public.create_organization_settings()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.organization_settings (organization_id) values (new.id)
  on conflict (organization_id) do nothing;
  return new;
end;
$$;

revoke execute on function public.create_organization_settings() from public, anon, authenticated;

create trigger organizations_create_settings
  after insert on public.organizations
  for each row execute function public.create_organization_settings();

insert into public.organization_settings (organization_id)
select id from public.organizations
on conflict (organization_id) do nothing;