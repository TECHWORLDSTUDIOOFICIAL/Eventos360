-- Pruebas · Cuentas de demostración (se revierte)
begin;
do $$
declare r record; u uuid; n int;
begin
  for r in select key from public.demo_accounts order by sort loop
    u := gen_random_uuid();
    insert into auth.users(id) values (u);
    perform public.svc_demo_attach(r.key, u);
    raise notice '% ok', r.key;
  end loop;
  -- Restablecer todas dos veces
  for r in select key from public.demo_accounts loop perform public.svc_demo_reset_done(r.key); end loop;
  for r in select key from public.demo_accounts loop perform public.svc_demo_reset_done(r.key); end loop;
  select count(*) into n from public.workspaces where is_demo; if n <> 8 then raise exception 'FALLO: % espacios demo', n; end if;
  -- Cifras básicas
  for r in select d.key, (select count(*) from public.customers c where c.workspace_id = d.workspace_id) cu,
                  (select count(*) from public.guests g where g.workspace_id = d.workspace_id) gu,
                  (select count(*) from public.quotes q where q.workspace_id = d.workspace_id) qu,
                  (select count(*) from public.resources x where x.workspace_id = d.workspace_id) re
             from public.demo_accounts d order by d.sort loop
    raise notice '% clientes=% invitados=% cotizaciones=% inventario=%', r.key, r.cu, r.gu, r.qu, r.re;
  end loop;
end $$;
-- Una cuenta demo no puede canjear códigos ni crear usuarios
select public.svc_team_check((select workspace_id from public.demo_accounts where key='salon'), (select user_id from public.demo_accounts where key='salon'), null, 'staff');
select 'TODAS LAS PRUEBAS DE LA DEMOSTRACIÓN PASARON' as resultado;
rollback;
