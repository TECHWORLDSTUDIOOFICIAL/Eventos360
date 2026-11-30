-- =====================================================================
-- Rubro de alquiler: también material publicitario.
-- La demo de alquiler suma roll-ups, banners, stands, toldos de marca e
-- inflables, con clientes empresa y una activación de marca.
-- =====================================================================

update public.specialties
   set name = 'Alquiler de mobiliario, equipo y publicidad',
       description = 'Sillas, mesas, mantelería, carpas, vajilla, tarimas, estructuras y material publicitario (roll-ups, banners, stands, inflables)'
 where key = 'rental';

update public.demo_accounts
   set label = 'Alquiler de mobiliario y publicidad',
       description = 'Business: inventario de mobiliario y material publicitario, reservaciones, entregas, devoluciones con daños y mantenimiento.',
       workspace_name = 'El Roble · Mobiliario y Publicidad'
 where key = 'alquiler';

create or replace function private.demo_ads(p_key text, p_ws uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare r record; x uuid; res jsonb := '{}'; c1 uuid; c2 uuid; c3 uuid;
begin
  if p_key <> 'alquiler' then return; end if;

  for r in select * from (values
    ('Roll-up 85×200 cm', 'Publicidad', 30, 1800, 250, 0), ('Banner con estructura 3×2 m', 'Publicidad', 10, 6500, 900, 0),
    ('Toldo publicitario 3×3 m', 'Publicidad', 12, 9500, 1200, 0), ('Bandera tipo vela 3 m', 'Publicidad', 24, 1400, 180, 0),
    ('Stand modular 3×3 m', 'Publicidad', 4, 38000, 4500, 24), ('Arco inflable 6 m', 'Publicidad', 2, 32000, 3800, 0),
    ('Counter de degustación', 'Publicidad', 8, 5200, 600, 0), ('Pantalla LED 55"', 'Publicidad', 4, 28000, 2500, 0)) a(n, cat, q, rc, pr, ta)
  loop
    insert into public.resources(workspace_id, name, category, total_qty, replacement_cost, rent_price, currency_code, turnaround_hours)
      values (p_ws, r.n, r.cat, r.q, r.rc, r.pr, 'NIO', r.ta) returning id into x;
    res := res || jsonb_build_object(r.n, x);
  end loop;

  insert into public.customers(workspace_id, kind, name, phone, source, status) values (p_ws, 'company', 'Distribuidora La Cosecha', '2252 4410', 'Visita', 'active') returning id into c1;
  insert into public.customers(workspace_id, kind, name, phone, source, status) values (p_ws, 'company', 'Agencia Creativa Norte', '2278 9035', 'Recomendación', 'active') returning id into c2;
  insert into public.customers(workspace_id, kind, name, phone, source, status) values (p_ws, 'company', 'Café Montaña Alta', '8645 2201', 'WhatsApp', 'lead') returning id into c3;

  -- 1) Activación de marca próxima (reservada, con anticipo)
  insert into public.rentals(workspace_id, customer_id, title, starts_at, ends_at, delivery_mode, delivery_address, currency_code, tax_rate, advance_pct, deposit_amount)
    values (p_ws, c1, 'Activación de marca – Distribuidora La Cosecha', private.demo_at(9, '06:00'), private.demo_at(11, '20:00'), 'delivery', 'Estacionamiento del centro comercial, Carretera a Masaya', 'NIO', 15, 50, 5000) returning id into x;
  insert into public.rental_items(workspace_id, rental_id, resource_id, sort, description, quantity, unit_price) values
    (p_ws, x, (res->>'Toldo publicitario 3×3 m')::uuid, 1, 'Toldo publicitario 3×3 m', 4, 1200),
    (p_ws, x, (res->>'Roll-up 85×200 cm')::uuid, 2, 'Roll-up 85×200 cm', 6, 250),
    (p_ws, x, (res->>'Bandera tipo vela 3 m')::uuid, 3, 'Bandera tipo vela 3 m', 8, 180),
    (p_ws, x, (res->>'Arco inflable 6 m')::uuid, 4, 'Arco inflable 6 m', 1, 3800),
    (p_ws, x, (res->>'Counter de degustación')::uuid, 5, 'Counter de degustación', 3, 600),
    (p_ws, x, null, 6, 'Transporte, montaje y desmontaje', 1, 3500);
  update public.rentals set status = 'reserved' where id = x;
  insert into public.customer_payments(workspace_id, customer_id, rental_id, kind, amount, currency_code, method, paid_at)
    values (p_ws, c1, x, 'deposit', (select round(total / 2) from public.rentals where id = x), 'NIO', 'transferencia', private.demo_day(-3));

  -- 2) Feria empresarial ya devuelta, con un roll-up dañado
  insert into public.rentals(workspace_id, customer_id, title, starts_at, ends_at, delivery_mode, delivery_address, currency_code, tax_rate, advance_pct, deposit_amount)
    values (p_ws, c2, 'Feria empresarial – Agencia Creativa Norte', private.demo_at(-10, '07:00'), private.demo_at(-8, '19:00'), 'delivery', 'Centro de convenciones, Managua', 'NIO', 15, 50, 4000) returning id into x;
  insert into public.rental_items(workspace_id, rental_id, resource_id, sort, description, quantity, unit_price) values
    (p_ws, x, (res->>'Stand modular 3×3 m')::uuid, 1, 'Stand modular 3×3 m', 2, 4500),
    (p_ws, x, (res->>'Roll-up 85×200 cm')::uuid, 2, 'Roll-up 85×200 cm', 4, 250),
    (p_ws, x, (res->>'Pantalla LED 55"')::uuid, 3, 'Pantalla LED 55"', 2, 2500),
    (p_ws, x, (res->>'Banner con estructura 3×2 m')::uuid, 4, 'Banner con estructura 3×2 m', 1, 900),
    (p_ws, x, null, 5, 'Transporte, montaje y desmontaje', 1, 3000);
  update public.rentals set status = 'reserved' where id = x;
  update public.rentals set status = 'out', deposit_received = 4000 where id = x;
  perform set_config('eventos360.returning', 'on', true);
  update public.rental_items set returned_ok = quantity, damaged_qty = 0 where rental_id = x and resource_id is not null;
  update public.rental_items set returned_ok = quantity - 1, damaged_qty = 1, damage_charge = 900, check_notes = 'Un roll-up con el mecanismo de enrollado roto'
   where rental_id = x and description = 'Roll-up 85×200 cm';
  update public.rentals set status = 'returned', return_notes = 'Recibido completo salvo un roll-up con el mecanismo roto.' where id = x;
  perform set_config('eventos360.returning', 'off', true);
  insert into public.maintenance_records(workspace_id, resource_id, rental_id, kind, quantity, description, currency_code)
    values (p_ws, (res->>'Roll-up 85×200 cm')::uuid, x, 'repair', 1, 'Cambiar el mecanismo de enrollado', 'NIO');
  insert into public.customer_payments(workspace_id, customer_id, rental_id, kind, amount, currency_code, method, paid_at)
    values (p_ws, c2, x, 'deposit', (select round(total / 2) from public.rentals where id = x), 'NIO', 'transferencia', private.demo_day(-17));

  -- 3) Cotización enviada a un prospecto
  perform private.demo_quote(p_ws, c3, null, 'Lanzamiento de producto – Café Montaña Alta', 'NIO',
    '[{"d":"Toldo publicitario 3×3 m","q":2,"p":1200,"c":0},{"d":"Roll-up 85×200 cm","q":4,"p":250,"c":0},{"d":"Counter de degustación","q":2,"p":600,"c":0},{"d":"Pantalla LED 55\"","q":1,"p":2500,"c":0},{"d":"Transporte y montaje","q":1,"p":2500,"c":1200}]', 'sent');
end $$;
revoke execute on function private.demo_ads(text, uuid) from public, anon, authenticated;

create or replace function private.demo_build(p_key text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare d public.demo_accounts; v_ws uuid; v_plan uuid;
begin
  select * into d from public.demo_accounts where key = p_key for update;
  if d.user_id is null then raise exception 'La cuenta demo % no tiene usuario', p_key; end if;
  select id into v_plan from public.plans where key = d.plan_key;
  insert into public.workspaces(kind, name, created_by, is_demo) values (d.kind, d.workspace_name, d.user_id, true) returning id into v_ws;
  insert into public.workspace_members(workspace_id, user_id, role) values (v_ws, d.user_id, 'owner');
  insert into public.subscriptions(workspace_id, workspace_kind, plan_id, status, current_period_start, current_period_end)
    values (v_ws, d.kind, v_plan, 'active', now(), now() + interval '10 years');
  if d.kind = 'business' then
    insert into public.workspace_specialties(workspace_id, workspace_kind, specialty_key, is_primary)
      select v_ws, d.kind, k, o = 1 from unnest(d.specialties) with ordinality u(k, o);
  end if;
  perform private.demo_seed(p_key, v_ws);
  perform private.demo_extra(p_key, v_ws);
  perform private.demo_ads(p_key, v_ws);
  update public.demo_accounts set workspace_id = v_ws, reset_at = now() where key = p_key;
  return v_ws;
end $$;
