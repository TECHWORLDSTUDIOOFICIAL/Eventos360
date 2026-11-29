-- =====================================================================
-- Cuentas de demostración completas
--   Cada demo muestra todas sus pantallas con datos de ejemplo: catálogo
--   con costos reales, paquetes, cotizaciones, contratos, eventos,
--   reservaciones, entregas, pedidos de impresión y venta de prendas.
--   Se agrega a lo que ya siembra private.demo_seed (no lo reemplaza).
-- =====================================================================

update public.demo_accounts set description = 'Business: prendas con talla, alquiler y venta, pruebas, medidas y ajustes de sastrería.' where key = 'vestuario';

-- Servicio del catálogo con sus costos reales  ([{"k":"material","d":"Flores","a":900}, …])
create or replace function private.demo_item(p_ws uuid, p_name text, p_cat text, p_price numeric, p_cur text, p_costs jsonb, p_unit text default 'unidad')
returns uuid language plpgsql security definer set search_path = '' as $$
declare v uuid; c jsonb; i int := 0;
begin
  insert into public.catalog_items(workspace_id, name, category, price, currency_code, unit) values (p_ws, p_name, p_cat, p_price, p_cur, p_unit) returning id into v;
  for c in select * from jsonb_array_elements(coalesce(p_costs, '[]')) loop
    i := i + 1;
    insert into public.catalog_costs(workspace_id, item_id, kind, description, amount, sort) values (p_ws, v, c->>'k', c->>'d', (c->>'a')::numeric, i);
  end loop;
  return v;
end $$;

-- Costos reales para un servicio que ya existe (por nombre)
create or replace function private.demo_item_costs(p_ws uuid, p_name text, p_costs jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare v uuid; c jsonb; i int := 0;
begin
  select id into v from public.catalog_items where workspace_id = p_ws and name = p_name limit 1;
  if v is null then return; end if;
  for c in select * from jsonb_array_elements(p_costs) loop
    i := i + 1;
    insert into public.catalog_costs(workspace_id, item_id, kind, description, amount, sort) values (p_ws, v, c->>'k', c->>'d', (c->>'a')::numeric, i);
  end loop;
end $$;

-- Paquete armado con servicios del catálogo ([["Nombre del servicio", cantidad], …])
create or replace function private.demo_package(p_ws uuid, p_name text, p_desc text, p_price numeric, p_cur text, p_items jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v uuid; it jsonb; i int := 0;
begin
  insert into public.packages(workspace_id, name, description, price, currency_code) values (p_ws, p_name, p_desc, p_price, p_cur) returning id into v;
  for it in select * from jsonb_array_elements(p_items) loop
    i := i + 1;
    insert into public.package_items(workspace_id, package_id, item_id, quantity, sort)
      select p_ws, v, ci.id, (it->>1)::numeric, i from public.catalog_items ci where ci.workspace_id = p_ws and ci.name = it->>0 limit 1;
  end loop;
  return v;
end $$;

-- Cotización con sus líneas ([{"d":…, "q":…, "p":…, "c":…}, …]); p_status: draft | sent | accepted
create or replace function private.demo_quote(p_ws uuid, p_cust uuid, p_event uuid, p_title text, p_cur text, p_lines jsonb, p_status text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v uuid; l jsonb; i int := 0;
begin
  insert into public.quotes(workspace_id, customer_id, event_id, title, currency_code, tax_rate) values (p_ws, p_cust, p_event, p_title, p_cur, 15) returning id into v;
  for l in select * from jsonb_array_elements(p_lines) loop
    i := i + 1;
    insert into public.quote_items(workspace_id, quote_id, sort, description, quantity, unit_price, unit_cost)
      values (p_ws, v, i, l->>'d', (l->>'q')::numeric, (l->>'p')::numeric, coalesce((l->>'c')::numeric, 0));
  end loop;
  if p_status in ('sent','accepted') then update public.quotes set status = 'sent' where id = v; end if;
  if p_status = 'accepted' then update public.quotes set status = 'accepted' where id = v; end if;
  return v;
end $$;

-- Contrato enviado al cliente para aceptar desde su enlace
create or replace function private.demo_contract(p_ws uuid, p_cust uuid, p_title text, p_amount numeric, p_cur text, p_object text,
  p_quote uuid default null, p_rental uuid default null, p_booking uuid default null, p_event uuid default null, p_sent boolean default true)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v uuid; v_ws text; v_cust text; v_money text;
begin
  select name into v_ws from public.workspaces where id = p_ws;
  select name into v_cust from public.customers where id = p_cust;
  v_money := case when p_cur = 'USD' then 'US$' else 'C$' end || to_char(p_amount, 'FM999G999G990D00');
  insert into public.contracts(workspace_id, customer_id, event_id, quote_id, rental_id, booking_id, title, amount, currency_code, body)
  values (p_ws, p_cust, p_event, p_quote, p_rental, p_booking, p_title, p_amount, p_cur,
    'CONTRATO DE PRESTACIÓN DE SERVICIOS' || E'\n\n' ||
    'Entre ' || v_ws || ' (en adelante, "el proveedor") y ' || v_cust || ' (en adelante, "el cliente"), se acuerda lo siguiente:' || E'\n\n' ||
    '1. OBJETO. El proveedor prestará al cliente: ' || p_object || '.' || E'\n\n' ||
    '2. PRECIO. El valor total es de ' || v_money || ' (IVA incluido).' || E'\n\n' ||
    '3. FORMA DE PAGO. El cliente entrega un anticipo del 50 % para confirmar la fecha y cancela el saldo a más tardar 5 días antes del evento.' || E'\n\n' ||
    '4. CAMBIOS Y CANCELACIONES. Los cambios se coordinan por escrito con al menos 8 días de anticipación. Si el cliente cancela con menos de 15 días, el anticipo no es reembolsable.' || E'\n\n' ||
    '5. RESPONSABILIDAD. El proveedor responde por la calidad de sus servicios. Los daños causados por los invitados a bienes del proveedor se cobran a su costo de reposición.' || E'\n\n' ||
    'Ambas partes aceptan este contrato.')
  returning id into v;
  if p_sent then update public.contracts set status = 'sent' where id = v; end if;
  return v;
end $$;

create or replace function private.demo_extra(p_key text, p_ws uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  c uuid[]; ev uuid; ev2 uuid; ev3 uuid; q uuid; x uuid; y uuid; z uuid; s uuid; r record; res jsonb := '{}'; sp jsonb := '{}'; cur text;
begin
  -- Clientes en el mismo orden que demo_customers
  select array_agg(t.id order by t.o) into c from (
    select cu.id, array_position(array['María José Pérez','Carlos Mena','Hotel Seminole Plaza','Sofía Castillo','Luis Ruiz','Ana Lucía Gutiérrez'], cu.name) o
      from public.customers cu where cu.workspace_id = p_ws) t where t.o is not null;

  -- ================================================================ PERSONAL: tablero de inspiración
  if p_key = 'personal' then
    select id into ev from public.events where workspace_id = p_ws limit 1;
    insert into public.inspiration_items(workspace_id, event_id, kind, title, colors, note) values
      (p_ws, ev, 'palette', 'Colores de la boda', '{#F7F3EA,#D8C3A5,#B08D57,#6B7F4E,#FFFFFF}', null),
      (p_ws, ev, 'palette', 'Flores', '{#FFFFFF,#F2D7D9,#E8C9A0,#8BA888}', null),
      (p_ws, ev, 'note', 'Mesa principal', '{}', 'Arco con rosas blancas y eucalipto, camino de mesa de lino y velas altas. Que se vea el jardín detrás.'),
      (p_ws, ev, 'note', 'Música de la ceremonia', '{}', 'Entrada: "A Thousand Years" en violín. Salida: "Marry You". Pedir al DJ que no suene reguetón en la cena.'),
      (p_ws, ev, 'note', 'Recuerdos para los invitados', '{}', 'Frasquitos de miel de abeja de Masaya con etiqueta "Andrea & Carlos". Cotizar 130 unidades.');
    return;
  end if;

  -- ================================================================ PROFESIONAL (USD)
  if p_key = 'profesional' then
    perform private.demo_item_costs(p_ws, 'Coordinación del día', '[{"k":"labor","d":"Asistente de coordinación (10 h)","a":120},{"k":"transport","d":"Transporte y viáticos","a":45},{"k":"other","d":"Radios y kit de emergencia","a":25}]');
    perform private.demo_item_costs(p_ws, 'Planificación completa', '[{"k":"labor","d":"Asistente (40 h en 6 meses)","a":400},{"k":"transport","d":"Visitas a proveedores","a":120},{"k":"other","d":"Impresiones y muestras","a":60}]');
    perform private.demo_item_costs(p_ws, 'Mesa de postres', '[{"k":"supplier","d":"Postres (Dulce Tentación)","a":230},{"k":"material","d":"Bases y decoración","a":50}]');
    perform private.demo_item(p_ws, 'Decoración temática', 'Decoración', 2200, 'USD', '[{"k":"supplier","d":"Aurora Decoraciones","a":1500},{"k":"transport","d":"Flete","a":60}]');
    perform private.demo_item(p_ws, 'Mesero (turno de 8 h)', 'Personal', 45, 'USD', '[{"k":"labor","d":"Pago al mesero","a":30}]', 'persona');
    perform private.demo_item(p_ws, 'DJ y sonido (5 h)', 'Música', 650, 'USD', '[{"k":"supplier","d":"DJ Mauricio","a":480}]');
    perform private.demo_package(p_ws, 'Boda completa', 'Planificación de 6 meses, coordinación del día, mesa de postres, DJ y 8 meseros.', 4900, 'USD',
      '[["Planificación completa",1],["Coordinación del día",1],["Mesa de postres",1],["DJ y sonido (5 h)",1],["Mesero (turno de 8 h)",8]]');
    perform private.demo_package(p_ws, 'Quince años esencial', 'Coordinación del día, decoración temática y DJ.', 3600, 'USD',
      '[["Coordinación del día",1],["Decoración temática",1],["DJ y sonido (5 h)",1]]');
    select id, event_id, total into r from public.quotes where workspace_id = p_ws and title = 'Coordinación integral de boda';
    perform private.demo_contract(p_ws, c[1], 'Coordinación integral – Boda Pérez – Mena', r.total, 'USD',
      'planificación y coordinación integral de la boda, decoración subcontratada, mesa de postres y personal de servicio', r.id, null, null, r.event_id);
    select id, event_id, total into r from public.quotes where workspace_id = p_ws and title = 'XV años – paquete completo';
    perform private.demo_contract(p_ws, c[4], 'XV años de Sofía', r.total, 'USD', 'coordinación, decoración temática, vals y coreografía de los XV años', r.id, null, null, r.event_id, false);
    return;
  end if;

  -- ================================================================ SALÓN (USD)
  if p_key = 'salon' then
    perform private.demo_item(p_ws, 'Mobiliario premium (silla Tiffany y mantel de lino)', 'Mobiliario', 6, 'USD', '[{"k":"supplier","d":"Alquiler a Mobiliario El Roble","a":3.2},{"k":"labor","d":"Montaje","a":0.6}]', 'persona');
    perform private.demo_item(p_ws, 'Hora adicional de salón', 'Tiempo', 200, 'USD', '[{"k":"labor","d":"Personal de turno","a":45},{"k":"other","d":"Energía y aire acondicionado","a":35}]', 'hora');
    perform private.demo_item(p_ws, 'Planta eléctrica dedicada', 'Equipo', 180, 'USD', '[{"k":"material","d":"Combustible (6 h)","a":70},{"k":"labor","d":"Técnico","a":25}]');
    perform private.demo_item(p_ws, 'Decoración básica de mesas', 'Decoración', 12, 'USD', '[{"k":"material","d":"Centro de mesa y velas","a":5.5}]', 'mesa');
    perform private.demo_item(p_ws, 'Seguridad y parqueo vigilado', 'Servicios', 150, 'USD', '[{"k":"labor","d":"2 agentes (8 h)","a":80}]');
    perform private.demo_package(p_ws, 'Boda en Los Laureles', 'Salón climatizado 6 horas, mobiliario premium para 150 personas, decoración de mesas, planta eléctrica y seguridad.', 3200, 'USD',
      '[["Mobiliario premium (silla Tiffany y mantel de lino)",150],["Decoración básica de mesas",15],["Planta eléctrica dedicada",1],["Seguridad y parqueo vigilado",1]]');
    perform private.demo_package(p_ws, 'Cumpleaños en el jardín', 'Jardín Las Palmeras 5 horas, mobiliario para 80 personas y seguridad.', 1450, 'USD',
      '[["Mobiliario premium (silla Tiffany y mantel de lino)",80],["Seguridad y parqueo vigilado",1]]');
    q := private.demo_quote(p_ws, c[1], null, 'Extras para la boda Pérez – Mena', 'USD',
      '[{"d":"Mobiliario premium (silla Tiffany y mantel de lino)","q":150,"p":6,"c":3.8},{"d":"Hora adicional de salón","q":1,"p":200,"c":80},{"d":"Planta eléctrica dedicada","q":1,"p":180,"c":95}]', 'accepted');
    insert into public.customer_payments(workspace_id, customer_id, quote_id, kind, amount, currency_code, method, paid_at) values (p_ws, c[1], q, 'deposit', 600, 'USD', 'transferencia', private.demo_day(-1));
    perform private.demo_quote(p_ws, c[5], null, 'Cumpleaños 50 de Luis – jardín', 'USD',
      '[{"d":"Jardín Las Palmeras (5 horas)","q":1,"p":900,"c":0},{"d":"Mobiliario premium (silla Tiffany y mantel de lino)","q":100,"p":6,"c":3.8},{"d":"Seguridad y parqueo vigilado","q":1,"p":150,"c":80}]', 'sent');
    perform private.demo_quote(p_ws, c[6], null, 'Boda Gutiérrez – propuesta', 'USD',
      '[{"d":"Salón Los Laureles (6 horas, sábado)","q":1,"p":1800,"c":0},{"d":"Decoración básica de mesas","q":20,"p":12,"c":5.5}]', 'draft');
    select id, total into r from public.bookings where workspace_id = p_ws and title = 'Boda Pérez – Mena';
    perform private.demo_contract(p_ws, c[1], 'Reserva del Salón Los Laureles – Boda Pérez – Mena', r.total, 'USD',
      'el uso del Salón Los Laureles por 7 horas para la boda, con mobiliario, mantelería y personal de limpieza', null, null, r.id);
    return;
  end if;

  -- ================================================================ CATERING (NIO)
  if p_key = 'catering' then
    insert into public.events(workspace_id, customer_id, name, category, honorees, starts_at, ends_at, venue_name, currency_code, status, guests_estimate)
      values (p_ws, c[1], 'Boda Pérez – Mena', 'boda', 'María José y Carlos', private.demo_at(21, '17:00'), private.demo_at(21, '23:59'), 'Hacienda Los Laureles', 'NIO', 'confirmed', 150) returning id into ev;
    insert into public.events(workspace_id, customer_id, name, category, starts_at, ends_at, venue_name, currency_code, status, guests_estimate)
      values (p_ws, c[3], 'Almuerzo de capacitación', 'corporativo', private.demo_at(6, '12:00'), private.demo_at(6, '14:00'), 'Hotel Seminole Plaza', 'NIO', 'confirmed', 60) returning id into ev2;
    insert into public.events(workspace_id, customer_id, name, category, honorees, starts_at, ends_at, venue_name, currency_code, status, guests_estimate)
      values (p_ws, c[4], 'XV años de Sofía', 'quinceanos', 'Sofía Castillo', private.demo_at(45, '19:00'), private.demo_at(45, '23:59'), 'Club Terraza', 'NIO', 'planning', 120) returning id into ev3;
    update public.catering_orders set event_id = case title when 'Boda Pérez – Mena' then ev when 'Almuerzo de capacitación' then ev2 when 'XV años de Sofía' then ev3 end where workspace_id = p_ws;
    perform private.demo_item(p_ws, 'Mesero (turno de 6 h)', 'Personal', 900, 'NIO', '[{"k":"labor","d":"Pago al mesero","a":600},{"k":"other","d":"Uniforme y alimentación","a":80}]', 'persona');
    perform private.demo_item(p_ws, 'Barra de bebidas naturales', 'Bebidas', 60, 'NIO', '[{"k":"material","d":"Frutas, azúcar y hielo","a":22},{"k":"material","d":"Vasos y servilletas","a":4}]', 'persona');
    perform private.demo_item(p_ws, 'Pastel de 3 pisos', 'Postres', 4500, 'NIO', '[{"k":"material","d":"Ingredientes","a":1500},{"k":"labor","d":"Repostera","a":700}]');
    perform private.demo_item(p_ws, 'Mantelería y cristalería', 'Montaje', 350, 'NIO', '[{"k":"supplier","d":"Alquiler (Mobiliario El Roble)","a":150},{"k":"labor","d":"Lavado","a":30}]', 'mesa');
    perform private.demo_item(p_ws, 'Coctel de bocadillos (8 por persona)', 'Menús', 280, 'NIO', '[{"k":"material","d":"Ingredientes","a":105},{"k":"labor","d":"Cocina","a":20}]', 'persona');
    perform private.demo_package(p_ws, 'Boda todo incluido (100 personas)', 'Menú Clásico, barra de bebidas naturales, pastel de 3 pisos, mantelería para 10 mesas y 6 meseros.', 68000, 'NIO',
      '[["Barra de bebidas naturales",100],["Pastel de 3 pisos",1],["Mantelería y cristalería",10],["Mesero (turno de 6 h)",6]]');
    perform private.demo_package(p_ws, 'Coctel empresarial (50 personas)', 'Bocadillos, bebidas naturales y 2 meseros.', 19500, 'NIO',
      '[["Coctel de bocadillos (8 por persona)",50],["Barra de bebidas naturales",50],["Mesero (turno de 6 h)",2]]');
    q := private.demo_quote(p_ws, c[3], null, 'Coctel de fin de año Seminole (150 personas)', 'NIO',
      '[{"d":"Coctel de bocadillos (8 por persona)","q":150,"p":280,"c":125},{"d":"Barra de bebidas naturales","q":150,"p":60,"c":26},{"d":"Mesero (turno de 6 h)","q":6,"p":900,"c":680}]', 'accepted');
    insert into public.customer_payments(workspace_id, customer_id, quote_id, kind, amount, currency_code, method, paid_at) values (p_ws, c[3], q, 'deposit', 32430, 'NIO', 'transferencia', private.demo_day(-1));
    perform private.demo_quote(p_ws, c[5], null, 'Cumpleaños 50 – Menú Típico', 'NIO',
      '[{"d":"Menú Típico (gallo pinto, pollo y ensalada)","q":70,"p":380,"c":150},{"d":"Barra de bebidas naturales","q":70,"p":60,"c":26},{"d":"Mesero (turno de 6 h)","q":3,"p":900,"c":680}]', 'sent');
    select id, total into r from public.catering_orders where workspace_id = p_ws and title = 'Boda Pérez – Mena';
    perform private.demo_contract(p_ws, c[1], 'Servicio de banquete – Boda Pérez – Mena', r.total, 'NIO',
      'el servicio de banquete del Menú Clásico para 140 adultos y 10 niños, con montaje, meseros y recolección', null, null, null, ev);
    return;
  end if;

  -- ================================================================ DECORACIÓN (NIO)
  if p_key = 'decoracion' then
    perform private.demo_item_costs(p_ws, 'Decoración de boda – jardín romántico', '[{"k":"material","d":"Flores naturales y follaje","a":8500},{"k":"labor","d":"Floristas y montadores","a":4000},{"k":"transport","d":"Camión (ida y vuelta)","a":1500}]');
    perform private.demo_item_costs(p_ws, 'Decoración de XV años', '[{"k":"material","d":"Flores, globos y telas","a":7200},{"k":"labor","d":"Montadores","a":3300},{"k":"transport","d":"Camión","a":1500}]');
    perform private.demo_item_costs(p_ws, 'Fondo floral para fotos', '[{"k":"material","d":"Flores y estructura","a":1300},{"k":"labor","d":"Armado","a":500}]');
    perform private.demo_package(p_ws, 'Boda romántica completa', 'Decoración de jardín romántico con fondo floral para fotos.', 49000, 'NIO',
      '[["Decoración de boda – jardín romántico",1],["Fondo floral para fotos",1]]');
    perform private.demo_package(p_ws, 'Quince años soñados', 'Decoración temática de XV años con fondo floral.', 42000, 'NIO',
      '[["Decoración de XV años",1],["Fondo floral para fotos",1]]');
    insert into public.events(workspace_id, customer_id, name, category, honorees, starts_at, ends_at, venue_name, currency_code, status, guests_estimate)
      values (p_ws, c[1], 'Boda Pérez – Mena', 'boda', 'María José y Carlos', private.demo_at(21, '17:00'), private.demo_at(21, '23:59'), 'Hacienda Los Laureles', 'NIO', 'confirmed', 150) returning id into ev;
    insert into public.events(workspace_id, customer_id, name, category, starts_at, ends_at, venue_name, currency_code, status, guests_estimate)
      values (p_ws, c[3], 'Cena corporativa Seminole', 'corporativo', private.demo_at(-12, '19:00'), private.demo_at(-12, '23:00'), 'Hotel Seminole Plaza', 'NIO', 'done', 80) returning id into ev2;
    update public.quotes set event_id = ev where workspace_id = p_ws and title = 'Decoración boda Pérez – Mena';
    update public.installations set event_id = case title when 'Boda Pérez – Mena' then ev else ev2 end where workspace_id = p_ws;
    for r in select id, name from public.resources where workspace_id = p_ws loop res := res || jsonb_build_object(r.name, r.id); end loop;
    insert into public.rentals(workspace_id, customer_id, title, starts_at, ends_at, delivery_mode, delivery_address, currency_code, tax_rate, advance_pct)
      values (p_ws, c[2], 'Cumpleaños Mena – sillas y candelabros', private.demo_at(8, '14:00'), private.demo_at(9, '11:00'), 'delivery', 'Residencial Las Colinas, casa 14', 'NIO', 15, 50) returning id into x;
    insert into public.rental_items(workspace_id, rental_id, resource_id, sort, description, quantity, unit_price) values
      (p_ws, x, (res->>'Silla Tiffany blanca')::uuid, 1, 'Silla Tiffany blanca', 50, 45), (p_ws, x, (res->>'Candelabro de cristal')::uuid, 2, 'Candelabro de cristal', 6, 120),
      (p_ws, x, null, 3, 'Transporte y montaje', 1, 1200);
    update public.rentals set status = 'reserved' where id = x;
    insert into public.customer_payments(workspace_id, customer_id, rental_id, kind, amount, currency_code, method, paid_at)
      values (p_ws, c[2], x, 'deposit', (select round(total / 2) from public.rentals where id = x), 'NIO', 'efectivo', private.demo_day(-2));
    insert into public.rentals(workspace_id, customer_id, title, starts_at, ends_at, delivery_mode, currency_code, tax_rate)
      values (p_ws, c[6], 'Baby shower Gutiérrez', private.demo_at(16, '10:00'), private.demo_at(17, '10:00'), 'pickup', 'NIO', 15) returning id into y;
    insert into public.rental_items(workspace_id, rental_id, resource_id, sort, description, quantity, unit_price) values
      (p_ws, y, (res->>'Panel de flores artificiales')::uuid, 1, 'Panel de flores artificiales', 1, 900), (p_ws, y, (res->>'Base para pastel')::uuid, 2, 'Base para pastel', 1, 150);
    select id, total into r from public.quotes where workspace_id = p_ws and title = 'Decoración boda Pérez – Mena';
    perform private.demo_contract(p_ws, c[1], 'Decoración y montaje – Boda Pérez – Mena', r.total, 'NIO',
      'el diseño, montaje y desmontaje de la decoración de la boda según el diseño aprobado por zonas', r.id, null, null, ev);
    return;
  end if;

  -- ================================================================ ALQUILER (NIO)
  if p_key = 'alquiler' then
    q := private.demo_quote(p_ws, c[3], null, 'Mobiliario para feria empresarial Seminole', 'NIO',
      '[{"d":"Silla plegable blanca","q":300,"p":15,"c":0},{"d":"Mesa rectangular 2.4 m","q":20,"p":150,"c":0},{"d":"Mantel blanco redondo","q":20,"p":60,"c":12},{"d":"Toldo 6×12 m","q":2,"p":4500,"c":500},{"d":"Copa de cristal","q":300,"p":6,"c":0.8},{"d":"Transporte y montaje","q":1,"p":3500,"c":1800}]', 'accepted');
    insert into public.customer_payments(workspace_id, customer_id, quote_id, kind, amount, currency_code, method, paid_at) values (p_ws, c[3], q, 'deposit', 15000, 'NIO', 'transferencia', private.demo_day(-1));
    perform private.demo_quote(p_ws, c[6], null, 'Boda Gutiérrez – mobiliario completo', 'NIO',
      '[{"d":"Silla Tiffany dorada","q":150,"p":40,"c":0},{"d":"Mesa redonda 10 personas","q":15,"p":180,"c":0},{"d":"Mantel blanco redondo","q":15,"p":60,"c":12},{"d":"Pista de baile 6×6 m","q":1,"p":6500,"c":600},{"d":"Toldo 6×12 m","q":1,"p":4500,"c":500},{"d":"Transporte y montaje","q":1,"p":3500,"c":1800}]', 'sent');
    perform private.demo_quote(p_ws, c[5], null, 'Fiesta de graduación – sillas y mesas', 'NIO',
      '[{"d":"Silla plegable blanca","q":100,"p":15,"c":0},{"d":"Mesa redonda 10 personas","q":10,"p":180,"c":0}]', 'draft');
    select id, total into r from public.rentals where workspace_id = p_ws and title = 'Boda Pérez – Mena';
    perform private.demo_contract(p_ws, c[1], 'Alquiler de mobiliario – Boda Pérez – Mena', r.total, 'NIO',
      'el alquiler, entrega, montaje y recolección del mobiliario, toldo y mantelería detallados en la reservación', null, r.id);
    select id, total into r from public.rentals where workspace_id = p_ws and title = 'XV años de Sofía';
    perform private.demo_contract(p_ws, c[4], 'Alquiler de mobiliario – XV años de Sofía', r.total, 'NIO',
      'el alquiler, entrega y recolección de las sillas, mesas y mantelería de la reservación', null, r.id, null, null, false);
    return;
  end if;

  -- ================================================================ FOTOGRAFÍA (NIO)
  if p_key = 'foto' then
    insert into public.events(workspace_id, customer_id, name, category, honorees, starts_at, ends_at, venue_name, currency_code, status, guests_estimate)
      values (p_ws, c[1], 'Boda Pérez – Mena', 'boda', 'María José y Carlos', private.demo_at(21, '15:00'), private.demo_at(21, '23:59'), 'Hacienda Los Laureles', 'NIO', 'confirmed', 150) returning id into ev;
    insert into public.events(workspace_id, customer_id, name, category, honorees, starts_at, ends_at, venue_name, currency_code, status, guests_estimate)
      values (p_ws, c[4], 'XV años de Sofía', 'quinceanos', 'Sofía Castillo', private.demo_at(45, '18:00'), private.demo_at(45, '23:59'), 'Club Terraza', 'NIO', 'planning', 120) returning id into ev2;
    update public.quotes set event_id = ev where workspace_id = p_ws and title = 'Fotografía y video de boda';
    update public.photo_sessions set event_id = case when title like '%Pérez – Mena%' or title like 'Preboda%' then ev when title like 'XV años%' then ev2 end
     where workspace_id = p_ws and minisession_id is null and (title like '%Pérez – Mena%' or title like 'Preboda%' or title like 'XV años%');
    perform private.demo_item(p_ws, 'Cobertura de boda 8 h (2 fotógrafos)', 'Fotografía', 32000, 'NIO', '[{"k":"labor","d":"Segundo fotógrafo","a":3500},{"k":"labor","d":"Edición (20 h)","a":2000},{"k":"transport","d":"Transporte","a":500}]');
    perform private.demo_item(p_ws, 'Video resumen 5 minutos', 'Video', 12000, 'NIO', '[{"k":"labor","d":"Videógrafo","a":1800},{"k":"labor","d":"Edición","a":700}]');
    perform private.demo_item(p_ws, 'Sesión preboda', 'Fotografía', 6000, 'NIO', '[{"k":"labor","d":"Edición","a":500},{"k":"transport","d":"Transporte","a":300}]');
    perform private.demo_item(p_ws, 'Álbum impreso 30×30 (40 páginas)', 'Productos', 9500, 'NIO', '[{"k":"supplier","d":"Laboratorio","a":4800},{"k":"labor","d":"Diseño","a":600}]');
    perform private.demo_item(p_ws, 'Cobertura de XV años 6 h', 'Fotografía', 22000, 'NIO', '[{"k":"labor","d":"Edición (12 h)","a":1500},{"k":"transport","d":"Transporte","a":400}]');
    perform private.demo_package(p_ws, 'Boda Oro', 'Preboda, cobertura de 8 horas con 2 fotógrafos, video resumen y álbum impreso.', 54000, 'NIO',
      '[["Sesión preboda",1],["Cobertura de boda 8 h (2 fotógrafos)",1],["Video resumen 5 minutos",1],["Álbum impreso 30×30 (40 páginas)",1]]');
    perform private.demo_package(p_ws, 'XV años Plata', 'Cobertura de 6 horas y video resumen.', 31000, 'NIO',
      '[["Cobertura de XV años 6 h",1],["Video resumen 5 minutos",1]]');
    perform private.demo_quote(p_ws, c[4], ev2, 'XV años de Sofía – fotografía y video', 'NIO',
      '[{"d":"Cobertura de XV años 6 h","q":1,"p":22000,"c":1900},{"d":"Video resumen 5 minutos","q":1,"p":12000,"c":2500}]', 'sent');
    select id, total into r from public.quotes where workspace_id = p_ws and title = 'Fotografía y video de boda';
    perform private.demo_contract(p_ws, c[1], 'Fotografía y video – Boda Pérez – Mena', r.total, 'NIO',
      'la cobertura fotográfica de 8 horas con dos fotógrafos, el video resumen de 5 minutos y la sesión preboda, con entrega en galería en línea', r.id, null, null, ev);
    insert into public.galleries(workspace_id, title, customer_id, message, due_date, selection_limit)
      values (p_ws, 'Maternidad de Patricia', c[2], '¡Qué bonita sesión! Aquí están tus fotos editadas. Elige tus 15 favoritas para imprimir.', private.demo_day(4), 15);
    insert into public.galleries(workspace_id, title, customer_id, event_id, message, due_date, selection_limit)
      values (p_ws, 'Boda Pérez – Mena', c[1], ev, 'Gracias por dejarnos ser parte de su día. Elijan 60 fotos para su álbum.', private.demo_day(51), 60);
    insert into public.print_orders(workspace_id, gallery_title, customer_name, phone, currency_code, notes) values (p_ws, 'Maternidad de Patricia', 'Carlos Mena', '8888 2222', 'NIO', 'Retira en el estudio') returning id into x;
    insert into public.print_order_items(workspace_id, order_id, file_name, product_name, unit_price, unit_cost, quantity, line_total) values
      (p_ws, x, 'maternidad-012.jpg', '8×10 lustre', 250, 90, 2, 500), (p_ws, x, 'maternidad-027.jpg', '4×6 lustre', 60, 18, 10, 600), (p_ws, x, 'maternidad-031.jpg', 'Lienzo 16×20', 1800, 950, 1, 1800);
    update public.print_orders set status = 'paid' where id = x;
    insert into public.print_orders(workspace_id, gallery_title, customer_name, phone, currency_code) values (p_ws, 'Sesión familiar Gutiérrez', 'Ana Lucía Gutiérrez', '8712 3344', 'NIO') returning id into y;
    insert into public.print_order_items(workspace_id, order_id, file_name, product_name, unit_price, unit_cost, quantity, line_total) values
      (p_ws, y, 'familia-004.jpg', '8×10 lustre', 250, 90, 3, 750);
    update public.print_orders set status = 'new' where id = y;
    return;
  end if;

  -- ================================================================ VESTUARIO (NIO): catálogo, devoluciones, arreglos y venta de prendas
  if p_key = 'vestuario' then
    for r in select id, name, size from public.resources where workspace_id = p_ws loop res := res || jsonb_build_object(r.name || ' ' || r.size, r.id); end loop;
    perform private.demo_item(p_ws, 'Alquiler de smoking completo', 'Caballero', 1200, 'NIO', '[{"k":"other","d":"Lavado en seco","a":180},{"k":"material","d":"Desgaste de la prenda","a":120}]');
    perform private.demo_item(p_ws, 'Alquiler de vestido de quince', 'Quinceañera', 3500, 'NIO', '[{"k":"other","d":"Lavado especial","a":450},{"k":"material","d":"Desgaste y arreglos menores","a":350}]');
    perform private.demo_item(p_ws, 'Ajuste de sastrería', 'Servicios', 400, 'NIO', '[{"k":"labor","d":"Sastre","a":180}]');
    perform private.demo_package(p_ws, 'Novio y 4 padrinos', '5 smokings completos con corbatín y ajustes de sastrería.', 6500, 'NIO',
      '[["Alquiler de smoking completo",5],["Ajuste de sastrería",2]]');
    -- Devolución ya recibida (graduación de Luis)
    insert into public.rentals(workspace_id, customer_id, title, starts_at, ends_at, delivery_mode, currency_code, tax_rate, advance_pct)
      values (p_ws, c[5], 'Graduación de Luis – smoking', private.demo_at(-9, '10:00'), private.demo_at(-7, '12:00'), 'pickup', 'NIO', 15, 100) returning id into x;
    insert into public.rental_items(workspace_id, rental_id, resource_id, sort, description, quantity, unit_price) values
      (p_ws, x, (res->>'Smoking negro 38')::uuid, 1, 'Smoking negro talla 38', 1, 900), (p_ws, x, (res->>'Corbatín satinado Única')::uuid, 2, 'Corbatín satinado', 1, 80);
    update public.rentals set status = 'reserved' where id = x;
    update public.rentals set status = 'out', out_received_by = 'Luis Ruiz' where id = x;
    perform set_config('eventos360.returning', 'on', true);
    update public.rental_items set returned_ok = quantity where rental_id = x;
    update public.rentals set status = 'returned', return_notes = 'Recibido completo y en buen estado.' where id = x;
    perform set_config('eventos360.returning', 'off', true);
    insert into public.customer_payments(workspace_id, customer_id, rental_id, kind, amount, currency_code, method, paid_at)
      values (p_ws, c[5], x, 'final', (select total from public.rentals where id = x), 'NIO', 'efectivo', private.demo_day(-10));
    insert into public.maintenance_records(workspace_id, resource_id, kind, quantity, description, cost, currency_code) values
      (p_ws, (res->>'Traje slim azul marino 40')::uuid, 'repair', 1, 'Cambiar el zíper del pantalón', 150, 'NIO');

    -- Venta de prendas
    for r in select * from (values
      ('Vestido de novia "Isabella"', 'Novia', '8', 'Marfil', 1, 18000, 42000), ('Vestido de novia "Isabella"', 'Novia', '10', 'Marfil', 1, 18000, 42000),
      ('Vestido de quince "Aurora"', 'Quinceañera', '12', 'Rosa palo', 2, 8200, 17500), ('Camisa blanca de vestir', 'Caballero', 'M', 'Blanco', 8, 380, 750),
      ('Camisa blanca de vestir', 'Caballero', 'L', 'Blanco', 6, 380, 750), ('Corbatín satinado', 'Accesorios', 'Única', 'Negro', 25, 90, 250),
      ('Gemelos plateados', 'Accesorios', 'Única', 'Plata', 12, 150, 380), ('Faja de smoking', 'Accesorios', 'Única', 'Negro', 10, 200, 450)) a(n, cat, sz, col, q, co, pr)
    loop
      insert into public.sale_products(workspace_id, name, category, size, color, stock_qty, unit_cost, price, currency_code) values (p_ws, r.n, r.cat, r.sz, r.col, r.q, r.co, r.pr, 'NIO') returning id into y;
      sp := sp || jsonb_build_object(r.n || ' ' || r.sz, y);
    end loop;
    -- 1) Venta entregada hoy: accesorios del novio y padrinos
    insert into public.garment_sales(workspace_id, customer_id, title, tax_rate) values (p_ws, c[2], 'Accesorios para el novio y padrinos', 15) returning id into s;
    insert into public.garment_sale_items(workspace_id, sale_id, product_id, sort, description, quantity, unit_price) values
      (p_ws, s, (sp->>'Camisa blanca de vestir L')::uuid, 1, 'Camisa blanca de vestir talla L', 3, 750), (p_ws, s, (sp->>'Corbatín satinado Única')::uuid, 2, 'Corbatín satinado', 3, 250),
      (p_ws, s, (sp->>'Gemelos plateados Única')::uuid, 3, 'Gemelos plateados', 3, 380);
    update public.garment_sales set status = 'delivered', received_by = 'Carlos Mena' where id = s;
    insert into public.customer_payments(workspace_id, customer_id, garment_sale_id, kind, amount, currency_code, method, paid_at)
      values (p_ws, c[2], s, 'final', (select total from public.garment_sales where id = s), 'NIO', 'tarjeta', private.demo_day(0));
    -- 2) Vestido de novia apartado, con bordado, prueba y ajuste
    insert into public.garment_sales(workspace_id, customer_id, title, deliver_on, tax_rate, notes) values (p_ws, c[1], 'Vestido de novia de María José', private.demo_day(17), 15, 'Entregar planchado y en funda.') returning id into z;
    insert into public.garment_sale_items(workspace_id, sale_id, product_id, sort, description, quantity, unit_price) values
      (p_ws, z, (sp->>'Vestido de novia "Isabella" 8')::uuid, 1, 'Vestido de novia "Isabella" talla 8', 1, 42000);
    insert into public.garment_sale_items(workspace_id, sale_id, sort, description, quantity, unit_price, unit_cost) values (p_ws, z, 2, 'Bordado de iniciales en el velo', 1, 1200, 400);
    update public.garment_sales set status = 'reserved' where id = z;
    insert into public.customer_payments(workspace_id, customer_id, garment_sale_id, kind, amount, currency_code, method, paid_at)
      values (p_ws, c[1], z, 'deposit', 24840, 'NIO', 'transferencia', private.demo_day(-3));
    insert into public.fittings(workspace_id, customer_id, garment_sale_id, kind, status, starts_at, ends_at, notes) values
      (p_ws, c[1], z, 'first', 'done', private.demo_at(-3, '10:00'), private.demo_at(-3, '11:00'), 'Vino con su mamá. Le queda un poco largo y suelto de cintura.') returning id into y;
    insert into public.fittings(workspace_id, customer_id, garment_sale_id, kind, starts_at, ends_at, notes) values
      (p_ws, c[1], z, 'final', private.demo_at(14, '10:00'), private.demo_at(14, '11:00'), 'Traer los zapatos y el velo');
    insert into public.fitting_adjustments(workspace_id, customer_id, garment_sale_id, fitting_id, garment, description, assignee, due_on, status, cost) values
      (p_ws, c[1], z, y, 'Vestido de novia "Isabella" talla 8', 'Subir ruedo 3 cm y entallar la cintura', 'Doña Carmen', private.demo_day(10), 'in_progress', 900);
    insert into public.customer_measurements(workspace_id, customer_id, person, profile, measures, taken_on) values
      (p_ws, c[1], 'María José', 'dama', '{"estatura":163,"busto":86,"bajo_busto":72,"cintura":66,"cadera":92,"talle":39,"largo_falda":108,"zapato":37}', private.demo_day(-3));
    -- 3) Cotización de vestido de quince (borrador)
    insert into public.garment_sales(workspace_id, customer_id, title, tax_rate) values (p_ws, c[6], 'Vestido de quince para Daniela', 15) returning id into x;
    insert into public.garment_sale_items(workspace_id, sale_id, product_id, sort, description, quantity, unit_price) values
      (p_ws, x, (sp->>'Vestido de quince "Aurora" 12')::uuid, 1, 'Vestido de quince "Aurora" talla 12', 1, 17500);
    return;
  end if;
end $$;

-- La demo se arma con los datos base y los adicionales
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
  update public.demo_accounts set workspace_id = v_ws, reset_at = now() where key = p_key;
  return v_ws;
end $$;

revoke execute on function private.demo_item(uuid, text, text, numeric, text, jsonb, text), private.demo_item_costs(uuid, text, jsonb),
  private.demo_package(uuid, text, text, numeric, text, jsonb), private.demo_quote(uuid, uuid, uuid, text, text, jsonb, text),
  private.demo_contract(uuid, uuid, text, numeric, text, text, uuid, uuid, uuid, uuid, boolean), private.demo_extra(text, uuid) from public, anon, authenticated;
