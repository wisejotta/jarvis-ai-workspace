create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare _org_id uuid; _name text;
begin
 perform pg_advisory_xact_lock(hashtext('jarvis_first_account'));
 select id into _org_id from public.organizations order by created_at asc limit 1;
 if _org_id is null then insert into public.organizations (name) values ('WiseWorks') returning id into _org_id; end if;
 _name := coalesce(nullif(new.raw_user_meta_data ->> 'display_name', ''), nullif(new.raw_user_meta_data ->> 'full_name', ''), split_part(coalesce(new.email, ''), '@', 1));
 insert into public.profiles (id, organization_id, email, display_name, access_status) values (new.id, _org_id, coalesce(new.email, ''), left(coalesce(_name, ''),120), 'pending');
 return new;
end; $$;
revoke execute on function public.handle_new_user() from public, anon, authenticated;