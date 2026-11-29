-- =====================================================================
-- Venta de prendas: devoluciones con reembolso, y prendas en "Lo más vendido"
--   * Una devolución registra qué prendas regresan, si vuelven a la tienda
--     (buen estado) y cuánto se le reembolsa al cliente.
--   * El reembolso es un pago negativo ligado a la venta: descuenta de lo
--     cobrado en todas partes. Solo lo crea el registro de devolución.
--   * En Finanzas la devolución resta ventas (sin IVA) en la fecha en que
--     ocurre; si la prenda vuelve a la tienda, también se recupera su costo.
-- =====================================================================

-- Reembolsos: tipo de pago propio, siempre negativo
alter table public.customer_payments drop constraint customer_payments_kind_check,
  add constraint customer_payments_kind_check check (kind in ('deposit','installment','final','other','refund'));
alter table public.customer_payments drop constraint customer_payments_amount_check,
  add constraint customer_payments_amount_check check ((kind = 'refund' and amount < 0) or (kind <> 'refund' and amount > 0));

create or replace function private.payments_refund_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(current_setting('eventos360.refund', true), '') = 'on' then return coalesce(new, old); end if;
  if tg_op = 'DELETE' then
    if old.kind = 'refund' and exists (select 1 from public.workspaces where id = old.workspace_id) then
      raise exception 'Un reembolso se registra y se conserva con su devolución; no se puede eliminar.' using errcode = 'P0001';
    end if;
    return old;
  end if;
  if new.kind = 'refund' or (tg_op = 'UPDATE' and old.kind = 'refund') then
    raise exception 'Los reembolsos se registran desde la devolución de la venta.' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger customer_payments_refund_guard before insert or update or delete on public.customer_payments
  for each row execute function private.payments_refund_guard();

-- ---------------------------------------------------------------------
-- Devoluciones
-- ---------------------------------------------------------------------
create table public.garment_sale_returns (
  id             uuid primary key default gen_random_uuid(),
  workspace_id   uuid not null references public.workspaces(id) on delete cascade,
  sale_id        uuid not null,
  returned_on    date not null,
  reason         text not null check (char_length(reason) between 2 and 500),
  subtotal       numeric(14,2) not null default 0,     -- valor de lista de lo devuelto
  net_amount     numeric(14,2) not null default 0,     -- venta que se revierte (sin IVA, con el descuento aplicado)
  tax_amount     numeric(14,2) not null default 0,     -- IVA que se revierte
  cost_recovered numeric(14,2) not null default 0,     -- costo de lo que vuelve a la tienda
  refund_amount  numeric(14,2) not null default 0 check (refund_amount >= 0),
  payment_id     uuid references public.customer_payments(id) on delete set null,
  created_by     uuid references public.profiles(id) on delete set null,
  created_at     timestamptz not null default now(),
  unique (workspace_id, id),
  foreign key (workspace_id, sale_id) references public.garment_sales(workspace_id, id) on delete cascade
);
create index garment_sale_returns_sale_idx on public.garment_sale_returns(sale_id);
create index garment_sale_returns_ws_idx on public.garment_sale_returns(workspace_id, returned_on);

create table public.garment_sale_return_items (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references public.workspaces(id) on delete cascade,
  return_id     uuid not null,
  sale_item_id  uuid not null,
  quantity      int not null check (quantity between 1 and 100000),
  restock       boolean not null default true,         -- vuelve a la tienda en buen estado
  unique (workspace_id, id),
  foreign key (workspace_id, return_id) references public.garment_sale_returns(workspace_id, id) on delete cascade,
  foreign key (workspace_id, sale_item_id) references public.garment_sale_items(workspace_id, id) on delete cascade
);
create index garment_sale_return_items_return_idx on public.garment_sale_return_items(return_id);
create index garment_sale_return_items_item_idx on public.garment_sale_return_items(sale_item_id);

do $$
declare t text;
begin
  foreach t in array array['garment_sale_returns','garment_sale_return_items'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format($p$create policy "miembros leen" on public.%I for select to authenticated using (workspace_id in (select private.user_workspace_ids()))$p$, t);
  end loop;
end $$;

-- Con devoluciones registradas ya no se puede deshacer la entrega
create or replace function private.garment_sales_returns_lock()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.status = 'delivered' and new.status <> 'delivered' and exists (select 1 from public.garment_sale_returns where sale_id = old.id) then
    raise exception 'Esta venta tiene devoluciones registradas: no se puede deshacer la entrega.' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger garment_sales_returns_lock before update on public.garment_sales for each row execute function private.garment_sales_returns_lock();

-- Registrar una devolución: p_items = [{"item": "<id de la línea>", "qty": 1, "restock": true}, …]
create or replace function public.register_sale_return(p_sale uuid, p_items jsonb, p_reason text, p_refund numeric default 0, p_method text default 'efectivo', p_date date default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare s public.garment_sales; it jsonb; li public.garment_sale_items; v_qty int; v_done int; v_restock boolean;
        v_sub numeric(14,2) := 0; v_cost numeric(14,2) := 0; v_net numeric(14,2); v_tax numeric(14,2); v_ratio numeric;
        v_paid numeric(14,2); v_id uuid; v_pay uuid; v_today date; v_n int := 0;
begin
  select * into s from public.garment_sales where id = p_sale for update;
  if not found or not (s.workspace_id in (select private.user_workspace_ids())) or not private.can_write_module(s.workspace_id, 'garment_sales') then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  if s.status <> 'delivered' then raise exception 'Solo se registran devoluciones de ventas entregadas.' using errcode = 'P0001'; end if;
  if char_length(trim(coalesce(p_reason, ''))) < 2 then raise exception 'Escribe el motivo de la devolución.' using errcode = 'P0001'; end if;
  if p_refund is null or p_refund < 0 then raise exception 'El reembolso no puede ser negativo.' using errcode = 'P0001'; end if;
  if p_method not in ('transferencia','deposito','efectivo','tarjeta','billetera','otro') then raise exception 'Método de reembolso no válido.' using errcode = 'P0001'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'Elige qué prendas devuelve el cliente.' using errcode = 'P0001'; end if;
  select (now() at time zone timezone)::date into v_today from public.workspaces where id = s.workspace_id;
  if p_date is not null and (p_date > v_today or p_date < (s.delivered_at at time zone 'UTC')::date - 1) then
    raise exception 'La fecha de la devolución debe estar entre la entrega y hoy.' using errcode = 'P0001';
  end if;

  insert into public.garment_sale_returns(workspace_id, sale_id, returned_on, reason, refund_amount, created_by)
    values (s.workspace_id, s.id, coalesce(p_date, v_today), trim(p_reason), round(p_refund, 2), auth.uid()) returning id into v_id;

  perform set_config('eventos360.sale_stock', 'on', true);
  for it in select * from jsonb_array_elements(p_items) loop
    v_qty := coalesce((it->>'qty')::int, 0);
    if v_qty = 0 then continue; end if;
    select * into li from public.garment_sale_items where id = (it->>'item')::uuid and sale_id = s.id;
    if not found then raise exception 'Esa prenda no es de esta venta.' using errcode = 'P0001'; end if;
    select coalesce(sum(ri.quantity), 0) into v_done from public.garment_sale_return_items ri where ri.sale_item_id = li.id;
    if v_qty < 0 or v_qty > li.quantity - v_done then
      raise exception 'De "%" se pueden devolver como máximo %.', li.description, li.quantity - v_done using errcode = 'P0001';
    end if;
    v_restock := li.product_id is not null and coalesce((it->>'restock')::boolean, true);
    insert into public.garment_sale_return_items(workspace_id, return_id, sale_item_id, quantity, restock) values (s.workspace_id, v_id, li.id, v_qty, v_restock);
    v_sub := v_sub + round(v_qty * li.unit_price, 2);
    if v_restock then
      v_cost := v_cost + round(v_qty * li.unit_cost, 2);
      update public.sale_products set stock_qty = stock_qty + v_qty where id = li.product_id;
    end if;
    v_n := v_n + 1;
  end loop;
  perform set_config('eventos360.sale_stock', 'off', true);
  if v_n = 0 then raise exception 'Elige qué prendas devuelve el cliente.' using errcode = 'P0001'; end if;

  v_ratio := case when s.subtotal > 0 then (s.subtotal - least(s.discount_amount, s.subtotal)) / s.subtotal else 0 end;
  v_net := round(v_sub * v_ratio, 2);
  v_tax := round(v_net * s.tax_rate / 100, 2);
  select coalesce(sum(amount), 0) into v_paid from public.customer_payments where garment_sale_id = s.id and currency_code = s.currency_code;
  if p_refund > v_paid then raise exception 'No puedes reembolsar más de lo que el cliente ha pagado (%).', v_paid using errcode = 'P0001'; end if;
  if p_refund > v_net + v_tax then raise exception 'El reembolso no puede ser mayor que el valor de lo devuelto (%).', v_net + v_tax using errcode = 'P0001'; end if;

  if p_refund > 0 then
    perform set_config('eventos360.refund', 'on', true);
    insert into public.customer_payments(workspace_id, customer_id, event_id, garment_sale_id, kind, amount, currency_code, method, paid_at, notes)
      values (s.workspace_id, s.customer_id, s.event_id, s.id, 'refund', -round(p_refund, 2), s.currency_code, p_method, coalesce(p_date, v_today),
              left('Reembolso por devolución: ' || trim(p_reason), 1000)) returning id into v_pay;
    perform set_config('eventos360.refund', 'off', true);
  end if;
  update public.garment_sale_returns set subtotal = v_sub, net_amount = v_net, tax_amount = v_tax, cost_recovered = v_cost, payment_id = v_pay where id = v_id;
  perform private.audit('garment_sale.return', 'garment_sale', s.id::text, s.workspace_id, jsonb_build_object('return', v_id, 'net', v_net, 'refund', p_refund));
  return v_id;
end $$;
revoke execute on function public.register_sale_return(uuid, jsonb, text, numeric, text, date) from public, anon;
grant execute on function public.register_sale_return(uuid, jsonb, text, numeric, text, date) to authenticated;

-- =====================================================================
-- Finanzas: la devolución resta en la fecha en que ocurre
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
  select 'sale_return', gr.id, gs.event_id, gs.customer_id, gr.returned_on, -gr.net_amount, -(gr.net_amount + gr.tax_amount), -gr.cost_recovered, 0::numeric
    from public.garment_sale_returns gr join public.garment_sales gs on gs.id = gr.sale_id
   where gr.workspace_id = p_ws and gs.currency_code = p_cur
  union all
  select 'adjustment', a.id, null::uuid, a.customer_id, (coalesce(a.done_at, a.created_at) at time zone (select timezone from tz))::date, 0::numeric, 0::numeric, a.cost, 0::numeric
    from public.fitting_adjustments a
   where a.workspace_id = p_ws and a.rental_id is null and a.garment_sale_id is null and a.cost > 0 and a.currency_code = p_cur;
$$;

-- Las devoluciones no cuentan como negocios cerrados
create or replace function private.report_totals(p_ws uuid, p_from date, p_to date, p_cur text)
returns jsonb language sql stable security definer set search_path = '' as $$
  with rd as materialized (select * from private.report_deals(p_ws, p_cur) x where x.d between p_from and p_to),
  st as materialized (select * from private.report_staff(p_ws, p_cur) x where x.d between p_from and p_to and x.status in ('assigned','confirmed','attended')),
  v as (select
    (select coalesce(sum(net), 0) from rd) sales,
    (select coalesce(sum(gross - net), 0) from rd) tax,
    (select count(*) from rd where rd.kind not in ('adjustment','sale_return')) deals,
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

-- Lo más vendido incluye las prendas vendidas (menos las devueltas)
create or replace function public.report_business(p_ws uuid, p_from date, p_to date, p_cur text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_tz text; v_adv boolean; v_days int; v_today date; v_prev_from date; v_prev_to date;
  v_totals jsonb; v_prev jsonb; v_monthly jsonb; v_m date; v_out jsonb;
begin
  if not (p_ws in (select private.user_workspace_ids()) and private.ws_has_module(p_ws, 'reports') and private.role_can_module(p_ws, 'reports')) then
    raise exception 'No tienes acceso a los reportes de este negocio.' using errcode = '42501';
  end if;
  if (select kind from public.workspaces where id = p_ws) = 'personal' then
    raise exception 'Este reporte es para negocios.' using errcode = '22023';
  end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 1100 then
    raise exception 'Elige un período válido (máximo 3 años).' using errcode = '22023';
  end if;
  select timezone into v_tz from public.workspaces where id = p_ws;
  v_today := (now() at time zone v_tz)::date;
  v_days := p_to - p_from + 1;
  v_adv := private.ws_feature_enabled(p_ws, 'reports.advanced');

  v_totals := private.report_totals(p_ws, p_from, p_to, p_cur);
  if v_adv then
    v_prev_to := p_from - 1; v_prev_from := p_from - v_days;
    v_prev := private.report_totals(p_ws, v_prev_from, v_prev_to, p_cur) || jsonb_build_object('from', v_prev_from, 'to', v_prev_to);
    v_monthly := '[]'::jsonb;
    for i in reverse 11..0 loop
      v_m := (date_trunc('month', p_to) - make_interval(months => i))::date;
      v_monthly := v_monthly || jsonb_build_array(private.report_totals(p_ws, v_m, (v_m + interval '1 month' - interval '1 day')::date, p_cur) || jsonb_build_object('month', to_char(v_m, 'YYYY-MM')));
    end loop;
  end if;

  with rd as materialized (select * from private.report_deals(p_ws, p_cur) x where x.d between p_from and p_to)
  select jsonb_build_object(
    'period', jsonb_build_object('from', p_from, 'to', p_to, 'days', v_days, 'currency', p_cur),
    'advanced', v_adv,
    'totals', v_totals, 'previous', v_prev, 'monthly', v_monthly,

    -- Embudo de cotizaciones emitidas en el período
    'quotes', (select jsonb_build_object(
        'total', count(*), 'draft', count(*) filter (where q.status = 'draft'), 'sent', count(*) filter (where q.status = 'sent'),
        'accepted', count(*) filter (where q.status = 'accepted'), 'rejected', count(*) filter (where q.status = 'rejected'),
        'expired', count(*) filter (where q.status = 'expired'),
        'accepted_net', coalesce(sum(q.subtotal - least(q.discount_amount, q.subtotal)) filter (where q.status = 'accepted'), 0),
        'quoted_net', coalesce(sum(q.subtotal - least(q.discount_amount, q.subtotal)) filter (where q.status <> 'draft'), 0),
        'avg_days_to_accept', round(avg(((q.accepted_at at time zone v_tz)::date - q.issue_date)) filter (where q.status = 'accepted' and q.accepted_at is not null), 1))
      from public.quotes q where q.workspace_id = p_ws and q.currency_code = p_cur and q.issue_date between p_from and p_to),

    -- Ventas por tipo de evento
    'by_category', (select coalesce(jsonb_agg(jsonb_build_object('category', c.category, 'count', c.n, 'net', c.net) order by c.net desc), '[]') from (
        select e.category, count(*) n, sum(r.net) net from rd r left join public.events e on e.id = r.event_id group by e.category) c),

    -- Mejores clientes del período
    'top_customers', (select coalesce(jsonb_agg(jsonb_build_object('id', c.customer_id, 'name', cu.name, 'count', c.n, 'net', c.net) order by c.net desc), '[]') from (
        select r.customer_id, count(*) n, sum(r.net) net from rd r group by r.customer_id order by sum(r.net) desc limit 10) c
        left join public.customers cu on cu.id = c.customer_id),

    -- Lo más vendido: líneas de cotizaciones aceptadas, reservaciones y reservas del período
    'top_items', (select coalesce(jsonb_agg(jsonb_build_object('label', t.label, 'kind', t.k, 'qty', t.qty, 'revenue', t.revenue, 'cost', t.cost) order by t.revenue desc), '[]') from (
        select x.label, min(x.k) k, sum(x.qty) qty, sum(x.revenue) revenue, sum(x.cost) cost from (
          select coalesce(pk.name, ci.name, rs.name, qi.description) label, case when pk.id is not null then 'package' when ci.id is not null then 'catalog' else 'line' end k,
                 qi.quantity qty, qi.line_total revenue, qi.unit_cost * qi.quantity cost
            from public.quote_items qi join rd r on r.kind = 'quote' and r.id = qi.quote_id
            left join public.packages pk on pk.id = qi.package_id left join public.catalog_items ci on ci.id = qi.catalog_item_id left join public.resources rs on rs.id = qi.resource_id
          union all
          select coalesce(rs.name, ri.description), 'rental', ri.quantity, ri.line_total, 0
            from public.rental_items ri join rd r on r.kind = 'rental' and r.id = ri.rental_id left join public.resources rs on rs.id = ri.resource_id
          union all
          select bi.description, 'booking', bi.quantity, bi.line_total, bi.unit_cost * bi.quantity
            from public.booking_items bi join rd r on r.kind = 'booking' and r.id = bi.booking_id
          union all
          select coalesce(sp.name || coalesce(' · talla ' || sp.size, ''), gi.description), 'sale', gi.quantity, gi.line_total, gi.cost_line
            from public.garment_sale_items gi join rd r on r.kind = 'sale' and r.id = gi.sale_id left join public.sale_products sp on sp.id = gi.product_id
          union all
          select coalesce(sp.name || coalesce(' · talla ' || sp.size, ''), gi.description), 'sale', -ri.quantity, -round(ri.quantity * gi.unit_price, 2),
                 -(case when ri.restock then round(ri.quantity * gi.unit_cost, 2) else 0 end)
            from public.garment_sale_return_items ri join rd r on r.kind = 'sale_return' and r.id = ri.return_id
            join public.garment_sale_items gi on gi.id = ri.sale_item_id left join public.sale_products sp on sp.id = gi.product_id
        ) x group by x.label order by sum(x.revenue) desc limit 15) t),

    -- Cobros del período por método
    'payments_by_method', (select coalesce(jsonb_agg(jsonb_build_object('method', p.method, 'count', p.n, 'amount', p.amount) order by p.amount desc), '[]') from (
        select method, count(*) n, sum(amount) amount from public.customer_payments
         where workspace_id = p_ws and currency_code = p_cur and paid_at between p_from and p_to group by method) p),

    -- Nuevos clientes por cómo llegaron
    'new_customers', (select coalesce(jsonb_agg(jsonb_build_object('source', c.source, 'count', c.n) order by c.n desc), '[]') from (
        select nullif(trim(source), '') source, count(*) n from public.customers
         where workspace_id = p_ws and (created_at at time zone v_tz)::date between p_from and p_to group by 1) c),

    -- Gastos del negocio por categoría
    'expenses_by_category', (select coalesce(jsonb_agg(jsonb_build_object('category', x.category, 'amount', x.amount) order by x.amount desc), '[]') from (
        select category, sum(amount) amount from public.business_expenses
         where workspace_id = p_ws and currency_code = p_cur and spent_at between p_from and p_to group by category) x),

    -- A quién le compras: costos con proveedor en ventas del período, gastos de eventos del período y gastos del negocio
    'suppliers', (select coalesce(jsonb_agg(jsonb_build_object('id', s.supplier_id, 'name', su.name, 'service', su.service_type, 'amount', s.amount) order by s.amount desc), '[]') from (
        select y.supplier_id, sum(y.amount) amount from (
          select qi.supplier_id, qi.unit_cost * qi.quantity amount from public.quote_items qi join rd r on r.kind = 'quote' and r.id = qi.quote_id where qi.supplier_id is not null
          union all
          select bi.supplier_id, bi.unit_cost * bi.quantity from public.booking_items bi join rd r on r.kind = 'booking' and r.id = bi.booking_id where bi.supplier_id is not null
          union all
          select x.supplier_id, coalesce(x.agreed_amount, x.planned_amount) from public.event_expenses x join public.events e on e.id = x.event_id
           where x.workspace_id = p_ws and x.supplier_id is not null and e.currency_code = p_cur and (e.starts_at at time zone v_tz)::date between p_from and p_to
          union all
          select be.supplier_id, be.amount from public.business_expenses be
           where be.workspace_id = p_ws and be.supplier_id is not null and be.currency_code = p_cur and be.spent_at between p_from and p_to
        ) y group by y.supplier_id order by sum(y.amount) desc limit 10) s join public.suppliers su on su.id = s.supplier_id),

    -- Personal: turnos, horas, ausencias y pago por persona
    'staff', case when private.ws_has_module(p_ws, 'shifts') then (select coalesce(jsonb_agg(jsonb_build_object('id', st.worker_id, 'name', wk.full_name,
        'shifts', st.shifts, 'absent', st.absent, 'hours', st.hours, 'pay', st.pay, 'unpaid', st.unpaid) order by st.pay desc), '[]') from (
        select x.worker_id, count(*) filter (where x.status in ('assigned','confirmed','attended')) shifts, count(*) filter (where x.status = 'absent') absent,
               coalesce(sum(x.hours) filter (where x.status in ('assigned','confirmed','attended')), 0) hours, coalesce(sum(x.pay), 0) pay,
               coalesce(sum(x.pay) filter (where not x.paid and x.started), 0) unpaid
          from private.report_staff(p_ws, p_cur) x where x.d between p_from and p_to group by x.worker_id) st
        join public.workers wk on wk.id = st.worker_id) end
  ) into v_out;

  -- Saldos por cobrar y su antigüedad (los pagos de cada cliente se aplican a sus ventas más antiguas primero)
  v_out := v_out || jsonb_build_object('receivables', (
    with deals as (select * from private.report_deals(p_ws, p_cur)),
    paid as (select customer_id, sum(amount) amount from public.customer_payments where workspace_id = p_ws and currency_code = p_cur group by customer_id),
    lined as (
      select d.*, sum(d.gross - d.retained) over (partition by d.customer_id order by d.d, d.id) cum, coalesce(p.amount, 0) paid
        from deals d left join paid p on p.customer_id = d.customer_id),
    open as (select l.customer_id, l.d, greatest(0, least(l.gross - l.retained, l.cum - l.paid)) bal from lined l)
    select jsonb_build_object(
      'total', coalesce(sum(bal), 0),
      'buckets', jsonb_build_object(
        'upcoming', coalesce(sum(bal) filter (where d > v_today), 0),
        'd30', coalesce(sum(bal) filter (where d <= v_today and v_today - d <= 30), 0),
        'd60', coalesce(sum(bal) filter (where v_today - d between 31 and 60), 0),
        'd90', coalesce(sum(bal) filter (where v_today - d between 61 and 90), 0),
        'd90plus', coalesce(sum(bal) filter (where v_today - d > 90), 0)),
      'customers', (select coalesce(jsonb_agg(jsonb_build_object('id', c.customer_id, 'name', cu.name, 'phone', cu.phone, 'balance', c.bal, 'oldest', c.oldest) order by c.bal desc), '[]') from (
          select customer_id, sum(bal) bal, min(d) filter (where bal > 0) oldest from open group by customer_id having sum(bal) > 0.005 order by sum(bal) desc limit 25) c
          left join public.customers cu on cu.id = c.customer_id))
    from open));

  -- Alquiler: lo más alquilado y qué tanto se usa cada artículo
  if private.ws_has_module(p_ws, 'reservations') then
    v_out := v_out || jsonb_build_object('rental', jsonb_build_object(
      'damages', (select coalesce(sum(r.damage_total), 0) from public.rentals r where r.workspace_id = p_ws and r.currency_code = p_cur and r.status in ('out','returned')
                   and (r.starts_at at time zone v_tz)::date between p_from and p_to),
      'resources', (select coalesce(jsonb_agg(jsonb_build_object('id', rs.id, 'name', rs.name, 'total_qty', rs.total_qty, 'units', u.units, 'revenue', u.revenue,
            'utilization', case when rs.total_qty > 0 then round(u.unit_days / (rs.total_qty * v_days)::numeric * 100, 1) else 0 end) order by u.revenue desc), '[]') from (
          select ri.resource_id, sum(ri.quantity) units, sum(ri.line_total) revenue,
                 sum(ri.quantity * greatest(0, least((r.ends_at at time zone v_tz)::date, p_to) - greatest((r.starts_at at time zone v_tz)::date, p_from) + 1)) unit_days
            from public.rental_items ri join public.rentals r on r.id = ri.rental_id
           where r.workspace_id = p_ws and r.status in ('reserved','out','returned') and ri.resource_id is not null
             and (r.starts_at at time zone v_tz)::date <= p_to and (r.ends_at at time zone v_tz)::date >= p_from
           group by ri.resource_id) u join public.resources rs on rs.id = u.resource_id)));
  end if;

  -- Salones: ocupación por espacio y de dónde llegan las consultas
  if private.ws_has_module(p_ws, 'bookings') then
    v_out := v_out || jsonb_build_object('venues', jsonb_build_object(
      'spaces', (select coalesce(jsonb_agg(jsonb_build_object('id', v.id, 'name', v.name,
            'events', (select count(*) from public.bookings b where b.venue_id = v.id and b.kind = 'event' and b.status in ('confirmed','done')
                        and (b.starts_at at time zone v_tz)::date between p_from and p_to),
            'days', (select count(distinct g::date) from public.bookings b,
                        generate_series(greatest((b.starts_at at time zone v_tz)::date, p_from), least(((b.ends_at - interval '1 second') at time zone v_tz)::date, p_to), interval '1 day') g
                      where b.venue_id = v.id and b.kind = 'event' and b.status in ('confirmed','done')),
            'net', (select coalesce(sum(b.subtotal - least(b.discount_amount, b.subtotal)), 0) from public.bookings b
                     where b.venue_id = v.id and b.kind = 'event' and b.status in ('confirmed','done') and b.currency_code = p_cur
                       and (b.starts_at at time zone v_tz)::date between p_from and p_to)
          ) order by v.sort, v.name), '[]') from public.venues v where v.workspace_id = p_ws and v.is_active),
      'sources', (select coalesce(jsonb_agg(jsonb_build_object('source', s.source, 'total', s.total, 'won', s.won) order by s.total desc), '[]') from (
          select b.source, count(*) total, count(*) filter (where b.status in ('confirmed','done')) won from public.bookings b
           where b.workspace_id = p_ws and b.kind = 'event' and (b.created_at at time zone v_tz)::date between p_from and p_to group by b.source) s)));
  end if;
  return v_out;
end $$;
