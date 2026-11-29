-- =====================================================================
-- Pruebas · Venta de prendas (se revierte)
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
declare ws uuid := (select v::uuid from t_ctx where k='wa'); cust uuid; cust2 uuid; vest uuid; corb uuid; s1 uuid; s2 uuid; s3 uuid; a uuid; f uuid; tot jsonb; d record;
begin
  -- Vestuario tiene su apartado de Venta de prendas, separado del alquiler
  if not exists (select 1 from public.workspace_modules_for(ws) where module_key = 'garment_sales') then raise exception 'FALLO: vestuario sin venta de prendas'; end if;
  if not exists (select 1 from public.workspace_modules_for(ws) where module_key = 'reservations') then raise exception 'FALLO: vestuario perdió el alquiler'; end if;

  insert into public.customers(workspace_id, name, phone) values (ws, 'Sofía Castillo', '8456 7890') returning id into cust;
  insert into public.customers(workspace_id, name, phone) values (ws, 'Luis Ruiz', '8833 4455') returning id into cust2;
  insert into public.sale_products(workspace_id, name, category, size, color, stock_qty, unit_cost, price) values (ws, 'Vestido de quince "Aurora"', 'Quinceañera', '12', 'Rosa palo', 2, 9000, 18000) returning id into vest;
  insert into public.sale_products(workspace_id, name, category, size, stock_qty, unit_cost, price) values (ws, 'Corbatín satinado', 'Accesorios', 'Única', 10, 90, 250) returning id into corb;

  -- Venta 1: vestido + ajuste cobrado como servicio. El costo de la prenda lo pone el sistema.
  insert into public.garment_sales(workspace_id, customer_id, title, tax_rate) values (ws, cust, 'XV años de Sofía – vestido', 15) returning id into s1;
  insert into public.garment_sale_items(workspace_id, sale_id, product_id, description, quantity, unit_price, unit_cost) values (ws, s1, vest, 'Vestido "Aurora" talla 12', 1, 18000, 1);
  insert into public.garment_sale_items(workspace_id, sale_id, description, quantity, unit_price, unit_cost) values (ws, s1, 'Bordado del nombre', 1, 800, 300);
  if (select unit_cost from public.garment_sale_items where sale_id = s1 and product_id = vest) <> 9000 then raise exception 'FALLO: costo de la prenda no se tomó del inventario'; end if;
  select * into d from public.garment_sales where id = s1;
  if d.subtotal <> 18800 or d.tax_amount <> 2820 or d.total <> 21620 or d.cost_total <> 9300 or d.number <> 1 then raise exception 'FALLO: totales % % % %', d.subtotal, d.tax_amount, d.total, d.cost_total; end if;
  if d.sold_on is not null then raise exception 'FALLO: borrador con fecha de venta'; end if;

  -- Apartar: aparta 1 de 2
  update public.garment_sales set status = 'reserved' where id = s1;
  if (select sold_on from public.garment_sales where id = s1) is null then raise exception 'FALLO: sin fecha de venta al apartar'; end if;
  if (select available from public.sale_stock(ws) where product_id = vest) <> 1 then raise exception 'FALLO: disponible tras apartar'; end if;
  if (select stock from public.sale_stock(ws) where product_id = vest) <> 2 then raise exception 'FALLO: apartar no debe descontar existencias'; end if;

  -- Venta 2 pide 2 vestidos: no alcanza
  insert into public.garment_sales(workspace_id, customer_id, title) values (ws, cust2, 'Graduación') returning id into s2;
  insert into public.garment_sale_items(workspace_id, sale_id, product_id, description, quantity, unit_price) values (ws, s2, vest, 'Vestido', 2, 18000);
  begin update public.garment_sales set status = 'reserved' where id = s2; raise exception 'FALLO: apartó más de lo libre';
  exception when sqlstate 'P0001' then if sqlerrm not like 'No hay suficientes "Vestido de quince "Aurora" talla 12"%' then raise; end if; end;
  -- Tampoco se puede entregar directo
  begin update public.garment_sales set status = 'delivered' where id = s2; raise exception 'FALLO: entregó más de lo libre';
  exception when sqlstate 'P0001' then null; end;
  update public.garment_sale_items set quantity = 1 where sale_id = s2;
  update public.garment_sales set status = 'reserved' where id = s2;
  -- En una venta apartada no se pueden subir las cantidades por encima de lo libre
  begin update public.garment_sale_items set quantity = 2 where sale_id = s2; raise exception 'FALLO: subió cantidad apartada';
  exception when sqlstate 'P0001' then null; end;
  -- Las existencias no pueden bajar de lo apartado (2)
  begin update public.sale_products set stock_qty = 1 where id = vest; raise exception 'FALLO: bajó existencias bajo lo apartado';
  exception when sqlstate 'P0001' then null; end;
  update public.garment_sales set status = 'canceled' where id = s2;
  if (select available from public.sale_stock(ws) where product_id = vest) <> 1 then raise exception 'FALLO: cancelar no liberó'; end if;

  -- Prueba y ajuste ligados a la venta: heredan cliente y moneda; el ajuste es costo de la venta
  insert into public.fittings(workspace_id, customer_id, garment_sale_id, kind, starts_at, ends_at) values (ws, cust, s1, 'first', now() + interval '1 day', now() + interval '1 day 1 hour') returning id into f;
  begin insert into public.fittings(workspace_id, customer_id, garment_sale_id, starts_at, ends_at) values (ws, cust2, s1, now(), now() + interval '30 minutes'); raise exception 'FALLO: prueba con venta de otro cliente';
  exception when sqlstate 'P0001' then null; end;
  insert into public.fitting_adjustments(workspace_id, customer_id, garment_sale_id, fitting_id, garment, description, cost, currency_code)
    values (ws, cust2, s1, f, 'Vestido Aurora', 'Entallar cintura', 450, 'USD') returning id into a;
  if (select customer_id from public.fitting_adjustments where id = a) <> cust or (select currency_code from public.fitting_adjustments where id = a) <> 'NIO' then raise exception 'FALLO: ajuste no heredó de la venta'; end if;

  -- Entregar: descuenta de las existencias y ya no se puede tocar
  update public.garment_sales set status = 'delivered', received_by = 'Sofía' where id = s1;
  if (select stock_qty from public.sale_products where id = vest) <> 1 then raise exception 'FALLO: entrega no descontó'; end if;
  if (select available from public.sale_stock(ws) where product_id = vest) <> 1 then raise exception 'FALLO: disponible tras entregar'; end if;
  if (select delivered_at from public.garment_sales where id = s1) is null then raise exception 'FALLO: sin fecha de entrega'; end if;
  begin update public.garment_sale_items set unit_price = 1 where sale_id = s1; raise exception 'FALLO: cambió precio entregado';
  exception when sqlstate 'P0001' then null; end;
  begin delete from public.garment_sale_items where sale_id = s1; raise exception 'FALLO: quitó prenda entregada';
  exception when sqlstate 'P0001' then null; end;
  begin delete from public.garment_sales where id = s1; raise exception 'FALLO: eliminó venta entregada';
  exception when sqlstate 'P0001' then null; end;
  begin update public.garment_sales set status = 'canceled' where id = s1; raise exception 'FALLO: canceló venta entregada';
  exception when sqlstate 'P0001' then null; end;
  -- Deshacer la entrega devuelve la prenda a la tienda (queda apartada)
  update public.garment_sales set status = 'reserved' where id = s1;
  if (select stock_qty from public.sale_products where id = vest) <> 2 then raise exception 'FALLO: deshacer no devolvió'; end if;
  update public.garment_sales set status = 'delivered' where id = s1;

  -- Venta en mostrador: de borrador a entregada directo
  insert into public.garment_sales(workspace_id, customer_id, title) values (ws, cust2, 'Corbatines') returning id into s3;
  insert into public.garment_sale_items(workspace_id, sale_id, product_id, description, quantity, unit_price) values (ws, s3, corb, 'Corbatín', 3, 250);
  update public.garment_sales set status = 'delivered' where id = s3;
  if (select stock_qty from public.sale_products where id = corb) <> 7 then raise exception 'FALLO: mostrador no descontó'; end if;

  -- Cobro ligado a la venta
  insert into public.customer_payments(workspace_id, customer_id, garment_sale_id, kind, amount, currency_code, method, paid_at) values (ws, cust, s1, 'deposit', 10000, 'NIO', 'efectivo', current_date);

end $$;

-- Otro negocio no ve ni toca estas ventas
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000bb', true);
do $$
declare wa uuid := (select v::uuid from t_ctx where k='wa'); wb uuid := (select v::uuid from t_ctx where k='wb'); n int;
begin
  select count(*) into n from public.garment_sales; if n <> 0 then raise exception 'FALLO: ve ventas ajenas'; end if;
  select count(*) into n from public.sale_products; if n <> 0 then raise exception 'FALLO: ve prendas ajenas'; end if;
  begin perform public.sale_stock(wa); raise exception 'FALLO: existencias ajenas';
  exception when insufficient_privilege then null; end;
  -- Un negocio de alquiler de mobiliario no tiene venta de prendas
  begin insert into public.sale_products(workspace_id, name, stock_qty) values (wb, 'Silla', 1); raise exception 'FALLO: alquiler con venta de prendas';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$
declare ws uuid := (select v::uuid from t_ctx where k='wa'); tot jsonb;
begin
  -- Finanzas: ventas sin IVA y costo real (prendas + ajuste ligado)
  tot := private.report_totals(ws, current_date - 1, current_date + 1, 'NIO');
  if (tot->>'sales')::numeric <> 18800 + 750 then raise exception 'FALLO: ventas %', tot; end if;
  if (tot->>'cost')::numeric <> 9300 + 450 + 270 then raise exception 'FALLO: costo %', tot; end if;
  if (tot->>'deals')::int <> 2 then raise exception 'FALLO: negocios %', tot; end if;
  if (tot->>'tax')::numeric <> 2820 then raise exception 'FALLO: IVA %', tot; end if;
end $$;
select 'TODAS LAS PRUEBAS DE VENTA DE PRENDAS PASARON' as resultado;
rollback;
