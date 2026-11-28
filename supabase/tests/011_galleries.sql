-- =====================================================================
-- Pruebas Etapa 10A · Galerías y entregas (se revierte)
-- =====================================================================
begin;
create temp table t_ctx (k text primary key, v text);
grant all on t_ctx to authenticated, service_role, anon;
insert into auth.users(id) values ('00000000-0000-0000-0000-0000000000aa'), ('00000000-0000-0000-0000-0000000000bb');
insert into t_ctx select 'ca', code from private.create_access_code('signup','business',(select id from public.plans where key='biz_inicial'),null,'{photo_video}',null,null,null,null,1,null);
insert into t_ctx select 'cb', code from private.create_access_code('signup','business',(select id from public.plans where key='biz_inicial'),null,'{rental}',null,null,null,null,1,null);
set local role service_role;
insert into t_ctx select 'wa', (public.svc_complete_signup((select v from t_ctx where k='ca'),'ip:t','00000000-0000-0000-0000-0000000000aa','foto_a','Fabio Foto',null,'Fabio Estudio','{photo_video}'))->>'workspace_id';
insert into t_ctx select 'wb', (public.svc_complete_signup((select v from t_ctx where k='cb'),'ip:t','00000000-0000-0000-0000-0000000000bb','alq_b','Beto',null,'Sillas Beto','{rental}'))->>'workspace_id';
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000aa', true);

do $$
declare ws uuid := (select v::uuid from t_ctx where k='wa'); g uuid; p1 uuid; p2 uuid; tok text; r record;
begin
  if not exists (select 1 from public.workspace_modules_for(ws) where module_key = 'deliverables') then raise exception 'FALLO: fotografía sin galerías'; end if;
  insert into public.galleries(workspace_id, title, pin, selection_limit, status, views, links)
    values (ws, 'Boda Ruiz', '4321', 1, 'published', 999, '[{"label":"Originales","url":"https://drive.google.com/x","kind":"drive"}]') returning id, token into g, tok;
  insert into t_ctx values ('g', g), ('tok', tok);
  if (select status from public.galleries where id = g) <> 'draft' or (select views from public.galleries where id = g) <> 0 then raise exception 'FALLO: se creó publicada o con vistas'; end if;
  insert into public.gallery_photos(workspace_id, gallery_id, section, file_name, width, height, bytes) values (ws, g, 'Ceremonia', 'IMG_0001.jpg', 3600, 2400, 1800000) returning id into p1;
  insert into public.gallery_photos(workspace_id, gallery_id, section, file_name, width, height, bytes) values (ws, g, 'Fiesta', 'IMG_0002.jpg', 2400, 3600, 1700000) returning id into p2;
  insert into t_ctx values ('p1', p1), ('p2', p2);
  if (select photos_count from public.galleries where id = g) <> 2 or (select bytes_total from public.galleries where id = g) <> 3500000 or (select cover_photo_id from public.galleries where id = g) is null then
    raise exception 'FALLO: conteo de fotos'; end if;
  -- Límite de espacio del plan (1000 MB)
  begin
    insert into public.gallery_photos(workspace_id, gallery_id, file_name, width, height, bytes) values (ws, g, 'enorme.jpg', 10, 10, 1100000000);
    raise exception 'FALLO: pasó el límite de espacio';
  exception when sqlstate 'P0001' then if sqlerrm like 'FALLO%' or sqlerrm not like '%No hay espacio%' then raise; end if; end;
  -- No más de 7 días
  begin update public.galleries set expiry_days = 10 where id = g; raise exception 'FALLO: aceptó 10 días';
  exception when check_violation then null; end;
  -- Publicar: vence en 7 días; luego solo se puede acortar
  update public.galleries set status = 'published' where id = g;
  if abs(extract(epoch from (select expires_at - published_at from public.galleries where id = g)) - 7 * 86400) > 1 then raise exception 'FALLO: vencimiento de 7 días'; end if;
  update public.galleries set expiry_days = 3 where id = g;
  update public.galleries set expiry_days = 7, status = 'draft', views = 50, submitted_by = 'yo' where id = g;
  if abs(extract(epoch from (select expires_at - published_at from public.galleries where id = g)) - 3 * 86400) > 1 then raise exception 'FALLO: alargó el vencimiento'; end if;
  if (select status from public.galleries where id = g) <> 'published' or (select views from public.galleries where id = g) <> 0 or (select submitted_by from public.galleries where id = g) is not null then
    raise exception 'FALLO: el navegador cambió estado, vistas o selección'; end if;
  select * into r from jsonb_to_record(public.gallery_storage(ws)) as x(used_bytes bigint, limit_mb int);
  if r.used_bytes <> 3500000 or r.limit_mb <> 1000 then raise exception 'FALLO: medidor de espacio %', public.gallery_storage(ws); end if;
end $$;

-- El cliente (sin cuenta)
reset role;
set local role anon;
do $$ declare tok text := (select v from t_ctx where k='tok'); d jsonb; r jsonb; begin
  if public.public_gallery(tok, null, null)->>'status' <> 'pin' then raise exception 'FALLO: no pidió PIN'; end if;
  if public.public_gallery(tok, '0000', null)->>'status' <> 'pin' then raise exception 'FALLO: aceptó PIN incorrecto'; end if;
  d := public.public_gallery(tok, '4321', 'Ana');
  if d->>'status' <> 'ok' or jsonb_array_length(d->'photos') <> 2 or d->'gallery'->'links'->0->>'kind' <> 'drive' then raise exception 'FALLO: abrir galería %', d; end if;
  if d::text like '%IMG_0001%' is false then raise exception 'FALLO: no muestra el nombre de archivo'; end if;
  r := public.public_gallery_favorite(tok, '4321', 'Ana', (select v::uuid from t_ctx where k='p1'), true);
  if not (r->>'ok')::boolean then raise exception 'FALLO: favorita %', r; end if;
  r := public.public_gallery_favorite(tok, '4321', 'Ana', (select v::uuid from t_ctx where k='p2'), true);
  if (r->>'ok')::boolean then raise exception 'FALLO: pasó el límite de selección'; end if;
  r := public.public_gallery_comment(tok, '4321', 'Ana', (select v::uuid from t_ctx where k='p1'), 'Quitar el poste de atrás');
  if not (r->>'ok')::boolean then raise exception 'FALLO: comentario'; end if;
  r := public.public_gallery_favorite(tok, '0000', 'Ana', (select v::uuid from t_ctx where k='p2'), true);
  if (r->>'ok')::boolean then raise exception 'FALLO: favorita sin PIN'; end if;
  r := public.public_gallery_submit(tok, '4321', 'Ana');
  if not (r->>'ok')::boolean or (r->>'count')::int <> 1 then raise exception 'FALLO: enviar selección'; end if;
  perform public.public_gallery_download(tok, '4321', 2);
  begin perform 1 from public.galleries; raise exception 'FALLO: anon lee galerías';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ begin
  if (select submitted_by from public.galleries where id = (select v::uuid from t_ctx where k='g')) <> 'Ana'
     or (select downloads from public.galleries where id = (select v::uuid from t_ctx where k='g')) <> 2
     or (select views from public.galleries where id = (select v::uuid from t_ctx where k='g')) < 1 then raise exception 'FALLO: selección, vistas o descargas'; end if;
end $$;

-- Otro negocio no ve nada
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000bb', true);
do $$ begin
  if (select count(*) from public.galleries) + (select count(*) from public.gallery_photos) + (select count(*) from public.gallery_favorites) + (select count(*) from public.gallery_comments) <> 0 then
    raise exception 'FALLO: B ve galerías de A'; end if;
  if public.gallery_storage((select v::uuid from t_ctx where k='wa')) is not null then raise exception 'FALLO: B vio el espacio de A'; end if;
  begin perform * from public.svc_galleries_due(); raise exception 'FALLO: usuario llamó la limpieza';
  exception when insufficient_privilege then null; end;
end $$;

-- Vencimiento: la limpieza (service_role) borra fotos y deja la galería vencida
reset role;
update public.galleries set published_at = now() - interval '4 days', expires_at = now() - interval '1 hour' where id = (select v::uuid from t_ctx where k='g');
set local role service_role;
do $$ declare d record; begin
  select * into d from public.svc_galleries_due() where gallery_id = (select v::uuid from t_ctx where k='g');
  if d.action <> 'expire' or cardinality(d.photo_ids) <> 2 then raise exception 'FALLO: limpieza pendiente %', d; end if;
  perform public.svc_gallery_cleanup_done(d.gallery_id, d.action);
end $$;
reset role;
do $$ begin
  if (select status from public.galleries where id = (select v::uuid from t_ctx where k='g')) <> 'expired'
     or exists (select 1 from public.gallery_photos where gallery_id = (select v::uuid from t_ctx where k='g')) then raise exception 'FALLO: no venció'; end if;
end $$;
set local role anon;
do $$ begin
  if public.public_gallery((select v from t_ctx where k='tok'), '4321', null)->>'status' <> 'unavailable' then raise exception 'FALLO: galería vencida sigue abierta'; end if;
end $$;
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000aa', true);
do $$ declare g2 uuid; begin
  begin
    update public.galleries set status = 'published' where id = (select v::uuid from t_ctx where k='g');
    raise exception 'FALLO: republicó una galería vencida';
  exception when sqlstate 'P0001' then if sqlerrm like 'FALLO%' then raise; end if; end;
  -- Borrar una galería: queda marcada y la limpieza la elimina
  insert into public.galleries(workspace_id, title) values ((select v::uuid from t_ctx where k='wa'), 'Prueba') returning id into g2;
  insert into t_ctx values ('g2', g2);
  update public.galleries set status = 'deleting' where id = g2;
end $$;
reset role;
set local role service_role;
do $$ begin
  perform public.svc_gallery_cleanup_done((select v::uuid from t_ctx where k='g2'), (select action from public.svc_galleries_due() where gallery_id = (select v::uuid from t_ctx where k='g2')));
end $$;
reset role;
do $$ begin
  if exists (select 1 from public.galleries where id = (select v::uuid from t_ctx where k='g2')) then raise exception 'FALLO: no se eliminó la galería marcada'; end if;
end $$;
delete from public.workspaces where id in ((select v::uuid from t_ctx where k='wa'), (select v::uuid from t_ctx where k='wb'));
select 'TODAS LAS PRUEBAS DE LA ETAPA 10A PASARON' as resultado;
rollback;
