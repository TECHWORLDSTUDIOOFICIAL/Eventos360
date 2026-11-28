-- =====================================================================
-- Etapa 12: Vestuario (alquiler de trajes y vestidos)
--   Pruebas con el cliente, medidas, ajustes de sastrería con costo real,
--   talla y color en el inventario, y tiempo de limpieza entre alquileres.
-- =====================================================================

insert into public.modules(key, name, kinds, default_kinds, required_feature, sort)
  values ('fittings', 'Pruebas y ajustes', '{business}', '{}', null, 184) on conflict (key) do nothing;
update public.modules set description = 'Pruebas con el cliente, medidas y ajustes de sastrería con su costo.' where key = 'fittings';

-- Vestuario usaba "Sesiones" (de fotografía) como "Pruebas": pasa a su propio módulo.
update public.specialty_modules set module_key = 'fittings', label_override = 'Pruebas y ajustes'
 where specialty_key = 'attire' and module_key = 'sessions'
   and not exists (select 1 from public.specialty_modules where specialty_key = 'attire' and module_key = 'fittings');

-- Inventario: talla, color y tiempo de preparación entre usos (limpieza, planchado, revisión)
alter table public.resources
  add column size text check (char_length(size) <= 20),
  add column color text check (char_length(color) <= 40),
  add column turnaround_hours int not null default 0 check (turnaround_hours between 0 and 720);

-- ---------------------------------------------------------------------
-- Medidas del cliente (una ficha por persona: novio, padrinos, damas…)
-- ---------------------------------------------------------------------
create table public.customer_measurements (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references public.workspaces(id) on delete cascade,
  customer_id   uuid not null,
  person        text not null check (char_length(person) between 1 and 80),
  profile       text not null default 'caballero' check (profile in ('dama','caballero','nino')),
  measures      jsonb not null default '{}' check (jsonb_typeof(measures) = 'object'),
  taken_on      date not null default current_date,
  notes         text check (char_length(notes) <= 1000),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (workspace_id, id),
  foreign key (workspace_id, customer_id) references public.customers(workspace_id, id) on delete cascade
);
create index customer_measurements_idx on public.customer_measurements(customer_id);
create trigger customer_measurements_touch before update on public.customer_measurements for each row execute function private.touch_updated_at();

-- ---------------------------------------------------------------------
-- Pruebas (citas del cliente en la tienda)
-- ---------------------------------------------------------------------
create table public.fittings (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references public.workspaces(id) on delete cascade,
  customer_id   uuid not null,
  rental_id     uuid,
  kind          text not null default 'first' check (kind in ('first','adjust','final')),
  status        text not null default 'scheduled' check (status in ('scheduled','done','canceled','no_show')),
  starts_at     timestamptz not null,
  ends_at       timestamptz not null,
  notes         text check (char_length(notes) <= 2000),
  created_at    timestamptz not null default now(),
  unique (workspace_id, id),
  check (ends_at > starts_at and ends_at <= starts_at + interval '8 hours'),
  foreign key (workspace_id, customer_id) references public.customers(workspace_id, id) on delete cascade,
  foreign key (workspace_id, rental_id) references public.rentals(workspace_id, id) on delete set null (rental_id)
);
create index fittings_ws_idx on public.fittings(workspace_id, starts_at);
create index fittings_rental_idx on public.fittings(rental_id) where rental_id is not null;

-- ---------------------------------------------------------------------
-- Ajustes de sastrería (ruedo, cintura, mangas…) con su costo real
-- ---------------------------------------------------------------------
create table public.fitting_adjustments (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references public.workspaces(id) on delete cascade,
  customer_id   uuid not null,
  rental_id     uuid,
  fitting_id    uuid,
  resource_id   uuid,
  garment       text not null check (char_length(garment) between 1 and 160),
  description   text not null check (char_length(description) between 1 and 500),
  assignee      text check (char_length(assignee) <= 120),          -- sastre o modista
  due_on        date,
  status        text not null default 'pending' check (status in ('pending','in_progress','done')),
  cost          numeric(12,2) not null default 0 check (cost >= 0),  -- lo que cuesta hacerlo (sastre, materiales)
  currency_code char(3) not null default 'NIO' references public.currencies(code),
  done_at       timestamptz,
  created_at    timestamptz not null default now(),
  unique (workspace_id, id),
  foreign key (workspace_id, customer_id) references public.customers(workspace_id, id) on delete cascade,
  foreign key (workspace_id, rental_id) references public.rentals(workspace_id, id) on delete set null (rental_id),
  foreign key (workspace_id, fitting_id) references public.fittings(workspace_id, id) on delete set null (fitting_id),
  foreign key (workspace_id, resource_id) references public.resources(workspace_id, id) on delete set null (resource_id)
);
create index fitting_adjustments_ws_idx on public.fitting_adjustments(workspace_id, status, due_on);
create index fitting_adjustments_rental_idx on public.fitting_adjustments(rental_id) where rental_id is not null;

create or replace function private.fitting_adjustments_before()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- Ligado a una reservación: mismo cliente y misma moneda que la reservación
  if new.rental_id is not null then
    select customer_id, currency_code into new.customer_id, new.currency_code from public.rentals where id = new.rental_id;
  end if;
  if new.status = 'done' and (tg_op = 'INSERT' or old.status <> 'done') then new.done_at := now();
  elsif new.status <> 'done' then new.done_at := null;
  else new.done_at := old.done_at; end if;
  return new;
end $$;
create trigger fitting_adjustments_before before insert or update on public.fitting_adjustments for each row execute function private.fitting_adjustments_before();

create or replace function private.fittings_before()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.rental_id is not null and (select customer_id from public.rentals where id = new.rental_id) <> new.customer_id then
    raise exception 'La reservación elegida es de otro cliente.' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger fittings_before before insert or update on public.fittings for each row execute function private.fittings_before();

-- =====================================================================
-- Disponibilidad: después de un alquiler o montaje, la prenda/artículo
-- sigue ocupado su tiempo de preparación (limpieza, planchado, revisión).
-- =====================================================================
create or replace function private.resource_peak(p_resource uuid, p_from timestamptz, p_to timestamptz, p_exclude uuid default null)
returns int language sql stable security definer set search_path = '' as $$
  with t as (select make_interval(hours => coalesce((select turnaround_hours from public.resources where id = p_resource), 0)) as gap),
  base as (
    select i.quantity, private.rental_hold(r.status, r.starts_at, r.ends_at) as rg
    from public.rental_items i
    join public.rentals r on r.id = i.rental_id
    where i.resource_id = p_resource and r.status in ('reserved','out')
      and (p_exclude is null or r.id <> p_exclude)
    union all
    select i.quantity, private.install_hold(n.status, n.starts_at, n.ends_at)
    from public.installation_items i
    join public.installations n on n.id = i.installation_id
    where i.resource_id = p_resource and n.status in ('confirmed','installing','installed')
      and (p_exclude is null or n.id <> p_exclude)
  ), rel as (
    select b.quantity, case when upper_inf(b.rg) then b.rg else tstzrange(lower(b.rg), upper(b.rg) + (select gap from t), '[)') end as rg
    from base b
  ), hit as (
    select * from rel where rel.rg && tstzrange(p_from, p_to, '[)')
  ), pts as (
    select p_from as p
    union select lower(rg) from hit where lower(rg) > p_from and lower(rg) < p_to
  )
  select coalesce(max((select coalesce(sum(hit.quantity), 0) from hit where hit.rg @> pts.p)), 0)::int from pts;
$$;

-- Una prenda devuelta hace poco sigue en preparación aunque la reservación ya se cerró:
-- se cuenta como ocupada hasta que pase su tiempo de limpieza.
create or replace function private.resource_out_of_service(p_resource uuid)
returns int language sql stable security definer set search_path = '' as $$
  select coalesce(sum(quantity), 0)::int from public.maintenance_records where resource_id = p_resource and status = 'open';
$$;
create or replace function private.resource_cooling(p_resource uuid, p_from timestamptz, p_to timestamptz, p_exclude uuid default null)
returns int language sql stable security definer set search_path = '' as $$
  select coalesce(sum(i.returned_ok), 0)::int
    from public.rental_items i join public.rentals r on r.id = i.rental_id join public.resources res on res.id = i.resource_id
   where i.resource_id = p_resource and r.status = 'returned' and res.turnaround_hours > 0 and (p_exclude is null or r.id <> p_exclude)
     and tstzrange(r.returned_at, r.returned_at + make_interval(hours => res.turnaround_hours), '[)') && tstzrange(p_from, p_to, '[)');
$$;
create or replace function private.resource_available(p_resource uuid, p_from timestamptz, p_to timestamptz, p_exclude uuid default null)
returns int language sql stable security definer set search_path = '' as $$
  select r.total_qty - private.resource_out_of_service(r.id) - private.resource_peak(r.id, p_from, p_to, p_exclude)
         - private.resource_cooling(r.id, p_from, p_to, p_exclude)
  from public.resources r where r.id = p_resource;
$$;
create or replace function public.rental_availability(p_ws uuid, p_from timestamptz, p_to timestamptz, p_exclude uuid default null)
returns table (resource_id uuid, total int, out_of_service int, committed int, available int)
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_ws not in (select private.user_workspace_ids()) then raise exception 'No autorizado' using errcode = '42501'; end if;
  if p_to <= p_from then raise exception 'La fecha final debe ser posterior a la inicial.' using errcode = 'P0001'; end if;
  return query
    select r.id, r.total_qty, private.resource_out_of_service(r.id),
           private.resource_peak(r.id, p_from, p_to, p_exclude) + private.resource_cooling(r.id, p_from, p_to, p_exclude),
           private.resource_available(r.id, p_from, p_to, p_exclude)
    from public.resources r where r.workspace_id = p_ws and r.is_active;
end $$;
create or replace function public.rental_availability_days(p_ws uuid, p_from date, p_days int default 14)
returns table (resource_id uuid, day date, available int, committed int)
language plpgsql stable security definer set search_path = '' as $$
declare v_tz text;
begin
  if p_ws not in (select private.user_workspace_ids()) then raise exception 'No autorizado' using errcode = '42501'; end if;
  select timezone into v_tz from public.workspaces where id = p_ws;
  return query
    with d as (select (p_from + g)::date as day from generate_series(0, least(greatest(p_days, 1), 31) - 1) g)
    select r.id, d.day,
           private.resource_available(r.id, (d.day::timestamp at time zone v_tz), ((d.day + 1)::timestamp at time zone v_tz)),
           private.resource_peak(r.id, (d.day::timestamp at time zone v_tz), ((d.day + 1)::timestamp at time zone v_tz))
             + private.resource_cooling(r.id, (d.day::timestamp at time zone v_tz), ((d.day + 1)::timestamp at time zone v_tz))
    from public.resources r cross join d
    where r.workspace_id = p_ws and r.is_active;
end $$;

-- =====================================================================
-- RLS
-- =====================================================================
do $$
declare t record;
begin
  for t in select * from (values
    ('customer_measurements', array['fittings']), ('fittings', array['fittings']), ('fitting_adjustments', array['fittings','reservations'])
  ) as x(tbl, modules)
  loop
    execute format('alter table public.%I enable row level security', t.tbl);
    execute format('revoke all on public.%I from anon', t.tbl);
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

-- =====================================================================
-- Finanzas: el costo de los ajustes es costo real de la reservación;
-- un ajuste sin reservación (prenda vendida o del cliente) es costo directo.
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
         r.subtotal - least(r.discount_amount, r.subtotal) + r.damage_total, r.total + r.damage_total,
         coalesce((select sum(a.cost) from public.fitting_adjustments a where a.rental_id = r.id), 0), r.deposit_retained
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
     and ((n.quote_id is null and (n.price > 0 or n.consumables_cost > 0)) or n.damage_total > 0)
  union all
  select 'adjustment', a.id, null::uuid, a.customer_id, (coalesce(a.done_at, a.created_at) at time zone (select timezone from tz))::date, 0::numeric, 0::numeric, a.cost, 0::numeric
    from public.fitting_adjustments a
   where a.workspace_id = p_ws and a.rental_id is null and a.cost > 0 and a.currency_code = p_cur;
$$;

-- Los ajustes sueltos son solo costo: no cuentan como ventas cerradas.
create or replace function private.report_totals(p_ws uuid, p_from date, p_to date, p_cur text)
returns jsonb language sql stable security definer set search_path = '' as $$
  with rd as materialized (select * from private.report_deals(p_ws, p_cur) x where x.d between p_from and p_to),
  st as materialized (select * from private.report_staff(p_ws, p_cur) x where x.d between p_from and p_to and x.status in ('assigned','confirmed','attended')),
  v as (select
    (select coalesce(sum(net), 0) from rd) sales,
    (select coalesce(sum(gross - net), 0) from rd) tax,
    (select count(*) from rd where rd.kind <> 'adjustment') deals,
    (select coalesce(sum(greatest(ev.est, private.report_event_real(ev.event_id, p_cur))), 0)
       from (select event_id, sum(est_cost) est from rd where event_id is not null group by event_id) ev)
      + (select coalesce(sum(est_cost), 0) from rd where event_id is null)
      + (select coalesce(sum(pay), 0) from st where st.event_id is null or st.event_id not in (select event_id from rd where event_id is not null)) cost,
    (select coalesce(sum(pay), 0) from st) staff,
    (select coalesce(sum(amount), 0) from public.business_expenses where workspace_id = p_ws and currency_code = p_cur and spent_at between p_from and p_to) overhead,
    (select coalesce(sum(amount), 0) from public.customer_payments where workspace_id = p_ws and currency_code = p_cur and paid_at between p_from and p_to) collected)
  select jsonb_build_object('sales', sales, 'tax', tax, 'cost', cost, 'overhead', overhead, 'result', sales - cost - overhead,
    'collected', collected, 'staff', staff, 'deals', deals) from v;
$$;
