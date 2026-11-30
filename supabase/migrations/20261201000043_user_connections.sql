-- =====================================================================
-- Historial de conexiones (últimos 7 días) para el panel de administración.
-- Una "conexión" es un periodo de uso continuo desde un dispositivo: si la
-- persona deja de usar el sistema más de 30 minutos, la siguiente vez se
-- registra como una conexión nueva. Se guardan solo 7 días.
-- =====================================================================

create table public.user_connections (
  id            bigint generated always as identity primary key,
  user_id       uuid not null references public.profiles(id) on delete cascade,
  label         text not null check (char_length(label) between 1 and 80),
  kind          text not null check (kind in ('phone','tablet','desktop')),
  started_at    timestamptz not null default now(),
  last_seen_at  timestamptz not null default now()
);
create index user_connections_user_idx on public.user_connections(user_id, last_seen_at desc);
create index user_connections_age_idx on public.user_connections(last_seen_at);
alter table public.user_connections enable row level security;   -- sin políticas: solo funciones
revoke all on public.user_connections from anon, authenticated;

create or replace function public.touch_activity(p_kind text default null, p_label text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_label text := nullif(left(trim(coalesce(p_label, '')), 80), ''); v_id bigint;
begin
  if v_uid is null then return; end if;
  insert into public.user_activity(user_id, last_seen_at) values (v_uid, now())
  on conflict (user_id) do update set last_seen_at = now()
    where public.user_activity.last_seen_at < now() - interval '2 minutes';
  if v_label is not null and p_kind in ('phone','tablet','desktop') then
    insert into public.user_devices(user_id, label, kind) values (v_uid, v_label, p_kind)
    on conflict (user_id, label) do update set last_seen_at = now(), kind = excluded.kind
      where public.user_devices.last_seen_at < now() - interval '2 minutes';
    -- Conexión en curso (mismo dispositivo, usado en los últimos 30 min) o una nueva
    select id into v_id from public.user_connections
     where user_id = v_uid and label = v_label and last_seen_at > now() - interval '30 minutes'
     order by last_seen_at desc limit 1;
    if v_id is null then
      insert into public.user_connections(user_id, label, kind) values (v_uid, v_label, p_kind);
      delete from public.user_connections where user_id = v_uid and last_seen_at < now() - interval '7 days';
    else
      update public.user_connections set last_seen_at = now() where id = v_id and last_seen_at < now() - interval '1 minute';
    end if;
  end if;
end $$;

-- Limpieza general (usuarios que ya no entran): cada hora
create or replace function private.prune_user_connections()
returns void language sql security definer set search_path = '' as $$
  delete from public.user_connections where last_seen_at < now() - interval '7 days';
$$;
revoke execute on function private.prune_user_connections() from public, anon, authenticated;
select cron.schedule('eventos360-prune-connections', '17 * * * *', $$ select private.prune_user_connections() $$);

-- Historial de un usuario o de todos los miembros de un espacio (solo administradores)
create or replace function public.admin_connections(p_user uuid default null, p_workspace_id uuid default null)
returns table (id bigint, user_id uuid, username text, full_name text, label text, kind text, started_at timestamptz, last_seen_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_platform_admin() then raise exception 'No autorizado' using errcode = '42501'; end if;
  if p_user is null and p_workspace_id is null then raise exception 'Indica un usuario o un espacio.' using errcode = 'P0001'; end if;
  return query
  select c.id, c.user_id, pr.username::text, pr.full_name, c.label, c.kind, c.started_at, c.last_seen_at
    from public.user_connections c join public.profiles pr on pr.id = c.user_id
   where c.last_seen_at > now() - interval '7 days'
     and (p_user is null or c.user_id = p_user)
     and (p_workspace_id is null or c.user_id in (select m.user_id from public.workspace_members m where m.workspace_id = p_workspace_id))
   order by c.last_seen_at desc
   limit 1000;
end $$;
revoke execute on function public.admin_connections(uuid, uuid) from public, anon;
grant execute on function public.admin_connections(uuid, uuid) to authenticated;
