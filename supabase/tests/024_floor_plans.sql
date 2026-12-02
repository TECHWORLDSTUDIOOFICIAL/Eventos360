-- Pruebas · Planos y mesas (se revierte)
begin;
create temp table t_ctx (k text primary key, v text);
grant all on t_ctx to authenticated, service_role, anon;
insert into auth.users(id) values ('00000000-0000-0000-0000-0000000007a1'), ('00000000-0000-0000-0000-0000000007a2'), ('00000000-0000-0000-0000-0000000007a3');
insert into t_ctx select 'cp', code from private.create_access_code('signup','personal',(select id from public.plans where key='personal_mensual'),null,'{}',null,null,null,null,1,null);
insert into t_ctx select 'cv', code from private.create_access_code('signup','business',(select id from public.plans where key='biz_inicial'),null,'{venue}',null,null,null,null,1,null);
insert into t_ctx select 'cd', code from private.create_access_code('signup','business',(select id from public.plans where key='biz_inicial'),null,'{decoration}',null,null,null,null,1,null);
set local role service_role;
insert into t_ctx select 'wp', (public.svc_complete_signup((select v from t_ctx where k='cp'),'ip:t','00000000-0000-0000-0000-0000000007a1','fp_per','Ana',null,'Boda de Ana','{}'))->>'workspace_id';
insert into t_ctx select 'wv', (public.svc_complete_signup((select v from t_ctx where k='cv'),'ip:t','00000000-0000-0000-0000-0000000007a2','fp_sal','Beto',null,'Salón Beto','{venue}'))->>'workspace_id';
insert into t_ctx select 'wd', (public.svc_complete_signup((select v from t_ctx where k='cd'),'ip:t','00000000-0000-0000-0000-0000000007a3','fp_dec','Cata',null,'Deco Cata','{decoration}'))->>'workspace_id';
reset role;

-- 1. Business con eventos ya puede usar las pestañas del evento
do $$ declare wd uuid := (select v::uuid from t_ctx where k='wd'); begin
  if (select count(*) from private.ws_modules(wd) where module_key in ('guests','invitations','seating','schedule','budget')) <> 5 then raise exception 'FALLO: Business con eventos sin pestañas del evento'; end if;
  if exists (select 1 from private.ws_modules((select v::uuid from t_ctx where k='wv')) where module_key = 'guests') then raise exception 'FALLO: el salón recibió invitados'; end if;
end $$;

-- 2. Personal: guardar plano con 2 mesas, sentar, quitar
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000007a1', true);
do $$
declare ws uuid := (select v::uuid from t_ctx where k='wp'); ev uuid; g uuid;
  t1 uuid := '11111111-1111-4111-8111-111111111111'; t2 uuid := '22222222-2222-4222-8222-222222222222'; r jsonb;
begin
  insert into public.events(workspace_id, name, category) values (ws, 'Boda', 'boda') returning id into ev;
  insert into t_ctx values ('ev', ev::text);
  insert into public.guests(workspace_id, event_id, first_name, status, adults, children, max_companions) values (ws, ev, 'Rosa', 'confirmed', 2, 0, 1) returning id into g;
  r := public.save_event_plan(ev, jsonb_build_object('v', 1, 'outline', '[{"x":0,"y":0},{"x":20,"y":0},{"x":20,"y":15},{"x":0,"y":15}]'::jsonb, 'zones', '[]'::jsonb,
    'items', jsonb_build_array(jsonb_build_object('id', t1, 'kind', 'round', 'seats', 10, 'number', 1, 'x', 4, 'y', 4),
                               jsonb_build_object('id', t2, 'kind', 'rect', 'seats', 8, 'label', 'Familia', 'x', 9, 'y', 4),
                               jsonb_build_object('id', gen_random_uuid(), 'kind', 'dance', 'x', 10, 'y', 10))));
  if (r->>'tables')::int <> 2 or (select count(*) from public.event_tables where event_id = ev) <> 2 then raise exception 'FALLO: mesas no sincronizadas %', r; end if;
  if (select name from public.event_tables where id = t2) <> 'Familia' or (select name from public.event_tables where id = t1) <> 'Mesa 1' then raise exception 'FALLO: nombres'; end if;
  update public.guests set table_id = t1 where id = g;
  -- bajar la mesa a 1 silla con 2 personas sentadas: no se guarda
  begin
    perform public.save_event_plan(ev, jsonb_build_object('outline', '[]'::jsonb, 'items', jsonb_build_array(jsonb_build_object('id', t1, 'kind', 'round', 'seats', 1), jsonb_build_object('id', t2, 'kind', 'rect', 'seats', 8))));
    raise exception 'FALLO: dejó menos sillas que personas';
  exception when sqlstate 'P0001' then null; end;
  -- quitar la mesa 1 del plano: la mesa se borra y Rosa queda sin mesa
  perform public.save_event_plan(ev, jsonb_build_object('outline', '[]'::jsonb, 'items', jsonb_build_array(jsonb_build_object('id', t2, 'kind', 'rect', 'seats', 8))));
  if exists (select 1 from public.event_tables where id = t1) then raise exception 'FALLO: mesa no borrada'; end if;
  if (select table_id from public.guests where id = g) is not null then raise exception 'FALLO: invitado sigue en mesa borrada'; end if;
  if (select (data->'items'->0->>'id')::uuid from public.floor_plans where event_id = ev) <> t2 then raise exception 'FALLO: plano no guardado'; end if;
  -- datos inválidos
  begin perform public.save_event_plan(ev, '{"items": "x"}'); raise exception 'FALLO: plano inválido aceptado'; exception when sqlstate 'P0001' then null; end;
  -- directo a la tabla (sin la función): no permitido
  begin insert into public.floor_plans(workspace_id, event_id) values (ws, gen_random_uuid()); raise exception 'FALLO: insert directo';
  exception when insufficient_privilege or foreign_key_violation then null; end;
end $$;
reset role;

-- 3. Otro negocio no puede guardar el plano ajeno
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000007a2', true);
do $$ begin
  perform public.save_event_plan((select v::uuid from t_ctx where k='ev'), '{"outline": [], "items": []}');
  raise exception 'FALLO: guardó plano ajeno';
exception when insufficient_privilege then null; end $$;
-- 4. Salón: plano de una reserva
do $$ declare ws uuid := (select v::uuid from t_ctx where k='wv'); vn uuid; bk uuid; cu uuid; begin
  insert into public.venues(workspace_id, name) values (ws, 'Salón principal') returning id into vn;
  insert into public.customers(workspace_id, name) values (ws, 'Familia Pérez') returning id into cu;
  insert into public.bookings(workspace_id, venue_id, customer_id, title, starts_at, ends_at, guests) values (ws, vn, cu, 'Boda Pérez', now() + interval '30 days', now() + interval '30 days 6 hours', 150) returning id into bk;
  insert into public.floor_plans(workspace_id, booking_id, data) values (ws, bk, '{"outline": [], "items": []}');
  update public.floor_plans set data = '{"outline": [{"x":0,"y":0}], "items": []}' where booking_id = bk;
  if (select jsonb_array_length(data->'outline') from public.floor_plans where booking_id = bk) <> 1 then raise exception 'FALLO: plano de reserva'; end if;
  insert into t_ctx values ('bk', bk::text);
end $$;
reset role;
-- 5. El Personal no ve ni toca el plano del salón
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000007a1', true);
do $$ begin
  if exists (select 1 from public.floor_plans where booking_id = (select v::uuid from t_ctx where k='bk')) then raise exception 'FALLO: ve plano ajeno'; end if;
end $$;
reset role;
select 'OK 024 floor plans';
rollback;
