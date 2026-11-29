begin;
create temp table t_ctx (k text primary key, v text);
grant all on t_ctx to authenticated, service_role, anon;
insert into auth.users(id) values ('00000000-0000-0000-0000-0000000000aa'),('00000000-0000-0000-0000-0000000000a1'),('00000000-0000-0000-0000-0000000000a2'),('00000000-0000-0000-0000-0000000000a3');
insert into t_ctx select 'c', code from private.create_access_code('signup','professional',(select id from public.plans where key='pro_mensual'),null,'{}',null,null,null,null,1,null);
set local role service_role;
insert into t_ctx select 'ws', (public.svc_complete_signup((select v from t_ctx where k='c'),'ip:t','00000000-0000-0000-0000-0000000000aa','pro_a','Pro A',null,'Pro A','{}'))->>'workspace_id';
reset role;
insert into public.profiles(id, username, full_name) values ('00000000-0000-0000-0000-0000000000a1','pro_b','Bruno Bravo'),('00000000-0000-0000-0000-0000000000a2','pro_c','Carla Cruz'),('00000000-0000-0000-0000-0000000000a3','pro_d','Dora Diaz');
do $$
declare ws uuid := (select v::uuid from t_ctx where k='ws'); r jsonb;
begin
  if (select price from public.plans where key='pro_mensual') <> 9.99 or (select price from public.plans where key='biz_empresarial') <> 50 then raise exception 'FALLO precios'; end if;
  if not exists (select 1 from private.ws_modules(ws) where module_key='team') then raise exception 'FALLO: profesional sin equipo'; end if;
  -- 2 incluidos: el propietario + 1
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000aa', true);
  r := public.svc_team_check(ws, '00000000-0000-0000-0000-0000000000aa', null, 'staff');
  if not (r->>'ok')::boolean then raise exception 'FALLO: no deja el segundo usuario %', r; end if;
  insert into public.workspace_members(workspace_id, user_id, role) values (ws, '00000000-0000-0000-0000-0000000000a1', 'staff');
  r := public.svc_team_check(ws, '00000000-0000-0000-0000-0000000000aa', null, 'staff');
  if (r->>'ok')::boolean then raise exception 'FALLO: dejó un tercero sin pagar'; end if;
  -- 2 usuarios adicionales → 4
  update public.subscriptions set extra_members = 2 where workspace_id = ws;
  r := public.svc_team_check(ws, '00000000-0000-0000-0000-0000000000aa', null, 'staff');
  if not (r->>'ok')::boolean then raise exception 'FALLO: adicional no suma'; end if;
  insert into public.workspace_members(workspace_id, user_id, role) values (ws, '00000000-0000-0000-0000-0000000000a2', 'staff'), (ws, '00000000-0000-0000-0000-0000000000a3', 'staff');
  r := public.svc_team_check(ws, '00000000-0000-0000-0000-0000000000aa', null, 'staff');
  if (r->>'ok')::boolean then raise exception 'FALLO: superó lo contratado'; end if;
  r := public.workspace_seats(ws);
  if (r->>'total')::int <> 4 or (r->>'total_price')::numeric <> 11.99 or (r->>'used')::int <> 4 then raise exception 'FALLO asientos %', r; end if;
  update public.subscriptions set plan_id = (select id from public.plans where key='pro_anual'), extra_members = 3 where workspace_id = ws;
  r := public.workspace_seats(ws);
  if (r->>'total_price')::numeric <> 135 then raise exception 'FALLO anual %', r; end if;
  if (select string_agg(p.key||'='||e.limit_value, ',' order by p.key) from public.plan_entitlements e join public.plans p on p.id=e.plan_id where e.feature_key='members.max')
     <> 'biz_empresarial=30,biz_inicial=3,biz_profesional=10,personal_anual=1,personal_mensual=1,pro_anual=2,pro_mensual=2' then
    raise exception 'FALLO usuarios %', (select string_agg(p.key||'='||e.limit_value, ',' order by p.sort) from public.plan_entitlements e join public.plans p on p.id=e.plan_id where e.feature_key='members.max'); end if;
end $$;
select 'TODAS LAS PRUEBAS DE PRECIOS Y USUARIOS PASARON' as resultado;
rollback;
