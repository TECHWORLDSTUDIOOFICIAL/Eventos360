-- =====================================================================
-- Pruebas Etapa 10B · Sesiones, mini-sesiones, portafolio e impresiones (se revierte)
-- =====================================================================
begin;
create temp table t_ctx (k text primary key, v text);
grant all on t_ctx to authenticated, service_role, anon;
insert into auth.users(id) values ('00000000-0000-0000-0000-0000000000aa'), ('00000000-0000-0000-0000-0000000000bb');
insert into t_ctx select 'ca', code from private.create_access_code('signup','business',(select id from public.plans where key='biz_profesional'),null,'{photo_video}',null,null,null,null,1,null);
insert into t_ctx select 'cb', code from private.create_access_code('signup','business',(select id from public.plans where key='biz_inicial'),null,'{catering}',null,null,null,null,1,null);
set local role service_role;
insert into t_ctx select 'wa', (public.svc_complete_signup((select v from t_ctx where k='ca'),'ip:t','00000000-0000-0000-0000-0000000000aa','foto_a','Fabio Foto',null,'Fabio Estudio','{photo_video}'))->>'workspace_id';
insert into t_ctx select 'wb', (public.svc_complete_signup((select v from t_ctx where k='cb'),'ip:t','00000000-0000-0000-0000-0000000000bb','chef_b','Carla',null,'Sabor','{catering}'))->>'workspace_id';
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000aa', true);

do $$
declare ws uuid := (select v::uuid from t_ctx where k='wa'); cust uuid; s uuid; camp uuid; tok text; g uuid; ph uuid; pp uuid; ptok text;
begin
  -- Módulos opcionales según la especialidad
  if not exists (select 1 from public.workspace_optional_modules(ws) where module_key = 'minisessions')
     or exists (select 1 from public.workspace_optional_modules(ws) where module_key = 'tastings') then raise exception 'FALLO: opcionales por especialidad'; end if;
  begin perform public.workspace_set_module(ws, 'tastings', true); raise exception 'FALLO: fotógrafo activó degustaciones';
  exception when sqlstate '22023' then null; end;
  perform public.workspace_set_module(ws, 'minisessions', true);
  perform public.workspace_set_module(ws, 'print_orders', true);
  if not exists (select 1 from public.workspace_modules_for(ws) where module_key = 'sessions') then raise exception 'FALLO: sin sesiones'; end if;

  -- Sesión con lista de tomas y equipo
  insert into public.customers(workspace_id, name, phone) values (ws, 'Sofía Pérez', '8888 1234') returning id into cust;
  insert into public.photo_sessions(workspace_id, customer_id, kind, title, starts_at, ends_at, number) values (ws, cust, 'quince', 'Quince Sofía', now() + interval '5 days', now() + interval '5 days 2 hours', 999) returning id into s;
  if (select number from public.photo_sessions where id = s) <> 1 then raise exception 'FALLO: numeración'; end if;
  insert into public.session_shots(workspace_id, session_id, label) values (ws, s, 'Vestido colgado'), (ws, s, 'Vals con papá');
  insert into public.session_gear(workspace_id, session_id, label) values (ws, s, 'Cámara principal + 2 baterías');

  -- Mini-sesiones: 1 día de 9:00 a 10:00, 20 min + 5 de descanso → 9:00, 9:25 (9:50 no cabe)
  insert into public.minisession_campaigns(workspace_id, title, kind, price, currency_code, slot_minutes, break_minutes, is_published)
    values (ws, 'Navidad en familia', 'familia', 1500, 'NIO', 20, 5, true) returning id, token into camp, tok;
  insert into public.minisession_days(workspace_id, campaign_id, day, start_time, end_time) values (ws, camp, current_date + 10, '09:00', '10:00');
  insert into t_ctx values ('tok', tok), ('camp', camp);

  -- Portafolio
  insert into public.portfolio_albums(workspace_id, title, category) values (ws, 'Bodas 2026', 'Bodas') returning id into pp;
  insert into public.portfolio_photos(workspace_id, album_id, path, width, height) values (ws, pp, ws || '/portfolio/x.jpg', 2048, 1365);
  ptok := public.portfolio_public_link(ws, true);
  insert into t_ctx values ('ptok', ptok);

  -- Galería con impresiones
  insert into public.galleries(workspace_id, title) values (ws, 'Boda Ruiz') returning id into g;
  insert into public.gallery_photos(workspace_id, gallery_id, file_name, width, height, bytes) values (ws, g, 'IMG_9.jpg', 3600, 2400, 1000000) returning id into ph;
  update public.galleries set status = 'published', allow_prints = true where id = g;
  insert into public.print_products(workspace_id, name, price, cost, currency_code) values (ws, '8×10 lustre', 250, 90, 'NIO') returning id into pp;
  insert into t_ctx values ('gtok', (select token from public.galleries where id = g)), ('ph', ph), ('prod', pp);
end $$;

reset role;
set local role anon;
do $$ declare d jsonb; r jsonb; v_at timestamptz; p jsonb; begin
  d := public.public_minisession((select v from t_ctx where k='tok'));
  if d is null or jsonb_array_length(d->'days') <> 1 or jsonb_array_length(d->'days'->0->'slots') <> 2 then raise exception 'FALLO: horarios %', d->'days'; end if;
  v_at := (d->'days'->0->'slots'->0->>'at')::timestamptz;
  r := public.public_minisession_book((select v from t_ctx where k='tok'), v_at, 'Marta López', '8777 5555', 'Somos 4');
  if not (r->>'ok')::boolean then raise exception 'FALLO: reservar %', r; end if;
  r := public.public_minisession_book((select v from t_ctx where k='tok'), v_at, 'Otra Persona', '8666 1111', null);
  if (r->>'ok')::boolean then raise exception 'FALLO: reservó dos veces el mismo horario'; end if;
  r := public.public_minisession_book((select v from t_ctx where k='tok'), v_at + interval '7 minutes', 'Otra Persona', '8666 1111', null);
  if (r->>'ok')::boolean then raise exception 'FALLO: reservó un horario inventado'; end if;
  d := public.public_minisession((select v from t_ctx where k='tok'));
  if (d->'days'->0->'slots'->0->>'free')::boolean then raise exception 'FALLO: horario reservado aparece libre'; end if;
  -- Portafolio
  p := public.public_portfolio((select v from t_ctx where k='ptok'));
  if p is null or jsonb_array_length(p->'albums') <> 1 or jsonb_array_length(p->'minisessions') <> 1 then raise exception 'FALLO: portafolio %', p; end if;
  r := public.public_portfolio_inquiry((select v from t_ctx where k='ptok'), 'Laura Díaz', '8555 9999', 'Boda', current_date + 90, 'Queremos cotizar');
  if not (r->>'ok')::boolean then raise exception 'FALLO: consulta del portafolio'; end if;
  if public.public_portfolio('no-existe') is not null then raise exception 'FALLO: portafolio con token falso'; end if;
  -- Pedido de impresión
  if jsonb_array_length(public.public_gallery_prints((select v from t_ctx where k='gtok'), null)) <> 1 then raise exception 'FALLO: tamaños de impresión'; end if;
  r := public.public_gallery_print_order((select v from t_ctx where k='gtok'), null, 'Ana Ruiz', '8888 0000', 'Entregar en la casa',
         jsonb_build_array(jsonb_build_object('photo_id', (select v from t_ctx where k='ph'), 'product_id', (select v from t_ctx where k='prod'), 'qty', 3)));
  if not (r->>'ok')::boolean or (r->>'total')::numeric <> 750 then raise exception 'FALLO: pedido de impresión %', r; end if;
  r := public.public_gallery_print_order((select v from t_ctx where k='gtok'), null, 'Ana Ruiz', '8888 0000', null,
         jsonb_build_array(jsonb_build_object('photo_id', gen_random_uuid(), 'product_id', (select v from t_ctx where k='prod'), 'qty', 1)));
  if (r->>'ok')::boolean then raise exception 'FALLO: pedido con foto inventada'; end if;
end $$;
reset role;

-- Lo que ve el fotógrafo
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000aa', true);
do $$ declare ws uuid := (select v::uuid from t_ctx where k='wa'); r jsonb; begin
  if (select count(*) from public.photo_sessions where minisession_id = (select v::uuid from t_ctx where k='camp')) <> 1 then raise exception 'FALLO: reserva no creó sesión'; end if;
  if not exists (select 1 from public.customers where name = 'Laura Díaz' and status = 'lead') then raise exception 'FALLO: consulta no creó cliente'; end if;
  if (select count(*) from public.customer_activities) < 1 then raise exception 'FALLO: consulta sin nota'; end if;
  if (select subtotal from public.print_orders) <> 750 or (select cost_total from public.print_orders) <> 270 then raise exception 'FALLO: totales de impresión'; end if;
  update public.print_orders set status = 'paid';
  -- Ventas: mini-sesión 1500 + impresión 750 = 2250
  r := public.report_business(ws, current_date - 1, current_date + 30, 'NIO');
  if (r->'totals'->>'sales')::numeric <> 2250 then raise exception 'FALLO: ventas %', r->'totals'; end if;
end $$;

-- Otro negocio (catering) no ve nada y no puede activar mini-sesiones
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000bb', true);
do $$ begin
  if (select count(*) from public.photo_sessions) + (select count(*) from public.minisession_campaigns) + (select count(*) from public.portfolio_albums) + (select count(*) from public.print_orders) <> 0 then
    raise exception 'FALLO: B ve datos de A'; end if;
  begin perform public.workspace_set_module((select v::uuid from t_ctx where k='wb'), 'minisessions', true); raise exception 'FALLO: catering activó mini-sesiones';
  exception when sqlstate '22023' then null; end;
  perform public.workspace_set_module((select v::uuid from t_ctx where k='wb'), 'tastings', true);
end $$;
reset role;
delete from public.workspaces where id in ((select v::uuid from t_ctx where k='wa'), (select v::uuid from t_ctx where k='wb'));
select 'TODAS LAS PRUEBAS DE LA ETAPA 10B PASARON' as resultado;
rollback;
