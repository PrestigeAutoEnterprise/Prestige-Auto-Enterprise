begin;
alter table public.prestige_vehicles add column if not exists details jsonb not null default '{}'::jsonb
  check (jsonb_typeof(details) = 'object' and octet_length(details::text) <= 16000);
create or replace function private.prestige_manage_staff(target_email text, target_role text, enabled boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare target_id uuid;
begin
  if not exists (select 1 from public.prestige_staff where user_id = auth.uid() and role = 'owner' and active) then
    raise exception 'Owner access is required';
  end if;
  if target_role is null or target_role not in ('manager','fleet','finance') or enabled is null then
    raise exception 'Choose a valid staff role and access status';
  end if;
  select id into target_id from auth.users
    where lower(email) = lower(trim(target_email)) and email_confirmed_at is not null;
  if target_id is null then raise exception 'Create or invite this user in Supabase Auth and confirm their email first'; end if;
  insert into public.prestige_staff (user_id, role, active) values (target_id, target_role, enabled)
    on conflict (user_id) do update set role = excluded.role, active = excluded.active
    where public.prestige_staff.role <> 'owner';
  if not found then raise exception 'Owner access cannot be changed here'; end if;
end;
$$;
create or replace function private.prestige_list_staff()
returns table (email text, role text, active boolean) language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.prestige_staff s where s.user_id = auth.uid() and s.role = 'owner' and s.active) then
    raise exception 'Owner access is required';
  end if;
  return query select u.email::text, s.role, s.active from public.prestige_staff s join auth.users u on u.id = s.user_id order by u.email;
end;
$$;
create or replace function public.prestige_manage_staff(target_email text, target_role text, enabled boolean)
returns void language sql security invoker set search_path = '' as $$
  select private.prestige_manage_staff(target_email, target_role, enabled);
$$;
create or replace function public.prestige_list_staff()
returns table (email text, role text, active boolean) language sql security invoker set search_path = '' as $$
  select * from private.prestige_list_staff();
$$;
revoke all on function private.prestige_manage_staff(text,text,boolean), private.prestige_list_staff(),
  public.prestige_manage_staff(text,text,boolean), public.prestige_list_staff() from public, anon, authenticated;
grant execute on function private.prestige_manage_staff(text,text,boolean), private.prestige_list_staff(),
  public.prestige_manage_staff(text,text,boolean), public.prestige_list_staff() to authenticated;
commit;
