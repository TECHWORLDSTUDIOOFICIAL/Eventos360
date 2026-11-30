-- =====================================================================
-- Invitaciones digitales v2
--   * Galería de plantillas (definidas en la app; aquí solo se guarda la clave)
--   * Paleta, letra de los nombres, apertura animada
--   * Secciones opcionales: cuenta regresiva, cronograma, regalos, hashtag
--   * Música de fondo (cualquier formato de audio, hasta 15 MB)
--   * La invitación caduca al terminar el día del evento: deja de mostrarse
--     y la música se borra del almacenamiento (función invitation-cleanup)
-- =====================================================================

alter table public.invitations drop constraint if exists invitations_template_check;
alter table public.invitations
  add constraint invitations_template_check check (template ~ '^[a-z0-9_]{2,40}$'),
  add column palette        text check (palette ~ '^[a-z0-9_]{1,30}$'),
  add column name_font      text check (name_font ~ '^[a-z0-9_]{1,30}$'),
  add column opening        text not null default 'sobre' check (opening in ('sobre','cortina','ninguna')),
  add column show_countdown boolean not null default true,
  add column show_schedule  boolean not null default false,
  add column gifts_text     text check (char_length(gifts_text) <= 600),
  add column hashtag        text check (char_length(hashtag) <= 60),
  add column music_path     text check (char_length(music_path) <= 300),
  add column music_name     text check (char_length(music_name) <= 160),
  add column music_cleared_at timestamptz;

-- Música: bucket público (la escuchan los invitados), cualquier audio, hasta 15 MB.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('invitation-music', 'invitation-music', true, 15728640, array['audio/*'])
on conflict (id) do update set public = true, file_size_limit = 15728640, allowed_mime_types = array['audio/*'];

create policy "e360 miembros leen musica" on storage.objects for select to authenticated
  using (bucket_id = 'invitation-music' and private.storage_ws(name) in (select private.user_workspace_ids()));
create policy "e360 miembros suben musica" on storage.objects for insert to authenticated
  with check (bucket_id = 'invitation-music' and private.can_write(private.storage_ws(name)));
create policy "e360 miembros cambian musica" on storage.objects for update to authenticated
  using (bucket_id = 'invitation-music' and private.can_write(private.storage_ws(name)))
  with check (bucket_id = 'invitation-music' and private.can_write(private.storage_ws(name)));
create policy "e360 miembros borran musica" on storage.objects for delete to authenticated
  using (bucket_id = 'invitation-music' and private.can_write(private.storage_ws(name)));

-- La música debe estar en la carpeta del propio espacio
create or replace function private.invitations_music_check()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.music_path is not null and private.storage_ws(new.music_path) is distinct from new.workspace_id then
    raise exception 'Archivo de música no válido.' using errcode = 'P0001';
  end if;
  if new.music_path is distinct from coalesce(old.music_path, null) and new.music_path is not null then new.music_cleared_at := null; end if;
  if new.music_path is null then new.music_name := null; end if;
  return new;
end $$;
create trigger invitations_music_check before insert or update on public.invitations for each row execute function private.invitations_music_check();

-- ¿Ya terminó el día del evento? (en la zona horaria del espacio)
create or replace function private.event_day_over(p_starts timestamptz, p_ends timestamptz, p_tz text)
returns boolean language sql stable set search_path = '' as $$
  select p_starts is not null
     and (now() at time zone p_tz)::date > (coalesce(p_ends, p_starts) at time zone p_tz)::date;
$$;

-- Página pública: datos de la invitación del invitado (o "caducada" si el evento ya pasó)
create or replace function public.public_invitation(p_token text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v jsonb; r record;
begin
  if p_token is null or char_length(p_token) < 16 or char_length(p_token) > 64 then return null; end if;
  select g, e, w, i into r
    from public.guests g
    join public.events e on e.id = g.event_id
    join public.workspaces w on w.id = g.workspace_id
    join public.invitations i on i.event_id = e.id
   where g.invite_token = p_token and i.is_published and not w.is_disabled
     and exists (select 1 from public.subscriptions s where s.workspace_id = w.id and s.status in ('trialing','active','past_due'));
  if not found then return null; end if;
  if private.event_day_over((r.e).starts_at, (r.e).ends_at, (r.w).timezone) then
    return jsonb_build_object('expired', true, 'event', jsonb_build_object('name', (r.e).name, 'honorees', (r.e).honorees),
      'invitation', jsonb_build_object('template', (r.i).template, 'accent_color', (r.i).accent_color, 'palette', (r.i).palette));
  end if;
  v := jsonb_build_object(
    'guest', jsonb_build_object('first_name', (r.g).first_name, 'last_name', (r.g).last_name, 'max_companions', (r.g).max_companions,
                                'status', (r.g).status, 'adults', (r.g).adults, 'children', (r.g).children, 'rsvp_message', (r.g).rsvp_message,
                                'responded_at', (r.g).responded_at),
    'event', jsonb_build_object('name', (r.e).name, 'category', (r.e).category, 'honorees', (r.e).honorees, 'starts_at', (r.e).starts_at,
                                'ends_at', (r.e).ends_at, 'venue_name', (r.e).venue_name, 'venue_address', (r.e).venue_address,
                                'venue_map_url', (r.e).venue_map_url, 'cover_path', (r.e).cover_path, 'timezone', (r.w).timezone, 'locale', (r.w).locale),
    'invitation', jsonb_build_object('template', (r.i).template, 'accent_color', (r.i).accent_color, 'title', (r.i).title, 'message', (r.i).message,
                                     'dress_code', (r.i).dress_code, 'rsvp_deadline', (r.i).rsvp_deadline,
                                     'palette', (r.i).palette, 'name_font', (r.i).name_font, 'opening', (r.i).opening,
                                     'show_countdown', (r.i).show_countdown, 'show_schedule', (r.i).show_schedule,
                                     'gifts_text', (r.i).gifts_text, 'hashtag', (r.i).hashtag,
                                     'music_path', case when (r.i).music_cleared_at is null then (r.i).music_path end,
                                     'rsvp_open', ((r.i).rsvp_deadline is null or (r.i).rsvp_deadline >= (now() at time zone (r.w).timezone)::date)
                                                  and (r.e).status not in ('canceled','done')),
    'schedule', case when (r.i).show_schedule then (
        select coalesce(jsonb_agg(jsonb_build_object('time', to_char(s.start_time, 'HH24:MI'), 'title', s.title) order by s.start_time), '[]'::jsonb)
          from public.event_schedule_items s where s.event_id = (r.e).id) else '[]'::jsonb end);
  return v;
end $$;

-- Limpieza: música de invitaciones cuyo evento ya pasó (la ejecuta la función invitation-cleanup)
create or replace function public.svc_invitation_music_due()
returns table (invitation_id uuid, music_path text)
language sql stable security definer set search_path = '' as $$
  select i.id, i.music_path
    from public.invitations i
    join public.events e on e.id = i.event_id
    join public.workspaces w on w.id = i.workspace_id
   where i.music_path is not null and i.music_cleared_at is null
     and private.event_day_over(e.starts_at, e.ends_at, w.timezone)
   limit 200;
$$;
create or replace function public.svc_invitation_music_cleared(p_ids uuid[])
returns void language sql security definer set search_path = '' as $$
  update public.invitations set music_cleared_at = now(), music_path = null where id = any(p_ids);
$$;
revoke execute on function public.svc_invitation_music_due(), public.svc_invitation_music_cleared(uuid[]) from public, anon, authenticated;
grant execute on function public.svc_invitation_music_due(), public.svc_invitation_music_cleared(uuid[]) to service_role;

-- Cada hora: borrar la música de las invitaciones cuyo evento ya pasó
select cron.schedule('eventos360-invitation-cleanup', '53 * * * *', $$
  select net.http_post(url := 'https://xfcjljrlzlerizckaxut.supabase.co/functions/v1/invitation-cleanup',
    headers := '{"Content-Type":"application/json"}'::jsonb, body := '{}'::jsonb)
$$);
