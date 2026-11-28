-- =====================================================================
-- Pruebas Etapa 11 · Montajes (se revierte)
-- =====================================================================
begin;
create temp table t_ctx (k text primary key, v text);
grant all on t_ctx to authenticated, service_role, anon;
insert into auth.users(id) values ('00000000-0000-0000-0000-0000000000aa'), ('00000000-0000-0000-0000-0000000000bb');
insert into t_ctx select 'ca', code from private.create_access_code('signup','business',(select id from public.plans where key='biz_profesional'),null,'{decoration}',null,null,null,null,1,null);
insert into t_ctx select 'cb', code from private.create_access_code('signup','business',(select id from public.plans where key='biz_inicial'),null,'{florist}',null,null,null,null,1,null);
set local role service_role;
insert into t_ctx select 'wa', (public.svc_complete_signup((select v from t_ctx where k='ca'),'ip:t','00000000-0000-0000-0000-0000000000aa','deco_a','Diana Deco',null,'Deco Diana','{decoration}'))->>'workspace_id';
insert into t_ctx select 'wb', (public.svc_complete_signup((select v from t_ctx where k='cb'),'ip:t','00000000-0000-0000-0000-0000000000bb','flor_b','Flora',null,'Flores Flora','{florist}'))->>'workspace_id';
reset role;

-- Floristería: Montajes en vez de Pedidos (catering)
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000bb', true);
do $$
declare ws uuid := (select v::uuid from t_ctx where k='wb');
begin
  if not exists (select 1 from public.workspace_modules_for(ws) where module_key = 'installations') then raise exception 'FALLO: floristería sin montajes'; end if;
  if exists (select 1 from public.workspace_modules_for(ws) where module_key = 'orders') then raise exception 'FALLO: floristería con pedidos de catering'; end if;
end $$;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000aa', true);
do $$
declare ws uuid := (select v::uuid from t_ctx where k='wa'); cust uuid; arco uuid; luz uuid; r uuid; n1 uuid; n2 uuid; z uuid; it uuid; veh uuid; tok text;
        t0 timestamptz := date_trunc('hour', now()) + interval '10 days'; v jsonb; d record;
begin
  if not exists (select 1 from public.workspace_modules_for(ws) where module_key = 'installations') then raise exception 'FALLO: decoración sin montajes'; end if;
  insert into public.customers(workspace_id, name, phone) values (ws, 'Andrea López', '8888 1234') returning id into cust;
  insert into public.resources(workspace_id, name, total_qty, replacement_cost, power_w) values (ws, 'Arco dorado', 2, 3000, null) returning id into arco;
  insert into public.resources(workspace_id, name, total_qty, power_w) values (ws, 'Cabeza móvil LED', 8, 250) returning id into luz;

  -- Un alquiler aparta 1 arco en las mismas fechas
  insert into public.rentals(workspace_id, customer_id, title, status, starts_at, ends_at) values (ws, cust, 'Alquiler arco', 'draft', t0, t0 + interval '1 day') returning id into r;
  insert into public.rental_items(workspace_id, rental_id, resource_id, description, quantity, unit_price) values (ws, r, arco, 'Arco', 1, 500);
  update public.rentals set status = 'reserved' where id = r;

  -- Montaje: zonas, artículos y consumibles
  insert into public.installations(workspace_id, customer_id, title, starts_at, access_at, ready_by, event_at, teardown_at, ends_at, price, currency_code, setup_minutes)
    values (ws, cust, 'Boda Andrea', t0 + interval '2 hours', t0 + interval '3 hours', t0 + interval '7 hours', t0 + interval '8 hours', t0 + interval '14 hours', t0 + interval '16 hours', 20000, 'NIO', 240)
    returning id into n1;
  if (select number from public.installations where id = n1) <> 1 then raise exception 'FALLO: numeración'; end if;
  insert into public.installation_zones(workspace_id, installation_id, name) values (ws, n1, 'Mesa principal') returning id into z;
  insert into public.installation_items(workspace_id, installation_id, zone_id, resource_id, label, quantity) values (ws, n1, z, arco, 'Arco dorado', 2) returning id into it;
  insert into public.installation_items(workspace_id, installation_id, zone_id, resource_id, label, quantity) values (ws, n1, z, luz, 'Cabeza móvil LED', 4);
  insert into public.installation_items(workspace_id, installation_id, zone_id, kind, label, quantity, unit_cost) values (ws, n1, z, 'consumable', 'Rosas blancas', 200, 12.5);
  if (select consumables_cost from public.installations where id = n1) <> 2500 then raise exception 'FALLO: costo de consumibles'; end if;

  -- Confirmar con 2 arcos falla (uno está alquilado)
  begin update public.installations set status = 'confirmed' where id = n1; raise exception 'FALLO: apartó arcos sin existencias';
  exception when sqlstate 'P0001' then if sqlerrm not like 'No hay suficientes "Arco dorado"%' then raise; end if; end;
  update public.installation_items set quantity = 1 where id = it;
  update public.installations set status = 'confirmed' where id = n1;
  -- El inventario lo ve apartado: disponibilidad 0 arcos en ese rango
  select * into d from public.rental_availability(ws, t0 + interval '4 hours', t0 + interval '5 hours') where resource_id = arco;
  if d.available <> 0 then raise exception 'FALLO: disponibilidad no cuenta el montaje (%)', d.available; end if;
  -- Otro montaje en paralelo no puede tomar arcos
  insert into public.installations(workspace_id, customer_id, title, starts_at, ready_by, teardown_at, ends_at)
    values (ws, cust, 'Quince Sofía', t0 + interval '4 hours', t0 + interval '6 hours', t0 + interval '12 hours', t0 + interval '13 hours') returning id into n2;
  insert into public.installation_items(workspace_id, installation_id, resource_id, label, quantity) values (ws, n2, arco, 'Arco dorado', 1);
  begin update public.installations set status = 'confirmed' where id = n2; raise exception 'FALLO: doble apartado de arco';
  exception when sqlstate 'P0001' then null; end;
  -- Un consumible no puede llevar artículo de inventario
  insert into public.installation_items(workspace_id, installation_id, resource_id, kind, label, quantity, unit_cost) values (ws, n2, arco, 'consumable', 'Globo', 1, 5) returning id into it;
  if (select resource_id from public.installation_items where id = it) is not null then raise exception 'FALLO: consumible con inventario'; end if;

  -- Vehículos sin choques
  insert into public.vehicles(workspace_id, name, plate) values (ws, 'Camión blanco', 'M 123-456') returning id into veh;
  insert into public.installation_vehicles(workspace_id, installation_id, vehicle_id, out_at, back_at) values (ws, n1, veh, t0 + interval '2 hours', t0 + interval '16 hours');
  begin insert into public.installation_vehicles(workspace_id, installation_id, vehicle_id, out_at, back_at) values (ws, n2, veh, t0 + interval '4 hours', t0 + interval '13 hours');
    raise exception 'FALLO: vehículo en dos montajes';
  exception when sqlstate 'P0001' then if sqlerrm not like '%ya está ocupado en MON-0001%' then raise; end if; end;
  -- Mover el montaje mueve su vehículo
  update public.installations set starts_at = starts_at - interval '1 hour', access_at = access_at - interval '1 hour' where id = n1;
  if (select out_at from public.installation_vehicles where installation_id = n1) <> t0 + interval '1 hour' then raise exception 'FALLO: vehículo no siguió la salida'; end if;

  -- El negocio no puede marcar el diseño como aprobado por el cliente
  update public.installations set design_status = 'approved', design_shared = true where id = n1;
  if (select design_status from public.installations where id = n1) <> 'pending' then raise exception 'FALLO: diseño aprobado por el negocio'; end if;
  insert into t_ctx select 'tok', design_token from public.installations where id = n1;
  insert into t_ctx values ('n1', n1::text), ('arco', arco::text);

  -- Transiciones: no se salta al desmontaje
  begin update public.installations set status = 'dismantled' where id = n1; raise exception 'FALLO: desmontó sin revisión';
  exception when sqlstate 'P0001' then null; end;
  begin update public.installations set status = 'installed' where id = n1; raise exception 'FALLO: montado sin empezar';
  exception when sqlstate 'P0001' then null; end;
end $$;

-- Cliente aprueba / pide cambios desde la página pública
reset role;
set local role anon;
do $$
declare tok text := (select v from t_ctx where k='tok'); v jsonb;
begin
  v := public.public_installation_design(tok);
  if v is null or jsonb_array_length(v->'zones') <> 1 or (v->'zones'->0->'items'->0->>'label') is null then raise exception 'FALLO: página de diseño %', v; end if;
  if v::text like '%unit_cost%' or v::text like '%20000%' then raise exception 'FALLO: la página pública muestra precios o costos'; end if;
  v := public.public_installation_design_respond(tok, false, 'Andrea', '');
  if (v->>'ok')::boolean then raise exception 'FALLO: cambios sin comentario'; end if;
  v := public.public_installation_design_respond(tok, false, 'Andrea López', 'Quiero más verde en la mesa principal');
  if not (v->>'ok')::boolean then raise exception 'FALLO: pedir cambios %', v; end if;
  if (public.public_installation_design(tok)->'installation'->>'status') <> 'changes' then raise exception 'FALLO: estado de diseño'; end if;
  begin perform 1 from public.installations; raise exception 'FALLO: anon lee montajes';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000aa', true);
do $$
declare ws uuid := (select v::uuid from t_ctx where k='wa'); n1 uuid := (select v::uuid from t_ctx where k='n1'); arco uuid := (select v::uuid from t_ctx where k='arco');
        it uuid; v record;
begin
  if not exists (select 1 from public.customer_activities where customer_id = (select customer_id from public.installations where id = n1) and body like 'Pidió cambios%') then
    raise exception 'FALLO: no quedó la nota en el cliente'; end if;
  -- Reenviar: vuelve a pendiente
  update public.installations set design_status = 'pending' where id = n1;
  if (select design_response from public.installations where id = n1) is not null then raise exception 'FALLO: reenviar no limpió la respuesta'; end if;

  -- Día del montaje y desmontaje con un arco dañado cobrado
  update public.installations set status = 'installing' where id = n1;
  update public.installations set status = 'installed' where id = n1;
  if (select started_at is null or finished_at is null from public.installations where id = n1) then raise exception 'FALLO: horas de avance'; end if;
  select id into it from public.installation_items where installation_id = n1 and resource_id = arco;
  perform public.installation_register_return(n1, jsonb_build_array(jsonb_build_object('id', it, 'damaged', 1, 'charge', 1500, 'notes', 'Se dobló la base')), 'Todo bien salvo el arco');
  if (select status from public.installations where id = n1) <> 'dismantled' then raise exception 'FALLO: no cerró'; end if;
  if (select damage_total from public.installations where id = n1) <> 1500 then raise exception 'FALLO: cargo por daño'; end if;
  if not exists (select 1 from public.maintenance_records where resource_id = arco and kind = 'damaged' and description like 'Dañado en el montaje MON-0001%') then raise exception 'FALLO: daño no pasó a mantenimiento'; end if;
  begin update public.installation_items set quantity = 3 where id = it; raise exception 'FALLO: cambió artículos de un montaje cerrado';
  exception when sqlstate 'P0001' then null; end;
  begin delete from public.installations where id = n1;
    if found then raise exception 'FALLO: borró un montaje cerrado'; end if;
  end;
end $$;

-- Finanzas: precio sin IVA + daño como venta, consumibles como costo (función interna)
reset role;
do $$
declare dd record;
begin
  select * into dd from private.report_deals((select v::uuid from t_ctx where k='wa'), 'NIO') x where x.kind = 'installation' and x.id = (select v::uuid from t_ctx where k='n1');
  if dd.net <> 21500 or dd.est_cost <> 2500 then raise exception 'FALLO: finanzas del montaje % %', dd.net, dd.est_cost; end if;
end $$;
set local role authenticated;

-- Otro negocio no ve nada
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000bb', true);
do $$
begin
  if exists (select 1 from public.installations) or exists (select 1 from public.vehicles) then raise exception 'FALLO: fuga entre negocios'; end if;
end $$;

select 'TODAS LAS PRUEBAS DE LA ETAPA 11 PASARON' as resultado;
rollback;
