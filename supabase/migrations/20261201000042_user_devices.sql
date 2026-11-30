-- =====================================================================
-- Dispositivos con los que se conecta cada usuario (para el panel admin).
-- Solo tipo (celular / tablet / computadora), sistema y navegador.
-- No se guarda la IP ni la ubicación.
-- =====================================================================

create table public.user_devices (
  user_id       uuid not null references public.profiles(id) on delete cascade,
  label         text not null check (char_length(label) between 1 and 80),
  kind          text not null check (kind in ('phone','tablet','desktop')),
  first_seen_at timestamptz not null default now(),
  last_seen_at  timestamptz not null default now(),
  primary key (user_id, label)
);
alter table public.user_devices enable row level security;   -- sin políticas: solo funciones
revoke all on public.user_devices from anon, authenticated;

drop function public.touch_activity();
create function public.touch_activity(p_kind text default null, p_label text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_label text := nullif(left(trim(coalesce(p_label, '')), 80), '');
begin
  if v_uid is null then return; end if;
  insert into public.user_activity(user_id, last_seen_at) values (v_uid, now())
  on conflict (user_id) do update set last_seen_at = now()
    where public.user_activity.last_seen_at < now() - interval '2 minutes';
  if v_label is not null and p_kind in ('phone','tablet','desktop') then
    insert into public.user_devices(user_id, label, kind) values (v_uid, v_label, p_kind)
    on conflict (user_id, label) do update set last_seen_at = now(), kind = excluded.kind
      where public.user_devices.last_seen_at < now() - interval '2 minutes';
  end if;
end $$;
revoke execute on function public.touch_activity(text, text) from public, anon;
grant execute on function public.touch_activity(text, text) to authenticated;

-- Dispositivos de un usuario, el más reciente primero
create or replace function private.user_devices_json(p_user uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('label', d.label, 'kind', d.kind, 'first_seen_at', d.first_seen_at, 'last_seen_at', d.last_seen_at)
                  order by d.last_seen_at desc), '[]'::jsonb)
    from (select * from public.user_devices where user_id = p_user order by last_seen_at desc limit 10) d;
$$;
revoke execute on function private.user_devices_json(uuid) from public, anon, authenticated;

drop function public.admin_list_users(text);
create function public.admin_list_users(p_search text default null)
returns table (id uuid, username text, full_name text, phone text, is_disabled boolean, must_change_password boolean,
               created_at timestamptz, platform_role public.platform_role, workspaces bigint,
               account_type text, last_seen_at timestamptz, devices jsonb)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_platform_admin() then raise exception 'No autorizado' using errcode = '42501'; end if;
  return query
  select pr.id, pr.username::text, pr.full_name, pr.phone, pr.is_disabled, pr.must_change_password, pr.created_at,
         pa.role, (select count(*) from public.workspace_members m where m.user_id = pr.id),
         case when pr.is_demo or exists (select 1 from public.demo_accounts d where d.user_id = pr.id) then 'demo'
              when pr.is_test then 'test' else 'real' end,
         private.user_last_seen(pr.id),
         private.user_devices_json(pr.id)
  from public.profiles pr
  left join public.platform_admins pa on pa.user_id = pr.id
  where p_search is null or p_search = '' or pr.username::text ilike '%' || p_search || '%'
        or pr.full_name ilike '%' || p_search || '%' or pr.phone ilike '%' || p_search || '%'
  order by pr.created_at desc
  limit 500;
end $$;

drop function public.admin_list_workspaces(text, public.workspace_kind);
create function public.admin_list_workspaces(p_search text default null, p_kind public.workspace_kind default null)
returns table (id uuid, kind public.workspace_kind, name text, is_disabled boolean, created_at timestamptz,
               owner_id uuid, owner_username text, owner_name text, owner_phone text,
               plan_id uuid, plan_name text, subscription_status public.subscription_status, period_end timestamptz,
               specialties text[], account_type text, last_seen_at timestamptz, last_device jsonb)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_platform_admin() then raise exception 'No autorizado' using errcode = '42501'; end if;
  return query
  select w.id, w.kind, w.name, w.is_disabled, w.created_at,
         o.id, o.username::text, o.full_name, o.phone,
         s.plan_id, p.name, s.status, s.current_period_end,
         array(select ws_s.specialty_key from public.workspace_specialties ws_s
               where ws_s.workspace_id = w.id order by ws_s.is_primary desc, ws_s.specialty_key),
         case when w.is_demo then 'demo' when w.is_test then 'test' else 'real' end,
         (select max(private.user_last_seen(m.user_id)) from public.workspace_members m where m.workspace_id = w.id),
         (select jsonb_build_object('label', d.label, 'kind', d.kind, 'username', pr2.username::text, 'last_seen_at', d.last_seen_at)
            from public.user_devices d join public.workspace_members m on m.user_id = d.user_id and m.workspace_id = w.id
            join public.profiles pr2 on pr2.id = d.user_id
           order by d.last_seen_at desc limit 1)
  from public.workspaces w
  left join lateral (select pr.* from public.workspace_members m join public.profiles pr on pr.id = m.user_id
                     where m.workspace_id = w.id and m.role = 'owner' order by m.created_at limit 1) o on true
  left join public.subscriptions s on s.workspace_id = w.id
  left join public.plans p on p.id = s.plan_id
  where (p_kind is null or w.kind = p_kind)
    and (p_search is null or p_search = '' or w.name ilike '%' || p_search || '%'
         or o.username::text ilike '%' || p_search || '%' or o.full_name ilike '%' || p_search || '%'
         or o.phone ilike '%' || p_search || '%')
  order by w.created_at desc
  limit 500;
end $$;
revoke execute on function public.admin_list_users(text), public.admin_list_workspaces(text, public.workspace_kind) from public, anon;
grant execute on function public.admin_list_users(text), public.admin_list_workspaces(text, public.workspace_kind) to authenticated;
