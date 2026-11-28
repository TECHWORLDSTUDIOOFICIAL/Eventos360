-- =====================================================================
-- Etapa 11: Montajes (decoración, sonido e iluminación, floristería)
--   Orden de montaje por evento, diseño por zonas aprobado por el cliente,
--   lista de carga que aparta inventario, consumibles con costo real,
--   vehículos sin choques, cuadrilla con turnos, avance con fotos,
--   desmontaje con daños y faltantes cobrables.
-- =====================================================================

-- Floristería: "Pedidos" abría los pedidos de catering; usa Montajes.
update public.specialty_modules set module_key = 'installations'
 where specialty_key = 'florist' and module_key = 'orders'
   and not exists (select 1 from public.specialty_modules where specialty_key = 'florist' and module_key = 'installations');

update public.modules set description = 'Montajes y desmontajes: diseño por zonas, lista de carga, cuadrilla, vehículos y fotos del resultado.'
 where key = 'installations';

-- Consumo eléctrico de cada equipo (sonido e iluminación)
alter table public.resources add column power_w int check (power_w between 0 and 100000);

-- ---------------------------------------------------------------------
-- Vehículos
-- ---------------------------------------------------------------------
create table public.vehicles (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references public.workspaces(id) on delete cascade,
  name          text not null check (char_length(name) between 2 and 80),     -- "Camión Hino blanco"
  plate         text check (char_length(plate) <= 20),
  capacity      text check (char_length(capacity) <= 120),                     -- "3 toneladas, caja de 4 m"
  notes         text check (char_length(notes) <= 1000),
  is_active     boolean not null default true,
  created_at    timestamptz not null default now(),
  unique (workspace_id, id)
);

-- ---------------------------------------------------------------------
-- Montajes
--   draft       borrador: no aparta inventario
--   confirmed   confirmado: aparta artículos y vehículos
--   installing  montando (llegó la cuadrilla)
--   installed   montado (listo para el evento)
--   dismantled  desmontado y revisado (libera; daños a mantenimiento)
--   canceled    cancelado
-- ---------------------------------------------------------------------
create table public.installations (
  id                 uuid primary key default gen_random_uuid(),
  workspace_id       uuid not null references public.workspaces(id) on delete cascade,
  number             int not null default 0,
  customer_id        uuid not null,
  event_id           uuid,
  quote_id           uuid,
  title              text not null check (char_length(title) between 2 and 160),
  status             text not null default 'draft' check (status in ('draft','confirmed','installing','installed','dismantled','canceled')),
  venue_name         text check (char_length(venue_name) <= 160),
  venue_address      text check (char_length(venue_address) <= 300),
  map_url            text check (map_url is null or map_url ~* '^https://'),
  venue_contact      text check (char_length(venue_contact) <= 120),
  venue_phone        text check (char_length(venue_phone) <= 40),
  venue_rules        text check (char_length(venue_rules) <= 2000),          -- "no clavos, solo ascensor de carga"
  starts_at          timestamptz not null,       -- salida de bodega (empieza a apartar)
  access_at          timestamptz,                -- entrada al local
  ready_by           timestamptz not null,       -- debe quedar listo
  event_at           timestamptz,                -- inicio del evento
  teardown_at        timestamptz not null,       -- inicio del desmontaje
  ends_at            timestamptz not null,       -- regreso a bodega (deja de apartar)
  setup_minutes      int check (setup_minutes between 0 and 2880),          -- tiempo estimado de montaje
  power_available_w  int check (power_available_w between 0 and 1000000),   -- capacidad eléctrica del local
  soundcheck_at      timestamptz,
  stage_notes        text check (char_length(stage_notes) <= 2000),          -- plano de escenario, rider
  palette            text check (char_length(palette) <= 300),               -- "blanco, dorado y verde olivo"
  design_notes       text check (char_length(design_notes) <= 3000),
  design_token       text not null unique default private.random_token(12),
  design_shared      boolean not null default false,
  design_status      text not null default 'pending' check (design_status in ('pending','approved','changes')),
  design_response    text check (char_length(design_response) <= 2000),
  design_responder   text check (char_length(design_responder) <= 120),
  design_responded_at timestamptz,
  price              numeric(14,2) not null default 0 check (price >= 0),   -- solo si no viene de una cotización (sin IVA)
  currency_code      char(3) not null default 'NIO' references public.currencies(code),
  consumables_cost   numeric(14,2) not null default 0,                       -- calculado
  damage_total       numeric(14,2) not null default 0,                       -- calculado (cargos al cliente)
  started_at         timestamptz,
  finished_at        timestamptz,
  dismantled_at      timestamptz,
  return_notes       text check (char_length(return_notes) <= 2000),
  notes              text check (char_length(notes) <= 2000),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (workspace_id, id),
  foreign key (workspace_id, customer_id) references public.customers(workspace_id, id) on delete no action,
  foreign key (workspace_id, event_id) references public.events(workspace_id, id) on delete set null (event_id),
  foreign key (workspace_id, quote_id) references public.quotes(workspace_id, id) on delete set null (quote_id),
  check (ready_by > starts_at and teardown_at >= ready_by and ends_at > teardown_at and ends_at <= starts_at + interval '30 days'),
  check (access_at is null or (access_at >= starts_at and access_at < ready_by)),
  check (event_at is null or (event_at >= ready_by and event_at <= teardown_at))
);
create index installations_ws_idx on public.installations(workspace_id, starts_at);
create index installations_hold_idx on public.installations(workspace_id, status) where status in ('confirmed','installing','installed');
create index installations_quote_idx on public.installations(quote_id) where quote_id is not null;
create trigger installations_touch before update on public.installations for each row execute function private.touch_updated_at();

create table public.installation_zones (
  id               uuid primary key default gen_random_uuid(),
  workspace_id     uuid not null references public.workspaces(id) on delete cascade,
  installation_id  uuid not null,
  name             text not null check (char_length(name) between 1 and 80),   -- Entrada, Mesa principal, Photobooth…
  notes            text check (char_length(notes) <= 1000),
  done             boolean not null default false,                              -- zona terminada el día del montaje
  sort             int not null default 0,
  unique (workspace_id, id),
  foreign key (workspace_id, installation_id) references public.installations(workspace_id, id) on delete cascade
);
create index installation_zones_idx on public.installation_zones(installation_id, sort);

create table public.installation_items (
  id               uuid primary key default gen_random_uuid(),
  workspace_id     uuid not null references public.workspaces(id) on delete cascade,
  installation_id  uuid not null,
  zone_id          uuid,
  resource_id      uuid,                         -- null = artículo sin inventario o consumible
  kind             text not null default 'item' check (kind in ('item','consumable')),
  label            text not null check (char_length(label) between 1 and 200),
  quantity         int not null default 1 check (quantity between 1 and 1000000),
  unit_cost        numeric(12,2) not null default 0 check (unit_cost >= 0),   -- consumibles: lo que costó cada unidad
  line_cost        numeric(14,2) generated always as (round(quantity * unit_cost, 2)) stored,
  loaded           boolean not null default false,
  installed        boolean not null default false,
  returned_ok      int check (returned_ok >= 0),
  damaged_qty      int not null default 0 check (damaged_qty >= 0),
  lost_qty         int not null default 0 check (lost_qty >= 0),
  damage_charge    numeric(14,2) not null default 0 check (damage_charge >= 0),
  check_notes      text check (char_length(check_notes) <= 500),
  sort             int not null default 0,
  unique (workspace_id, id),
  check (kind = 'item' or resource_id is null),
  check (coalesce(returned_ok, 0) + damaged_qty + lost_qty <= quantity),
  foreign key (workspace_id, installation_id) references public.installations(workspace_id, id) on delete cascade,
  foreign key (workspace_id, zone_id) references public.installation_zones(workspace_id, id) on delete set null (zone_id),
  foreign key (workspace_id, resource_id) references public.resources(workspace_id, id) on delete no action
);
create index installation_items_idx on public.installation_items(installation_id, sort);
create index installation_items_resource_idx on public.installation_items(resource_id) where resource_id is not null;

create table public.installation_photos (
  id               uuid primary key default gen_random_uuid(),
  workspace_id     uuid not null references public.workspaces(id) on delete cascade,
  installation_id  uuid not null,
  zone_id          uuid,
  kind             text not null check (kind in ('reference','progress','final')),
  path             text not null,
  width            int not null check (width between 1 and 4000),
  height           int not null check (height between 1 and 4000),
  caption          text check (char_length(caption) <= 200),
  created_by       uuid references public.profiles(id) on delete set null,
  created_at       timestamptz not null default now(),
  foreign key (workspace_id, installation_id) references public.installations(workspace_id, id) on delete cascade,
  foreign key (workspace_id, zone_id) references public.installation_zones(workspace_id, id) on delete set null (zone_id)
);
create index installation_photos_idx on public.installation_photos(installation_id, kind, created_at);

create table public.installation_notes (
  id               uuid primary key default gen_random_uuid(),
  workspace_id     uuid not null references public.workspaces(id) on delete cascade,
  installation_id  uuid not null,
  kind             text not null default 'note' check (kind in ('note','incident')),
  body             text not null check (char_length(body) between 1 and 2000),
  resolved         boolean not null default false,
  created_by       uuid references public.profiles(id) on delete set null,
  created_at       timestamptz not null default now(),
  foreign key (workspace_id, installation_id) references public.installations(workspace_id, id) on delete cascade
);
create index installation_notes_idx on public.installation_notes(installation_id, created_at);

create table public.installation_vehicles (
  id               uuid primary key default gen_random_uuid(),
  workspace_id     uuid not null references public.workspaces(id) on delete cascade,
  installation_id  uuid not null,
  vehicle_id       uuid not null,
  driver           text check (char_length(driver) <= 120),
  out_at           timestamptz not null,
  back_at          timestamptz not null,
  unique (installation_id, vehicle_id),
  check (back_at > out_at),
  foreign key (workspace_id, installation_id) references public.installations(workspace_id, id) on delete cascade,
  foreign key (workspace_id, vehicle_id) references public.vehicles(workspace_id, id) on delete cascade
);
create index installation_vehicles_idx on public.installation_vehicles(vehicle_id, out_at);

-- Turnos de la cuadrilla ligados al montaje
alter table public.shifts add column installation_id uuid,
  add constraint shifts_installation_fk foreign key (workspace_id, installation_id)
    references public.installations(workspace_id, id) on delete set null (installation_id);
create index shifts_installation_idx on public.shifts(installation_id) where installation_id is not null;

-- =====================================================================
-- Disponibilidad: los montajes confirmados apartan inventario igual que el alquiler
-- =====================================================================
create or replace function private.install_hold(p_status text, p_starts timestamptz, p_ends timestamptz)
returns tstzrange language sql stable set search_path = '' as $$
  -- Si ya se montó y pasó la hora de regreso sin desmontar, sigue apartado hasta que vuelva.
  select case when p_status in ('installing','installed') and p_ends <= now() then tstzrange(p_starts, null, '[)')
              else tstzrange(p_starts, p_ends, '[)') end;
$$;

create or replace function private.resource_peak(p_resource uuid, p_from timestamptz, p_to timestamptz, p_exclude uuid default null)
returns int language sql stable security definer set search_path = '' as $$
  with rel as (
    select i.quantity, private.rental_hold(r.status, r.starts_at, r.ends_at) as rg
    from public.rental_items i
    join public.rentals r on r.id = i.rental_id
    where i.resource_id = p_resource and r.status in ('reserved','out')
      and (p_exclude is null or r.id <> p_exclude)
      and private.rental_hold(r.status, r.starts_at, r.ends_at) && tstzrange(p_from, p_to, '[)')
    union all
    select i.quantity, private.install_hold(n.status, n.starts_at, n.ends_at)
    from public.installation_items i
    join public.installations n on n.id = i.installation_id
    where i.resource_id = p_resource and n.status in ('confirmed','installing','installed')
      and (p_exclude is null or n.id <> p_exclude)
      and private.install_hold(n.status, n.starts_at, n.ends_at) && tstzrange(p_from, p_to, '[)')
  ), pts as (
    select p_from as p
    union select lower(rg) from rel where lower(rg) > p_from and lower(rg) < p_to
  )
  select coalesce(max((select coalesce(sum(rel.quantity), 0) from rel where rel.rg @> pts.p)), 0)::int from pts;
$$;

create or replace function private.check_installation_stock(p_inst uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v public.installations; r record; v_avail int;
begin
  select * into v from public.installations where id = p_inst;
  if not found or v.status not in ('confirmed','installing','installed') then return; end if;
  for r in
    select i.resource_id, sum(i.quantity)::int as qty
    from public.installation_items i where i.installation_id = p_inst and i.resource_id is not null
    group by i.resource_id order by i.resource_id
  loop
    perform pg_advisory_xact_lock(hashtextextended('e360-resource-' || r.resource_id::text, 0));
    v_avail := private.resource_available(r.resource_id, v.starts_at, v.ends_at, p_inst);
    if r.qty > v_avail then
      raise exception 'No hay suficientes "%" para ese montaje: pides %, disponibles %.',
        (select name from public.resources where id = r.resource_id), r.qty, greatest(v_avail, 0)
        using errcode = 'P0001', hint = 'stock_unavailable';
    end if;
  end loop;
end $$;

-- =====================================================================
-- Reglas
-- =====================================================================
create or replace function private.installations_before()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_returning boolean := coalesce(current_setting('eventos360.returning', true) = 'on', false);
        v_design boolean := coalesce(current_setting('eventos360.design', true) = 'on', false);
begin
  if tg_op = 'INSERT' then
    new.number := private.next_number(new.workspace_id, 'install');
    if new.status not in ('draft','confirmed') then new.status := 'draft'; end if;
    new.started_at := null; new.finished_at := null; new.dismantled_at := null;
    new.design_status := 'pending'; new.design_response := null; new.design_responder := null; new.design_responded_at := null;
  else
    new.number := old.number; new.design_token := old.design_token;
    if new.status <> old.status then
      if not (
        (old.status = 'draft'      and new.status in ('confirmed','canceled')) or
        (old.status = 'confirmed'  and new.status in ('draft','installing','canceled')) or
        (old.status = 'installing' and new.status in ('confirmed','installed')) or
        (old.status = 'installed'  and new.status = 'installing') or
        (old.status = 'installed'  and new.status = 'dismantled' and v_returning) or
        (old.status = 'canceled'   and new.status = 'draft')
      ) then
        if new.status = 'dismantled' then
          raise exception 'Para cerrar el montaje registra el desmontaje (revisión de artículos).' using errcode = 'P0001';
        end if;
        raise exception 'No se puede pasar de "%" a "%".', old.status, new.status using errcode = 'P0001';
      end if;
    end if;
    if new.status = 'installing' and old.status = 'confirmed' then new.started_at := now();
    elsif new.status in ('draft','confirmed','canceled') then new.started_at := null;
    else new.started_at := old.started_at; end if;
    if new.status = 'installed' and old.status = 'installing' then new.finished_at := now();
    elsif new.status in ('draft','confirmed','canceled','installing') then new.finished_at := null;
    else new.finished_at := old.finished_at; end if;
    if new.status = 'dismantled' and old.status <> 'dismantled' then new.dismantled_at := now(); else new.dismantled_at := old.dismantled_at; end if;
    if old.status = 'dismantled' and (new.starts_at, new.ends_at, new.customer_id, new.currency_code, new.price) is distinct from (old.starts_at, old.ends_at, old.customer_id, old.currency_code, old.price) then
      raise exception 'El montaje ya está cerrado: no se pueden cambiar fechas, cliente ni precio.' using errcode = 'P0001';
    end if;
    -- La respuesta del cliente solo la escribe la página pública; el negocio solo puede volver a "pendiente" (reenviar).
    if not v_design then
      if new.design_status <> old.design_status and new.design_status <> 'pending' then new.design_status := old.design_status; end if;
      new.design_response := case when new.design_status = 'pending' and old.design_status <> 'pending' then null else old.design_response end;
      new.design_responder := case when new.design_status = 'pending' and old.design_status <> 'pending' then null else old.design_responder end;
      new.design_responded_at := case when new.design_status = 'pending' and old.design_status <> 'pending' then null else old.design_responded_at end;
    end if;
  end if;
  select coalesce(sum(line_cost) filter (where kind = 'consumable'), 0), coalesce(sum(damage_charge), 0)
    into new.consumables_cost, new.damage_total
    from public.installation_items where installation_id = new.id;
  return new;
end $$;
create trigger installations_before before insert or update on public.installations for each row execute function private.installations_before();

create or replace function private.installations_after()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status in ('confirmed','installing','installed') and (tg_op = 'INSERT' or new.status <> old.status
      or new.starts_at <> old.starts_at or new.ends_at <> old.ends_at) then
    perform private.check_installation_stock(new.id);
  end if;
  -- Los vehículos siguen las horas de salida y regreso si no se ajustaron a mano
  if tg_op = 'UPDATE' and (new.starts_at, new.ends_at) is distinct from (old.starts_at, old.ends_at) then
    update public.installation_vehicles set out_at = new.starts_at, back_at = new.ends_at
     where installation_id = new.id and out_at = old.starts_at and back_at = old.ends_at;
  end if;
  return null;
end $$;
create trigger installations_after after insert or update on public.installations for each row execute function private.installations_after();

create or replace function private.installation_items_before()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_status text; v_returning boolean := coalesce(current_setting('eventos360.returning', true) = 'on', false);
begin
  select status into v_status from public.installations where id = coalesce(new.installation_id, old.installation_id);
  if tg_op = 'DELETE' then
    if v_status = 'dismantled' and exists (select 1 from public.workspaces where id = old.workspace_id) then
      raise exception 'El montaje ya está cerrado: no se pueden quitar artículos.' using errcode = 'P0001';
    end if;
    return old;
  end if;
  if not v_returning then
    if tg_op = 'INSERT' then
      new.returned_ok := null; new.damaged_qty := 0; new.lost_qty := 0; new.damage_charge := 0; new.check_notes := null;
    else
      new.returned_ok := old.returned_ok; new.damaged_qty := old.damaged_qty; new.lost_qty := old.lost_qty;
      new.damage_charge := old.damage_charge; new.check_notes := old.check_notes;
    end if;
    if v_status = 'dismantled' and (tg_op = 'INSERT' or (new.quantity, new.resource_id, new.unit_cost, new.kind) is distinct from (old.quantity, old.resource_id, old.unit_cost, old.kind)) then
      raise exception 'El montaje ya está cerrado: no se pueden cambiar los artículos.' using errcode = 'P0001';
    end if;
  end if;
  if new.kind = 'consumable' then new.resource_id := null; new.loaded := coalesce(new.loaded, false); end if;
  if tg_op = 'UPDATE' then new.installation_id := old.installation_id; end if;
  return new;
end $$;
create trigger installation_items_before before insert or update or delete on public.installation_items for each row execute function private.installation_items_before();

create or replace function private.installation_items_after()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' and not exists (select 1 from public.installations where id = old.installation_id) then return null; end if;
  update public.installations set updated_at = now() where id = coalesce(new.installation_id, old.installation_id);   -- recalcula costos
  if tg_op <> 'DELETE' and new.resource_id is not null
     and coalesce(current_setting('eventos360.returning', true) = 'on', false) = false
     and (tg_op = 'INSERT' or new.quantity <> old.quantity or new.resource_id is distinct from old.resource_id) then
    perform private.check_installation_stock(new.installation_id);
  end if;
  return null;
end $$;
create trigger installation_items_after after insert or update or delete on public.installation_items for each row execute function private.installation_items_after();

-- Vehículos: uno no puede estar en dos montajes a la vez
create or replace function private.installation_vehicles_before()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_other record;
begin
  if tg_op = 'UPDATE' then new.installation_id := old.installation_id; end if;
  perform pg_advisory_xact_lock(hashtextextended('e360-vehicle-' || new.vehicle_id::text, 0));
  select n.number, n.title into v_other
    from public.installation_vehicles x join public.installations n on n.id = x.installation_id
   where x.vehicle_id = new.vehicle_id and x.id <> new.id and n.status not in ('canceled','dismantled')
     and tstzrange(x.out_at, x.back_at, '[)') && tstzrange(new.out_at, new.back_at, '[)')
   limit 1;
  if found then
    raise exception '"%" ya está ocupado en MON-% (%) a esa hora.', (select name from public.vehicles where id = new.vehicle_id),
      lpad(v_other.number::text, 4, '0'), v_other.title using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger installation_vehicles_before before insert or update on public.installation_vehicles for each row execute function private.installation_vehicles_before();

create or replace function private.installation_photos_limit()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.installation_photos where installation_id = new.installation_id) >= 200 then
    raise exception 'Un montaje admite hasta 200 fotos.' using errcode = 'P0001';
  end if;
  new.created_by := coalesce(new.created_by, (select auth.uid()));
  return new;
end $$;
create trigger installation_photos_limit before insert on public.installation_photos for each row execute function private.installation_photos_limit();

create or replace function private.installation_notes_before()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then new.created_by := coalesce(new.created_by, (select auth.uid())); new.created_at := now();
  else new.created_by := old.created_by; new.created_at := old.created_at; new.installation_id := old.installation_id; end if;
  return new;
end $$;
create trigger installation_notes_before before insert or update on public.installation_notes for each row execute function private.installation_notes_before();

-- =====================================================================
-- RLS
-- =====================================================================
do $$
declare t text;
begin
  foreach t in array array['vehicles','installations','installation_zones','installation_items','installation_photos','installation_notes','installation_vehicles'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format($p$create policy "miembros leen" on public.%I for select to authenticated
                     using (workspace_id in (select private.user_workspace_ids()))$p$, t);
    execute format($p$create policy "miembros crean" on public.%I for insert to authenticated
                     with check (private.can_write_any(workspace_id, array['installations']))$p$, t);
    execute format($p$create policy "miembros editan" on public.%I for update to authenticated
                     using (private.can_write_any(workspace_id, array['installations'])) with check (private.can_write_any(workspace_id, array['installations']))$p$, t);
    execute format($p$create policy "miembros eliminan" on public.%I for delete to authenticated
                     using (private.can_write_any(workspace_id, array['installations']))$p$, t);
  end loop;
end $$;
-- Un montaje ya empezado es historial: se cancela, no se borra.
drop policy "miembros eliminan" on public.installations;
create policy "miembros eliminan" on public.installations for delete to authenticated
  using (private.can_write_module(workspace_id, 'installations') and status in ('draft','canceled'));

-- =====================================================================
-- Acciones
-- =====================================================================
-- Desmontaje: revisa cada artículo del inventario, cierra el montaje y manda lo dañado o perdido a mantenimiento.
create or replace function public.installation_register_return(p_inst uuid, p_items jsonb, p_notes text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v public.installations; it public.installation_items; e jsonb; v_dmg int; v_lost int; v_charge numeric;
begin
  select * into v from public.installations where id = p_inst for update;
  if not found or not private.can_write_module(v.workspace_id, 'installations') then raise exception 'No autorizado' using errcode = '42501'; end if;
  if v.status <> 'installed' then raise exception 'Solo se registra el desmontaje de un montaje terminado.' using errcode = 'P0001'; end if;
  perform set_config('eventos360.returning', 'on', true);
  for it in select * from public.installation_items where installation_id = p_inst and kind = 'item' loop
    e := null;
    select x.value into e from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) as x(value) where x.value->>'id' = it.id::text limit 1;
    v_dmg := greatest(coalesce((e->>'damaged')::int, 0), 0);
    v_lost := greatest(coalesce((e->>'lost')::int, 0), 0);
    v_charge := greatest(coalesce((e->>'charge')::numeric, 0), 0);
    if v_dmg + v_lost > it.quantity then
      raise exception 'En "%" los dañados y perdidos superan la cantidad llevada.', it.label using errcode = 'P0001';
    end if;
    update public.installation_items set returned_ok = it.quantity - v_dmg - v_lost, damaged_qty = v_dmg, lost_qty = v_lost,
      damage_charge = round(v_charge, 2), check_notes = nullif(left(trim(coalesce(e->>'notes', '')), 500), '') where id = it.id;
    if it.resource_id is not null and v_dmg > 0 then
      insert into public.maintenance_records(workspace_id, resource_id, kind, quantity, description, currency_code)
      values (v.workspace_id, it.resource_id, 'damaged', v_dmg,
              'Dañado en el montaje MON-' || lpad(v.number::text, 4, '0') || coalesce(': ' || nullif(trim(e->>'notes'), ''), ''), v.currency_code);
    end if;
    if it.resource_id is not null and v_lost > 0 then
      insert into public.maintenance_records(workspace_id, resource_id, kind, quantity, description, currency_code)
      values (v.workspace_id, it.resource_id, 'lost', v_lost,
              'Faltante en el montaje MON-' || lpad(v.number::text, 4, '0') || coalesce(': ' || nullif(trim(e->>'notes'), ''), ''), v.currency_code);
    end if;
  end loop;
  update public.installations set status = 'dismantled', return_notes = nullif(left(trim(coalesce(p_notes, '')), 2000), '') where id = p_inst;
  perform set_config('eventos360.returning', 'off', true);
  insert into public.audit_logs(workspace_id, actor_id, action, entity, entity_id)
  values (v.workspace_id, (select auth.uid()), 'installation.dismantled', 'installation', p_inst::text);
end $$;
revoke execute on function public.installation_register_return(uuid, jsonb, text) from public, anon;
grant execute on function public.installation_register_return(uuid, jsonb, text) to authenticated;

-- Página pública del diseño: el cliente ve zonas, fotos de referencia y artículos (sin precios) y aprueba o pide cambios.
create or replace function public.public_installation_design(p_token text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare n public.installations;
begin
  if p_token is null or char_length(p_token) < 12 then return null; end if;
  select * into n from public.installations where design_token = p_token and design_shared and status <> 'canceled';
  if not found or not private.ws_public_ok(n.workspace_id) or not private.ws_has_module(n.workspace_id, 'installations') then return null; end if;
  return jsonb_build_object(
    'business', private.public_business(n.workspace_id) || jsonb_build_object('brand_color', (select brand_color from public.workspaces where id = n.workspace_id)),
    'customer', split_part((select name from public.customers where id = n.customer_id), ' ', 1),
    'installation', jsonb_build_object('title', n.title, 'venue', n.venue_name, 'event_at', n.event_at, 'ready_by', n.ready_by,
      'palette', n.palette, 'notes', n.design_notes, 'status', n.design_status, 'response', n.design_response,
      'responder', n.design_responder, 'responded_at', n.design_responded_at),
    'zones', (select coalesce(jsonb_agg(jsonb_build_object('id', z.id, 'name', z.name, 'notes', z.notes,
        'items', (select coalesce(jsonb_agg(jsonb_build_object('label', i.label, 'qty', i.quantity) order by i.sort, i.label), '[]')
                    from public.installation_items i where i.zone_id = z.id)) order by z.sort, z.name), '[]')
      from public.installation_zones z where z.installation_id = n.id),
    'photos', (select coalesce(jsonb_agg(jsonb_build_object('path', p.path, 'w', p.width, 'h', p.height, 'zone', p.zone_id, 'caption', p.caption) order by p.created_at), '[]')
      from public.installation_photos p where p.installation_id = n.id and p.kind = 'reference'));
end $$;

create or replace function public.public_installation_design_respond(p_token text, p_approve boolean, p_name text, p_comment text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare n public.installations; v_headers jsonb; v_ip text;
begin
  select * into n from public.installations where design_token = p_token and p_token is not null and design_shared and status <> 'canceled';
  if not found or not private.ws_public_ok(n.workspace_id) or not private.ws_has_module(n.workspace_id, 'installations') then
    return jsonb_build_object('ok', false, 'message', 'Esta página ya no está disponible.');
  end if;
  if n.status in ('installing','installed','dismantled') then
    return jsonb_build_object('ok', false, 'message', 'El montaje ya empezó: para cambios escribe directamente al negocio.');
  end if;
  if char_length(trim(coalesce(p_name, ''))) < 3 then return jsonb_build_object('ok', false, 'message', 'Escribe tu nombre.'); end if;
  if not p_approve and char_length(trim(coalesce(p_comment, ''))) < 5 then
    return jsonb_build_object('ok', false, 'message', 'Cuéntanos qué te gustaría cambiar.');
  end if;
  begin v_headers := current_setting('request.headers', true)::jsonb; exception when others then v_headers := '{}'::jsonb; end;
  v_ip := coalesce(nullif(trim(split_part(coalesce(v_headers->>'x-forwarded-for', v_headers->>'x-real-ip', ''), ',', 1)), ''), 'desconocida');
  if (select count(*) from public.public_inquiry_log where workspace_id = n.workspace_id and ip = v_ip and created_at > now() - interval '1 hour') >= 10 then
    return jsonb_build_object('ok', false, 'message', 'Demasiados envíos seguidos. Intenta más tarde.');
  end if;
  insert into public.public_inquiry_log(workspace_id, ip) values (n.workspace_id, v_ip);
  perform set_config('eventos360.design', 'on', true);
  update public.installations set design_status = case when p_approve then 'approved' else 'changes' end,
    design_response = nullif(left(trim(coalesce(p_comment, '')), 2000), ''), design_responder = left(trim(p_name), 120), design_responded_at = now()
   where id = n.id;
  perform set_config('eventos360.design', 'off', true);
  insert into public.customer_activities(workspace_id, customer_id, kind, body)
    values (n.workspace_id, n.customer_id, 'note', left(concat_ws(E'\n',
      case when p_approve then 'Aprobó el diseño del montaje ' else 'Pidió cambios al diseño del montaje ' end || 'MON-' || lpad(n.number::text, 4, '0') || ' (' || trim(p_name) || ')',
      nullif(trim(coalesce(p_comment, '')), '')), 4000));
  return jsonb_build_object('ok', true);
end $$;
grant execute on function public.public_installation_design(text), public.public_installation_design_respond(text, boolean, text, text) to anon, authenticated;

-- Portal del trabajador: mostrar el montaje del turno
create or replace function public.public_worker(p_token text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare w public.workers; v_tz text;
begin
  if p_token is null or char_length(p_token) < 12 then return null; end if;
  select * into w from public.workers where portal_token = p_token;
  if not found or not w.is_active or not private.ws_public_ok(w.workspace_id) or not private.ws_has_module(w.workspace_id, 'shifts') then return null; end if;
  select timezone into v_tz from public.workspaces where id = w.workspace_id;
  return jsonb_build_object(
    'business', private.public_business(w.workspace_id),
    'worker', jsonb_build_object('name', split_part(w.full_name, ' ', 1)),
    'timezone', v_tz,
    'shifts', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', a.id, 'status', a.status, 'position', s.position, 'starts_at', s.starts_at, 'ends_at', s.ends_at,
        'location', coalesce(s.location, n.venue_name, e.venue_name, r.delivery_address, (select v.name from public.venues v where v.id = b.venue_id)),
        'address', coalesce(n.venue_address, e.venue_address), 'map_url', coalesce(n.map_url, e.venue_map_url),
        'event', coalesce(e.name, n.title, r.title, b.title), 'instructions', s.instructions,
        'pay', a.pay_amount, 'currency', a.currency_code, 'paid', a.payout_id is not null)
        order by s.starts_at), '[]')
      from public.shift_assignments a join public.shifts s on s.id = a.shift_id left join public.events e on e.id = s.event_id
      left join public.rentals r on r.id = s.rental_id left join public.bookings b on b.id = s.booking_id
      left join public.installations n on n.id = s.installation_id
     where a.worker_id = w.id and s.ends_at > now() - interval '30 days' and s.starts_at < now() + interval '120 days')
  );
end $$;

-- =====================================================================
-- Finanzas y reportes
--   Montaje con cotización: la venta es la cotización; su costo es el mayor entre lo
--   estimado y lo real (catering + consumibles). Montaje sin cotización: su precio es la
--   venta y los consumibles su costo. Los cargos por daños siempre son venta.
-- =====================================================================
create or replace function private.report_deals(p_ws uuid, p_cur text)
returns table (kind text, id uuid, event_id uuid, customer_id uuid, d date, net numeric, gross numeric, est_cost numeric, retained numeric)
language sql stable security definer set search_path = '' as $$
  with tz as (select timezone from public.workspaces where id = p_ws)
  select 'quote', q.id, q.event_id, q.customer_id, coalesce((q.accepted_at at time zone (select timezone from tz))::date, q.issue_date),
         q.subtotal - least(q.discount_amount, q.subtotal), q.total,
         greatest(q.cost_total,
                  coalesce((select sum(co.cost_actual) from public.catering_orders co where co.quote_id = q.id and co.status <> 'canceled'), 0)
                + coalesce((select sum(n.consumables_cost) from public.installations n where n.quote_id = q.id and n.status <> 'canceled'), 0)), 0::numeric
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
   where po.workspace_id = p_ws and po.status in ('paid','printed','delivered') and po.currency_code = p_cur
  union all
  select 'installation', n.id, n.event_id, n.customer_id, (n.ready_by at time zone (select timezone from tz))::date,
         (case when n.quote_id is null then n.price else 0 end) + n.damage_total,
         (case when n.quote_id is null then n.price else 0 end) + n.damage_total,
         case when n.quote_id is null then n.consumables_cost else 0 end, 0::numeric
    from public.installations n
   where n.workspace_id = p_ws and n.status in ('confirmed','installing','installed','dismantled') and n.currency_code = p_cur
     and ((n.quote_id is null and (n.price > 0 or n.consumables_cost > 0)) or n.damage_total > 0);
$$;
