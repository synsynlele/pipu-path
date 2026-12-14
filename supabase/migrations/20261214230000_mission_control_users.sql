create table private.platform_account_holds (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  mode text not null check (mode in ('suspend','remove')),
  banned_until timestamptz not null
);
alter table private.platform_account_holds enable row level security;
revoke all on private.platform_account_holds from public,anon,authenticated,service_role;

create function private.can_manage_platform_users(actor uuid)
returns boolean language sql stable set search_path='' as $$
  select exists(
    select 1 from public.platform_admins a join public.profiles p on p.id=a.user_id
    where a.user_id=actor and a.status='active' and a.role in ('owner','operator')
      and p.account_status='active' and p.deleted_at is null
  )
$$;

create function public.mission_control_users(p_search text default '', p_offset integer default 0)
returns jsonb language sql stable security definer set search_path='' as $$
  select case when not private.can_manage_platform_users(auth.uid()) then null else
    coalesce((select jsonb_agg(to_jsonb(u) order by u.created_at desc,u.id desc) from (
      select p.id,p.username::text as username,p.display_name,p.account_status,p.created_at,h.mode,
        (not exists(select 1 from public.platform_admins a where a.user_id=p.id and a.status='active')
          and not exists(select 1 from public.account_deletion_jobs j where j.target_user_id=p.id)
          and ((p.account_status='active' and (a.banned_until is null or a.banned_until<=now()))
            or (p.account_status='suspended' and a.banned_until=h.banned_until))) as manageable
      from public.profiles p join auth.users a on a.id=p.id and a.deleted_at is null
      left join private.platform_account_holds h on h.user_id=p.id
      where p.deleted_at is null and p.account_status<>'deleted'
        and (coalesce(trim(p_search),'')='' or strpos(lower(coalesce(p.username::text,'')),lower(left(trim(p_search),64)))>0
          or strpos(lower(coalesce(p.display_name,'')),lower(left(trim(p_search),64)))>0)
      order by p.created_at desc,p.id desc
      limit 26 offset greatest(0,least(coalesce(p_offset,0),10000))
    ) u),'[]'::jsonb) end
$$;

create function public.mission_control_change_user(p_user uuid,p_action text)
returns boolean language plpgsql security definer set search_path='' as $$
declare
  actor uuid := auth.uid();
  state public.account_status;
  current_ban timestamptz;
  existing private.platform_account_holds%rowtype;
  next_ban timestamptz := now() + interval '100 years';
begin
  if not private.can_manage_platform_users(actor) or p_user is null or p_user=actor
    or p_action is null or p_action not in ('suspend','remove','reactivate') then return false; end if;
  select p.account_status,u.banned_until into state,current_ban from public.profiles p
    join auth.users u on u.id=p.id
    where p.id=p_user and p.deleted_at is null and u.deleted_at is null for update of p,u;
  if not found
    or exists(select 1 from public.platform_admins where user_id=p_user and status='active')
    or exists(select 1 from public.account_deletion_jobs where target_user_id=p_user) then return false; end if;

  select * into existing from private.platform_account_holds where user_id=p_user;
  if p_action='reactivate' then
    if state<>'suspended' or existing.user_id is null or current_ban is distinct from existing.banned_until then return false; end if;
    update auth.users set banned_until=null, updated_at=now() where id=p_user;
    update public.profiles set account_status='active' where id=p_user;
    delete from private.platform_account_holds where user_id=p_user;
  elsif p_action='remove' and state='suspended' and existing.mode='suspend'
    and current_ban is not distinct from existing.banned_until then
    update private.platform_account_holds set mode='remove' where user_id=p_user;
  elsif state='active' and (current_ban is null or current_ban<=now()) and existing.user_id is null then
    insert into private.platform_account_holds(user_id,mode,banned_until) values(p_user,p_action,next_ban);
    update auth.users set banned_until=next_ban, updated_at=now() where id=p_user;
    delete from auth.sessions where user_id=p_user;
    update public.profiles set account_status='suspended' where id=p_user;
  else
    return false;
  end if;

  insert into public.admin_audit_events(actor_user_id,operation,result,target_type,target_id)
    values(actor,'platform_user_'||p_action,'success','platform_user',p_user::text);
  return true;
end $$;

revoke all on function private.can_manage_platform_users(uuid),public.mission_control_users(text,integer),public.mission_control_change_user(uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.mission_control_users(text,integer),public.mission_control_change_user(uuid,text) to authenticated;
