-- =====================================================================
-- Pruebas · Invitaciones v2: plantillas, secciones, música y caducidad (se revierte)
-- =====================================================================
begin;
create temp table t_ctx (k text primary key, v text);
grant all on t_ctx to authenticated, service_role, anon;
insert into auth.users(id) values ('00000000-0000-0000-0000-0000000000f1'), ('00000000-0000-0000-0000-0000000000f2');
insert into t_ctx select 'ca', code from private.create_access_code('signup','personal',(select id from public.plans where key='personal_mensual'),null,'{}',null,null,null,null,1,null);
insert into t_ctx select 'cb', code from private.create_access_code('signup','personal',(select id from public.plans where key='personal_mensual'),null,'{}',null,null,null,null,1,null);
set local role service_role;
insert into t_ctx select 'wa', (public.svc_complete_signup((select v from t_ctx where k='ca'),'ip:t','00000000-0000-0000-0000-0000000000f1','inv_a','Laura Méndez',null,'Boda de Laura','{}'))->>'workspace_id';
insert into t_ctx select 'wb', (public.svc_complete_signup((select v from t_ctx where k='cb'),'ip:t','00000000-0000-0000-0000-0000000000f2','inv_b','Otro',null,'Otro','{}'))->>'workspace_id';
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000f1', true);
do $$
declare ws uuid := (select v::uuid from t_ctx where k='wa'); wb uuid := (select v::uuid from t_ctx where k='wb'); ev uuid; inv uuid; tok text;
begin
  insert into public.events(workspace_id, name, category, honorees, starts_at) values (ws, 'Boda de Laura y Diego', 'boda', 'Laura y Diego', now() + interval '60 days') returning id into ev;
  insert into public.guests(workspace_id, event_id, first_name, max_companions) values (ws, ev, 'Rosa', 1) returning invite_token into tok;
  insert into public.event_schedule_items(workspace_id, event_id, start_time, title) values (ws, ev, '17:00', 'Ceremonia'), (ws, ev, '19:00', 'Cena');
  insert into t_ctx values ('ev', ev::text), ('tok', tok);

  -- Plantilla nueva con paleta, letra, secciones
  insert into public.invitations(workspace_id, event_id, template, palette, name_font, opening, show_schedule, gifts_text, hashtag, is_published)
    values (ws, ev, 'boda_dorada', 'marfil', 'script', 'sobre', true, 'Lluvia de sobres', '#LauraYDiego', true) returning id into inv;
  insert into t_ctx values ('inv', inv::text);
  begin update public.invitations set template = 'NO VÁLIDA' where id = inv; raise exception 'FALLO: clave de plantilla inválida';
  exception when check_violation then null; end;
  begin update public.invitations set opening = 'explosion' where id = inv; raise exception 'FALLO: apertura inválida';
  exception when check_violation then null; end;

  -- Música: solo en la carpeta del propio espacio
  update public.invitations set music_path = ws::text || '/musica/cancion.mp3', music_name = 'Nuestra canción.mp3' where id = inv;
  begin update public.invitations set music_path = wb::text || '/musica/robada.mp3' where id = inv; raise exception 'FALLO: música de otro espacio';
  exception when sqlstate 'P0001' then null; end;
end $$;
reset role;

-- Invitado (anónimo): ve plantilla, secciones, cronograma y música
set local role anon;
do $$
declare r jsonb;
begin
  r := public.public_invitation((select v from t_ctx where k='tok'));
  if r->'invitation'->>'template' <> 'boda_dorada' or r->'invitation'->>'palette' <> 'marfil' or r->'invitation'->>'opening' <> 'sobre' then raise exception 'FALLO: diseño %', r->'invitation'; end if;
  if r->'invitation'->>'hashtag' <> '#LauraYDiego' or r->'invitation'->>'gifts_text' <> 'Lluvia de sobres' then raise exception 'FALLO: secciones'; end if;
  if jsonb_array_length(r->'schedule') <> 2 or r->'schedule'->0->>'title' <> 'Ceremonia' or r->'schedule'->0->>'time' <> '17:00' then raise exception 'FALLO: cronograma %', r->'schedule'; end if;
  if r->'invitation'->>'music_path' not like '%/musica/cancion.mp3' then raise exception 'FALLO: música'; end if;
  if r ? 'expired' then raise exception 'FALLO: caducada antes de tiempo'; end if;
end $$;
reset role;

-- Sin cronograma activado no se expone
update public.invitations set show_schedule = false where id = (select v::uuid from t_ctx where k='inv');
do $$ begin
  if jsonb_array_length(public.public_invitation((select v from t_ctx where k='tok'))->'schedule') <> 0 then raise exception 'FALLO: cronograma oculto visible'; end if;
end $$;

-- El evento ya pasó: la invitación caduca y la música queda para borrar
update public.events set starts_at = now() - interval '2 days' where id = (select v::uuid from t_ctx where k='ev');
set local role anon;
do $$
declare r jsonb;
begin
  r := public.public_invitation((select v from t_ctx where k='tok'));
  if not (r->>'expired')::boolean then raise exception 'FALLO: no caducó %', r; end if;
  if r ? 'guest' or r::text like '%cancion.mp3%' then raise exception 'FALLO: caducada expone datos'; end if;
end $$;
reset role;
set local role service_role;
do $$
declare n int;
begin
  select count(*) into n from public.svc_invitation_music_due() where invitation_id = (select v::uuid from t_ctx where k='inv');
  if n <> 1 then raise exception 'FALLO: música no marcada para borrar'; end if;
  perform public.svc_invitation_music_cleared(array[(select v::uuid from t_ctx where k='inv')]);
  select count(*) into n from public.svc_invitation_music_due() where invitation_id = (select v::uuid from t_ctx where k='inv');
  if n <> 0 then raise exception 'FALLO: música sigue pendiente'; end if;
end $$;
reset role;
do $$ begin
  if (select music_path from public.invitations where id = (select v::uuid from t_ctx where k='inv')) is not null then raise exception 'FALLO: ruta de música no se limpió'; end if;
end $$;
-- Las funciones de limpieza no son públicas
set local role anon;
do $$ begin
  begin perform public.svc_invitation_music_due(); raise exception 'FALLO: limpieza pública';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
select 'TODAS LAS PRUEBAS DE INVITACIONES V2 PASARON' as resultado;
rollback;
