-- =====================================================================
-- Pruebas Etapa 12 · Vestuario (se revierte)
-- =====================================================================
begin;
create temp table t_ctx (k text primary key, v text);
grant all on t_ctx to authenticated, service_role, anon;
insert into auth.users(id) values ('00000000-0000-0000-0000-0000000000aa'), ('00000000-0000-0000-0000-0000000000bb');
insert into t_ctx select 'ca', code from private.create_access_code('signup','business',(select id from public.plans where key='biz_profesional'),null,'{attire}',null,null,null,null,1,null);
insert into t_ctx select 'cb', code from private.create_access_code('signup','business',(select id from public.plans where key='biz_inicial'),null,'{rental}',null,null,null,null,1,null);
set local role service_role;
insert into t_ctx select 'wa', (public.svc_complete_signup((select v from t_ctx where k='ca'),'ip:t','00000000-0000-0000-0000-0000000000aa','traje_a','Tomás',null,'Trajes Tomás','{attire}'))->>'workspace_id';
insert into t_ctx select 'wb', (public.svc_complete_signup((select v from t_ctx where k='cb'),'ip:t','00000000-0000-0000-0000-0000000000bb','alq_b','Berta',null,'Alquileres Berta','{rental}'))->>'workspace_id';
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000aa', true);
do $$
declare ws uuid := (select v::uuid from t_ctx where k='wa'); cust uuid; cust2 uuid; saco uuid; r1 uuid; r2 uuid; f uuid; a uuid; m uuid;
        t0 timestamptz := date_trunc('hour', now()) + interval '5 days'; d record;
begin
  -- Vestuario usa Pruebas y ajustes, no las sesiones de fotografía
  if not exists (select 1 from public.workspace_modules_for(ws) where module_key = 'fittings' and label = 'Pruebas y ajustes') then raise exception 'FALLO: sin pruebas y ajustes'; end if;
  if exists (select 1 from public.workspace_modules_for(ws) where module_key = 'sessions') then raise exception 'FALLO: vestuario con sesiones de foto'; end if;

  insert into public.customers(workspace_id, name, phone) values (ws, 'Carlos Mena', '8888 2222') returning id into cust;
  insert into public.customers(workspace_id, name, phone) values (ws, 'Luis Ruiz', '8888 3333') returning id into cust2;
  -- Saco talla 40 con 48 h de limpieza entre alquileres
  insert into public.resources(workspace_id, name, size, color, total_qty, rent_price, turnaround_hours) values (ws, 'Saco slim', '40', 'Negro', 1, 900, 48) returning id into saco;

  -- Medidas
  insert into public.customer_measurements(workspace_id, customer_id, person, profile, measures) values (ws, cust, 'Novio', 'caballero', '{"pecho": 98, "cintura": 84, "manga": 62}') returning id into m;
  begin insert into public.customer_measurements(workspace_id, customer_id, person, measures) values (ws, cust, 'Padrino', '[1,2]'); raise exception 'FALLO: medidas no-objeto';
  exception when check_violation then null; end;

  -- Alquiler 1 (entrega t0, devuelve t0+1d) y alquiler 2 empieza 1 día después: choca por la limpieza
  insert into public.rentals(workspace_id, customer_id, title, starts_at, ends_at) values (ws, cust, 'Boda Carlos', t0, t0 + interval '1 day') returning id into r1;
  insert into public.rental_items(workspace_id, rental_id, resource_id, description, quantity, unit_price) values (ws, r1, saco, 'Saco slim 40', 1, 900);
  update public.rentals set status = 'reserved' where id = r1;
  insert into public.rentals(workspace_id, customer_id, title, starts_at, ends_at) values (ws, cust2, 'Graduación Luis', t0 + interval '2 days', t0 + interval '3 days') returning id into r2;
  insert into public.rental_items(workspace_id, rental_id, resource_id, description, quantity, unit_price) values (ws, r2, saco, 'Saco slim 40', 1, 900);
  begin update public.rentals set status = 'reserved' where id = r2; raise exception 'FALLO: no respetó la limpieza de 48 h';
  exception when sqlstate 'P0001' then if sqlerrm not like 'No hay suficientes "Saco slim"%' then raise; end if; end;
  -- Con 3 días de diferencia sí se puede
  update public.rentals set starts_at = t0 + interval '3 days 1 hour', ends_at = t0 + interval '4 days' where id = r2;
  update public.rentals set status = 'reserved' where id = r2;
  update public.rentals set status = 'draft' where id = r2;

  -- Prueba ligada a la reservación (mismo cliente)
  insert into public.fittings(workspace_id, customer_id, rental_id, kind, starts_at, ends_at) values (ws, cust, r1, 'first', now() + interval '1 day', now() + interval '1 day 30 minutes') returning id into f;
  begin insert into public.fittings(workspace_id, customer_id, rental_id, starts_at, ends_at) values (ws, cust2, r1, now(), now() + interval '30 minutes'); raise exception 'FALLO: prueba con reservación de otro cliente';
  exception when sqlstate 'P0001' then null; end;

  -- Ajuste: toma cliente y moneda de la reservación; costo real
  insert into public.fitting_adjustments(workspace_id, customer_id, rental_id, fitting_id, resource_id, garment, description, assignee, cost, currency_code)
    values (ws, cust2, r1, f, saco, 'Saco slim 40', 'Acortar mangas 2 cm', 'Don Pedro', 150, 'USD') returning id into a;
  if (select customer_id from public.fitting_adjustments where id = a) <> cust or (select currency_code from public.fitting_adjustments where id = a) <> 'NIO' then raise exception 'FALLO: ajuste no heredó de la reservación'; end if;
  update public.fitting_adjustments set status = 'done' where id = a;
  if (select done_at from public.fitting_adjustments where id = a) is null then raise exception 'FALLO: done_at'; end if;
  -- Ajuste suelto (sin reservación)
  insert into public.fitting_adjustments(workspace_id, customer_id, garment, description, cost) values (ws, cust2, 'Pantalón propio', 'Ruedo', 80);
  insert into t_ctx values ('r1', r1::text), ('saco', saco::text);
end $$;

-- Finanzas (función interna)
reset role;
do $$
declare ws uuid := (select v::uuid from t_ctx where k='wa'); r1 uuid := (select v::uuid from t_ctx where k='r1'); dd record; tot jsonb;
begin
  select * into dd from private.report_deals(ws, 'NIO') x where x.kind = 'rental' and x.id = r1;
  if dd.est_cost <> 150 then raise exception 'FALLO: costo de ajustes en la reservación (%)', dd.est_cost; end if;
  if not exists (select 1 from private.report_deals(ws, 'NIO') x where x.kind = 'adjustment' and x.est_cost = 80 and x.net = 0) then raise exception 'FALLO: ajuste suelto como costo'; end if;
  tot := private.report_totals(ws, current_date - 30, current_date + 60, 'NIO');
  if (tot->>'deals')::int <> 1 then raise exception 'FALLO: ajustes contados como ventas (%)', tot; end if;
  if (tot->>'cost')::numeric <> 230 then raise exception 'FALLO: costo total (%)', tot; end if;
end $$;

-- Devuelto: la prenda queda en limpieza aunque la reservación esté cerrada
do $$
declare r1 uuid := (select v::uuid from t_ctx where k='r1'); saco uuid := (select v::uuid from t_ctx where k='saco'); it uuid;
begin
  update public.rentals set status = 'out' where id = r1;
  perform set_config('eventos360.returning', 'on', true);
  update public.rental_items set returned_ok = 1 where rental_id = r1;
  update public.rentals set status = 'returned' where id = r1;
  perform set_config('eventos360.returning', 'off', true);
  if private.resource_available(saco, now(), now() + interval '1 hour') <> 0 then raise exception 'FALLO: prenda devuelta disponible antes de limpiarse'; end if;
  if private.resource_available(saco, now() + interval '49 hours', now() + interval '50 hours') <> 1 then raise exception 'FALLO: prenda no vuelve tras la limpieza'; end if;
end $$;

-- Otro negocio no ve nada y alquiler sin vestuario no tiene pruebas
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000bb', true);
do $$
declare ws uuid := (select v::uuid from t_ctx where k='wb');
begin
  if exists (select 1 from public.customer_measurements) or exists (select 1 from public.fittings) or exists (select 1 from public.fitting_adjustments) then raise exception 'FALLO: fuga entre negocios'; end if;
  if exists (select 1 from public.workspace_modules_for(ws) where module_key = 'fittings') then raise exception 'FALLO: alquiler general con pruebas'; end if;
end $$;

select 'TODAS LAS PRUEBAS DE LA ETAPA 12 PASARON' as resultado;
rollback;
