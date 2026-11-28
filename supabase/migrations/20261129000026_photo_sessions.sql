-- =====================================================================
-- Eventos360 · Etapa 10B · Fotografía y video: sesiones, mini-sesiones,
-- portafolio público y pedidos de impresión. (Migración solo aditiva.)
-- =====================================================================

-- ---------------------------------------------------------------------
-- Módulos opcionales por especialidad (Degustaciones solo para catering, etc.)
-- ---------------------------------------------------------------------
alter table public.modules add column if not exists optional_specialties text[];
insert into public.modules(key, name, kinds, default_kinds, required_feature, sort) values
  ('minisessions', 'Mini-sesiones', '{business}', '{}', null, 182),
  ('print_orders', 'Pedidos de impresión', '{business}', '{}', null, 187)
on conflict (key) do nothing;
update public.modules set is_optional = true, optional_specialties = '{photo_video}' where key in ('minisessions','print_orders');
update public.modules set optional_specialties = '{catering}' where key = 'tastings';
update public.modules set name = 'Sesiones' where key = 'sessions';
update public.modules set name = 'Portafolio' where key = 'portfolio';
insert into public.specialty_modules(specialty_key, module_key, sort, label_override) values ('photo_video', 'portfolio', 95, 'Portafolio')
  on conflict do nothing;

create or replace function private.module_optional_for(p_ws uuid, p_module text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.modules m join public.workspaces w on w.id = p_ws
                  where m.key = p_module and m.is_optional and m.is_active and w.kind = any(m.kinds)
                    and (m.optional_specialties is null or exists (select 1 from public.workspace_specialties s where s.workspace_id = p_ws and s.specialty_key = any(m.optional_specialties))));
$$;
create or replace function public.workspace_set_module(p_ws uuid, p_module text, p_enabled boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.can_write(p_ws, array['owner','admin']::public.member_role[]) then
    raise exception 'Solo el propietario o un administrador puede activar módulos.' using errcode = '42501';
  end if;
  if not private.module_optional_for(p_ws, p_module) then
    raise exception 'Ese módulo no se puede activar o desactivar.' using errcode = '22023';
  end if;
  insert into public.workspace_modules(workspace_id, module_key, is_enabled) values (p_ws, p_module, p_enabled)
    on conflict (workspace_id, module_key) do update set is_enabled = excluded.is_enabled;
end $$;
create or replace function public.workspace_optional_modules(p_ws uuid)
returns table (module_key text, name text, enabled boolean) language sql stable security definer set search_path = '' as $$
  select m.key, m.name, coalesce((select o.is_enabled from public.workspace_modules o where o.workspace_id = p_ws and o.module_key = m.key), false)
    from public.modules m
   where private.module_optional_for(p_ws, m.key) and p_ws in (select private.user_workspace_ids())
   order by m.sort;
$$;

-- ---------------------------------------------------------------------
-- Sesiones (preboda, quince años, familia, producto…)
-- ---------------------------------------------------------------------
create table public.minisession_campaigns (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references public.workspaces(id) on delete cascade,
  title         text not null check (char_length(title) between 2 and 120),
  kind          text not null default 'otro',
  description   text check (char_length(description) <= 2000),
  includes      text check (char_length(includes) <= 1000),            -- "10 fotos editadas, 20 minutos, 1 cambio de ropa"
  location      text check (char_length(location) <= 300),
  map_url       text check (map_url is null or map_url ~* '^https://'),
  cover_path    text,
  price         numeric(12,2) not null default 0 check (price >= 0),
  currency_code char(3) not null default 'NIO' references public.currencies(code),
  slot_minutes  int not null default 20 check (slot_minutes between 5 and 240),
  break_minutes int not null default 5 check (break_minutes between 0 and 120),
  is_published  boolean not null default false,
  token         text not null unique default private.random_token(12),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (workspace_id, id)
);
create trigger minisession_campaigns_touch before update on public.minisession_campaigns for each row execute function private.touch_updated_at();
create table public.minisession_days (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references public.workspaces(id) on delete cascade,
  campaign_id   uuid not null,
  day           date not null,
  start_time    time not null,
  end_time      time not null,
  unique (campaign_id, day, start_time),
  foreign key (workspace_id, campaign_id) references public.minisession_campaigns(workspace_id, id) on delete cascade,
  check (end_time > start_time)
);

create table public.photo_sessions (
  id              uuid primary key default gen_random_uuid(),
  workspace_id    uuid not null references public.workspaces(id) on delete cascade,
  number          int not null default 0,
  customer_id     uuid not null,
  event_id        uuid,
  gallery_id      uuid,
  minisession_id  uuid,
  kind            text not null default 'otro' check (kind in ('preboda','boda','quince','familia','maternidad','recien_nacido','infantil','graduacion','producto','corporativo','retrato','evento','otro')),
  title           text not null check (char_length(title) between 2 and 160),
  status          text not null default 'scheduled' check (status in ('scheduled','done','canceled','no_show')),
  starts_at       timestamptz not null,
  ends_at         timestamptz not null,
  location        text check (char_length(location) <= 300),
  map_url         text check (map_url is null or map_url ~* '^https://'),
  price           numeric(12,2) not null default 0 check (price >= 0),   -- solo mini-sesiones (lo demás se cobra con cotización)
  currency_code   char(3) not null default 'NIO' references public.currencies(code),
  client_notes    text check (char_length(client_notes) <= 1000),        -- lo que escribió el cliente al reservar
  notes           text check (char_length(notes) <= 2000),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (workspace_id, id),
  foreign key (workspace_id, customer_id) references public.customers(workspace_id, id) on delete restrict,
  foreign key (workspace_id, event_id) references public.events(workspace_id, id) on delete set null (event_id),
  foreign key (workspace_id, gallery_id) references public.galleries(workspace_id, id) on delete set null (gallery_id),
  foreign key (workspace_id, minisession_id) references public.minisession_campaigns(workspace_id, id) on delete set null (minisession_id),
  check (ends_at > starts_at and ends_at <= starts_at + interval '24 hours')
);
create index photo_sessions_ws_idx on public.photo_sessions(workspace_id, starts_at);
-- Un horario de mini-sesión no se puede reservar dos veces.
create unique index photo_sessions_slot_uidx on public.photo_sessions(minisession_id, starts_at) where minisession_id is not null and status <> 'canceled';
create trigger photo_sessions_touch before update on public.photo_sessions for each row execute function private.touch_updated_at();
create or replace function private.photo_sessions_before()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then new.number := private.next_number(new.workspace_id, 'session'); else new.number := old.number; end if;
  return new;
end $$;
create trigger photo_sessions_before before insert or update on public.photo_sessions for each row execute function private.photo_sessions_before();

create table public.session_shots (           -- lista de tomas
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references public.workspaces(id) on delete cascade,
  session_id    uuid not null,
  label         text not null check (char_length(label) between 1 and 160),
  done          boolean not null default false,
  sort          int not null default 0,
  foreign key (workspace_id, session_id) references public.photo_sessions(workspace_id, id) on delete cascade
);
create index session_shots_idx on public.session_shots(session_id, sort);
create table public.session_gear (            -- equipo a llevar
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references public.workspaces(id) on delete cascade,
  session_id    uuid not null,
  resource_id   uuid,
  label         text not null check (char_length(label) between 1 and 120),
  packed        boolean not null default false,
  returned      boolean not null default false,
  sort          int not null default 0,
  foreign key (workspace_id, session_id) references public.photo_sessions(workspace_id, id) on delete cascade,
  foreign key (workspace_id, resource_id) references public.resources(workspace_id, id) on delete set null (resource_id)
);
create index session_gear_idx on public.session_gear(session_id, sort);

-- Página pública de mini-sesiones: horarios libres y reserva
create or replace function public.public_minisession(p_token text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare c public.minisession_campaigns; v_tz text;
begin
  select * into c from public.minisession_campaigns where token = p_token and is_published;
  if not found or not private.ws_public_ok(c.workspace_id) or not private.ws_has_module(c.workspace_id, 'minisessions') then return null; end if;
  select timezone into v_tz from public.workspaces where id = c.workspace_id;
  return jsonb_build_object(
    'business', private.public_business(c.workspace_id) || jsonb_build_object('brand_color', (select brand_color from public.workspaces where id = c.workspace_id)),
    'campaign', jsonb_build_object('title', c.title, 'description', c.description, 'includes', c.includes, 'location', c.location, 'map_url', c.map_url,
       'cover_path', c.cover_path, 'price', c.price, 'currency', c.currency_code, 'minutes', c.slot_minutes),
    'days', (select coalesce(jsonb_agg(jsonb_build_object('day', d.day, 'slots', (
        select coalesce(jsonb_agg(jsonb_build_object('at', s.at, 'free', not exists (
                 select 1 from public.photo_sessions ps where ps.minisession_id = c.id and ps.starts_at = s.at and ps.status <> 'canceled')) order by s.at), '[]')
          from (select ts at time zone v_tz as at
                  from generate_series(d.day + d.start_time, d.day + d.end_time - make_interval(mins => c.slot_minutes),
                                       make_interval(mins => c.slot_minutes + c.break_minutes)) ts) s
         where s.at > now() + interval '1 hour')) order by d.day, d.start_time), '[]')
      from public.minisession_days d where d.campaign_id = c.id and d.day >= (now() at time zone v_tz)::date));
end $$;

create or replace function public.public_minisession_book(p_token text, p_at timestamptz, p_name text, p_phone text, p_notes text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare c public.minisession_campaigns; v_tz text; v_ok boolean; v_phone text; v_cust uuid; v_headers jsonb; v_ip text; v_id uuid;
begin
  select * into c from public.minisession_campaigns where token = p_token and is_published;
  if not found or not private.ws_public_ok(c.workspace_id) or not private.ws_has_module(c.workspace_id, 'minisessions') then
    return jsonb_build_object('ok', false, 'message', 'Esta página ya no está disponible.');
  end if;
  if char_length(trim(coalesce(p_name, ''))) < 3 then return jsonb_build_object('ok', false, 'message', 'Escribe tu nombre completo.'); end if;
  v_phone := regexp_replace(coalesce(p_phone, ''), '[^0-9+]', '', 'g');
  if char_length(v_phone) < 8 then return jsonb_build_object('ok', false, 'message', 'Escribe un teléfono o WhatsApp válido.'); end if;
  select timezone into v_tz from public.workspaces where id = c.workspace_id;
  -- El horario debe existir en la agenda de la campaña
  select exists (select 1 from public.minisession_days d,
                   generate_series(d.day + d.start_time, d.day + d.end_time - make_interval(mins => c.slot_minutes), make_interval(mins => c.slot_minutes + c.break_minutes)) ts
                  where d.campaign_id = c.id and ts at time zone v_tz = p_at) into v_ok;
  if not v_ok or p_at <= now() + interval '1 hour' then return jsonb_build_object('ok', false, 'message', 'Ese horario no está disponible. Elige otro.'); end if;
  begin v_headers := current_setting('request.headers', true)::jsonb; exception when others then v_headers := '{}'::jsonb; end;
  v_ip := coalesce(nullif(trim(split_part(coalesce(v_headers->>'x-forwarded-for', v_headers->>'x-real-ip', ''), ',', 1)), ''), 'desconocida');
  if (select count(*) from public.public_inquiry_log where workspace_id = c.workspace_id and ip = v_ip and created_at > now() - interval '1 hour') >= 5 then
    return jsonb_build_object('ok', false, 'message', 'Recibimos muchas solicitudes desde este dispositivo. Intenta más tarde o escríbenos por WhatsApp.');
  end if;
  insert into public.public_inquiry_log(workspace_id, ip) values (c.workspace_id, v_ip);
  perform pg_advisory_xact_lock(hashtext('mini:' || c.id::text || p_at::text));
  if exists (select 1 from public.photo_sessions where minisession_id = c.id and starts_at = p_at and status <> 'canceled') then
    return jsonb_build_object('ok', false, 'message', 'Alguien acaba de reservar ese horario. Elige otro.');
  end if;
  select id into v_cust from public.customers where workspace_id = c.workspace_id and regexp_replace(coalesce(phone, ''), '[^0-9+]', '', 'g') = v_phone limit 1;
  if v_cust is null then
    insert into public.customers(workspace_id, name, phone, source, status) values (c.workspace_id, left(trim(p_name), 120), left(trim(p_phone), 40), 'Mini-sesión: ' || left(c.title, 40), 'active') returning id into v_cust;
  end if;
  insert into public.photo_sessions(workspace_id, customer_id, minisession_id, kind, title, starts_at, ends_at, location, map_url, price, currency_code, client_notes)
    values (c.workspace_id, v_cust, c.id, case when c.kind in ('preboda','boda','quince','familia','maternidad','recien_nacido','infantil','graduacion','producto','corporativo','retrato','evento') then c.kind else 'otro' end,
            left(c.title || ' · ' || trim(p_name), 160), p_at, p_at + make_interval(mins => c.slot_minutes), c.location, c.map_url, c.price, c.currency_code, nullif(left(trim(coalesce(p_notes, '')), 1000), ''))
    returning id into v_id;
  return jsonb_build_object('ok', true);
end $$;
grant execute on function public.public_minisession(text), public.public_minisession_book(text, timestamptz, text, text, text) to anon, authenticated;

-- ---------------------------------------------------------------------
-- Portafolio público
-- ---------------------------------------------------------------------
alter table public.workspaces add column if not exists portfolio_token text unique;
create table public.portfolio_albums (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references public.workspaces(id) on delete cascade,
  title         text not null check (char_length(title) between 2 and 120),
  category      text check (char_length(category) <= 60),
  description   text check (char_length(description) <= 1000),
  sort          int not null default 0,
  is_public     boolean not null default true,
  created_at    timestamptz not null default now(),
  unique (workspace_id, id)
);
create table public.portfolio_photos (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references public.workspaces(id) on delete cascade,
  album_id      uuid not null,
  path          text not null,
  width         int not null check (width between 1 and 4000),
  height        int not null check (height between 1 and 4000),
  sort          int not null default 0,
  created_at    timestamptz not null default now(),
  foreign key (workspace_id, album_id) references public.portfolio_albums(workspace_id, id) on delete cascade
);
create index portfolio_photos_album_idx on public.portfolio_photos(album_id, sort);
create or replace function private.portfolio_photos_limit()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.portfolio_photos where workspace_id = new.workspace_id) >= 300 then
    raise exception 'El portafolio admite hasta 300 fotos. Quita algunas para agregar otras.' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger portfolio_photos_limit before insert on public.portfolio_photos for each row execute function private.portfolio_photos_limit();

create or replace function public.portfolio_public_link(p_ws uuid, p_enable boolean)
returns text language plpgsql security definer set search_path = '' as $$
declare v text;
begin
  if not private.can_write(p_ws, array['owner','admin']::public.member_role[]) or not private.ws_has_module(p_ws, 'portfolio') then
    raise exception 'Solo el propietario o un administrador puede cambiar el enlace público.' using errcode = '42501';
  end if;
  v := case when p_enable then coalesce((select portfolio_token from public.workspaces where id = p_ws), private.random_token(10)) else null end;
  update public.workspaces set portfolio_token = v where id = p_ws;
  return v;
end $$;
create or replace function public.public_portfolio(p_token text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare w public.workspaces;
begin
  select * into w from public.workspaces where portfolio_token = p_token and portfolio_token is not null;
  if not found or not private.ws_public_ok(w.id) or not private.ws_has_module(w.id, 'portfolio') then return null; end if;
  return jsonb_build_object(
    'business', private.public_business(w.id) || jsonb_build_object('brand_color', w.brand_color, 'email', w.contact_email),
    'albums', (select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'title', a.title, 'category', a.category, 'description', a.description,
        'photos', (select coalesce(jsonb_agg(jsonb_build_object('path', p.path, 'w', p.width, 'h', p.height) order by p.sort, p.created_at), '[]') from public.portfolio_photos p where p.album_id = a.id))
        order by a.sort, a.created_at), '[]')
      from public.portfolio_albums a where a.workspace_id = w.id and a.is_public and exists (select 1 from public.portfolio_photos p where p.album_id = a.id)),
    'minisessions', (select coalesce(jsonb_agg(jsonb_build_object('title', c.title, 'token', c.token, 'price', c.price, 'currency', c.currency_code)), '[]')
      from public.minisession_campaigns c where c.workspace_id = w.id and c.is_published and private.ws_has_module(w.id, 'minisessions')
        and exists (select 1 from public.minisession_days d where d.campaign_id = c.id and d.day >= current_date)));
end $$;
create or replace function public.public_portfolio_inquiry(p_token text, p_name text, p_phone text, p_kind text, p_date date, p_message text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare w public.workspaces; v_phone text; v_cust uuid; v_headers jsonb; v_ip text;
begin
  select * into w from public.workspaces where portfolio_token = p_token and portfolio_token is not null;
  if not found or not private.ws_public_ok(w.id) or not private.ws_has_module(w.id, 'portfolio') then return jsonb_build_object('ok', false, 'message', 'Esta página ya no está disponible.'); end if;
  if char_length(trim(coalesce(p_name, ''))) < 3 then return jsonb_build_object('ok', false, 'message', 'Escribe tu nombre completo.'); end if;
  v_phone := regexp_replace(coalesce(p_phone, ''), '[^0-9+]', '', 'g');
  if char_length(v_phone) < 8 then return jsonb_build_object('ok', false, 'message', 'Escribe un teléfono o WhatsApp válido.'); end if;
  begin v_headers := current_setting('request.headers', true)::jsonb; exception when others then v_headers := '{}'::jsonb; end;
  v_ip := coalesce(nullif(trim(split_part(coalesce(v_headers->>'x-forwarded-for', v_headers->>'x-real-ip', ''), ',', 1)), ''), 'desconocida');
  if (select count(*) from public.public_inquiry_log where workspace_id = w.id and ip = v_ip and created_at > now() - interval '1 hour') >= 5
     or (select count(*) from public.public_inquiry_log where workspace_id = w.id and created_at > now() - interval '1 day') >= 60 then
    return jsonb_build_object('ok', false, 'message', 'Recibimos muchas solicitudes. Intenta más tarde o escríbenos por WhatsApp.');
  end if;
  insert into public.public_inquiry_log(workspace_id, ip) values (w.id, v_ip);
  select id into v_cust from public.customers where workspace_id = w.id and regexp_replace(coalesce(phone, ''), '[^0-9+]', '', 'g') = v_phone limit 1;
  if v_cust is null then
    insert into public.customers(workspace_id, name, phone, source, status) values (w.id, left(trim(p_name), 120), left(trim(p_phone), 40), 'Portafolio web', 'lead') returning id into v_cust;
  end if;
  insert into public.customer_activities(workspace_id, customer_id, kind, body, follow_up_on)
    values (w.id, v_cust, 'note', left(concat_ws(E'\n', 'Consulta desde el portafolio web', nullif('Tipo: ' || nullif(trim(coalesce(p_kind, '')), ''), 'Tipo: '),
            case when p_date is not null then 'Fecha: ' || to_char(p_date, 'DD/MM/YYYY') end, nullif(trim(coalesce(p_message, '')), '')), 4000), current_date);
  return jsonb_build_object('ok', true);
end $$;
grant execute on function public.portfolio_public_link(uuid, boolean) to authenticated;
grant execute on function public.public_portfolio(text), public.public_portfolio_inquiry(text, text, text, text, date, text) to anon, authenticated;

-- ---------------------------------------------------------------------
-- Pedidos de impresión desde la galería (módulo opcional)
-- ---------------------------------------------------------------------
alter table public.galleries add column if not exists allow_prints boolean not null default false;
create table public.print_products (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references public.workspaces(id) on delete cascade,
  name          text not null check (char_length(name) between 2 and 80),      -- "8×10 lustre", "Lienzo 16×20"
  price         numeric(12,2) not null check (price >= 0),
  cost          numeric(12,2) not null default 0 check (cost >= 0),
  currency_code char(3) not null default 'NIO' references public.currencies(code),
  is_active     boolean not null default true,
  sort          int not null default 0,
  unique (workspace_id, id)
);
create table public.print_orders (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references public.workspaces(id) on delete cascade,
  number        int not null default 0,
  gallery_id    uuid,
  gallery_title text,
  customer_name text not null check (char_length(customer_name) between 2 and 120),
  phone         text check (char_length(phone) <= 40),
  notes         text check (char_length(notes) <= 1000),
  status        text not null default 'new' check (status in ('new','confirmed','paid','printed','delivered','canceled')),
  currency_code char(3) not null default 'NIO' references public.currencies(code),
  subtotal      numeric(14,2) not null default 0,
  cost_total    numeric(14,2) not null default 0,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (workspace_id, id),
  foreign key (workspace_id, gallery_id) references public.galleries(workspace_id, id) on delete set null (gallery_id)
);
create trigger print_orders_touch before update on public.print_orders for each row execute function private.touch_updated_at();
create table public.print_order_items (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references public.workspaces(id) on delete cascade,
  order_id      uuid not null,
  photo_id      uuid references public.gallery_photos(id) on delete set null,
  file_name     text not null,
  thumb_path    text,
  product_name  text not null,
  unit_price    numeric(12,2) not null,
  unit_cost     numeric(12,2) not null default 0,
  quantity      int not null check (quantity between 1 and 100),
  line_total    numeric(14,2) not null,
  foreign key (workspace_id, order_id) references public.print_orders(workspace_id, id) on delete cascade
);
create index print_order_items_order_idx on public.print_order_items(order_id);
create or replace function private.print_orders_before()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then new.number := private.next_number(new.workspace_id, 'print'); else new.number := old.number; end if;
  new.subtotal := coalesce((select sum(line_total) from public.print_order_items where order_id = new.id), 0);
  new.cost_total := coalesce((select sum(unit_cost * quantity) from public.print_order_items where order_id = new.id), 0);
  return new;
end $$;
create trigger print_orders_before before insert or update on public.print_orders for each row execute function private.print_orders_before();

create or replace function public.public_gallery_prints(p_token text, p_pin text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare g public.galleries;
begin
  select * into g from public.galleries where token = p_token and status = 'published' and expires_at > now();
  if not found or not g.allow_prints or not private.ws_has_module(g.workspace_id, 'print_orders') or (g.pin is not null and g.pin is distinct from p_pin) then return '[]'::jsonb; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'price', p.price, 'currency', p.currency_code) order by p.sort, p.price), '[]')
            from public.print_products p where p.workspace_id = g.workspace_id and p.is_active);
end $$;
create or replace function public.public_gallery_print_order(p_token text, p_pin text, p_name text, p_phone text, p_notes text, p_items jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare g public.galleries; v_order uuid; it jsonb; ph public.gallery_photos; pr public.print_products; v_qty int; v_cur text; v_n int := 0;
begin
  g := private.gallery_open(p_token, p_pin);
  if g.id is null or not g.allow_prints or not private.ws_has_module(g.workspace_id, 'print_orders') then return jsonb_build_object('ok', false, 'message', 'Los pedidos de impresión no están disponibles en esta galería.'); end if;
  if char_length(trim(coalesce(p_name, ''))) < 3 then return jsonb_build_object('ok', false, 'message', 'Escribe tu nombre completo.'); end if;
  if char_length(regexp_replace(coalesce(p_phone, ''), '[^0-9+]', '', 'g')) < 8 then return jsonb_build_object('ok', false, 'message', 'Escribe un teléfono o WhatsApp para coordinar la entrega.'); end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 200 then return jsonb_build_object('ok', false, 'message', 'Agrega al menos una foto al pedido.'); end if;
  if (select count(*) from public.print_orders where gallery_id = g.id and created_at > now() - interval '1 hour') >= 10 then
    return jsonb_build_object('ok', false, 'message', 'Demasiados pedidos seguidos. Intenta más tarde.');
  end if;
  insert into public.print_orders(workspace_id, gallery_id, gallery_title, customer_name, phone, notes)
    values (g.workspace_id, g.id, g.title, left(trim(p_name), 120), left(trim(p_phone), 40), nullif(left(trim(coalesce(p_notes, '')), 1000), '')) returning id into v_order;
  for it in select * from jsonb_array_elements(p_items) loop
    select * into ph from public.gallery_photos where id = (it->>'photo_id')::uuid and gallery_id = g.id;
    select * into pr from public.print_products where id = (it->>'product_id')::uuid and workspace_id = g.workspace_id and is_active;
    v_qty := greatest(1, least(coalesce((it->>'qty')::int, 1), 100));
    if ph.id is null or pr.id is null then raise exception 'Revisa tu pedido: una foto o tamaño ya no está disponible.' using errcode = 'P0001'; end if;
    if v_cur is not null and v_cur <> pr.currency_code then raise exception 'Los tamaños tienen monedas distintas.' using errcode = 'P0001'; end if;
    v_cur := pr.currency_code;
    insert into public.print_order_items(workspace_id, order_id, photo_id, file_name, thumb_path, product_name, unit_price, unit_cost, quantity, line_total)
      values (g.workspace_id, v_order, ph.id, ph.file_name, g.workspace_id || '/' || g.id || '/t/' || ph.id || '.jpg', pr.name, pr.price, pr.cost, v_qty, pr.price * v_qty);
    v_n := v_n + v_qty;
  end loop;
  update public.print_orders set currency_code = v_cur where id = v_order;
  return jsonb_build_object('ok', true, 'items', v_n, 'total', (select subtotal from public.print_orders where id = v_order), 'currency', v_cur);
exception when sqlstate 'P0001' then
  return jsonb_build_object('ok', false, 'message', sqlerrm);
end $$;
grant execute on function public.public_gallery_prints(text, text), public.public_gallery_print_order(text, text, text, text, text, jsonb) to anon, authenticated;

-- ---------------------------------------------------------------------
-- Finanzas y reportes: mini-sesiones reservadas y pedidos de impresión pagados son ventas
-- ---------------------------------------------------------------------
create or replace function private.report_deals(p_ws uuid, p_cur text)
returns table (kind text, id uuid, event_id uuid, customer_id uuid, d date, net numeric, gross numeric, est_cost numeric, retained numeric)
language sql stable security definer set search_path = '' as $$
  with tz as (select timezone from public.workspaces where id = p_ws)
  select 'quote', q.id, q.event_id, q.customer_id, coalesce((q.accepted_at at time zone (select timezone from tz))::date, q.issue_date),
         q.subtotal - least(q.discount_amount, q.subtotal), q.total,
         greatest(q.cost_total, coalesce((select sum(co.cost_actual) from public.catering_orders co where co.quote_id = q.id and co.status <> 'canceled'), 0)), 0::numeric
    from public.quotes q
   where q.workspace_id = p_ws and q.status = 'accepted' and q.currency_code = p_cur
     and not exists (select 1 from public.rentals r where r.quote_id = q.id and r.status in ('reserved','out','returned'))
  union all
  select 'rental', r.id, r.event_id, r.customer_id, (r.starts_at at time zone (select timezone from tz))::date,
         r.subtotal - least(r.discount_amount, r.subtotal) + r.damage_total, r.total + r.damage_total, 0::numeric, r.deposit_retained
    from public.rentals r
   where r.workspace_id = p_ws and r.status in ('reserved','out','returned') and r.currency_code = p_cur
  union all
  select 'booking', b.id, b.event_id, b.customer_id, (b.starts_at at time zone (select timezone from tz))::date,
         b.subtotal - least(b.discount_amount, b.subtotal), b.total, b.cost_total, b.deposit_retained
    from public.bookings b
   where b.workspace_id = p_ws and b.kind = 'event' and b.status in ('confirmed','done') and b.currency_code = p_cur
  union all
  select 'catering', co.id, co.event_id, co.customer_id, (co.service_at at time zone (select timezone from tz))::date,
         co.subtotal - least(co.discount_amount, co.subtotal), co.total, greatest(co.cost_estimated, co.cost_actual), 0::numeric
    from public.catering_orders co
   where co.workspace_id = p_ws and co.quote_id is null and co.status in ('confirmed','production','delivered') and co.currency_code = p_cur
  union all
  select 'tasting', t.id, null::uuid, t.customer_id, (t.scheduled_at at time zone (select timezone from tz))::date, t.price, t.price, 0::numeric, 0::numeric
    from public.tastings t
   where t.workspace_id = p_ws and t.status = 'done' and t.price > 0 and t.currency_code = p_cur
  union all
  select 'minisession', s.id, s.event_id, s.customer_id, (s.starts_at at time zone (select timezone from tz))::date, s.price, s.price, 0::numeric, 0::numeric
    from public.photo_sessions s
   where s.workspace_id = p_ws and s.minisession_id is not null and s.status in ('scheduled','done') and s.price > 0 and s.currency_code = p_cur
  union all
  select 'print', po.id, null::uuid, null::uuid, (po.created_at at time zone (select timezone from tz))::date, po.subtotal, po.subtotal, po.cost_total, 0::numeric
    from public.print_orders po
   where po.workspace_id = p_ws and po.status in ('paid','printed','delivered') and po.currency_code = p_cur;
$$;

-- =====================================================================
-- RLS
-- =====================================================================
do $$
declare t record;
begin
  for t in select * from (values
    ('photo_sessions', array['sessions','minisessions']), ('session_shots', array['sessions','minisessions']), ('session_gear', array['sessions','minisessions']),
    ('minisession_campaigns', array['minisessions']), ('minisession_days', array['minisessions']),
    ('portfolio_albums', array['portfolio']), ('portfolio_photos', array['portfolio']),
    ('print_products', array['print_orders']), ('print_orders', array['print_orders']), ('print_order_items', array['print_orders'])
  ) as x(tbl, modules)
  loop
    execute format('alter table public.%I enable row level security', t.tbl);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t.tbl);
    execute format($p$create policy "miembros leen" on public.%I for select to authenticated
                     using (workspace_id in (select private.user_workspace_ids()))$p$, t.tbl);
    execute format($p$create policy "miembros crean" on public.%I for insert to authenticated
                     with check (private.can_write_any(workspace_id, %L))$p$, t.tbl, t.modules);
    execute format($p$create policy "miembros editan" on public.%I for update to authenticated
                     using (private.can_write_any(workspace_id, %L)) with check (private.can_write_any(workspace_id, %L))$p$, t.tbl, t.modules, t.modules);
    execute format($p$create policy "miembros eliminan" on public.%I for delete to authenticated
                     using (private.can_write_any(workspace_id, %L))$p$, t.tbl, t.modules);
  end loop;
end $$;
revoke all on public.photo_sessions, public.session_shots, public.session_gear, public.minisession_campaigns, public.minisession_days,
  public.portfolio_albums, public.portfolio_photos, public.print_products, public.print_orders, public.print_order_items from anon;
