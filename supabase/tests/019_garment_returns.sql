-- =====================================================================
-- Pruebas · Devoluciones de prendas vendidas y "Lo más vendido" (se revierte)
-- =====================================================================
begin;
create temp table t_ctx (k text primary key, v text);
grant all on t_ctx to authenticated, service_role, anon;
insert into auth.users(id) values ('00000000-0000-0000-0000-0000000000aa'), ('00000000-0000-0000-0000-0000000000bb');
insert into t_ctx select 'ca', code from private.create_access_code('signup','business',(select id from public.plans where key='biz_profesional'),null,'{attire}',null,null,null,null,1,null);
insert into t_ctx select 'cb', code from private.create_access_code('signup','business',(select id from public.plans where key='biz_profesional'),null,'{attire}',null,null,null,null,1,null);
set local role service_role;
insert into t_ctx select 'wa', (public.svc_complete_signup((select v from t_ctx where k='ca'),'ip:t','00000000-0000-0000-0000-0000000000aa','traje_a','Tomás',null,'Trajes Tomás','{attire}'))->>'workspace_id';
insert into t_ctx select 'wb', (public.svc_complete_signup((select v from t_ctx where k='cb'),'ip:t','00000000-0000-0000-0000-0000000000bb','traje_b','Berta',null,'Trajes Berta','{attire}'))->>'workspace_id';
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000aa', true);
do $$
declare ws uuid := (select v::uuid from t_ctx where k='wa'); cust uuid; cam uuid; cor uuid; s uuid; i_cam uuid; i_cor uuid; i_srv uuid; r1 uuid; r2 uuid; n numeric;
begin
  insert into public.customers(workspace_id, name, phone) values (ws, 'Carlos Mena', '8888 2222') returning id into cust;
  insert into t_ctx values ('cust', cust::text);
  insert into public.sale_products(workspace_id, name, size, stock_qty, unit_cost, price) values (ws, 'Camisa blanca', 'L', 5, 400, 800) returning id into cam;
  insert into public.sale_products(workspace_id, name, size, stock_qty, unit_cost, price) values (ws, 'Corbatín', 'Única', 10, 100, 250) returning id into cor;
  insert into t_ctx values ('cam', cam::text), ('cor', cor::text);
  -- Venta: 3 camisas (2400) + 2 corbatines (500) + bordado (300) = 3200; descuento 320 (10 %); IVA 15 %
  insert into public.garment_sales(workspace_id, customer_id, title, tax_rate, discount_amount) values (ws, cust, 'Accesorios del novio', 15, 320) returning id into s;
  insert into t_ctx values ('s', s::text);
  insert into public.garment_sale_items(workspace_id, sale_id, product_id, description, quantity, unit_price) values (ws, s, cam, 'Camisa L', 3, 800) returning id into i_cam;
  insert into public.garment_sale_items(workspace_id, sale_id, product_id, description, quantity, unit_price) values (ws, s, cor, 'Corbatín', 2, 250) returning id into i_cor;
  insert into public.garment_sale_items(workspace_id, sale_id, description, quantity, unit_price, unit_cost) values (ws, s, 'Bordado', 1, 300, 120) returning id into i_srv;
  -- Antes de entregar no hay devoluciones
  begin perform public.register_sale_return(s, jsonb_build_array(jsonb_build_object('item', i_cam, 'qty', 1)), 'Talla', 0); raise exception 'FALLO: devolución sin entregar';
  exception when sqlstate 'P0001' then null; end;
  update public.garment_sales set status = 'delivered' where id = s;
  if (select total from public.garment_sales where id = s) <> 3312 then raise exception 'FALLO: total %', (select total from public.garment_sales where id = s); end if;
  insert into public.customer_payments(workspace_id, customer_id, garment_sale_id, kind, amount, currency_code, paid_at) values (ws, cust, s, 'final', 3312, 'NIO', current_date);

  -- No se pueden inventar reembolsos a mano
  begin insert into public.customer_payments(workspace_id, customer_id, garment_sale_id, kind, amount, currency_code) values (ws, cust, s, 'refund', -100, 'NIO'); raise exception 'FALLO: reembolso manual';
  exception when sqlstate 'P0001' then null; end;
  begin insert into public.customer_payments(workspace_id, customer_id, kind, amount, currency_code) values (ws, cust, 'final', -100, 'NIO'); raise exception 'FALLO: pago negativo';
  exception when check_violation then null; end;

  -- Devolución 1: una camisa (vuelve a la tienda) y un corbatín dañado (no vuelve). Valor: 1050 de lista → 945 sin IVA tras el 10 % → 141.75 IVA
  r1 := public.register_sale_return(s, jsonb_build_array(jsonb_build_object('item', i_cam, 'qty', 1, 'restock', true), jsonb_build_object('item', i_cor, 'qty', 1, 'restock', false)), 'Le quedó grande; corbatín manchado', 1086.75, 'efectivo');
  select net_amount into n from public.garment_sale_returns where id = r1; if n <> 945 then raise exception 'FALLO: neto devuelto %', n; end if;
  if (select tax_amount from public.garment_sale_returns where id = r1) <> 141.75 then raise exception 'FALLO: IVA devuelto'; end if;
  if (select cost_recovered from public.garment_sale_returns where id = r1) <> 400 then raise exception 'FALLO: costo recuperado'; end if;
  if (select stock_qty from public.sale_products where id = cam) <> 3 then raise exception 'FALLO: camisa no volvió (%)', (select stock_qty from public.sale_products where id = cam); end if;
  if (select stock_qty from public.sale_products where id = cor) <> 8 then raise exception 'FALLO: corbatín dañado volvió a la tienda'; end if;
  if (select sum(amount) from public.customer_payments where garment_sale_id = s) <> 3312 - 1086.75 then raise exception 'FALLO: reembolso no descontó lo cobrado'; end if;
  if (select kind from public.customer_payments where garment_sale_id = s and amount < 0) <> 'refund' then raise exception 'FALLO: tipo de reembolso'; end if;

  -- No se puede devolver más de lo vendido (quedan 2 camisas)
  begin perform public.register_sale_return(s, jsonb_build_array(jsonb_build_object('item', i_cam, 'qty', 3)), 'Todo', 0); raise exception 'FALLO: devolvió de más';
  exception when sqlstate 'P0001' then if sqlerrm not like '%como máximo 2%' then raise; end if; end;
  -- Ni reembolsar más que lo devuelto
  begin perform public.register_sale_return(s, jsonb_build_array(jsonb_build_object('item', i_cam, 'qty', 1)), 'Otra', 2000); raise exception 'FALLO: reembolso mayor que lo devuelto';
  exception when sqlstate 'P0001' then null; end;
  -- Un servicio nunca vuelve a la tienda
  r2 := public.register_sale_return(s, jsonb_build_array(jsonb_build_object('item', i_srv, 'qty', 1, 'restock', true)), 'Bordado mal hecho', 0);
  if (select cost_recovered from public.garment_sale_returns where id = r2) <> 0 or (select restock from public.garment_sale_return_items where return_id = r2) then raise exception 'FALLO: servicio a la tienda'; end if;

  -- Ya no se puede deshacer la entrega ni borrar el reembolso
  begin update public.garment_sales set status = 'reserved' where id = s; raise exception 'FALLO: deshizo entrega con devoluciones';
  exception when sqlstate 'P0001' then null; end;
  begin delete from public.customer_payments where kind = 'refund' and garment_sale_id = s; raise exception 'FALLO: borró reembolso';
  exception when sqlstate 'P0001' then null; end;
  -- Las devoluciones solo se crean con la función
  begin insert into public.garment_sale_returns(workspace_id, sale_id, returned_on, reason) values (ws, s, current_date, 'x y'); raise exception 'FALLO: insertó devolución directa';
  exception when insufficient_privilege then null; end;
end $$;

-- Otro negocio no ve ni registra devoluciones ajenas
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000bb', true);
do $$
begin
  if (select count(*) from public.garment_sale_returns) <> 0 then raise exception 'FALLO: ve devoluciones ajenas'; end if;
  begin perform public.register_sale_return((select v::uuid from t_ctx where k='s'), '[]'::jsonb, 'Ajeno', 0); raise exception 'FALLO: devolución ajena';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

-- Finanzas y reporte: la devolución resta ventas, IVA y el costo de lo que volvió; no cuenta como negocio
do $$
declare ws uuid := (select v::uuid from t_ctx where k='wa'); t jsonb; rep jsonb; cam jsonb;
begin
  t := private.report_totals(ws, current_date - 1, current_date + 1, 'NIO');
  -- Venta 2880 neta − 945 − 270 (bordado: 300 × 0.9) = 1665
  if (t->>'sales')::numeric <> 1665 then raise exception 'FALLO: ventas %', t; end if;
  -- Costo: camisas 1200 + corbatines 200 + bordado 120 − camisa que volvió 400 = 1120
  if (t->>'cost')::numeric <> 1120 then raise exception 'FALLO: costo %', t; end if;
  if (t->>'deals')::int <> 1 then raise exception 'FALLO: negocios %', t; end if;
  if (t->>'collected')::numeric <> 3312 - 1086.75 then raise exception 'FALLO: cobrado %', t; end if;
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000aa', true);
  set local role authenticated;
  rep := public.report_business(ws, current_date - 1, current_date + 1, 'NIO');
  reset role;
  select x into cam from jsonb_array_elements(rep->'top_items') x where x->>'label' = 'Camisa blanca · talla L';
  if cam is null or (cam->>'qty')::int <> 2 or (cam->>'revenue')::numeric <> 1600 or cam->>'kind' <> 'sale' then raise exception 'FALLO: lo más vendido %', rep->'top_items'; end if;
end $$;
select 'TODAS LAS PRUEBAS DE DEVOLUCIONES PASARON' as resultado;
rollback;
