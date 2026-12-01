-- Pruebas · Contador de visitas y pedidos, índice público (se revierte)
begin;
create temp table t_ctx (k text primary key, v text);
grant all on t_ctx to authenticated, service_role, anon;
insert into auth.users(id) values ('00000000-0000-0000-0000-0000000006a1'), ('00000000-0000-0000-0000-0000000006a2');
insert into t_ctx select 'c1', code from private.create_access_code('signup','professional',(select id from public.plans where key='pro_mensual'),null,'{}',null,null,null,null,1,null);
insert into t_ctx select 'c2', code from private.create_access_code('signup','professional',(select id from public.plans where key='pro_mensual'),null,'{}',null,null,null,null,1,null);
set local role service_role;
insert into t_ctx select 'w1', (public.svc_complete_signup((select v from t_ctx where k='c1'),'ip:t','00000000-0000-0000-0000-0000000006a1','st_uno','Uno',null,'Negocio Uno','{}'))->>'workspace_id';
insert into t_ctx select 'w2', (public.svc_complete_signup((select v from t_ctx where k='c2'),'ip:t','00000000-0000-0000-0000-0000000006a2','st_dos','Dos',null,'Negocio Dos','{}'))->>'workspace_id';
reset role;
insert into public.sites(workspace_id, slug, is_published, content) select v::uuid, 'negocio-uno', true, '{"hero":{"title":"Uno","text":"Decoración","image":"x/y.webp"}}' from t_ctx where k='w1';
insert into public.sites(workspace_id, slug, is_published) select v::uuid, 'negocio-dos', false from t_ctx where k='w2';

set local role anon;
select public.site_track('negocio-uno', 'view'); select public.site_track('NEGOCIO-UNO', 'view'); select public.site_track('negocio-uno', 'whatsapp');
select public.site_track('negocio-dos', 'view'); select public.site_track('negocio-uno', 'hack');
do $$ begin
  if exists (select 1 from public.public_sites_index() where slug = 'negocio-dos') then raise exception 'FALLO: borrador en el índice'; end if;
  if (select image_bucket from public.public_sites_index() where slug = 'negocio-uno') is distinct from 'site-media' then raise exception 'FALLO: imagen del índice'; end if;
end $$;
do $$ begin perform 1 from public.site_stats; raise exception 'FALLO: anónimo lee estadísticas'; exception when insufficient_privilege then null; end $$;
reset role;
do $$ begin
  if (select views from public.site_stats where workspace_id = (select v::uuid from t_ctx where k='w1')) <> 2 then raise exception 'FALLO: visitas'; end if;
  if (select whatsapp from public.site_stats where workspace_id = (select v::uuid from t_ctx where k='w1')) <> 1 then raise exception 'FALLO: pedidos'; end if;
  if exists (select 1 from public.site_stats where workspace_id = (select v::uuid from t_ctx where k='w2')) then raise exception 'FALLO: contó un borrador'; end if;
end $$;
-- el otro negocio no ve las estadísticas ajenas
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000006a2', true);
do $$ begin if exists (select 1 from public.site_stats) then raise exception 'FALLO: ve estadísticas ajenas'; end if; end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000006a1', true);
do $$ begin if (select sum(views) from public.site_stats) <> 2 then raise exception 'FALLO: el dueño no ve sus visitas'; end if; end $$;
reset role;
select 'OK 023 site stats';
rollback;
