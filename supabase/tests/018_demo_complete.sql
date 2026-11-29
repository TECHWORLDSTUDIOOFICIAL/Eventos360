-- Pruebas · Demostraciones completas (se revierte)
begin;
do $$
declare r record; u uuid; t jsonb; m date := date_trunc('month', (now() at time zone 'America/Managua'))::date;
begin
  for r in select key from public.demo_accounts order by sort loop
    u := gen_random_uuid(); insert into auth.users(id) values (u); perform public.svc_demo_attach(r.key, u);
  end loop;
  for r in select d.key, d.workspace_id ws, case when d.key = 'profesional' then 'USD' else w.currency_code end cur,
      (select count(*) from public.catalog_items x where x.workspace_id = d.workspace_id) items,
      (select count(*) from public.catalog_items x where x.workspace_id = d.workspace_id and x.cost_total = 0) sin_costo,
      (select count(*) from public.packages x where x.workspace_id = d.workspace_id) paquetes,
      (select count(*) from public.contracts x where x.workspace_id = d.workspace_id) contratos,
      (select count(*) from public.quotes x where x.workspace_id = d.workspace_id) cotizaciones,
      (select count(*) from public.events x where x.workspace_id = d.workspace_id) eventos,
      (select count(*) from public.rentals x where x.workspace_id = d.workspace_id) reservas,
      (select count(*) from public.garment_sales x where x.workspace_id = d.workspace_id) ventas,
      (select count(*) from public.print_orders x where x.workspace_id = d.workspace_id) impresiones,
      (select count(*) from public.inspiration_items x where x.workspace_id = d.workspace_id) inspiracion
    from public.demo_accounts d join public.workspaces w on w.id = d.workspace_id order by d.sort
  loop
    t := case when r.key = 'personal' then '{}'::jsonb else private.report_totals(r.ws, m, (m + interval '1 month - 1 day')::date, r.cur) end;
    raise notice '% · catálogo=% (sin costo %) paquetes=% contratos=% cotizaciones=% eventos=% reservas=% ventas=% impresiones=% inspiración=% · mes: ventas=% resultado=%',
      r.key, r.items, r.sin_costo, r.paquetes, r.contratos, r.cotizaciones, r.eventos, r.reservas, r.ventas, r.impresiones, r.inspiracion, t->>'sales', t->>'result';
    if r.sin_costo > 0 then raise exception 'FALLO: % tiene servicios sin costo', r.key; end if;
    if r.key <> 'personal' and ((private.ws_has_module(r.ws, 'catalog') and (r.items = 0 or r.paquetes = 0)) or (private.ws_has_module(r.ws, 'contracts') and r.contratos = 0)) then raise exception 'FALLO: % sin catálogo, paquetes o contratos', r.key; end if;
    if r.key <> 'personal' and ((t->>'sales')::numeric <= 0 or (t->>'result')::numeric <= 0) then raise exception 'FALLO: % sin ganancia este mes', r.key; end if;
    if r.key = 'personal' and r.inspiracion = 0 then raise exception 'FALLO: personal sin inspiración'; end if;
    if r.key = 'vestuario' and r.ventas <> 3 then raise exception 'FALLO: vestuario sin ventas de prendas'; end if;
    if r.key in ('catering','decoracion','foto','profesional') and r.eventos = 0 then raise exception 'FALLO: % sin eventos', r.key; end if;
  end loop;
end $$;
select 'TODAS LAS PRUEBAS DE DEMOSTRACIONES COMPLETAS PASARON' as resultado;
rollback;
