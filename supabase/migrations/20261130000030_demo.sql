-- =====================================================================
-- Cuentas de demostración
--   El visitante elige qué probar y entra sin registrarse. La contraseña
--   real nunca está en la página: la función `demo` la cambia y abre la
--   sesión desde el servidor. Cada noche las cuentas vuelven a su estado
--   original (se borran y se vuelven a sembrar).
-- =====================================================================

alter table public.workspaces add column is_demo boolean not null default false;
alter table public.profiles add column is_demo boolean not null default false;

-- Solo el sistema marca o desmarca una cuenta como demostración.
create or replace function private.protect_demo_flag()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if new.is_demo is distinct from old.is_demo and current_user not in ('postgres','service_role','supabase_admin') then
    new.is_demo := old.is_demo;
  end if;
  return new;
end $$;
create trigger workspaces_demo_flag before update on public.workspaces for each row execute function private.protect_demo_flag();
create trigger profiles_demo_flag before update on public.profiles for each row execute function private.protect_demo_flag();

create table public.demo_accounts (
  key            text primary key,
  label          text not null,
  description    text not null,
  kind           public.workspace_kind not null,
  plan_key       text not null,
  specialties    text[] not null default '{}',
  username       text not null unique,
  full_name      text not null,
  workspace_name text not null,
  sort           int not null default 0,
  is_active      boolean not null default true,
  user_id        uuid,
  workspace_id   uuid references public.workspaces(id) on delete set null,
  reset_at       timestamptz
);
alter table public.demo_accounts enable row level security;   -- sin políticas: solo funciones
revoke all on public.demo_accounts from anon, authenticated;

insert into public.demo_accounts(key, label, description, kind, plan_key, specialties, username, full_name, workspace_name, sort) values
  ('personal',   'Organizo mi evento', 'Plan Personal: invitados, mesas, presupuesto, cronograma e invitación digital de una boda.', 'personal', 'personal_anual', '{}', 'demo.boda', 'Andrea López', 'Boda de Andrea y Carlos', 10),
  ('profesional','Planificador de eventos', 'Plan Profesional: clientes, cotizaciones, cobros, personal y reportes de un planificador independiente.', 'professional', 'pro_anual', '{}', 'demo.planner', 'Valeria Rocha', 'Valeria Rocha · Eventos', 20),
  ('salon',      'Salón de eventos', 'Business: espacios, tarifas, reservas sin dobles reservas y ocupación.', 'business', 'biz_profesional', '{venue}', 'demo.salon', 'Roberto Guzmán', 'Hacienda Los Laureles', 30),
  ('catering',   'Catering', 'Business: ingredientes, recetas con costo real, menús y pedidos con lista de compras.', 'business', 'biz_profesional', '{catering}', 'demo.catering', 'Marta Espinoza', 'Sabores de Granada Catering', 40),
  ('decoracion', 'Decoración y montajes', 'Business: diseño por zonas aprobado por el cliente, lista de carga, vehículos y desmontaje.', 'business', 'biz_profesional', '{decoration}', 'demo.decoracion', 'Daniela Rivas', 'Aurora Decoraciones', 50),
  ('alquiler',   'Alquiler de mobiliario', 'Business: inventario, reservaciones, entregas, devoluciones con daños y mantenimiento.', 'business', 'biz_profesional', '{rental}', 'demo.alquiler', 'Óscar Téllez', 'Mobiliario El Roble', 60),
  ('foto',       'Fotografía y video', 'Business: sesiones con lista de tomas, mini-sesiones con reserva en línea e impresiones.', 'business', 'biz_profesional', '{photo_video}', 'demo.foto', 'Lucía Moreno', 'Luz y Momento Estudio', 70),
  ('vestuario',  'Alquiler de vestuario', 'Business: prendas con talla, pruebas, medidas y ajustes de sastrería.', 'business', 'biz_profesional', '{attire}', 'demo.vestuario', 'Tomás Aguilar', 'Elegancia Trajes', 80);

-- Lista pública para la pantalla de acceso
create or replace function public.public_demo_accounts()
returns table (key text, label text, description text, kind public.workspace_kind, username text)
language sql stable security definer set search_path = '' as $$
  select key, label, description, kind, username from public.demo_accounts where is_active order by sort;
$$;
grant execute on function public.public_demo_accounts() to anon, authenticated;

-- Fecha y hora en Managua a N días de hoy
create or replace function private.demo_at(p_days int, p_time text)
returns timestamptz language sql stable set search_path = '' as $$
  select (((now() at time zone 'America/Managua')::date + p_days) + p_time::time) at time zone 'America/Managua';
$$;
create or replace function private.demo_day(p_days int)
returns date language sql stable set search_path = '' as $$
  select (now() at time zone 'America/Managua')::date + p_days;
$$;

-- Clientes de ejemplo (comunes a los negocios)
create or replace function private.demo_customers(p_ws uuid)
returns uuid[] language plpgsql security definer set search_path = '' as $$
declare v uuid[] := '{}'; r record; id uuid;
begin
  for r in select * from (values
    ('María José Pérez', '8765 4321', 'Instagram', 'active'), ('Carlos Mena', '8888 2222', 'Recomendación', 'active'),
    ('Hotel Seminole Plaza', '2270 0061', 'Visita', 'active'), ('Sofía Castillo', '8456 7890', 'Facebook', 'active'),
    ('Luis Ruiz', '8833 4455', 'WhatsApp', 'lead'), ('Ana Lucía Gutiérrez', '8712 3344', 'Recomendación', 'lead')) x(n, p, s, st)
  loop
    insert into public.customers(workspace_id, kind, name, phone, source, status)
      values (p_ws, case when r.n like 'Hotel%' then 'company' else 'person' end, r.n, r.p, r.s, r.st) returning customers.id into id;
    v := v || id;
  end loop;
  return v;
end $$;

-- Personal de eventos (comunes)
create or replace function private.demo_workers(p_ws uuid, p_positions text[])
returns uuid[] language plpgsql security definer set search_path = '' as $$
declare v uuid[] := '{}'; r record; id uuid;
begin
  for r in select * from (values ('Pedro Martínez', '8811 2233', 600), ('Juan Carlos Obando', '8822 3344', 600), ('Karla Mendoza', '8833 5566', 650), ('José Luis Zeledón', '8844 6677', 700)) x(n, p, rate)
  loop
    insert into public.workers(workspace_id, full_name, phone, positions, pay_type, rate, currency_code)
      values (p_ws, r.n, r.p, p_positions, 'shift', r.rate, 'NIO') returning workers.id into id;
    v := v || id;
  end loop;
  return v;
end $$;

-- ---------------------------------------------------------------------
-- Siembra de cada tipo de cuenta
-- ---------------------------------------------------------------------
create or replace function private.demo_seed(p_key text, p_ws uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  c uuid[]; w uuid[]; ev uuid; ev2 uuid; ev3 uuid; q uuid; q2 uuid; q3 uuid; s uuid; s2 uuid; t uuid[] := '{}'; g uuid[] := '{}'; x uuid; y uuid; z uuid;
  r record; i int; v1 uuid; v2 uuid; rate uuid; b uuid; ing jsonb := '{}'; rec jsonb := '{}'; m1 uuid; m2 uuid; res jsonb := '{}'; n uuid; zz jsonb := '{}';
begin
  -- ================================================================ PERSONAL
  if p_key = 'personal' then
    insert into public.events(workspace_id, name, category, honorees, starts_at, ends_at, venue_name, venue_address, budget, currency_code, description, status)
      values (p_ws, 'Nuestra boda', 'boda', 'Andrea y Carlos', private.demo_at(60, '17:00'), private.demo_at(60, '23:59'), 'Hacienda Los Laureles', 'Km 18 Carretera a Masaya', 380000, 'NIO',
              'Ceremonia en el jardín y recepción en el salón.', 'planning') returning id into ev;
    for r in select * from (values ('Familia de Andrea'), ('Familia de Carlos'), ('Amigos'), ('Trabajo')) a(n) loop
      insert into public.guest_groups(workspace_id, event_id, name) values (p_ws, ev, r.n) returning id into x; g := g || x;
    end loop;
    for i in 1..6 loop
      insert into public.event_tables(workspace_id, event_id, name, capacity, shape, sort, pos_x, pos_y)
        values (p_ws, ev, case when i = 1 then 'Mesa principal' else 'Mesa ' || i end, case when i = 1 then 10 else 8 end, 'round', i, 20 + ((i - 1) % 3) * 30, 30 + ((i - 1) / 3) * 40) returning id into x;
      t := t || x;
    end loop;
    for r in select * from (values
      ('Rosa','López',1,'confirmed',1), ('Ernesto','López',1,'confirmed',1), ('Gabriela','López',1,'confirmed',2), ('Mario','Chávez',1,'invited',2), ('Teresa','Chávez',1,'invited',2),
      ('Isabel','Mena',2,'confirmed',1), ('Roberto','Mena',2,'confirmed',1), ('Patricia','Mena',2,'confirmed',3), ('Francisco','Mena',2,'declined',null), ('Lucía','Aráuz',2,'invited',3),
      ('Daniela','Rivas',3,'confirmed',4), ('Andrés','Solís',3,'confirmed',4), ('Valeria','Cruz',3,'confirmed',4), ('Kevin','Ortega',3,'pending',null), ('Mariela','Duarte',3,'invited',5),
      ('Jorge','Sandino',3,'confirmed',5), ('Paola','Reyes',3,'confirmed',5), ('Fernando','Báez',4,'confirmed',6), ('Silvia','Navarro',4,'invited',6), ('Ricardo','Lacayo',4,'pending',null),
      ('Carmen','Úbeda',4,'confirmed',6), ('Héctor','Medina',1,'confirmed',2), ('Julia','Ramírez',2,'invited',3), ('Alberto','Vílchez',3,'pending',null)) a(fn, ln, grp, st, tbl)
    loop
      insert into public.guests(workspace_id, event_id, group_id, table_id, first_name, last_name, status, adults, max_companions)
        values (p_ws, ev, g[r.grp], case when r.tbl is null then null else t[r.tbl] end, r.fn, r.ln, r.st, case when r.st = 'confirmed' and r.grp <= 2 then 2 else 1 end, 1);
    end loop;
    for r in select * from (values
      ('lugar','Hacienda Los Laureles (salón y jardín)', 90000, 90000, 45000), ('comida','Cena para 120 personas', 102000, 96000, 30000),
      ('bebidas','Barra libre 5 horas', 36000, null, 0), ('decoracion','Decoración y flores', 45000, 42000, 15000), ('fotografia','Fotografía y video', 38000, 38000, 10000),
      ('musica','DJ y sonido', 18000, 18000, 0), ('vestuario','Vestido y traje', 32000, 30500, 30500), ('pastel','Pastel de 4 pisos', 9000, null, 0), ('invitaciones','Invitación digital', 0, 0, 0)) a(cat, con, pl, ag, pa)
    loop
      insert into public.event_expenses(workspace_id, event_id, category, concept, planned_amount, agreed_amount, paid_amount) values (p_ws, ev, r.cat, r.con, r.pl, r.ag, r.pa);
    end loop;
    for r in select * from (values ('16:30','Llegada de invitados',30,'Coordinadora'), ('17:00','Ceremonia en el jardín',45,'Pastor y novios'), ('17:45','Fotos con familia',40,'Fotógrafo'),
      ('18:30','Entrada al salón',15,'DJ'), ('18:45','Brindis',15,'Padrinos'), ('19:00','Cena',60,'Catering'), ('20:15','Primer baile',10,'Novios'), ('20:30','Fiesta',180,'DJ'), ('22:30','Pastel',20,'Novios')) a(tm, ti, du, re)
    loop
      insert into public.event_schedule_items(workspace_id, event_id, start_time, duration_min, title, responsible) values (p_ws, ev, r.tm::time, r.du, r.ti, r.re);
    end loop;
    for r in select * from (values ('Reservar el salón', -40, 'done'), ('Contratar fotógrafo', -20, 'done'), ('Elegir menú y degustación', 10, 'doing'), ('Enviar invitaciones', 14, 'todo'),
      ('Prueba del vestido', 25, 'todo'), ('Confirmar número de invitados con el catering', 45, 'todo'), ('Definir canciones con el DJ', 30, 'todo'), ('Comprar recuerdos', 40, 'todo')) a(ti, d, st)
    loop
      insert into public.event_tasks(workspace_id, event_id, title, due_date, status) values (p_ws, ev, r.ti, private.demo_day(r.d), r.st);
    end loop;
    insert into public.suppliers(workspace_id, name, service_type, contact_name, phone) values
      (p_ws, 'Hacienda Los Laureles', 'Lugar', 'Roberto Guzmán', '8800 1122'), (p_ws, 'Sabores de Granada', 'Catering', 'Marta Espinoza', '8800 3344'),
      (p_ws, 'Luz y Momento Estudio', 'Fotografía', 'Lucía Moreno', '8800 5566'), (p_ws, 'Aurora Decoraciones', 'Decoración', 'Daniela Rivas', '8800 7788');
    insert into public.invitations(workspace_id, event_id, title, message, dress_code, rsvp_deadline, is_published)
      values (p_ws, ev, 'Andrea & Carlos', 'Con la bendición de Dios y de nuestros padres, queremos compartir contigo el día más feliz de nuestras vidas.', 'Formal', private.demo_day(40), true);
    return;
  end if;

  c := private.demo_customers(p_ws);

  -- ================================================================ PROFESIONAL
  if p_key = 'profesional' then
    w := private.demo_workers(p_ws, '{Coordinador,Mesero}');
    insert into public.events(workspace_id, customer_id, name, category, honorees, starts_at, ends_at, venue_name, currency_code, status, guests_estimate)
      values (p_ws, c[1], 'Boda Pérez – Mena', 'boda', 'María José y Carlos', private.demo_at(21, '17:00'), private.demo_at(21, '23:59'), 'Hacienda Los Laureles', 'USD', 'confirmed', 150) returning id into ev;
    insert into public.events(workspace_id, customer_id, name, category, honorees, starts_at, ends_at, venue_name, currency_code, status, guests_estimate)
      values (p_ws, c[4], 'XV años de Sofía', 'quinceanos', 'Sofía Castillo', private.demo_at(45, '19:00'), private.demo_at(45, '23:59'), 'Club Terraza', 'USD', 'planning', 120) returning id into ev2;
    insert into public.events(workspace_id, customer_id, name, category, starts_at, ends_at, venue_name, currency_code, status, guests_estimate)
      values (p_ws, c[3], 'Cena de fin de año Seminole', 'corporativo', private.demo_at(-12, '19:00'), private.demo_at(-12, '23:00'), 'Hotel Seminole Plaza', 'USD', 'done', 80) returning id into ev3;
    insert into public.quotes(workspace_id, customer_id, event_id, title, currency_code, tax_rate) values (p_ws, c[1], ev, 'Coordinación integral de boda', 'USD', 15) returning id into q;
    insert into public.quote_items(workspace_id, quote_id, sort, description, quantity, unit_price, unit_cost) values
      (p_ws, q, 1, 'Coordinación del día y ensayo', 1, 1200, 250), (p_ws, q, 2, 'Decoración (subcontratada)', 1, 2800, 2100), (p_ws, q, 3, 'Mesa de postres', 1, 450, 280), (p_ws, q, 4, 'Personal de servicio (8 meseros)', 8, 45, 30);
    update public.quotes set status = 'sent' where id = q; update public.quotes set status = 'accepted' where id = q;
    insert into public.quotes(workspace_id, customer_id, event_id, title, currency_code, tax_rate) values (p_ws, c[3], ev3, 'Cena corporativa', 'USD', 15) returning id into q2;
    insert into public.quote_items(workspace_id, quote_id, sort, description, quantity, unit_price, unit_cost) values (p_ws, q2, 1, 'Coordinación y montaje', 1, 900, 200), (p_ws, q2, 2, 'Decoración navideña', 1, 1500, 1050);
    update public.quotes set status = 'sent' where id = q2; update public.quotes set status = 'accepted' where id = q2;
    insert into public.quotes(workspace_id, customer_id, event_id, title, currency_code, tax_rate) values (p_ws, c[4], ev2, 'XV años – paquete completo', 'USD', 15) returning id into q3;
    insert into public.quote_items(workspace_id, quote_id, sort, description, quantity, unit_price, unit_cost) values (p_ws, q3, 1, 'Coordinación', 1, 1000, 200), (p_ws, q3, 2, 'Decoración temática', 1, 2200, 1500), (p_ws, q3, 3, 'Vals y coreografía', 1, 350, 200);
    update public.quotes set status = 'sent' where id = q3;
    insert into public.quotes(workspace_id, customer_id, title, currency_code, tax_rate) values (p_ws, c[5], 'Cumpleaños 50 – propuesta', 'USD', 15) returning id into x;
    insert into public.quote_items(workspace_id, quote_id, description, quantity, unit_price, unit_cost) values (p_ws, x, 'Coordinación', 1, 600, 150);
    insert into public.customer_payments(workspace_id, customer_id, event_id, quote_id, kind, amount, currency_code, method, paid_at) values
      (p_ws, c[1], ev, q, 'deposit', 2700, 'USD', 'transferencia', private.demo_day(-30)), (p_ws, c[3], ev3, q2, 'deposit', 1380, 'USD', 'transferencia', private.demo_day(-40)),
      (p_ws, c[3], ev3, q2, 'final', 1380, 'USD', 'transferencia', private.demo_day(-10));
    insert into public.suppliers(workspace_id, name, service_type, contact_name, phone) values
      (p_ws, 'Aurora Decoraciones', 'Decoración', 'Daniela Rivas', '8800 7788'), (p_ws, 'Dulce Tentación', 'Postres', 'Gabriela Sáenz', '8800 9911'), (p_ws, 'DJ Mauricio', 'Música', 'Mauricio Ortiz', '8800 2244');
    insert into public.catalog_items(workspace_id, name, category, price, currency_code, cost_total) values
      (p_ws, 'Coordinación del día', 'Coordinación', 1200, 'USD', 250), (p_ws, 'Planificación completa', 'Coordinación', 2500, 'USD', 600), (p_ws, 'Mesa de postres', 'Extras', 450, 'USD', 280);
    for r in select * from (values (ev, 'Confirmar menú con el catering', 5, 'todo'), (ev, 'Enviar cronograma a proveedores', 14, 'todo'), (ev, 'Visita técnica al salón', 7, 'doing'), (ev2, 'Reunión con la quinceañera', 10, 'todo')) a(e, ti, d, st)
    loop insert into public.event_tasks(workspace_id, event_id, title, due_date, status) values (p_ws, r.e, r.ti, private.demo_day(r.d), r.st); end loop;
    insert into public.shifts(workspace_id, event_id, position, starts_at, ends_at, needed, location) values (p_ws, ev, 'Mesero', private.demo_at(21, '15:00'), private.demo_at(21, '23:59'), 3, 'Hacienda Los Laureles') returning id into s;
    insert into public.shift_assignments(workspace_id, shift_id, worker_id) values (p_ws, s, w[1]), (p_ws, s, w[2]);
    insert into public.business_expenses(workspace_id, spent_at, category, description, amount, currency_code, method) values
      (p_ws, private.demo_day(-20), 'publicidad', 'Anuncios en Instagram', 80, 'USD', 'tarjeta'), (p_ws, private.demo_day(-15), 'servicios_basicos', 'Internet y teléfono', 45, 'USD', 'transferencia');
    insert into public.calendar_items(workspace_id, kind, title, starts_at, customer_id, event_id, location) values
      (p_ws, 'meeting', 'Reunión con María José', private.demo_at(3, '10:00'), c[1], ev, 'Café Las Flores'), (p_ws, 'visit', 'Visita técnica Hacienda Los Laureles', private.demo_at(7, '09:00'), c[1], ev, 'Km 18 Carretera a Masaya');
    return;
  end if;

  w := private.demo_workers(p_ws, case p_key when 'salon' then '{Mesero,Seguridad,Limpieza}' when 'catering' then '{Mesero,Cocinero}' when 'decoracion' then '{Montaje}' when 'alquiler' then '{Montaje,Chofer}' when 'foto' then '{Fotógrafo,Videógrafo}' else '{Asesor}' end::text[]);
  insert into public.suppliers(workspace_id, name, service_type, contact_name, phone) values (p_ws, 'Distribuidora La Colonia', 'Compras', 'Ventas', '2255 0000'), (p_ws, 'Transportes Hermanos Ruiz', 'Transporte', 'Ernesto Ruiz', '8812 0011');
  insert into public.business_expenses(workspace_id, spent_at, category, description, amount, currency_code, method) values
    (p_ws, private.demo_day(-25), 'alquiler', 'Alquiler del local', 18000, 'NIO', 'transferencia'), (p_ws, private.demo_day(-20), 'servicios_basicos', 'Luz, agua e internet', 4200, 'NIO', 'transferencia'),
    (p_ws, private.demo_day(-10), 'publicidad', 'Anuncios en Facebook e Instagram', 2500, 'NIO', 'tarjeta');

  -- ================================================================ SALÓN
  if p_key = 'salon' then
    update public.workspaces set currency_code = 'USD' where id = p_ws;
    insert into public.venues(workspace_id, name, kind, description, indoor, area_m2, cap_banquet, cap_theater, cap_cocktail, setup_minutes, teardown_minutes, amenities, sort)
      values (p_ws, 'Salón Los Laureles', 'salon', 'Salón climatizado con pista de baile y tarima.', true, 420, 250, 350, 400, 240, 120, '{Aire acondicionado,Parqueo,Planta eléctrica,Tarima}', 1) returning id into v1;
    insert into public.venues(workspace_id, name, kind, description, indoor, area_m2, cap_banquet, cap_cocktail, setup_minutes, teardown_minutes, amenities, sort)
      values (p_ws, 'Jardín Las Palmeras', 'jardin', 'Jardín para ceremonias al aire libre con pérgola.', false, 900, 300, 500, 300, 120, '{Pérgola,Parqueo,Baños}', 2) returning id into v2;
    insert into public.venue_rates(workspace_id, venue_id, name, weekdays, base_hours, base_price, extra_hour_price, deposit_amount, currency_code, sort) values
      (p_ws, v1, 'Fin de semana', '{5,6}', 6, 1800, 200, 300, 'USD', 1), (p_ws, v1, 'Entre semana', '{0,1,2,3,4}', 6, 1200, 150, 200, 'USD', 2),
      (p_ws, v2, 'Ceremonia', '{}', 3, 900, 150, 200, 'USD', 1);
    for r in select * from (values
      (v1, c[1], 'Boda Pérez – Mena', 'confirmed', 21, '17:00', 7, 180, 1800, 380), (v2, c[1], 'Ceremonia Pérez – Mena', 'confirmed', 21, '16:00', 1, 150, 900, 150),
      (v1, c[4], 'XV años de Sofía', 'hold', 45, '19:00', 6, 150, 1800, 350), (v1, c[3], 'Cena corporativa Seminole', 'done', -12, '19:00', 5, 80, 1200, 220),
      (v1, c[5], 'Cumpleaños 50 de Luis', 'inquiry', 33, '18:00', 6, 100, 1800, 0)) a(v, cu, ti, st, d, h, dur, gu, price, cost)
    loop
      insert into public.bookings(workspace_id, venue_id, customer_id, title, status, starts_at, ends_at, guests, currency_code, tax_rate, source)
        values (p_ws, r.v, r.cu, r.ti, case when r.st = 'done' then 'confirmed' else r.st end, private.demo_at(r.d, r.h), private.demo_at(r.d, r.h) + make_interval(hours => r.dur), r.gu, 'USD', 15, 'whatsapp') returning id into b;
      insert into public.booking_items(workspace_id, booking_id, sort, description, quantity, unit_price, unit_cost) values (p_ws, b, 1, 'Alquiler del espacio', 1, r.price, 0);
      if r.cost > 0 then insert into public.booking_items(workspace_id, booking_id, sort, description, quantity, unit_price, unit_cost) values (p_ws, b, 2, 'Mobiliario y mantelería', 1, r.cost * 1.6, r.cost); end if;
      if r.st = 'done' then update public.bookings set status = 'done' where id = b; end if;
      if r.st in ('confirmed','done') then
        insert into public.customer_payments(workspace_id, customer_id, booking_id, kind, amount, currency_code, method, paid_at)
          values (p_ws, r.cu, b, 'deposit', round(r.price * 0.5), 'USD', 'transferencia', private.demo_day(least(r.d, 0) - 20));
      end if;
      if r.st = 'confirmed' and r.d = 21 and r.v = v1 then
        insert into public.shifts(workspace_id, booking_id, position, starts_at, ends_at, needed) values (p_ws, b, 'Mesero', private.demo_at(r.d, '15:00'), private.demo_at(r.d, '23:59'), 4) returning id into s;
        insert into public.shift_assignments(workspace_id, shift_id, worker_id) values (p_ws, s, w[1]), (p_ws, s, w[2]), (p_ws, s, w[3]);
      end if;
    end loop;
    update public.business_expenses set currency_code = 'USD', amount = round(amount / 36.6) where workspace_id = p_ws;
    return;
  end if;

  -- ================================================================ CATERING
  if p_key = 'catering' then
    for r in select * from (values ('Pechuga de pollo','Carnes','lb',null,null,null,75,90), ('Lomo de res','Carnes','lb',null,null,null,180,85), ('Arroz','Granos','paquete','saco',100,'lb',2600,100),
      ('Frijoles rojos','Granos','lb',null,null,null,38,100), ('Papas','Verduras','lb',null,null,null,22,85), ('Tomate','Verduras','lb',null,null,null,25,90), ('Cebolla','Verduras','lb',null,null,null,20,90),
      ('Chiltoma','Verduras','lb',null,null,null,30,85), ('Aceite','Abarrotes','gal',null,null,null,420,100), ('Crema','Lácteos','l',null,null,null,95,100), ('Queso seco','Lácteos','lb',null,null,null,110,100),
      ('Lechuga','Verduras','unidad',null,null,null,18,80), ('Leche','Lácteos','l',null,null,null,38,100), ('Azúcar','Abarrotes','lb',null,null,null,16,100), ('Huevos','Abarrotes','cajilla',null,null,null,160,100)) a(n, cat, pu, pn, ps, pk, price, yld)
    loop
      insert into public.ingredients(workspace_id, name, category, purchase_unit, pack_name, pack_size, pack_unit, price, currency_code, yield_pct) values (p_ws, r.n, r.cat, r.pu, r.pn, r.ps, r.pk, r.price, 'NIO', r.yld) returning id into x;
      ing := ing || jsonb_build_object(r.n, x);
    end loop;
    for r in select * from (values ('Pollo en salsa de hongos','fuerte',10), ('Lomo relleno','fuerte',10), ('Arroz a la jardinera','acompanamiento',20), ('Ensalada fresca','entrada',20), ('Gallo pinto','acompanamiento',20), ('Tres leches','postre',16)) a(n, co, po)
    loop
      insert into public.recipes(workspace_id, name, course, portions, currency_code) values (p_ws, r.n, r.co, r.po, 'NIO') returning id into x;
      rec := rec || jsonb_build_object(r.n, x);
    end loop;
    for r in select * from (values ('Pollo en salsa de hongos','Pechuga de pollo',4.5,'lb'), ('Pollo en salsa de hongos','Crema',0.5,'l'), ('Pollo en salsa de hongos','Cebolla',0.5,'lb'),
      ('Lomo relleno','Lomo de res',5,'lb'), ('Lomo relleno','Chiltoma',0.5,'lb'), ('Lomo relleno','Queso seco',0.5,'lb'),
      ('Arroz a la jardinera','Arroz',4,'lb'), ('Arroz a la jardinera','Aceite',0.25,'l'), ('Arroz a la jardinera','Chiltoma',0.5,'lb'),
      ('Ensalada fresca','Lechuga',3,'unidad'), ('Ensalada fresca','Tomate',2,'lb'), ('Gallo pinto','Arroz',3,'lb'), ('Gallo pinto','Frijoles rojos',2,'lb'), ('Gallo pinto','Cebolla',0.5,'lb'),
      ('Tres leches','Leche',2,'l'), ('Tres leches','Huevos',0.4,'cajilla'), ('Tres leches','Azúcar',1.5,'lb')) a(rn, inn, qty, un)
    loop
      insert into public.recipe_items(workspace_id, recipe_id, ingredient_id, quantity, unit) values (p_ws, (rec->>r.rn)::uuid, (ing->>r.inn)::uuid, r.qty, r.un);
    end loop;
    insert into public.menus(workspace_id, name, description, currency_code, price_per_person, kids_price, min_guests) values (p_ws, 'Menú Clásico', 'Entrada, plato fuerte a elegir, dos acompañamientos y postre.', 'NIO', 520, 300, 50) returning id into m1;
    insert into public.menu_items(workspace_id, menu_id, recipe_id, option_group, sort) values
      (p_ws, m1, (rec->>'Ensalada fresca')::uuid, null, 1), (p_ws, m1, (rec->>'Pollo en salsa de hongos')::uuid, 'Plato fuerte', 2), (p_ws, m1, (rec->>'Lomo relleno')::uuid, 'Plato fuerte', 3),
      (p_ws, m1, (rec->>'Arroz a la jardinera')::uuid, null, 4), (p_ws, m1, (rec->>'Tres leches')::uuid, null, 5);
    insert into public.menus(workspace_id, name, description, currency_code, price_per_person, min_guests) values (p_ws, 'Menú Típico', 'Gallo pinto, pollo y ensalada.', 'NIO', 380, 30) returning id into m2;
    insert into public.menu_items(workspace_id, menu_id, recipe_id, sort) values (p_ws, m2, (rec->>'Gallo pinto')::uuid, 1), (p_ws, m2, (rec->>'Pollo en salsa de hongos')::uuid, 2), (p_ws, m2, (rec->>'Ensalada fresca')::uuid, 3);
    insert into public.catering_orders(workspace_id, customer_id, title, service_at, location, menu_id, adults, kids, price_per_person, kids_price, tax_rate, currency_code)
      values (p_ws, c[1], 'Boda Pérez – Mena', private.demo_at(21, '19:00'), 'Hacienda Los Laureles', m1, 140, 10, 520, 300, 15, 'NIO') returning id into x;
    update public.catering_orders set status = 'confirmed' where id = x;
    insert into public.customer_payments(workspace_id, customer_id, kind, amount, currency_code, method, paid_at) values (p_ws, c[1], 'deposit', 40000, 'NIO', 'transferencia', private.demo_day(-15));
    insert into public.catering_orders(workspace_id, customer_id, title, service_at, location, menu_id, adults, price_per_person, tax_rate, currency_code)
      values (p_ws, c[3], 'Almuerzo de capacitación', private.demo_at(6, '12:00'), 'Hotel Seminole Plaza', m2, 60, 380, 15, 'NIO') returning id into y;
    update public.catering_orders set status = 'confirmed' where id = y;
    insert into public.catering_orders(workspace_id, customer_id, title, service_at, location, menu_id, adults, price_per_person, tax_rate, currency_code)
      values (p_ws, c[4], 'XV años de Sofía', private.demo_at(45, '19:30'), 'Club Terraza', m1, 120, 520, 15, 'NIO');
    insert into public.shifts(workspace_id, position, starts_at, ends_at, needed, location) values (p_ws, 'Mesero', private.demo_at(21, '16:00'), private.demo_at(21, '23:59'), 8, 'Hacienda Los Laureles') returning id into s;
    insert into public.shift_assignments(workspace_id, shift_id, worker_id) values (p_ws, s, w[1]), (p_ws, s, w[2]), (p_ws, s, w[3]);
    return;
  end if;

  -- ================================================================ DECORACIÓN
  if p_key = 'decoracion' then
    for r in select * from (values ('Arco dorado 2.4 m','Estructuras',3,4500,350,0), ('Silla Tiffany blanca','Mobiliario',150,1200,45,0), ('Mantel blanco redondo','Mantelería',40,600,60,24),
      ('Camino de mesa dorado','Mantelería',40,300,30,24), ('Candelabro de cristal','Centros de mesa',30,900,120,0), ('Cortina de luces LED','Iluminación',12,1500,250,0),
      ('Panel de flores artificiales','Fondos',4,6000,900,0), ('Base para pastel','Mobiliario',3,1200,150,0)) a(n, cat, q, rc, pr, ta)
    loop
      insert into public.resources(workspace_id, name, category, total_qty, replacement_cost, rent_price, currency_code, turnaround_hours) values (p_ws, r.n, r.cat, r.q, r.rc, r.pr, 'NIO', r.ta) returning id into x;
      res := res || jsonb_build_object(r.n, x);
    end loop;
    insert into public.catalog_items(workspace_id, name, category, price, currency_code, cost_total) values
      (p_ws, 'Decoración de boda – jardín romántico', 'Paquetes', 45000, 'NIO', 14000), (p_ws, 'Decoración de XV años', 'Paquetes', 38000, 'NIO', 12000), (p_ws, 'Fondo floral para fotos', 'Extras', 6500, 'NIO', 1800);
    insert into public.vehicles(workspace_id, name, plate, capacity) values (p_ws, 'Camión Hino blanco', 'M 248-117', '3 toneladas, caja de 4 m') returning id into y;
    insert into public.quotes(workspace_id, customer_id, title, currency_code, tax_rate) values (p_ws, c[1], 'Decoración boda Pérez – Mena', 'NIO', 15) returning id into q;
    insert into public.quote_items(workspace_id, quote_id, sort, description, quantity, unit_price, unit_cost, resource_id) values
      (p_ws, q, 1, 'Arco dorado 2.4 m', 1, 3500, 0, (res->>'Arco dorado 2.4 m')::uuid), (p_ws, q, 2, 'Silla Tiffany blanca', 120, 45, 0, (res->>'Silla Tiffany blanca')::uuid),
      (p_ws, q, 3, 'Candelabro de cristal', 15, 350, 0, (res->>'Candelabro de cristal')::uuid), (p_ws, q, 4, 'Flores naturales y montaje', 1, 18000, 9500, null);
    update public.quotes set status = 'sent' where id = q; update public.quotes set status = 'accepted' where id = q;
    insert into public.customer_payments(workspace_id, customer_id, quote_id, kind, amount, currency_code, method, paid_at) values (p_ws, c[1], q, 'deposit', 20000, 'NIO', 'transferencia', private.demo_day(-12));
    insert into public.installations(workspace_id, customer_id, quote_id, title, status, venue_name, venue_address, venue_contact, venue_phone, venue_rules, starts_at, access_at, ready_by, event_at, teardown_at, ends_at, setup_minutes, palette, design_notes, design_shared, currency_code)
      values (p_ws, c[1], q, 'Boda Pérez – Mena', 'draft', 'Hacienda Los Laureles', 'Km 18 Carretera a Masaya', 'Roberto Guzmán', '8800 1122', 'No clavos ni cinta en paredes. Carga por el portón trasero.',
              private.demo_at(21, '09:00'), private.demo_at(21, '10:00'), private.demo_at(21, '15:30'), private.demo_at(21, '17:00'), private.demo_at(21, '23:59'), private.demo_at(22, '02:30'), 300,
              'Blanco, dorado y verde olivo', 'Jardín romántico: arco con rosas blancas y eucalipto, sillas Tiffany, candelabros de cristal y cortinas de luz cálida.', true, 'NIO') returning id into n;
    for r in select * from (values ('Entrada', 'Bienvenida con panel floral', 1), ('Mesa principal', 'Arco de 2.4 m con rosas blancas y eucalipto', 2), ('Mesas de invitados', 'Candelabros con velas y camino dorado', 3), ('Pista de baile', 'Cortinas de luces sobre la pista', 4)) a(n, no, so)
    loop insert into public.installation_zones(workspace_id, installation_id, name, notes, sort) values (p_ws, n, r.n, r.no, r.so) returning id into x; zz := zz || jsonb_build_object(r.n, x); end loop;
    insert into public.installation_items(workspace_id, installation_id, zone_id, resource_id, kind, label, quantity, unit_cost, sort) values
      (p_ws, n, (zz->>'Entrada')::uuid, (res->>'Panel de flores artificiales')::uuid, 'item', 'Panel de flores artificiales', 1, 0, 1),
      (p_ws, n, (zz->>'Mesa principal')::uuid, (res->>'Arco dorado 2.4 m')::uuid, 'item', 'Arco dorado 2.4 m', 1, 0, 2),
      (p_ws, n, (zz->>'Mesa principal')::uuid, null, 'consumable', 'Rosas blancas', 150, 12.5, 3),
      (p_ws, n, (zz->>'Mesa principal')::uuid, null, 'consumable', 'Eucalipto (manojos)', 20, 40, 4),
      (p_ws, n, (zz->>'Mesas de invitados')::uuid, (res->>'Silla Tiffany blanca')::uuid, 'item', 'Silla Tiffany blanca', 120, 0, 5),
      (p_ws, n, (zz->>'Mesas de invitados')::uuid, (res->>'Candelabro de cristal')::uuid, 'item', 'Candelabro de cristal', 15, 0, 6),
      (p_ws, n, (zz->>'Mesas de invitados')::uuid, (res->>'Camino de mesa dorado')::uuid, 'item', 'Camino de mesa dorado', 15, 0, 7),
      (p_ws, n, (zz->>'Mesas de invitados')::uuid, null, 'consumable', 'Velas de cilindro', 60, 25, 8),
      (p_ws, n, (zz->>'Pista de baile')::uuid, (res->>'Cortina de luces LED')::uuid, 'item', 'Cortina de luces LED', 8, 0, 9);
    update public.installations set status = 'confirmed' where id = n;
    insert into public.installation_vehicles(workspace_id, installation_id, vehicle_id, driver, out_at, back_at) values (p_ws, n, y, 'Don Julio', private.demo_at(21, '09:00'), private.demo_at(22, '02:30'));
    insert into public.shifts(workspace_id, installation_id, position, starts_at, ends_at, needed, location) values (p_ws, n, 'Montaje', private.demo_at(21, '10:00'), private.demo_at(21, '15:30'), 3, 'Hacienda Los Laureles') returning id into s;
    insert into public.shift_assignments(workspace_id, shift_id, worker_id) values (p_ws, s, w[1]), (p_ws, s, w[2]);
    -- Montaje pasado, ya desmontado con un daño cobrado
    insert into public.installations(workspace_id, customer_id, title, status, venue_name, starts_at, ready_by, event_at, teardown_at, ends_at, price, currency_code)
      values (p_ws, c[3], 'Cena corporativa Seminole', 'draft', 'Hotel Seminole Plaza', private.demo_at(-12, '12:00'), private.demo_at(-12, '17:30'), private.demo_at(-12, '19:00'), private.demo_at(-12, '23:00'), private.demo_at(-11, '01:00'), 32000, 'NIO') returning id into z;
    insert into public.installation_zones(workspace_id, installation_id, name, done, sort) values (p_ws, z, 'Salón', true, 1) returning id into x;
    insert into public.installation_items(workspace_id, installation_id, zone_id, resource_id, kind, label, quantity, unit_cost, loaded, installed) values
      (p_ws, z, x, (res->>'Candelabro de cristal')::uuid, 'item', 'Candelabro de cristal', 10, 0, true, true), (p_ws, z, x, null, 'consumable', 'Flores de temporada', 80, 35, true, true);
    update public.installations set status = 'confirmed' where id = z;
    update public.installations set status = 'installing' where id = z;
    update public.installations set status = 'installed' where id = z;
    perform set_config('eventos360.returning', 'on', true);
    update public.installation_items set returned_ok = case when resource_id is null then null else quantity - 1 end, damaged_qty = case when resource_id is null then 0 else 1 end,
           damage_charge = case when resource_id is null then 0 else 900 end, check_notes = case when resource_id is null then null else 'Se quebró un brazo del candelabro' end
     where installation_id = z and kind = 'item';
    update public.installations set status = 'dismantled', return_notes = 'Todo regresó; un candelabro dañado.' where id = z;
    perform set_config('eventos360.returning', 'off', true);
    insert into public.maintenance_records(workspace_id, resource_id, kind, quantity, description, currency_code) values (p_ws, (res->>'Candelabro de cristal')::uuid, 'damaged', 1, 'Dañado en el montaje Cena corporativa Seminole', 'NIO');
    return;
  end if;

  -- ================================================================ ALQUILER
  if p_key = 'alquiler' then
    for r in select * from (values ('Silla Tiffany dorada','Sillas',250,1100,40,0), ('Silla plegable blanca','Sillas',400,450,15,0), ('Mesa redonda 10 personas','Mesas',40,3500,180,0),
      ('Mesa rectangular 2.4 m','Mesas',20,3000,150,0), ('Mantel blanco redondo','Mantelería',80,600,60,24), ('Cubre silla con lazo','Mantelería',300,180,12,24),
      ('Toldo 6×12 m','Toldos',3,45000,4500,0), ('Plato base dorado','Vajilla',300,250,10,12), ('Copa de cristal','Vajilla',400,120,6,12), ('Pista de baile 6×6 m','Pistas',1,90000,6500,0)) a(n, cat, q, rc, pr, ta)
    loop
      insert into public.resources(workspace_id, name, category, total_qty, replacement_cost, rent_price, currency_code, turnaround_hours) values (p_ws, r.n, r.cat, r.q, r.rc, r.pr, 'NIO', r.ta) returning id into x;
      res := res || jsonb_build_object(r.n, x);
    end loop;
    for r in select * from (values (c[1], 'Boda Pérez – Mena', 20, 23, 'reserved', 'Hacienda Los Laureles, Km 18 Carretera a Masaya'), (c[4], 'XV años de Sofía', 44, 46, 'reserved', 'Club Terraza'),
      (c[3], 'Evento Seminole', -1, 2, 'out', 'Hotel Seminole Plaza'), (c[2], 'Cumpleaños Mena', -15, -13, 'returned', 'Residencial Las Colinas'), (c[5], 'Fiesta de graduación', 30, 31, 'draft', 'Colonia Centroamérica')) a(cu, ti, d1, d2, st, addr)
    loop
      insert into public.rentals(workspace_id, customer_id, title, starts_at, ends_at, delivery_mode, delivery_address, currency_code, tax_rate, advance_pct, deposit_amount)
        values (p_ws, r.cu, r.ti, private.demo_at(r.d1, '09:00'), private.demo_at(r.d2, '10:00'), 'delivery', r.addr, 'NIO', 15, 50, 3000) returning id into x;
      insert into public.rental_items(workspace_id, rental_id, resource_id, sort, description, quantity, unit_price) values
        (p_ws, x, (res->>'Silla Tiffany dorada')::uuid, 1, 'Silla Tiffany dorada', case when r.ti like 'XV%' then 120 else 80 end, 40),
        (p_ws, x, (res->>'Mesa redonda 10 personas')::uuid, 2, 'Mesa redonda 10 personas', 10, 180),
        (p_ws, x, (res->>'Mantel blanco redondo')::uuid, 3, 'Mantel blanco redondo', 10, 60);
      if r.ti like 'Boda%' then insert into public.rental_items(workspace_id, rental_id, resource_id, sort, description, quantity, unit_price) values (p_ws, x, (res->>'Toldo 6×12 m')::uuid, 4, 'Toldo 6×12 m', 1, 4500), (p_ws, x, null, 5, 'Transporte y montaje', 1, 2500); end if;
      if r.st <> 'draft' then update public.rentals set status = 'reserved' where id = x; end if;
      if r.st in ('out','returned') then update public.rentals set status = 'out', deposit_received = 3000 where id = x; end if;
      if r.st = 'returned' then
        perform set_config('eventos360.returning', 'on', true);
        update public.rental_items set returned_ok = quantity, damaged_qty = 0 where rental_id = x and resource_id is not null;
        update public.rental_items set returned_ok = quantity - 2, damaged_qty = 2, damage_charge = 800, check_notes = 'Dos manteles con manchas de vino' where rental_id = x and description = 'Mantel blanco redondo';
        update public.rentals set status = 'returned', return_notes = 'Recibido completo salvo dos manteles manchados.' where id = x;
        perform set_config('eventos360.returning', 'off', true);
        insert into public.maintenance_records(workspace_id, resource_id, rental_id, kind, quantity, description, currency_code) values (p_ws, (res->>'Mantel blanco redondo')::uuid, x, 'cleaning', 2, 'Manchas de vino: lavandería', 'NIO');
      end if;
      if r.st in ('reserved','out','returned') then
        insert into public.customer_payments(workspace_id, customer_id, rental_id, kind, amount, currency_code, method, paid_at)
          values (p_ws, r.cu, x, 'deposit', (select round(total / 2) from public.rentals where id = x), 'NIO', 'transferencia', private.demo_day(least(r.d1, 0) - 7));
      end if;
    end loop;
    insert into public.shifts(workspace_id, position, starts_at, ends_at, needed, location) values (p_ws, 'Montaje', private.demo_at(20, '08:00'), private.demo_at(20, '13:00'), 3, 'Hacienda Los Laureles') returning id into s;
    insert into public.shift_assignments(workspace_id, shift_id, worker_id) values (p_ws, s, w[1]), (p_ws, s, w[2]);
    return;
  end if;

  -- ================================================================ FOTOGRAFÍA
  if p_key = 'foto' then
    insert into public.workspace_modules(workspace_id, module_key, is_enabled) values (p_ws, 'minisessions', true), (p_ws, 'print_orders', true);
    for r in select * from (values ('Cámara Sony A7 IV','Cámaras',2,85000), ('Lente 24-70 mm f/2.8','Lentes',1,65000), ('Lente 85 mm f/1.8','Lentes',1,22000), ('Flash Godox V1','Iluminación',2,9000), ('Dron DJI Mini 3','Video',1,28000)) a(n, cat, q, rc)
    loop insert into public.resources(workspace_id, name, category, total_qty, replacement_cost, currency_code) values (p_ws, r.n, r.cat, r.q, r.rc, 'NIO') returning id into x; res := res || jsonb_build_object(r.n, x); end loop;
    insert into public.quotes(workspace_id, customer_id, title, currency_code, tax_rate) values (p_ws, c[1], 'Fotografía y video de boda', 'NIO', 15) returning id into q;
    insert into public.quote_items(workspace_id, quote_id, sort, description, quantity, unit_price, unit_cost) values (p_ws, q, 1, 'Cobertura de boda 8 horas (2 fotógrafos)', 1, 32000, 6000), (p_ws, q, 2, 'Video resumen 5 minutos', 1, 12000, 2500), (p_ws, q, 3, 'Sesión preboda', 1, 6000, 800);
    update public.quotes set status = 'sent' where id = q; update public.quotes set status = 'accepted' where id = q;
    insert into public.customer_payments(workspace_id, customer_id, quote_id, kind, amount, currency_code, method, paid_at) values (p_ws, c[1], q, 'deposit', 25000, 'NIO', 'transferencia', private.demo_day(-20));
    for r in select * from (values (c[1], 'preboda', 'Preboda de María José y Carlos', 5, '16:00', 120, 'Laguna de Apoyo'), (c[1], 'boda', 'Boda Pérez – Mena', 21, '15:00', 540, 'Hacienda Los Laureles'),
      (c[4], 'quince', 'XV años de Sofía', 45, '18:00', 360, 'Club Terraza'), (c[6], 'familia', 'Sesión familiar Gutiérrez', 9, '08:00', 60, 'Parque Japonés'), (c[2], 'maternidad', 'Maternidad de Patricia', -6, '16:30', 60, 'Estudio')) a(cu, ki, ti, d, h, mins, loc)
    loop
      insert into public.photo_sessions(workspace_id, customer_id, kind, title, status, starts_at, ends_at, location) values (p_ws, r.cu, r.ki, r.ti, case when r.d < 0 then 'done' else 'scheduled' end, private.demo_at(r.d, r.h), private.demo_at(r.d, r.h) + make_interval(mins => r.mins), r.loc) returning id into x;
      if r.ki = 'preboda' then
        insert into public.session_shots(workspace_id, session_id, label, done, sort) select p_ws, x, l, false, o from unnest(array['Caminando de la mano','Retrato cercano','Risa natural','Detalle del anillo','Silueta al atardecer']) with ordinality u(l, o);
        insert into public.session_gear(workspace_id, session_id, resource_id, label, packed, sort) values (p_ws, x, (res->>'Cámara Sony A7 IV')::uuid, 'Cámara Sony A7 IV', true, 1), (p_ws, x, (res->>'Lente 85 mm f/1.8')::uuid, 'Lente 85 mm f/1.8', true, 2), (p_ws, x, (res->>'Dron DJI Mini 3')::uuid, 'Dron DJI Mini 3', false, 3);
      end if;
    end loop;
    insert into public.minisession_campaigns(workspace_id, title, kind, description, includes, location, price, currency_code, slot_minutes, break_minutes, is_published)
      values (p_ws, 'Mini-sesiones navideñas', 'familia', 'Set navideño con árbol, luces y regalos. Ideal para familias y mascotas.', '10 fotos editadas · galería en línea', 'Luz y Momento Estudio, Managua', 1500, 'NIO', 20, 10, true) returning id into x;
    insert into public.minisession_days(workspace_id, campaign_id, day, start_time, end_time) values (p_ws, x, private.demo_day(10), '09:00', '12:00'), (p_ws, x, private.demo_day(11), '14:00', '17:00');
    insert into public.photo_sessions(workspace_id, customer_id, minisession_id, kind, title, starts_at, ends_at, location, price, currency_code, client_notes)
      values (p_ws, c[4], x, 'familia', 'Mini-sesiones navideñas · Sofía Castillo', private.demo_at(10, '09:00'), private.demo_at(10, '09:20'), 'Luz y Momento Estudio, Managua', 1500, 'NIO', 'Vamos 4 personas y un perrito');
    insert into public.print_products(workspace_id, name, price, cost, currency_code, sort) values (p_ws, '4×6 lustre', 60, 18, 'NIO', 1), (p_ws, '8×10 lustre', 250, 90, 'NIO', 2), (p_ws, 'Lienzo 16×20', 1800, 950, 'NIO', 3);
    insert into public.shifts(workspace_id, position, starts_at, ends_at, needed, location) values (p_ws, 'Fotógrafo', private.demo_at(21, '14:00'), private.demo_at(21, '23:00'), 2, 'Hacienda Los Laureles') returning id into s;
    insert into public.shift_assignments(workspace_id, shift_id, worker_id) values (p_ws, s, w[1]);
    return;
  end if;

  -- ================================================================ VESTUARIO
  if p_key = 'vestuario' then
    for r in select * from (values ('Smoking negro','Caballero','38','Negro',2,900,9000), ('Smoking negro','Caballero','40','Negro',3,900,9000), ('Smoking negro','Caballero','42','Negro',2,900,9000),
      ('Traje slim azul marino','Caballero','40','Azul marino',2,800,8000), ('Vestido de quince "Aurora"','Quinceañera','10','Rosa palo',1,3500,28000), ('Vestido de quince "Aurora"','Quinceañera','12','Rosa palo',1,3500,28000),
      ('Vestido de novia "Valentina"','Novia','8','Marfil',1,6500,55000), ('Vestido de dama largo','Damas','M','Verde esmeralda',6,900,7000), ('Corbatín satinado','Accesorios','Única','Negro',20,80,350)) a(n, cat, sz, col, q, pr, rc)
    loop
      insert into public.resources(workspace_id, name, category, size, color, total_qty, rent_price, replacement_cost, currency_code, turnaround_hours) values (p_ws, r.n, r.cat, r.sz, r.col, r.q, r.pr, r.rc, 'NIO', 48) returning id into x;
      res := res || jsonb_build_object(r.n || ' ' || r.sz, x);
    end loop;
    insert into public.rentals(workspace_id, customer_id, title, starts_at, ends_at, delivery_mode, currency_code, tax_rate, advance_pct, deposit_amount)
      values (p_ws, c[2], 'Boda Carlos – novio y padrinos', private.demo_at(20, '10:00'), private.demo_at(22, '12:00'), 'pickup', 'NIO', 15, 50, 2000) returning id into x;
    insert into public.rental_items(workspace_id, rental_id, resource_id, sort, description, quantity, unit_price) values
      (p_ws, x, (res->>'Smoking negro 40')::uuid, 1, 'Smoking negro talla 40', 1, 900), (p_ws, x, (res->>'Smoking negro 42')::uuid, 2, 'Smoking negro talla 42', 2, 900), (p_ws, x, (res->>'Corbatín satinado Única')::uuid, 3, 'Corbatín satinado', 3, 80);
    update public.rentals set status = 'reserved' where id = x;
    insert into public.customer_payments(workspace_id, customer_id, rental_id, kind, amount, currency_code, method, paid_at) values (p_ws, c[2], x, 'deposit', 1700, 'NIO', 'efectivo', private.demo_day(-5));
    insert into public.fittings(workspace_id, customer_id, rental_id, kind, status, starts_at, ends_at, notes) values (p_ws, c[2], x, 'first', 'done', private.demo_at(-5, '16:00'), private.demo_at(-5, '16:45'), 'Vinieron el novio y un padrino') returning id into y;
    insert into public.fittings(workspace_id, customer_id, rental_id, kind, starts_at, ends_at, notes) values (p_ws, c[2], x, 'final', private.demo_at(16, '17:00'), private.demo_at(16, '17:30'), 'Traer los zapatos de la boda');
    insert into public.customer_measurements(workspace_id, customer_id, person, profile, measures, taken_on) values
      (p_ws, c[2], 'Novio', 'caballero', '{"estatura":176,"pecho":98,"cintura":84,"hombros":46,"manga":62,"cuello":40,"entrepierna":80,"zapato":42}', private.demo_day(-5)),
      (p_ws, c[2], 'Padrino Andrés', 'caballero', '{"estatura":182,"pecho":104,"cintura":92,"hombros":48,"manga":64,"entrepierna":83}', private.demo_day(-5));
    insert into public.fitting_adjustments(workspace_id, customer_id, rental_id, fitting_id, resource_id, garment, description, assignee, due_on, status, cost) values
      (p_ws, c[2], x, y, (res->>'Smoking negro 40')::uuid, 'Smoking negro talla 40', 'Acortar mangas 2 cm', 'Don Pedro', private.demo_day(12), 'in_progress', 150),
      (p_ws, c[2], x, y, (res->>'Smoking negro 42')::uuid, 'Smoking negro talla 42', 'Subir ruedo del pantalón 3 cm', 'Don Pedro', private.demo_day(12), 'pending', 80);
    insert into public.rentals(workspace_id, customer_id, title, starts_at, ends_at, delivery_mode, currency_code, tax_rate, advance_pct)
      values (p_ws, c[4], 'XV años de Sofía – vestido', private.demo_at(44, '10:00'), private.demo_at(46, '12:00'), 'pickup', 'NIO', 15, 50) returning id into z;
    insert into public.rental_items(workspace_id, rental_id, resource_id, description, quantity, unit_price) values (p_ws, z, (res->>'Vestido de quince "Aurora" 12')::uuid, 'Vestido de quince "Aurora" talla 12', 1, 3500);
    update public.rentals set status = 'reserved' where id = z;
    insert into public.fittings(workspace_id, customer_id, rental_id, kind, starts_at, ends_at) values (p_ws, c[4], z, 'first', private.demo_at(4, '15:00'), private.demo_at(4, '16:00'));
    insert into public.customer_measurements(workspace_id, customer_id, person, profile, measures, taken_on) values
      (p_ws, c[4], 'Sofía', 'dama', '{"estatura":158,"busto":82,"bajo_busto":70,"cintura":64,"cadera":88,"talle":38,"largo_falda":104,"zapato":36}', private.demo_day(-2));
    return;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- Crear el espacio de una cuenta demo (perfil, espacio, plan y datos)
-- ---------------------------------------------------------------------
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
  update public.demo_accounts set workspace_id = v_ws, reset_at = now() where key = p_key;
  return v_ws;
end $$;

-- ---------------------------------------------------------------------
-- Servicio (solo la función `demo`, con la service role)
-- ---------------------------------------------------------------------
create or replace function public.svc_demo_account(p_key text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('key', key, 'username', username, 'full_name', full_name, 'user_id', user_id)
    from public.demo_accounts where key = p_key and is_active;
$$;

-- Liga el usuario de Auth, crea el perfil y, si hace falta, el espacio con sus datos.
create or replace function public.svc_demo_attach(p_key text, p_user uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare d public.demo_accounts;
begin
  select * into d from public.demo_accounts where key = p_key and is_active for update;
  if not found then raise exception 'Demo no disponible' using errcode = 'P0001'; end if;
  update public.demo_accounts set user_id = p_user where key = p_key;
  insert into public.profiles(id, username, full_name, is_demo) values (p_user, d.username, d.full_name, true)
    on conflict (id) do update set username = excluded.username, full_name = excluded.full_name, is_demo = true, must_change_password = false, is_disabled = false;
  if d.workspace_id is null or not exists (select 1 from public.workspaces where id = d.workspace_id) then
    perform private.demo_build(p_key);
  end if;
  return jsonb_build_object('ok', true);
end $$;

-- Cuentas que toca restablecer (una vez por día, después de las 3:00 a. m. de Managua).
create or replace function public.svc_demo_due()
returns table (key text, workspace_id uuid)
language sql stable security definer set search_path = '' as $$
  select d.key, d.workspace_id from public.demo_accounts d
   where d.workspace_id is not null and d.user_id is not null
     and coalesce(d.reset_at, '-infinity') < ((now() at time zone 'America/Managua')::date + time '03:00') at time zone 'America/Managua'
     and now() >= ((now() at time zone 'America/Managua')::date + time '03:00') at time zone 'America/Managua';
$$;

-- Borra el espacio (ya sin archivos) y lo vuelve a crear con sus datos originales.
create or replace function public.svc_demo_reset_done(p_key text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_ws uuid;
begin
  select workspace_id into v_ws from public.demo_accounts where key = p_key for update;
  if v_ws is not null then
    if not (select is_demo from public.workspaces where id = v_ws) then raise exception 'Solo se restablecen cuentas de demostración'; end if;
    perform set_config('eventos360.demo_reset', 'on', true);
    delete from public.workspaces where id = v_ws and is_demo;
    perform set_config('eventos360.demo_reset', 'off', true);
  end if;
  update public.demo_accounts set workspace_id = null where key = p_key;
  perform private.demo_build(p_key);
end $$;

revoke execute on function public.svc_demo_account(text), public.svc_demo_attach(text, uuid), public.svc_demo_due(), public.svc_demo_reset_done(text) from public, anon, authenticated;
grant execute on function public.svc_demo_account(text), public.svc_demo_attach(text, uuid), public.svc_demo_due(), public.svc_demo_reset_done(text) to service_role;

-- ---------------------------------------------------------------------
-- Lo que una cuenta demo no puede hacer
-- ---------------------------------------------------------------------
create or replace function public.svc_team_check(p_ws uuid, p_caller uuid, p_target uuid, p_role public.member_role)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_err text; v_other int; v_admin boolean;
begin
  if (select is_demo from public.workspaces where id = p_ws) then
    return jsonb_build_object('ok', false, 'message', 'En la cuenta de demostración no se pueden crear ni cambiar usuarios.');
  end if;
  v_err := private.team_can_manage(p_ws, p_caller, p_target, coalesce(p_role, 'staff'));
  if v_err is not null then return jsonb_build_object('ok', false, 'message', v_err); end if;
  if p_target is null then
    begin
      perform private.enforce_limit(p_ws, 'members.max', (select count(*) from public.workspace_members where workspace_id = p_ws));
    exception when others then
      return jsonb_build_object('ok', false, 'message', sqlerrm);
    end;
    return jsonb_build_object('ok', true);
  end if;
  select count(*) into v_other from public.workspace_members where user_id = p_target and workspace_id <> p_ws;
  v_admin := exists (select 1 from public.platform_admins where user_id = p_target);
  return jsonb_build_object('ok', true, 'exclusive', v_other = 0 and not v_admin);
end $$;

create or replace function public.redeem_renewal_code(p_workspace_id uuid, p_code text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.access_codes; v_code_id uuid; v_err text; v_kind public.workspace_kind; v_plan public.plans; v_end timestamptz; v_actor text;
begin
  if (select is_demo from public.workspaces where id = p_workspace_id) then
    return jsonb_build_object('ok', false, 'error', 'demo', 'message', 'Esta es una cuenta de demostración. Crea tu propia cuenta para usar un código.');
  end if;
  if not private.has_ws_role(p_workspace_id, array['owner','admin']::public.member_role[]) then
    raise exception 'Solo el propietario o un administrador puede renovar' using errcode = '42501';
  end if;
  v_actor := 'user:' || auth.uid()::text;
  if private.attempts_exceeded(v_actor) then
    return jsonb_build_object('ok', false, 'error', 'too_many_attempts', 'message', private.code_error_message('too_many_attempts'));
  end if;
  select f.code_id, f.error into v_code_id, v_err from private.find_code(p_code, array['renewal']::public.access_code_purpose[]) f;
  select * into v from public.access_codes where id = v_code_id;
  if v_err is null then
    select kind into v_kind from public.workspaces where id = p_workspace_id;
    if v.kind <> v_kind or (v.target_workspace_id is not null and v.target_workspace_id <> p_workspace_id) then
      v_err := 'code_invalid';
    end if;
  end if;
  if v_err is not null then
    perform private.log_attempt(v_actor, false);
    return jsonb_build_object('ok', false, 'error', v_err, 'message', private.code_error_message(v_err));
  end if;
  select * into v_plan from public.plans where id = v.plan_id;
  v_end := private.extend_subscription(p_workspace_id, v.plan_id, coalesce(v.duration_days, v_plan.duration_days),
                                       v.id, v.payment_id, null, 'renewed');
  perform private.consume_code(v.id, auth.uid(), p_workspace_id);
  perform private.log_attempt(v_actor, true);
  perform private.audit('subscription.renewed', 'subscription', p_workspace_id::text, p_workspace_id,
    jsonb_build_object('plan', v_plan.key, 'period_end', v_end));
  return jsonb_build_object('ok', true, 'plan_name', v_plan.name, 'period_end', v_end);
end $$;
