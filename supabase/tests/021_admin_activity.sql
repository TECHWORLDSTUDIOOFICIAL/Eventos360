-- Panel admin: última conexión y separación de cuentas reales / prueba / demostración.
begin;
insert into auth.users(id) values ('00000000-0000-0000-0000-00000000aa01'), ('00000000-0000-0000-0000-00000000aa02'), ('00000000-0000-0000-0000-00000000aa03');
insert into public.profiles(id, username, full_name) values
  ('00000000-0000-0000-0000-00000000aa01', 't21_admin', 'Admin'), ('00000000-0000-0000-0000-00000000aa02', 't21_real', 'Cliente real'), ('00000000-0000-0000-0000-00000000aa03', 't21_prueba', 'Prueba');
insert into public.platform_admins(user_id, role) values ('00000000-0000-0000-0000-00000000aa01', 'owner');
insert into public.workspaces(id, kind, name, created_by) values
  ('00000000-0000-0000-0000-00000000ab02', 'personal', 'T21 Real', '00000000-0000-0000-0000-00000000aa02'),
  ('00000000-0000-0000-0000-00000000ab03', 'personal', 'T21 Prueba', '00000000-0000-0000-0000-00000000aa03');
insert into public.workspace_members(workspace_id, user_id, role) values
  ('00000000-0000-0000-0000-00000000ab02', '00000000-0000-0000-0000-00000000aa02', 'owner'),
  ('00000000-0000-0000-0000-00000000ab03', '00000000-0000-0000-0000-00000000aa03', 'owner');

-- 1. El cliente registra su actividad, pero no puede marcarse a sí mismo ni leer la tabla
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000aa02', true);
select public.touch_activity('phone', 'Celular · iPhone · Safari');
select public.touch_activity('bogus', 'X');
select public.touch_activity('phone', 'Celular · iPhone · Safari');   -- misma conexión (menos de 30 min)
select public.touch_activity('desktop', 'Computadora · Windows · Chrome');
do $$ begin
  perform public.admin_connections('00000000-0000-0000-0000-00000000aa02');
  raise exception 'FALLO: un cliente leyó el historial';
exception when insufficient_privilege then null; end $$;
do $$ begin
  perform 1 from public.user_devices;
  raise exception 'FALLO: un cliente leyó user_activity';
exception when insufficient_privilege then null; end $$;
do $$ begin
  perform public.admin_set_user_test('00000000-0000-0000-0000-00000000aa02', true);
  raise exception 'FALLO: un cliente se marcó como prueba';
exception when insufficient_privilege then null; end $$;
do $$ begin update public.workspaces set is_test = true where id = '00000000-0000-0000-0000-00000000ab02'; exception when insufficient_privilege then null; end $$;
reset role;
do $$ begin
  if (select is_test from public.workspaces where id = '00000000-0000-0000-0000-00000000ab02') then raise exception 'FALLO: el cliente cambió is_test'; end if;
  if (select last_seen_at from public.user_activity where user_id = '00000000-0000-0000-0000-00000000aa02') is null then raise exception 'FALLO: sin actividad'; end if;
end $$;

-- 2. El admin marca la cuenta de prueba; listados y métricas la separan
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000aa01', true);
select public.admin_set_user_test('00000000-0000-0000-0000-00000000aa03', true);
do $$ declare m jsonb := public.admin_metrics(); n_before int; begin
  if (select account_type from public.admin_list_users('t21_prueba')) <> 'test' then raise exception 'FALLO: usuario no marcado como prueba'; end if;
  if (select account_type from public.admin_list_users('t21_real')) <> 'real' then raise exception 'FALLO: usuario real mal clasificado'; end if;
  if (select account_type from public.admin_list_workspaces('T21 Prueba')) <> 'test' then raise exception 'FALLO: espacio no marcado como prueba'; end if;
  if (select last_seen_at from public.admin_list_users('t21_real')) is null then raise exception 'FALLO: sin última conexión'; end if;
  if not (select devices @> '[{"label":"Celular · iPhone · Safari"}]' from public.admin_list_users('t21_real')) then raise exception 'FALLO: dispositivo no registrado'; end if;
  if (select jsonb_array_length(devices) from public.admin_list_users('t21_real')) <> 2 then raise exception 'FALLO: se guardó un dispositivo inválido'; end if;
  if (select last_device is null from public.admin_list_workspaces('T21 Real')) then raise exception 'FALLO: espacio sin dispositivo'; end if;
  if (select count(*) from public.admin_connections('00000000-0000-0000-0000-00000000aa02')) <> 2 then raise exception 'FALLO: historial esperaba 2 conexiones, hay %', (select count(*) from public.admin_connections('00000000-0000-0000-0000-00000000aa02')); end if;
  if (select count(*) from public.admin_connections(null, '00000000-0000-0000-0000-00000000ab02')) <> 2 then raise exception 'FALLO: historial del espacio'; end if;
  if (select last_seen_at from public.admin_list_workspaces('T21 Real')) is null then raise exception 'FALLO: espacio sin última conexión'; end if;
  if (m->'excluded'->>'test')::int < 1 then raise exception 'FALLO: métricas no excluyen pruebas'; end if;
end $$;
-- volver a real cuenta en métricas
do $$ declare a int; b int; begin
  a := (public.admin_metrics()->>'workspaces_total')::int;
  perform public.admin_set_workspace_test('00000000-0000-0000-0000-00000000ab03', false);
  b := (public.admin_metrics()->>'workspaces_total')::int;
  if b <> a + 1 then raise exception 'FALLO: al volver a real no se cuenta (% -> %)', a, b; end if;
end $$;
reset role;
select 'OK 021 admin activity';
rollback;
