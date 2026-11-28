-- =====================================================================
-- Eventos360 · Etapa 10A · Galerías y entregas (Fotografía y video)
-- Galerías privadas para el cliente (enlace + PIN), favoritos y selección,
-- comentarios, descargas, enlaces externos (Drive, YouTube…), edición con
-- filtros (se guarda el original), espacio por plan y borrado automático:
-- la galería vence a más tardar 7 días después de publicarse y sus fotos
-- se eliminan de Eventos360. (Migración solo aditiva.)
-- =====================================================================

update public.modules set name = 'Galerías y entregas' where key = 'deliverables';
update public.specialty_modules set label_override = null where specialty_key = 'photo_video' and module_key = 'deliverables';

create extension if not exists pg_net;

-- Bucket público con rutas imposibles de adivinar (uuid); las rutas solo se entregan
-- después de validar el enlace y el PIN, y los archivos se borran al vencer.
insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
  values ('galleries', 'galleries', true, 10485760, array['image/jpeg','image/webp'])
  on conflict (id) do nothing;

-- ---------------------------------------------------------------------
-- Galerías
-- ---------------------------------------------------------------------
create table public.galleries (
  id                uuid primary key default gen_random_uuid(),
  workspace_id      uuid not null references public.workspaces(id) on delete cascade,
  title             text not null check (char_length(title) between 2 and 160),
  customer_id       uuid,
  event_id          uuid,
  status            text not null default 'draft' check (status in ('draft','published','expired','deleting')),
  message           text check (char_length(message) <= 2000),        -- mensaje para el cliente
  token             text not null unique default private.random_token(16),
  pin               text check (pin ~ '^[0-9]{4,6}$'),
  allow_download    boolean not null default true,
  watermark         boolean not null default false,
  selection_limit   int check (selection_limit between 1 and 5000),   -- "elige 60 para tu álbum"
  expiry_days       int not null default 7 check (expiry_days between 1 and 7),
  due_date          date,                                             -- fecha prometida de entrega
  links             jsonb not null default '[]'::jsonb,               -- Drive, YouTube, Vimeo, Dropbox…
  cover_photo_id    uuid,
  published_at      timestamptz,
  expires_at        timestamptz,
  views             int not null default 0,
  downloads         int not null default 0,
  submitted_at      timestamptz,                                      -- el cliente envió su selección
  submitted_by      text,
  photos_count      int not null default 0,                           -- calculado
  bytes_total       bigint not null default 0,                        -- calculado
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (workspace_id, id),
  foreign key (workspace_id, customer_id) references public.customers(workspace_id, id) on delete set null (customer_id),
  foreign key (workspace_id, event_id) references public.events(workspace_id, id) on delete set null (event_id),
  check (jsonb_typeof(links) = 'array' and jsonb_array_length(links) <= 20)
);
create index galleries_ws_idx on public.galleries(workspace_id, created_at desc);
create index galleries_expiry_idx on public.galleries(status, expires_at);
create trigger galleries_touch before update on public.galleries for each row execute function private.touch_updated_at();

create table public.gallery_photos (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references public.workspaces(id) on delete cascade,
  gallery_id    uuid not null,
  section       text check (char_length(section) <= 60),
  file_name     text not null check (char_length(file_name) <= 200),   -- nombre original (para buscarlo en Lightroom)
  width         int not null check (width between 1 and 4000),
  height        int not null check (height between 1 and 4000),
  bytes         bigint not null default 0 check (bytes >= 0),          -- foto + miniatura + original guardado
  has_original  boolean not null default false,                         -- se editó y se guardó la versión anterior
  edit          jsonb,                                                  -- ajustes aplicados
  version       int not null default 1,                                 -- para refrescar la imagen tras editar
  sort          int not null default 0,
  created_at    timestamptz not null default now(),
  unique (workspace_id, id),
  foreign key (workspace_id, gallery_id) references public.galleries(workspace_id, id) on delete cascade
);
create index gallery_photos_gallery_idx on public.gallery_photos(gallery_id, section, sort);

create table public.gallery_favorites (
  id         uuid primary key default gen_random_uuid(),
  gallery_id uuid not null references public.galleries(id) on delete cascade,
  photo_id   uuid not null references public.gallery_photos(id) on delete cascade,
  visitor    text not null check (char_length(visitor) between 1 and 60),
  created_at timestamptz not null default now(),
  unique (photo_id, visitor)
);
create index gallery_favorites_gallery_idx on public.gallery_favorites(gallery_id);
create table public.gallery_comments (
  id         uuid primary key default gen_random_uuid(),
  gallery_id uuid not null references public.galleries(id) on delete cascade,
  photo_id   uuid not null references public.gallery_photos(id) on delete cascade,
  visitor    text not null check (char_length(visitor) between 1 and 60),
  body       text not null check (char_length(body) between 1 and 500),
  created_at timestamptz not null default now()
);
create index gallery_comments_gallery_idx on public.gallery_comments(gallery_id);
create table public.gallery_access_log (
  id         bigint generated always as identity primary key,
  gallery_id uuid not null references public.galleries(id) on delete cascade,
  ip         text not null,
  ok         boolean not null,
  created_at timestamptz not null default now()
);
create index gallery_access_log_idx on public.gallery_access_log(gallery_id, created_at desc);

-- ---------------------------------------------------------------------
-- Reglas
-- ---------------------------------------------------------------------

-- Fotos: solo en galerías vigentes; contar espacio y respetar el límite del plan.
create or replace function private.gallery_photos_before()
returns trigger language plpgsql security definer set search_path = '' as $$
declare g public.galleries; v_limit int; v_enabled boolean; v_used bigint;
begin
  select * into g from public.galleries where id = new.gallery_id;
  if g.status not in ('draft','published') then raise exception 'La galería ya venció.' using errcode = 'P0001'; end if;
  if tg_op = 'UPDATE' then new.version := case when new.bytes <> old.bytes or new.edit is distinct from old.edit or new.has_original <> old.has_original then old.version + 1 else old.version end; end if;
  if tg_op = 'INSERT' or new.bytes > old.bytes then
    select is_enabled, limit_value into v_enabled, v_limit from private.ws_entitlement(new.workspace_id, 'storage.mb');
    select coalesce(sum(p.bytes), 0) into v_used from public.gallery_photos p join public.galleries gg on gg.id = p.gallery_id
      where p.workspace_id = new.workspace_id and gg.status in ('draft','published') and p.id <> new.id;
    if v_limit is not null and v_used + new.bytes > v_limit::bigint * 1048576 then
      raise exception 'No hay espacio: tu plan incluye % GB para galerías y ya usas %. Elimina galerías que ya entregaste o mejora tu plan.',
        round(v_limit / 1024.0, 1), round(v_used / 1073741824.0, 2) || ' GB' using errcode = 'P0001', hint = 'plan_limit_reached';
    end if;
  end if;
  return new;
end $$;
create trigger gallery_photos_before before insert or update on public.gallery_photos for each row execute function private.gallery_photos_before();
create or replace function private.gallery_photos_after()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_gallery uuid := coalesce(new.gallery_id, old.gallery_id);
begin
  update public.galleries set photos_count = (select count(*) from public.gallery_photos where gallery_id = v_gallery),
    bytes_total = (select coalesce(sum(bytes), 0) from public.gallery_photos where gallery_id = v_gallery),
    cover_photo_id = case when cover_photo_id is null or not exists (select 1 from public.gallery_photos where id = cover_photo_id) then
      (select id from public.gallery_photos where gallery_id = v_gallery order by section nulls first, sort, created_at limit 1) else cover_photo_id end
  where id = v_gallery;
  return null;
end $$;
create trigger gallery_photos_after after insert or update of bytes or delete on public.gallery_photos for each row execute function private.gallery_photos_after();

-- Espacio usado del negocio (para el medidor)
create or replace function public.gallery_storage(p_ws uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select case when p_ws in (select private.user_workspace_ids()) then jsonb_build_object(
    'used_bytes', (select coalesce(sum(p.bytes), 0) from public.gallery_photos p join public.galleries g on g.id = p.gallery_id where p.workspace_id = p_ws and g.status in ('draft','published')),
    'limit_mb', (select limit_value from private.ws_entitlement(p_ws, 'storage.mb'))) end;
$$;
grant execute on function public.gallery_storage(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- Página del cliente (sin cuenta)
-- ---------------------------------------------------------------------
create or replace function private.gallery_open(p_token text, p_pin text)
returns public.galleries language plpgsql security definer set search_path = '' as $$
declare g public.galleries; v_headers jsonb; v_ip text;
begin
  if p_token is null or char_length(p_token) < 16 then return null; end if;
  select * into g from public.galleries where token = p_token;
  if not found or g.status <> 'published' or g.expires_at <= now() or not private.ws_public_ok(g.workspace_id) then return null; end if;
  if g.pin is not null then
    begin v_headers := current_setting('request.headers', true)::jsonb; exception when others then v_headers := '{}'::jsonb; end;
    v_ip := coalesce(nullif(trim(split_part(coalesce(v_headers->>'x-forwarded-for', v_headers->>'x-real-ip', ''), ',', 1)), ''), 'desconocida');
    if (select count(*) from public.gallery_access_log where gallery_id = g.id and ip = v_ip and not ok and created_at > now() - interval '15 minutes') >= 8 then
      raise exception 'Demasiados intentos. Espera 15 minutos.' using errcode = 'P0001';
    end if;
    if p_pin is distinct from g.pin then
      insert into public.gallery_access_log(gallery_id, ip, ok) values (g.id, v_ip, false);
      return null;
    end if;
  end if;
  return g;
end $$;

create or replace function public.public_gallery(p_token text, p_pin text, p_visitor text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare g public.galleries; v_exists boolean;
begin
  select exists (select 1 from public.galleries where token = p_token and status = 'published' and expires_at > now()) into v_exists;
  if not v_exists then return jsonb_build_object('status', 'unavailable'); end if;
  g := private.gallery_open(p_token, p_pin);
  if g.id is null then return jsonb_build_object('status', 'pin', 'business', (select private.public_business(workspace_id) from public.galleries where token = p_token)); end if;
  update public.galleries set views = views + 1 where id = g.id;
  return jsonb_build_object('status', 'ok',
    'business', private.public_business(g.workspace_id) || jsonb_build_object('brand_color', (select brand_color from public.workspaces where id = g.workspace_id)),
    'gallery', jsonb_build_object('title', g.title, 'message', g.message, 'allow_download', g.allow_download, 'watermark', g.watermark,
      'selection_limit', g.selection_limit, 'expires_at', g.expires_at, 'links', g.links, 'cover_photo_id', g.cover_photo_id, 'submitted_at', g.submitted_at),
    'base', g.workspace_id || '/' || g.id,
    'photos', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'section', p.section, 'w', p.width, 'h', p.height, 'v', p.version, 'name', p.file_name)
                 order by p.section nulls first, p.sort, p.created_at), '[]') from public.gallery_photos p where p.gallery_id = g.id),
    'favorites', (select coalesce(jsonb_agg(f.photo_id), '[]') from public.gallery_favorites f where f.gallery_id = g.id and f.visitor = trim(coalesce(p_visitor, ''))),
    'comments', (select coalesce(jsonb_agg(jsonb_build_object('photo_id', c.photo_id, 'visitor', c.visitor, 'body', c.body, 'at', c.created_at) order by c.created_at), '[]')
                 from public.gallery_comments c where c.gallery_id = g.id));
end $$;

create or replace function public.public_gallery_favorite(p_token text, p_pin text, p_visitor text, p_photo uuid, p_on boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare g public.galleries; v_count int; v_visitor text := trim(coalesce(p_visitor, ''));
begin
  g := private.gallery_open(p_token, p_pin);
  if g.id is null then return jsonb_build_object('ok', false, 'message', 'La galería ya no está disponible.'); end if;
  if char_length(v_visitor) < 2 then return jsonb_build_object('ok', false, 'message', 'Escribe tu nombre para guardar favoritas.'); end if;
  if not exists (select 1 from public.gallery_photos where id = p_photo and gallery_id = g.id) then return jsonb_build_object('ok', false, 'message', 'Foto no encontrada.'); end if;
  if p_on then
    select count(*) into v_count from public.gallery_favorites where gallery_id = g.id and visitor = v_visitor;
    if g.selection_limit is not null and v_count >= g.selection_limit then
      return jsonb_build_object('ok', false, 'message', format('Puedes elegir hasta %s fotos. Quita alguna para agregar otra.', g.selection_limit));
    end if;
    if v_count >= 5000 then return jsonb_build_object('ok', false, 'message', 'Demasiadas favoritas.'); end if;
    insert into public.gallery_favorites(gallery_id, photo_id, visitor) values (g.id, p_photo, v_visitor) on conflict do nothing;
  else
    delete from public.gallery_favorites where photo_id = p_photo and visitor = v_visitor and gallery_id = g.id;
  end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.public_gallery_comment(p_token text, p_pin text, p_visitor text, p_photo uuid, p_body text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare g public.galleries; v_visitor text := trim(coalesce(p_visitor, ''));
begin
  g := private.gallery_open(p_token, p_pin);
  if g.id is null then return jsonb_build_object('ok', false, 'message', 'La galería ya no está disponible.'); end if;
  if char_length(v_visitor) < 2 then return jsonb_build_object('ok', false, 'message', 'Escribe tu nombre.'); end if;
  if char_length(trim(coalesce(p_body, ''))) < 1 then return jsonb_build_object('ok', false, 'message', 'Escribe el comentario.'); end if;
  if (select count(*) from public.gallery_comments where gallery_id = g.id and created_at > now() - interval '1 hour') >= 120 then
    return jsonb_build_object('ok', false, 'message', 'Demasiados comentarios seguidos. Intenta más tarde.');
  end if;
  if not exists (select 1 from public.gallery_photos where id = p_photo and gallery_id = g.id) then return jsonb_build_object('ok', false, 'message', 'Foto no encontrada.'); end if;
  insert into public.gallery_comments(gallery_id, photo_id, visitor, body) values (g.id, p_photo, v_visitor, left(trim(p_body), 500));
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.public_gallery_submit(p_token text, p_pin text, p_visitor text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare g public.galleries; v_visitor text := trim(coalesce(p_visitor, '')); v_count int;
begin
  g := private.gallery_open(p_token, p_pin);
  if g.id is null then return jsonb_build_object('ok', false, 'message', 'La galería ya no está disponible.'); end if;
  select count(*) into v_count from public.gallery_favorites where gallery_id = g.id and visitor = v_visitor;
  if v_count = 0 then return jsonb_build_object('ok', false, 'message', 'Marca tus fotos favoritas antes de enviar.'); end if;
  update public.galleries set submitted_at = now(), submitted_by = v_visitor where id = g.id;
  return jsonb_build_object('ok', true, 'count', v_count);
end $$;

create or replace function public.public_gallery_download(p_token text, p_pin text, p_count int)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare g public.galleries;
begin
  g := private.gallery_open(p_token, p_pin);
  if g.id is null or not g.allow_download then return jsonb_build_object('ok', false); end if;
  update public.galleries set downloads = downloads + greatest(1, least(coalesce(p_count, 1), 5000)) where id = g.id;
  return jsonb_build_object('ok', true);
end $$;
grant execute on function public.public_gallery(text, text, text), public.public_gallery_favorite(text, text, text, uuid, boolean),
  public.public_gallery_comment(text, text, text, uuid, text), public.public_gallery_submit(text, text, text),
  public.public_gallery_download(text, text, int) to anon, authenticated;

-- Vencimiento: máximo 7 días desde que se publica y no se alarga. Vistas, descargas y selección
-- solo las cambian las funciones del sistema (página del cliente y limpieza).
-- (Se ejecuta con el rol de quien hace el cambio, para distinguir al navegador del sistema.)
create or replace function private.galleries_before()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare v_system boolean := pg_trigger_depth() > 1 or coalesce(current_setting('eventos360.cleanup', true), '') = 'on'
                            or current_user in ('postgres', 'supabase_admin', 'service_role');
begin
  if tg_op = 'INSERT' then
    new.status := 'draft'; new.published_at := null; new.expires_at := null; new.views := 0; new.downloads := 0;
    new.submitted_at := null; new.submitted_by := null; new.photos_count := 0; new.bytes_total := 0;
    return new;
  end if;
  new.token := old.token;
  if v_system then return new; end if;   -- página del cliente, contadores y limpieza
  new.views := old.views; new.downloads := old.downloads; new.submitted_at := old.submitted_at; new.submitted_by := old.submitted_by;
  new.photos_count := old.photos_count; new.bytes_total := old.bytes_total;
  if old.status in ('expired','deleting') and new.status <> old.status then
    raise exception 'Esta galería ya venció; crea una nueva para volver a entregar.' using errcode = 'P0001';
  end if;
  if new.status = 'expired' then new.status := old.status; end if;
  if new.status = 'published' and old.status = 'draft' then
    new.published_at := now();
    new.expires_at := now() + make_interval(days => new.expiry_days);
  elsif old.status = 'published' then
    new.published_at := old.published_at;
    new.expires_at := least(old.expires_at, old.published_at + make_interval(days => new.expiry_days));
    if new.status = 'draft' then new.status := 'published'; end if;
  else
    new.published_at := old.published_at; new.expires_at := old.expires_at;
  end if;
  return new;
end $$;
create trigger galleries_before before insert or update on public.galleries for each row execute function private.galleries_before();

-- ---------------------------------------------------------------------
-- Limpieza: lista de galerías por borrar (la función del servidor borra los archivos)
-- ---------------------------------------------------------------------
create or replace function private.galleries_due_cleanup()
returns table (gallery_id uuid, workspace_id uuid, action text) language sql stable security definer set search_path = '' as $$
  select id, workspace_id, case when status = 'deleting' or (status = 'draft' and created_at < now() - interval '30 days') then 'delete' else 'expire' end
    from public.galleries
   where status = 'deleting' or (status = 'published' and expires_at <= now()) or (status = 'draft' and created_at < now() - interval '30 days')
   limit 50;
$$;
create or replace function private.gallery_cleanup_done(p_gallery uuid, p_action text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform set_config('eventos360.cleanup', 'on', true);
  if p_action = 'delete' then
    delete from public.galleries where id = p_gallery;
  else
    delete from public.gallery_photos where gallery_id = p_gallery;
    update public.galleries set status = 'expired', cover_photo_id = null where id = p_gallery;
  end if;
  perform set_config('eventos360.cleanup', '', true);
end $$;
-- Solo la función del servidor (service_role) usa estas dos.
create or replace function public.svc_galleries_due()
returns table (gallery_id uuid, workspace_id uuid, action text, photo_ids uuid[]) language sql stable security definer set search_path = '' as $$
  select d.gallery_id, d.workspace_id, d.action, coalesce((select array_agg(p.id) from public.gallery_photos p where p.gallery_id = d.gallery_id), '{}')
    from private.galleries_due_cleanup() d;
$$;
create or replace function public.svc_gallery_cleanup_done(p_gallery uuid, p_action text)
returns void language sql security definer set search_path = '' as $$ select private.gallery_cleanup_done(p_gallery, p_action); $$;
revoke execute on function public.svc_galleries_due(), public.svc_gallery_cleanup_done(uuid, text) from public, anon, authenticated;
grant execute on function public.svc_galleries_due(), public.svc_gallery_cleanup_done(uuid, text) to service_role;

-- =====================================================================
-- RLS
-- =====================================================================
alter table public.galleries enable row level security;
alter table public.gallery_photos enable row level security;
alter table public.gallery_favorites enable row level security;
alter table public.gallery_comments enable row level security;
alter table public.gallery_access_log enable row level security;   -- sin políticas: solo funciones
grant select, insert, update on public.galleries to authenticated;
grant select, insert, update, delete on public.gallery_photos to authenticated;
grant select on public.gallery_favorites, public.gallery_comments to authenticated;
create policy "miembros leen" on public.galleries for select to authenticated using (workspace_id in (select private.user_workspace_ids()));
create policy "miembros crean" on public.galleries for insert to authenticated with check (private.can_write_module(workspace_id, 'deliverables'));
create policy "miembros editan" on public.galleries for update to authenticated
  using (private.can_write_module(workspace_id, 'deliverables')) with check (private.can_write_module(workspace_id, 'deliverables'));
create policy "miembros leen" on public.gallery_photos for select to authenticated using (workspace_id in (select private.user_workspace_ids()));
create policy "miembros crean" on public.gallery_photos for insert to authenticated with check (private.can_write_module(workspace_id, 'deliverables'));
create policy "miembros editan" on public.gallery_photos for update to authenticated
  using (private.can_write_module(workspace_id, 'deliverables')) with check (private.can_write_module(workspace_id, 'deliverables'));
create policy "miembros eliminan" on public.gallery_photos for delete to authenticated using (private.can_write_module(workspace_id, 'deliverables'));
create policy "miembros leen" on public.gallery_favorites for select to authenticated
  using (gallery_id in (select id from public.galleries where workspace_id in (select private.user_workspace_ids())));
create policy "miembros leen" on public.gallery_comments for select to authenticated
  using (gallery_id in (select id from public.galleries where workspace_id in (select private.user_workspace_ids())));

-- Archivos de galerías: solo quien maneja entregas sube, cambia o borra.
create policy "e360 galerias suben" on storage.objects for insert to authenticated
  with check (bucket_id = 'galleries' and private.can_write_module(private.storage_ws(name), 'deliverables'));
create policy "e360 galerias actualizan" on storage.objects for update to authenticated
  using (bucket_id = 'galleries' and private.can_write_module(private.storage_ws(name), 'deliverables'))
  with check (bucket_id = 'galleries' and private.can_write_module(private.storage_ws(name), 'deliverables'));
create policy "e360 galerias eliminan" on storage.objects for delete to authenticated
  using (bucket_id = 'galleries' and private.can_write_module(private.storage_ws(name), 'deliverables'));
create policy "e360 galerias leen" on storage.objects for select to authenticated
  using (bucket_id = 'galleries' and private.storage_ws(name) in (select private.user_workspace_ids()));

revoke all on public.galleries, public.gallery_photos, public.gallery_favorites, public.gallery_comments, public.gallery_access_log from anon;
