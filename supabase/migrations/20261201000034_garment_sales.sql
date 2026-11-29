-- =====================================================================
-- Vestuario · Venta de prendas (apartado propio, separado del alquiler)
--   Prendas a la venta con existencias, costo real y precio; órdenes de
--   venta que apartan unidades, entregas que descuentan existencias,
--   cobros, pruebas y ajustes de sastrería, y ganancia real en Finanzas.
-- =====================================================================

insert into public.modules(key, name, kinds, default_kinds, required_feature, sort, description)
  values ('garment_sales', 'Venta de prendas', '{business}', '{}', null, 116,
          'Prendas a la venta con existencias, apartados, entregas y la ganancia real de cada venta.')
  on conflict (key) do nothing;
insert into public.specialty_modules(specialty_key, module_key, sort) values ('attire', 'garment_sales', 25)
  on conflict (specialty_key, module_key) do nothing;

-- ---------------------------------------------------------------------
-- Prendas a la venta (existencias propias, distintas del inventario de alquiler)
-- ---------------------------------------------------------------------
create table public.sale_products (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references public.workspaces(id) on delete cascade,
  name          text not null check (char_length(name) between 2 and 160),
  category      text check (char_length(category) <= 60),
  sku           text check (char_length(sku) <= 40),
  size          text check (char_length(size) <= 20),
  color         text check (char_length(color) <= 40),
  description   text check (char_length(description) <= 2000),
  stock_qty     int not null default 0 check (stock_qty between 0 and 1000000),   -- unidades en la tienda
  unit_cost     numeric(14,2) not null default 0 check (unit_cost >= 0),          -- lo que te cuesta cada una
  price         numeric(14,2) not null default 0 check (price >= 0),              -- precio de venta
  currency_code char(3) not null default 'NIO' references public.currencies(code),
  is_active     boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (workspace_id, id),
  unique (workspace_id, sku)
);
create index sale_products_ws_idx on public.sale_products(workspace_id, category, name);
create trigger sale_products_touch before update on public.sale_products for each row execute function private.touch_updated_at();

create or replace function private.sale_products_limit()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform private.enforce_limit(new.workspace_id, 'resources.max',
    (select count(*) from public.sale_products where workspace_id = new.workspace_id));
  return new;
end $$;
create trigger sale_products_limit before insert on public.sale_products for each row execute function private.sale_products_limit();

-- ---------------------------------------------------------------------
-- Órdenes de venta
--   draft     = cotizando: no aparta existencias
--   reserved  = apartada: las unidades quedan reservadas para este cliente
--   delivered = entregada: se descuentan de las existencias
--   canceled  = cancelada: libera lo apartado
-- ---------------------------------------------------------------------
create table public.garment_sales (
  id              uuid primary key default gen_random_uuid(),
  workspace_id    uuid not null,
  number          int not null,
  customer_id     uuid not null,
  event_id        uuid,
  title           text not null check (char_length(title) between 2 and 160),
  status          text not null default 'draft' check (status in ('draft','reserved','delivered','canceled')),
  deliver_on      date,                                   -- fecha prometida de entrega
  sold_on         date,                                   -- fecha de la venta (al apartar o entregar)
  delivered_at    timestamptz,
  received_by     text check (char_length(received_by) <= 120),
  currency_code   char(3) not null default 'NIO' references public.currencies(code),
  discount_amount numeric(14,2) not null default 0 check (discount_amount >= 0),
  tax_rate        numeric(5,2) not null default 0 check (tax_rate between 0 and 100),
  advance_pct     numeric(5,2) not null default 50 check (advance_pct between 0 and 100),
  subtotal        numeric(14,2) not null default 0,
  tax_amount      numeric(14,2) not null default 0,
  total           numeric(14,2) not null default 0,
  cost_total      numeric(14,2) not null default 0,       -- costo de las prendas y servicios vendidos
  notes           text check (char_length(notes) <= 2000),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (workspace_id, id),
  unique (workspace_id, number),
  foreign key (workspace_id, customer_id) references public.customers(workspace_id, id) on delete no action,
  foreign key (workspace_id, event_id) references public.events(workspace_id, id) on delete set null (event_id)
);
alter table public.garment_sales add constraint garment_sales_ws_fk foreign key (workspace_id) references public.workspaces(id) on delete cascade;
create index garment_sales_ws_idx on public.garment_sales(workspace_id, created_at desc);
create index garment_sales_hold_idx on public.garment_sales(workspace_id, status) where status = 'reserved';
create trigger garment_sales_touch before update on public.garment_sales for each row execute function private.touch_updated_at();

create table public.garment_sale_items (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null,
  sale_id       uuid not null,
  product_id    uuid,                 -- null = servicio (bordado, ajuste, envío…), no usa existencias
  sort          int not null default 0,
  description   text not null check (char_length(description) between 1 and 300),
  quantity      int not null default 1 check (quantity between 1 and 100000),
  unit_price    numeric(14,2) not null default 0 check (unit_price >= 0),
  unit_cost     numeric(14,2) not null default 0 check (unit_cost >= 0),
  line_total    numeric(14,2) generated always as (round(quantity * unit_price, 2)) stored,
  cost_line     numeric(14,2) generated always as (round(quantity * unit_cost, 2)) stored,
  unique (workspace_id, id),
  foreign key (workspace_id, sale_id) references public.garment_sales(workspace_id, id) on delete cascade,
  foreign key (workspace_id, product_id) references public.sale_products(workspace_id, id) on delete no action
);
alter table public.garment_sale_items add constraint garment_sale_items_ws_fk foreign key (workspace_id) references public.workspaces(id) on delete cascade;
create index garment_sale_items_sale_idx on public.garment_sale_items(sale_id, sort);
create index garment_sale_items_product_idx on public.garment_sale_items(product_id) where product_id is not null;

-- Cobros, pruebas y ajustes también se ligan a una venta
alter table public.customer_payments add column garment_sale_id uuid,
  add constraint customer_payments_garment_sale_fk foreign key (workspace_id, garment_sale_id)
    references public.garment_sales(workspace_id, id) on delete set null (garment_sale_id);
create index customer_payments_garment_sale_idx on public.customer_payments(garment_sale_id) where garment_sale_id is not null;
alter table public.fittings add column garment_sale_id uuid,
  add constraint fittings_garment_sale_fk foreign key (workspace_id, garment_sale_id)
    references public.garment_sales(workspace_id, id) on delete set null (garment_sale_id);
create index fittings_garment_sale_idx on public.fittings(garment_sale_id) where garment_sale_id is not null;
alter table public.fitting_adjustments add column garment_sale_id uuid,
  add constraint fitting_adjustments_garment_sale_fk foreign key (workspace_id, garment_sale_id)
    references public.garment_sales(workspace_id, id) on delete set null (garment_sale_id);
create index fitting_adjustments_garment_sale_idx on public.fitting_adjustments(garment_sale_id) where garment_sale_id is not null;

-- =====================================================================
-- Existencias
-- =====================================================================
-- Unidades apartadas (ventas en estado "apartada") de una prenda.
create or replace function private.sale_committed(p_product uuid, p_exclude uuid default null)
returns int language sql stable security definer set search_path = '' as $$
  select coalesce(sum(i.quantity), 0)::int
    from public.garment_sale_items i join public.garment_sales s on s.id = i.sale_id
   where i.product_id = p_product and s.status = 'reserved' and (p_exclude is null or s.id <> p_exclude);
$$;

-- Verifica que lo de una venta quepa en las existencias libres (sin contar lo que ella misma aparta).
create or replace function private.check_sale_stock(p_sale uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare r record; v_free int;
begin
  for r in
    select i.product_id, sum(i.quantity)::int qty from public.garment_sale_items i
     where i.sale_id = p_sale and i.product_id is not null group by i.product_id order by i.product_id
  loop
    perform pg_advisory_xact_lock(hashtextextended('e360-sale-product-' || r.product_id::text, 0));
    select p.stock_qty - private.sale_committed(p.id, p_sale) into v_free from public.sale_products p where p.id = r.product_id;
    if r.qty > v_free then
      raise exception 'No hay suficientes "%" en existencia: pides %, disponibles %.',
        (select name || coalesce(' talla ' || size, '') from public.sale_products where id = r.product_id), r.qty, greatest(v_free, 0)
        using errcode = 'P0001', hint = 'stock_unavailable';
    end if;
  end loop;
end $$;

-- Existencias de cada prenda: en tienda, apartadas y libres.
create or replace function public.sale_stock(p_ws uuid)
returns table (product_id uuid, stock int, committed int, available int)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (p_ws in (select private.user_workspace_ids()) or private.is_platform_admin()) then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  return query select p.id, p.stock_qty, private.sale_committed(p.id), p.stock_qty - private.sale_committed(p.id)
    from public.sale_products p where p.workspace_id = p_ws;
end $$;
grant execute on function public.sale_stock(uuid) to authenticated;

-- No se pueden bajar las existencias por debajo de lo apartado.
create or replace function private.sale_products_before()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_c int;
begin
  if tg_op = 'UPDATE' and new.stock_qty < old.stock_qty and coalesce(current_setting('eventos360.sale_stock', true), '') <> 'on' then
    perform pg_advisory_xact_lock(hashtextextended('e360-sale-product-' || new.id::text, 0));
    v_c := private.sale_committed(new.id);
    if new.stock_qty < v_c then
      raise exception 'Hay % apartadas de esta prenda: las existencias no pueden ser menos que eso.', v_c using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;
create trigger sale_products_before before update on public.sale_products for each row execute function private.sale_products_before();

-- =====================================================================
-- Reglas de las ventas
-- =====================================================================
create or replace function private.garment_sales_before()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_sub numeric(14,2); v_disc numeric(14,2); v_today date;
begin
  select (now() at time zone timezone)::date into v_today from public.workspaces where id = new.workspace_id;
  if tg_op = 'INSERT' then
    new.number := private.next_number(new.workspace_id, 'garment_sale');
    if new.status not in ('draft','reserved') then new.status := 'draft'; end if;
    new.delivered_at := null; new.received_by := null;
    new.sold_on := case when new.status = 'reserved' then v_today end;
  else
    new.number := old.number;
    if new.status <> old.status then
      if not (
        (old.status = 'draft'     and new.status in ('reserved','delivered','canceled')) or
        (old.status = 'reserved'  and new.status in ('draft','delivered','canceled')) or
        (old.status = 'delivered' and new.status = 'reserved') or       -- deshacer una entrega registrada por error
        (old.status = 'canceled'  and new.status = 'draft')
      ) then
        raise exception 'No se puede pasar de "%" a "%".', old.status, new.status using errcode = 'P0001';
      end if;
    end if;
    if new.status in ('reserved','delivered') then new.sold_on := coalesce(old.sold_on, v_today); else new.sold_on := null; end if;
    if new.status = 'delivered' and old.status <> 'delivered' then new.delivered_at := now();
    elsif new.status <> 'delivered' then new.delivered_at := null; new.received_by := null;
    else new.delivered_at := old.delivered_at; end if;
    if old.status = 'delivered' and new.status = 'delivered' and (new.customer_id <> old.customer_id or new.currency_code <> old.currency_code
        or new.discount_amount <> old.discount_amount or new.tax_rate <> old.tax_rate) then
      raise exception 'La venta ya fue entregada: no se puede cambiar el cliente, la moneda ni los precios.' using errcode = 'P0001';
    end if;
  end if;
  select coalesce(sum(line_total), 0), coalesce(sum(cost_line), 0) into v_sub, new.cost_total
    from public.garment_sale_items where sale_id = new.id;
  v_disc := least(new.discount_amount, v_sub);
  new.subtotal := v_sub;
  new.tax_amount := round((v_sub - v_disc) * new.tax_rate / 100, 2);
  new.total := v_sub - v_disc + new.tax_amount;
  return new;
end $$;
create trigger garment_sales_before before insert or update on public.garment_sales for each row execute function private.garment_sales_before();

create or replace function private.garment_sales_after()
returns trigger language plpgsql security definer set search_path = '' as $$
declare r record; v_old text := case when tg_op = 'INSERT' then null else old.status end;
begin
  -- Apartar o entregar: debe caber en lo libre
  if new.status in ('reserved','delivered') and (v_old is null or v_old <> new.status) and v_old is distinct from 'delivered' then
    perform private.check_sale_stock(new.id);
  end if;
  perform set_config('eventos360.sale_stock', 'on', true);
  -- Entregada: sale de las existencias
  if new.status = 'delivered' and v_old is distinct from 'delivered' then
    for r in select product_id, sum(quantity)::int qty from public.garment_sale_items where sale_id = new.id and product_id is not null group by product_id loop
      update public.sale_products set stock_qty = stock_qty - r.qty where id = r.product_id;
    end loop;
  -- Entrega deshecha: vuelve a las existencias (queda apartada)
  elsif v_old = 'delivered' and new.status <> 'delivered' then
    for r in select product_id, sum(quantity)::int qty from public.garment_sale_items where sale_id = new.id and product_id is not null group by product_id loop
      update public.sale_products set stock_qty = stock_qty + r.qty where id = r.product_id;
    end loop;
  end if;
  perform set_config('eventos360.sale_stock', 'off', true);
  return null;
end $$;
create trigger garment_sales_after after insert or update on public.garment_sales for each row execute function private.garment_sales_after();

create or replace function private.garment_sales_delete()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.status = 'delivered' and exists (select 1 from public.workspaces where id = old.workspace_id) then
    raise exception 'Una venta entregada no se puede eliminar.' using errcode = 'P0001';
  end if;
  return old;
end $$;
create trigger garment_sales_delete before delete on public.garment_sales for each row execute function private.garment_sales_delete();

create or replace function private.garment_sale_items_before()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_status text; v_cur text; p record;
begin
  select status, currency_code into v_status, v_cur from public.garment_sales where id = coalesce(new.sale_id, old.sale_id);
  if tg_op = 'DELETE' then
    if v_status = 'delivered' and exists (select 1 from public.workspaces where id = old.workspace_id) then
      raise exception 'La venta ya fue entregada: no se pueden quitar prendas.' using errcode = 'P0001';
    end if;
    return old;
  end if;
  if v_status = 'delivered' then
    raise exception 'La venta ya fue entregada: no se pueden cambiar las prendas ni sus precios.' using errcode = 'P0001';
  end if;
  if tg_op = 'UPDATE' then new.sale_id := old.sale_id; end if;
  -- Prenda del inventario de venta: el costo es el de la prenda (no se escribe a mano)
  if new.product_id is not null and (tg_op = 'INSERT' or new.product_id is distinct from old.product_id) then
    select unit_cost, currency_code into p from public.sale_products where id = new.product_id;
    new.unit_cost := case when p.currency_code = v_cur then p.unit_cost else new.unit_cost end;
  elsif new.product_id is not null then
    new.unit_cost := old.unit_cost;
  end if;
  return new;
end $$;
create trigger garment_sale_items_before before insert or update or delete on public.garment_sale_items for each row execute function private.garment_sale_items_before();

create or replace function private.garment_sale_items_after()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_status text;
begin
  update public.garment_sales set updated_at = now() where id = coalesce(new.sale_id, old.sale_id);   -- recalcula totales
  if tg_op <> 'DELETE' and new.product_id is not null then
    select status into v_status from public.garment_sales where id = new.sale_id;
    if v_status = 'reserved' then perform private.check_sale_stock(new.sale_id); end if;
  end if;
  return null;
end $$;
create trigger garment_sale_items_after after insert or update or delete on public.garment_sale_items for each row execute function private.garment_sale_items_after();

-- Pruebas y ajustes ligados a una venta: mismo cliente (y misma moneda en los ajustes)
create or replace function private.fitting_adjustments_before()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.rental_id is not null and new.garment_sale_id is not null then
    raise exception 'Un ajuste es de un alquiler o de una venta, no de ambos.' using errcode = 'P0001';
  end if;
  if new.rental_id is not null then
    select customer_id, currency_code into new.customer_id, new.currency_code from public.rentals where id = new.rental_id;
  elsif new.garment_sale_id is not null then
    select customer_id, currency_code into new.customer_id, new.currency_code from public.garment_sales where id = new.garment_sale_id;
  end if;
  if new.status = 'done' and (tg_op = 'INSERT' or old.status <> 'done') then new.done_at := now();
  elsif new.status <> 'done' then new.done_at := null;
  else new.done_at := old.done_at; end if;
  return new;
end $$;

create or replace function private.fittings_before()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.rental_id is not null and new.garment_sale_id is not null then
    raise exception 'Una prueba es de un alquiler o de una venta, no de ambos.' using errcode = 'P0001';
  end if;
  if new.rental_id is not null and (select customer_id from public.rentals where id = new.rental_id) <> new.customer_id then
    raise exception 'La reservación elegida es de otro cliente.' using errcode = 'P0001';
  end if;
  if new.garment_sale_id is not null and (select customer_id from public.garment_sales where id = new.garment_sale_id) <> new.customer_id then
    raise exception 'La venta elegida es de otro cliente.' using errcode = 'P0001';
  end if;
  return new;
end $$;

-- =====================================================================
-- RLS
-- =====================================================================
do $$
declare t record;
begin
  for t in select * from (values
    ('sale_products', array['garment_sales']), ('garment_sales', array['garment_sales']), ('garment_sale_items', array['garment_sales'])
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
-- Las pruebas y ajustes también se pueden gestionar desde una venta
drop policy "miembros crean" on public.fitting_adjustments;
drop policy "miembros editan" on public.fitting_adjustments;
drop policy "miembros eliminan" on public.fitting_adjustments;
create policy "miembros crean" on public.fitting_adjustments for insert to authenticated with check (private.can_write_any(workspace_id, array['fittings','reservations','garment_sales']));
create policy "miembros editan" on public.fitting_adjustments for update to authenticated
  using (private.can_write_any(workspace_id, array['fittings','reservations','garment_sales'])) with check (private.can_write_any(workspace_id, array['fittings','reservations','garment_sales']));
create policy "miembros eliminan" on public.fitting_adjustments for delete to authenticated using (private.can_write_any(workspace_id, array['fittings','reservations','garment_sales']));

-- =====================================================================
-- Finanzas: cada venta apartada o entregada es venta (sin IVA) y su costo
-- real es el de las prendas vendidas más los ajustes de sastrería ligados.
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
  select 'sale', gs.id, gs.event_id, gs.customer_id, gs.sold_on,
         gs.subtotal - least(gs.discount_amount, gs.subtotal), gs.total,
         gs.cost_total + coalesce((select sum(a.cost) from public.fitting_adjustments a where a.garment_sale_id = gs.id and a.currency_code = gs.currency_code), 0), 0::numeric
    from public.garment_sales gs
   where gs.workspace_id = p_ws and gs.status in ('reserved','delivered') and gs.currency_code = p_cur
  union all
  select 'adjustment', a.id, null::uuid, a.customer_id, (coalesce(a.done_at, a.created_at) at time zone (select timezone from tz))::date, 0::numeric, 0::numeric, a.cost, 0::numeric
    from public.fitting_adjustments a
   where a.workspace_id = p_ws and a.rental_id is null and a.garment_sale_id is null and a.cost > 0 and a.currency_code = p_cur;
$$;
