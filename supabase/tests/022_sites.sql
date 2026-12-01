-- =====================================================================
-- Pruebas · Página web pública por negocio (se revierte)
-- =====================================================================
begin;
create temp table t_ctx (k text primary key, v text);
grant all on t_ctx to authenticated, service_role, anon;
insert into auth.users(id) values ('00000000-0000-0000-0000-0000000005a1'), ('00000000-0000-0000-0000-0000000005a2'), ('00000000-0000-0000-0000-0000000005a3');
insert into t_ctx select 'cp', code from private.create_access_code('signup','professional',(select id from public.plans where key='pro_mensual'),null,'{}',null,null,null,null,1,null);
insert into t_ctx select 'cb', code from private.create_access_code('signup','business',(select id from public.plans where key='biz_inicial'),null,'{rental}',null,null,null,null,1,null);
insert into t_ctx select 'ce', code from private.create_access_code('signup','personal',(select id from public.plans where key='personal_mensual'),null,'{}',null,null,null,null,1,null);
set local role service_role;
insert into t_ctx select 'wp', (public.svc_complete_signup((select v from t_ctx where k='cp'),'ip:t','00000000-0000-0000-0000-0000000005a1','web_pro','Ana Pro',null,'Ana Eventos','{}'))->>'workspace_id';
insert into t_ctx select 'wb', (public.svc_complete_signup((select v from t_ctx where k='cb'),'ip:t','00000000-0000-0000-0000-0000000005a2','web_biz','Beto Biz',null,'Alquileres Beto','{rental}'))->>'workspace_id';
insert into t_ctx select 'we', (public.svc_complete_signup((select v from t_ctx where k='ce'),'ip:t','00000000-0000-0000-0000-0000000005a3','web_per','Eva',null,'Boda de Eva','{}'))->>'workspace_id';
reset role;

-- 1. El módulo aparece en Profesional y Business, no en Personal
do $$ begin
  if not exists (select 1 from private.ws_modules((select v::uuid from t_ctx where k='wp')) where module_key = 'website') then raise exception 'FALLO: Profesional sin módulo web'; end if;
  if not exists (select 1 from private.ws_modules((select v::uuid from t_ctx where k='wb')) where module_key = 'website') then raise exception 'FALLO: Business sin módulo web'; end if;
  if exists (select 1 from private.ws_modules((select v::uuid from t_ctx where k='we')) where module_key = 'website') then raise exception 'FALLO: Personal con módulo web'; end if;
  if private.site_photo_limit((select v::uuid from t_ctx where k='wp')) <> 30 or private.site_photo_limit((select v::uuid from t_ctx where k='wb')) <> 80 then raise exception 'FALLO: límites de fotos'; end if;
end $$;

-- 2. Crear, validar dirección y publicar
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000005a1', true);
do $$ declare ws uuid := (select v::uuid from t_ctx where k='wp'); wb uuid := (select v::uuid from t_ctx where k='wb'); begin
  begin insert into public.sites(workspace_id, slug) values (ws, 'admin'); raise exception 'FALLO: dirección reservada aceptada';
  exception when sqlstate 'P0001' then null; end;
  begin insert into public.sites(workspace_id, slug) values (ws, 'Con Espacios'); raise exception 'FALLO: dirección inválida aceptada';
  exception when check_violation then null; end;
  begin insert into public.sites(workspace_id, slug) values (wb, 'robada'); raise exception 'FALLO: creó la página de otro negocio';
  exception when insufficient_privilege then null; end;
  insert into public.sites(workspace_id, slug, template, content) values (ws, 'ana-eventos', 'navidad_clasica', '{"hero":{"title":"Ana Eventos"}}');
  if public.site_slug_available('ana-eventos', ws) is not true then raise exception 'FALLO: su propia dirección no aparece libre'; end if;
  if public.site_slug_available('ana-eventos', wb) is not false then raise exception 'FALLO: dirección tomada aparece libre'; end if;
  if public.site_slug_available('acceso', ws) then raise exception 'FALLO: reservada aparece libre'; end if;
end $$;
reset role;

-- 3. Visitante: no ve borradores; sí la publicada; Personal no puede tener página
set local role anon;
do $$ begin
  if public.public_site('ana-eventos') is not null then raise exception 'FALLO: se ve un borrador'; end if;
end $$;
reset role;
update public.sites set is_published = true where slug = 'ana-eventos';
set local role anon;
do $$ declare d jsonb := public.public_site('ANA-EVENTOS'); begin
  if d is null or d->'content'->'hero'->>'title' <> 'Ana Eventos' or d->'business'->>'name' <> 'Ana Eventos' then raise exception 'FALLO: página publicada %', d; end if;
  if d->'business' ? 'tax_id' then raise exception 'FALLO: expone datos de más'; end if;
end $$;
reset role;
do $$ begin
  if (select published_at from public.sites where slug = 'ana-eventos') is null then raise exception 'FALLO: sin fecha de publicación'; end if;
  begin insert into public.sites(workspace_id, slug) values ((select v::uuid from t_ctx where k='we'), 'boda-eva'); raise exception 'FALLO: Personal con página';
  exception when sqlstate 'P0001' then null; end;
  -- cuenta desactivada: la página deja de verse
  update public.workspaces set is_disabled = true where id = (select v::uuid from t_ctx where k='wp');
  if public.public_site('ana-eventos') is not null then raise exception 'FALLO: cuenta desactivada sigue visible'; end if;
end $$;

-- 4. Otro negocio no ve ni cambia la página ajena
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000005a2', true);
do $$ begin
  if exists (select 1 from public.sites where slug = 'ana-eventos') then raise exception 'FALLO: ve la página de otro negocio'; end if;
  update public.sites set content = '{}' where slug = 'ana-eventos';
  if public.site_photo_usage((select v::uuid from t_ctx where k='wp')) is not null then raise exception 'FALLO: ve uso de fotos ajeno'; end if;
end $$;
reset role;
do $$ begin
  if (select content->'hero'->>'title' from public.sites where slug = 'ana-eventos') is distinct from 'Ana Eventos' then raise exception 'FALLO: otro negocio cambió la página'; end if;
end $$;

select 'OK 022 sites';
rollback;
