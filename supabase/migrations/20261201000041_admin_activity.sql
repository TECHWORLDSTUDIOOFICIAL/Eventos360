-- =====================================================================
-- Panel de administración:
--   * Última conexión de cada usuario (actividad real, no solo inicio de sesión)
--   * Cuentas de prueba separadas de las reales y de las de demostración
--   * Métricas del resumen solo con cuentas reales
-- =====================================================================

-- Actividad: la app la registra como máximo cada pocos minutos.
create table public.user_activity (
  user_id      uuid primary key references public.profiles(id) on delete cascade,
  last_seen_at timestamptz not null default now()
);
alter table public.user_activity enable row level security;   -- sin políticas: solo funciones
revoke all on public.user_activity from anon, authenticated;

create or replace function public.touch_activity()
returns void language sql security definer set search_path = '' as $$
  insert into public.user_activity(user_id, last_seen_at)
  select auth.uid(), now() where auth.uid() is not null
  on conflict (user_id) do update set last_seen_at = now()
    where public.user_activity.last_seen_at < now() - interval '2 minutes';
$$;
revoke execute on function public.touch_activity() from public, anon;
grant execute on function public.touch_activity() to authenticated;

-- Marcas de prueba (solo las cambia el administrador de la plataforma)
alter table public.profiles   add column is_test boolean not null default false;
alter table public.workspaces add column is_test boolean not null default false;

create or replace function private.protect_test_flag()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if new.is_test is distinct from old.is_test and current_user not in ('postgres','service_role','supabase_admin') then
    new.is_test := old.is_test;
  end if;
  return new;
end $$;
create trigger workspaces_test_flag before update on public.workspaces for each row execute function private.protect_test_flag();
create trigger profiles_test_flag before update on public.profiles for each row execute function private.protect_test_flag();

-- Marca un usuario (y los espacios que le pertenecen) como prueba o como real
create or replace function public.admin_set_user_test(p_user uuid, p_test boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_platform_admin() then raise exception 'No autorizado' using errcode = '42501'; end if;
  update public.profiles set is_test = p_test where id = p_user;
  update public.workspaces w set is_test = p_test
   where exists (select 1 from public.workspace_members m where m.workspace_id = w.id and m.user_id = p_user and m.role = 'owner');
  perform private.audit(case when p_test then 'admin.mark_test' else 'admin.mark_real' end, 'profile', p_user::text);
end $$;
create or replace function public.admin_set_workspace_test(p_workspace_id uuid, p_test boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_platform_admin() then raise exception 'No autorizado' using errcode = '42501'; end if;
  update public.workspaces set is_test = p_test where id = p_workspace_id;
  perform private.audit(case when p_test then 'admin.mark_test' else 'admin.mark_real' end, 'workspace', p_workspace_id::text, p_workspace_id);
end $$;
revoke execute on function public.admin_set_user_test(uuid, boolean), public.admin_set_workspace_test(uuid, boolean) from public, anon;
grant execute on function public.admin_set_user_test(uuid, boolean), public.admin_set_workspace_test(uuid, boolean) to authenticated;

-- Tipo de cuenta: 'demo' | 'test' | 'real'
create or replace function private.user_last_seen(p_user uuid)
returns timestamptz language sql stable security definer set search_path = '' as $$
  select nullif(greatest(coalesce((select last_seen_at from public.user_activity where user_id = p_user), '-infinity'),
                         coalesce((select last_sign_in_at from auth.users where id = p_user), '-infinity')), '-infinity');
$$;
revoke execute on function private.user_last_seen(uuid) from public, anon, authenticated;

drop function public.admin_list_users(text);
create function public.admin_list_users(p_search text default null)
returns table (id uuid, username text, full_name text, phone text, is_disabled boolean, must_change_password boolean,
               created_at timestamptz, platform_role public.platform_role, workspaces bigint,
               account_type text, last_seen_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_platform_admin() then raise exception 'No autorizado' using errcode = '42501'; end if;
  return query
  select pr.id, pr.username::text, pr.full_name, pr.phone, pr.is_disabled, pr.must_change_password, pr.created_at,
         pa.role, (select count(*) from public.workspace_members m where m.user_id = pr.id),
         case when pr.is_demo or exists (select 1 from public.demo_accounts d where d.user_id = pr.id) then 'demo'
              when pr.is_test then 'test' else 'real' end,
         private.user_last_seen(pr.id)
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
               specialties text[], account_type text, last_seen_at timestamptz)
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
         (select max(private.user_last_seen(m.user_id)) from public.workspace_members m where m.workspace_id = w.id)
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

-- Métricas: solo cuentas reales (sin demostraciones, pruebas ni administradores)
create or replace function public.admin_metrics()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v jsonb;
begin
  if not private.is_platform_admin() then raise exception 'No autorizado' using errcode = '42501'; end if;
  with ru as (
    select pr.id from public.profiles pr
     where not pr.is_demo and not pr.is_test
       and pr.id not in (select user_id from public.platform_admins)
       and pr.id not in (select user_id from public.demo_accounts where user_id is not null)
  ), rw as (
    select w.* from public.workspaces w where not w.is_demo and not w.is_test
  ), rs as (
    select s.* from public.subscriptions s join rw on rw.id = s.workspace_id
  )
  select jsonb_build_object(
    'users_total', (select count(*) from ru),
    'users_active_30d', (select count(*) from ru where private.user_last_seen(ru.id) > now() - interval '30 days'),
    'workspaces_total', (select count(*) from rw),
    'by_kind', coalesce((select jsonb_object_agg(kind, n) from (select kind, count(*) n from rw group by kind) t), '{}'),
    'by_status', coalesce((select jsonb_object_agg(status, n) from (select status, count(*) n from rs group by status) t), '{}'),
    'by_specialty', coalesce((select jsonb_object_agg(specialty_key, n) from (
        select ws.specialty_key, count(*) n from public.workspace_specialties ws join rw on rw.id = ws.workspace_id where ws.is_primary group by ws.specialty_key) t), '{}'),
    'mrr_by_currency', coalesce((select jsonb_object_agg(currency_code, round(total, 2)) from (
        select p.currency_code, sum(p.price * 30.0 / p.duration_days) total
        from rs join public.plans p on p.id = rs.plan_id
        where rs.status in ('active', 'trialing') group by p.currency_code) t), '{}'),
    'payments_30d_by_currency', coalesce((select jsonb_object_agg(currency_code, total) from (
        select mp.currency_code, sum(mp.amount) total from public.manual_payments mp
        where mp.paid_at > current_date - 30 and (mp.workspace_id is null or mp.workspace_id in (select id from rw)) group by mp.currency_code) t), '{}'),
    'expiring_7d', (select count(*) from rs where rs.status in ('active','trialing') and rs.current_period_end between now() and now() + interval '7 days'),
    'new_workspaces_30d', (select count(*) from rw where rw.created_at > now() - interval '30 days'),
    'canceled_30d', (select count(*) from public.subscription_history h join rw on rw.id = h.workspace_id
                     where h.action = 'status_changed' and h.status = 'canceled' and h.created_at > now() - interval '30 days'),
    'excluded', jsonb_build_object(
        'demo', (select count(*) from public.workspaces where is_demo),
        'test', (select count(*) from public.workspaces where is_test and not is_demo))
  ) into v;
  return v;
end $$;
