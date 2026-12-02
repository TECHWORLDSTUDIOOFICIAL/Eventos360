-- =====================================================================
-- Planos y mesas
--   * Plano a la medida (contorno libre, zonas, elementos fijos) y montaje
--     (mesas, sillas y objetos a escala real, en metros), guardado como JSON.
--   * Eventos (Personal, Profesional y Business con eventos): las mesas del
--     plano se sincronizan con event_tables, donde se sientan los invitados.
--   * Reservas de salón (Business · locales y espacios): plano y montaje de
--     cada reserva.
-- Además: en Business con eventos, las pestañas del evento (invitados,
-- invitación, mesas, cronograma y costos) quedan habilitadas para guardar.
-- =====================================================================

-- 1) Business con eventos: habilitar los módulos de las pestañas del evento
update public.modules set kinds = array_append(kinds, 'business'::public.workspace_kind)
 where key = 'budget' and not ('business' = any(kinds));
insert into public.specialty_modules(specialty_key, module_key, sort, label_override)
select s.specialty_key, m.key, 900 + row_number() over (), null
  from (select distinct specialty_key from public.specialty_modules where module_key = 'events') s
  cross join (values ('guests'), ('invitations'), ('seating'), ('schedule'), ('budget')) m(key)
on conflict (specialty_key, module_key) do nothing;

update public.modules set name = 'Planos y mesas' where key = 'seating';

-- 2) Planos
create table public.floor_plans (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references public.workspaces(id) on delete cascade,
  event_id      uuid unique,
  booking_id    uuid unique,
  data          jsonb not null default '{}'::jsonb check (pg_column_size(data) < 400000),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  check ((event_id is null) <> (booking_id is null)),
  foreign key (workspace_id, event_id) references public.events(workspace_id, id) on delete cascade,
  foreign key (workspace_id, booking_id) references public.bookings(workspace_id, id) on delete cascade
);
alter table public.floor_plans enable row level security;
create trigger floor_plans_touch before update on public.floor_plans for each row execute function private.touch_updated_at();
grant select, insert, update, delete on public.floor_plans to authenticated;
create policy "miembros leen" on public.floor_plans for select to authenticated
  using (workspace_id in (select private.user_workspace_ids()));
-- Los planos de eventos se guardan con save_event_plan (sincroniza las mesas); los de reservas, directo.
create policy "reservas crean" on public.floor_plans for insert to authenticated
  with check (booking_id is not null and private.can_write_module(workspace_id, 'bookings'));
create policy "reservas cambian" on public.floor_plans for update to authenticated
  using (booking_id is not null and private.can_write_module(workspace_id, 'bookings'))
  with check (booking_id is not null and private.can_write_module(workspace_id, 'bookings'));
create policy "reservas borran" on public.floor_plans for delete to authenticated
  using (booking_id is not null and private.can_write_module(workspace_id, 'bookings'));

-- Guarda el plano de un evento y sincroniza sus mesas (crea, cambia y quita).
-- Si una mesa con invitados se queda con menos sillas de las ocupadas, no guarda y lo explica.
create or replace function public.save_event_plan(p_event uuid, p_data jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_ws uuid; it jsonb; v_id uuid; v_ids uuid[] := '{}'; v_cap int; v_name text; v_sort int := 0; v_used int;
begin
  select workspace_id into v_ws from public.events where id = p_event;
  if v_ws is null or not private.can_write_module(v_ws, 'seating') then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  if jsonb_typeof(p_data) <> 'object' or jsonb_typeof(p_data->'items') <> 'array' or jsonb_typeof(p_data->'outline') <> 'array' then
    raise exception 'El plano no es válido.' using errcode = 'P0001';
  end if;
  for it in select value from jsonb_array_elements(p_data->'items') loop
    continue when coalesce(it->>'kind', '') not in ('round', 'rect', 'square', 'imperial', 'head');
    begin v_id := (it->>'id')::uuid; exception when others then raise exception 'El plano no es válido.' using errcode = 'P0001'; end;
    v_sort := v_sort + 1;
    v_cap := greatest(1, least(100, coalesce(nullif(it->>'seats', '')::int, 1)));
    v_name := left(coalesce(nullif(trim(it->>'label'), ''), 'Mesa ' || coalesce(it->>'number', v_sort::text)), 60);
    select coalesce(sum(private.guest_seats(g.status, g.adults, g.children, g.max_companions)), 0) into v_used
      from public.guests g where g.table_id = v_id and g.event_id = p_event;
    if v_used > v_cap then
      raise exception '«%» tiene % personas sentadas y quedaría con % sillas. Quita invitados de esa mesa o deja más sillas.', v_name, v_used, v_cap using errcode = 'P0001';
    end if;
    insert into public.event_tables(id, workspace_id, event_id, name, capacity, shape, sort)
    values (v_id, v_ws, p_event, v_name, v_cap, case when it->>'kind' = 'round' then 'round' else 'rect' end, v_sort)
    on conflict (id) do update set name = excluded.name, capacity = excluded.capacity, shape = excluded.shape, sort = excluded.sort
      where public.event_tables.event_id = p_event;
    v_ids := v_ids || v_id;
  end loop;
  delete from public.event_tables where event_id = p_event and not (id = any(v_ids));
  insert into public.floor_plans(workspace_id, event_id, data) values (v_ws, p_event, p_data)
  on conflict (event_id) do update set data = excluded.data;
  return jsonb_build_object('ok', true, 'tables', coalesce(array_length(v_ids, 1), 0));
end $$;
revoke execute on function public.save_event_plan(uuid, jsonb) from public, anon;
grant execute on function public.save_event_plan(uuid, jsonb) to authenticated;
