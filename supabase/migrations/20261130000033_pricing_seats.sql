-- =====================================================================
-- Nuevos precios y usuarios por plan
--   Profesional: 2 usuarios incluidos + usuarios adicionales
--   (US$1/mes en el plan mensual, US$12/año en el anual).
--   Business: 3, 10 y 30 usuarios. Personal sin cambios.
-- =====================================================================

-- Precios
update public.plans set price = 9.99,  description = 'Para organizadores independientes · 2 usuarios incluidos' where key = 'pro_mensual';
update public.plans set price = 99.00, description = 'Ahorra con el pago anual · 2 usuarios incluidos'      where key = 'pro_anual';
update public.plans set price = 15.00 where key = 'biz_inicial';
update public.plans set price = 25.00 where key = 'biz_profesional';
update public.plans set price = 50.00 where key = 'biz_empresarial';

-- Precio de cada usuario adicional (solo los planes que lo ofrecen), en la moneda del plan y por período
alter table public.plans add column extra_member_price numeric(10,2) check (extra_member_price >= 0);
update public.plans set extra_member_price = 1.00  where key = 'pro_mensual';
update public.plans set extra_member_price = 12.00 where key = 'pro_anual';

-- Usuarios incluidos
update public.plan_entitlements e set limit_value = v.n, is_enabled = true
  from public.plans p, (values ('pro_mensual', 2), ('pro_anual', 2), ('biz_inicial', 3), ('biz_profesional', 10), ('biz_empresarial', 30)) v(k, n)
 where p.id = e.plan_id and p.key = v.k and e.feature_key = 'members.max';

-- Usuarios adicionales contratados por cada cuenta (los asigna el administrador de la plataforma al cobrar)
alter table public.subscriptions add column extra_members int not null default 0 check (extra_members between 0 and 200);

-- Profesional también gestiona su equipo (los mismos roles y permisos que Business)
update public.modules set kinds = array_append(kinds, 'professional'::public.workspace_kind) where key = 'team' and not ('professional' = any(kinds));
update public.modules set default_kinds = array_append(default_kinds, 'professional'::public.workspace_kind) where key = 'team' and not ('professional' = any(default_kinds));

-- El límite de usuarios = los incluidos en el plan + los adicionales contratados
create or replace function private.ws_entitlement(p_ws uuid, p_feature text)
returns table (is_enabled boolean, limit_value int)
language sql stable security definer set search_path = '' as $$
  select coalesce(e.is_enabled, false),
         case when p_feature = 'members.max' and e.limit_value is not null then e.limit_value + s.extra_members else e.limit_value end
  from public.subscriptions s
  left join public.plan_entitlements e on e.plan_id = s.plan_id and e.feature_key = p_feature
  where s.workspace_id = p_ws;
$$;

create or replace function public.workspace_entitlements_for(p_ws uuid)
returns table (feature_key text, is_enabled boolean, limit_value int)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (p_ws in (select private.user_workspace_ids()) or private.is_platform_admin()) then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  return query
    select f.key, coalesce(e.is_enabled, false),
           case when f.key = 'members.max' and e.limit_value is not null then e.limit_value + coalesce(s.extra_members, 0) else e.limit_value end
    from public.features f
    left join public.subscriptions s on s.workspace_id = p_ws
    left join public.plan_entitlements e on e.plan_id = s.plan_id and e.feature_key = f.key;
end $$;

-- Usuarios de la cuenta: incluidos, adicionales, en uso y el precio total del período
create or replace function public.workspace_seats(p_ws uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v jsonb;
begin
  if not (p_ws in (select private.user_workspace_ids()) or private.is_platform_admin()) then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  select jsonb_build_object(
      'included', e.limit_value, 'extra', s.extra_members, 'total', e.limit_value + s.extra_members,
      'used', (select count(*) from public.workspace_members m where m.workspace_id = p_ws),
      'extra_price', p.extra_member_price, 'base_price', p.price, 'currency', p.currency_code, 'period_days', p.duration_days,
      'total_price', p.price + coalesce(p.extra_member_price, 0) * s.extra_members)
    into v
    from public.subscriptions s join public.plans p on p.id = s.plan_id
    left join public.plan_entitlements e on e.plan_id = s.plan_id and e.feature_key = 'members.max'
   where s.workspace_id = p_ws;
  return v;
end $$;
grant execute on function public.workspace_seats(uuid) to authenticated;

-- El administrador de la plataforma asigna los usuarios adicionales pagados
create or replace function public.admin_set_extra_members(p_workspace_id uuid, p_extra int, p_notes text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_price numeric;
begin
  if not private.is_platform_admin() then raise exception 'No autorizado' using errcode = '42501'; end if;
  if p_extra is null or p_extra < 0 or p_extra > 200 then raise exception 'Cantidad no válida (0 a 200).' using errcode = 'P0001'; end if;
  select p.extra_member_price into v_price from public.subscriptions s join public.plans p on p.id = s.plan_id where s.workspace_id = p_workspace_id;
  if not found then raise exception 'El espacio de trabajo no tiene suscripción' using errcode = 'P0001'; end if;
  if v_price is null and p_extra > 0 then raise exception 'Este plan no ofrece usuarios adicionales.' using errcode = 'P0001'; end if;
  update public.subscriptions set extra_members = p_extra where workspace_id = p_workspace_id;
  insert into public.subscription_history(workspace_id, plan_id, action, actor_id, notes)
  values (p_workspace_id, (select plan_id from public.subscriptions where workspace_id = p_workspace_id), 'plan_changed', auth.uid(),
          concat_ws(' · ', 'Usuarios adicionales: ' || p_extra, p_notes));
  perform private.audit('subscription.extra_members', 'subscription', p_workspace_id::text, p_workspace_id, jsonb_build_object('extra', p_extra));
end $$;
revoke execute on function public.admin_set_extra_members(uuid, int, text) from public, anon;
grant execute on function public.admin_set_extra_members(uuid, int, text) to authenticated;

-- El equipo también existe en Profesional (mismos roles y permisos)
create or replace function private.team_can_manage(p_ws uuid, p_caller uuid, p_target uuid, p_role public.member_role)
returns text language plpgsql stable security definer set search_path = '' as $$
declare v_caller public.member_role; v_target public.member_role; v_kind public.workspace_kind;
begin
  select kind into v_kind from public.workspaces where id = p_ws and not is_disabled;
  if v_kind is null or v_kind not in ('business','professional') then return 'El equipo de trabajo está disponible en Eventos360 Profesional y Business.'; end if;
  if not exists (select 1 from public.subscriptions where workspace_id = p_ws and status in ('trialing','active','past_due')) then
    return 'Tu suscripción no está vigente.';
  end if;
  select m.role into v_caller from public.workspace_members m join public.profiles p on p.id = m.user_id
   where m.workspace_id = p_ws and m.user_id = p_caller and not p.is_disabled;
  if v_caller is null or v_caller not in ('owner','admin') then return 'Solo el propietario o un administrador puede gestionar el equipo.'; end if;
  if p_role = 'owner' then return 'Solo puede haber un propietario.'; end if;
  if p_role = 'admin' and v_caller <> 'owner' then return 'Solo el propietario puede nombrar administradores.'; end if;
  if p_target is not null then
    if p_target = p_caller then return 'No puedes cambiar tu propia cuenta desde aquí.'; end if;
    select role into v_target from public.workspace_members where workspace_id = p_ws and user_id = p_target;
    if v_target is null then return 'Ese usuario no pertenece a tu equipo.'; end if;
    if v_target = 'owner' then return 'No se puede modificar al propietario.'; end if;
    if v_target = 'admin' and v_caller <> 'owner' then return 'Solo el propietario puede gestionar administradores.'; end if;
  end if;
  return null;
end $$;

-- La cantidad de usuarios ya se muestra aparte en cada plan
update public.plans set description = 'Para organizadores independientes' where key = 'pro_mensual';
update public.plans set description = 'Ahorra con el pago anual' where key = 'pro_anual';
