-- =====================================================================
-- Página web pública de cada negocio (planes Profesional y Business)
--   eventos360oficial.com/<direccion>
--   * Plantilla (diseño nuestro) + contenido editable (textos, imágenes,
--     precios, descuentos, IVA) guardado como JSON.
--   * Fotos en el bucket "site-media" (WebP comprimido): 30 en Profesional,
--     80 en Business.
--   * Los visitantes eligen productos/servicios y envían la solicitud por
--     WhatsApp (no se guarda nada del visitante).
-- =====================================================================

insert into public.modules(key, name, kinds, default_kinds, required_feature, sort)
values ('website', 'Mi página web', '{professional,business}', '{professional,business}', null, 900)
on conflict (key) do update set name = excluded.name, kinds = excluded.kinds, default_kinds = excluded.default_kinds;

-- Direcciones que usa el sistema y no pueden tomarse
create or replace function private.site_slug_reserved(p_slug text)
returns boolean language sql immutable set search_path = '' as $$
  select p_slug = any(array['acceso','registro','espacios','admin','administracion','imprimir','i','q','k','r','t','g','s','f','d','p','w','b','o',
    'api','app','www','eventos360','soporte','ayuda','terminos','privacidad','precios','planes','demo','login','salir','cuenta','configuracion',
    'suscripcion','cambiar-clave','pro','assets','static','favicon','robots','sitemap','index','404','null','undefined']);
$$;

create table public.sites (
  workspace_id  uuid primary key references public.workspaces(id) on delete cascade,
  slug          text not null unique check (slug ~ '^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$' and slug !~ '--'),
  template      text not null default 'navidad_clasica' check (template ~ '^[a-z0-9_]{2,40}$'),
  palette       text check (palette ~ '^[a-z0-9_]{1,30}$'),
  content       jsonb not null default '{}'::jsonb check (pg_column_size(content) < 200000),
  is_published  boolean not null default false,
  published_at  timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
alter table public.sites enable row level security;
create trigger sites_touch before update on public.sites for each row execute function private.touch_updated_at();

create or replace function private.sites_check()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select kind from public.workspaces where id = new.workspace_id) = 'personal' then
    raise exception 'La página web está disponible en los planes Profesional y Business.' using errcode = 'P0001';
  end if;
  if private.site_slug_reserved(new.slug) then
    raise exception 'Esa dirección está reservada. Elige otra.' using errcode = 'P0001';
  end if;
  if new.is_published and (tg_op = 'INSERT' or not old.is_published) then new.published_at := now(); end if;
  return new;
end $$;
create trigger sites_check before insert or update on public.sites for each row execute function private.sites_check();

create policy "miembros leen" on public.sites for select to authenticated
  using (workspace_id in (select private.user_workspace_ids()));
create policy "miembros crean" on public.sites for insert to authenticated
  with check (private.can_write_module(workspace_id, 'website'));
create policy "miembros cambian" on public.sites for update to authenticated
  using (private.can_write_module(workspace_id, 'website')) with check (private.can_write_module(workspace_id, 'website'));
create policy "miembros borran" on public.sites for delete to authenticated
  using (private.can_write_module(workspace_id, 'website'));
grant select, insert, update, delete on public.sites to authenticated;

-- ¿La dirección está libre? (para el editor, mientras escribe)
create or replace function public.site_slug_available(p_slug text, p_ws uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select p_slug ~ '^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$' and p_slug !~ '--' and not private.site_slug_reserved(p_slug)
     and not exists (select 1 from public.sites where slug = p_slug and workspace_id <> p_ws);
$$;
revoke execute on function public.site_slug_available(text, uuid) from public, anon;
grant execute on function public.site_slug_available(text, uuid) to authenticated;

-- Fotos: bucket público (las ve cualquier visitante), solo imágenes, 1 MB por foto
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('site-media', 'site-media', true, 1048576, array['image/webp','image/jpeg','image/png'])
on conflict (id) do update set public = true, file_size_limit = 1048576, allowed_mime_types = array['image/webp','image/jpeg','image/png'];

create or replace function private.site_photo_limit(p_ws uuid)
returns int language sql stable security definer set search_path = '' as $$
  select case (select kind from public.workspaces where id = p_ws) when 'business' then 80 when 'professional' then 30 else 0 end;
$$;
create or replace function private.site_photo_count(p_ws uuid)
returns int language sql stable security definer set search_path = '' as $$
  select count(*)::int from storage.objects where bucket_id = 'site-media' and private.storage_ws(name) = p_ws;
$$;
create or replace function public.site_photo_usage(p_ws uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select case when p_ws in (select private.user_workspace_ids())
    then jsonb_build_object('used', private.site_photo_count(p_ws), 'limit', private.site_photo_limit(p_ws)) end;
$$;
revoke execute on function public.site_photo_usage(uuid) from public, anon;
grant execute on function public.site_photo_usage(uuid) to authenticated;

create policy "e360 miembros leen fotos web" on storage.objects for select to authenticated
  using (bucket_id = 'site-media' and private.storage_ws(name) in (select private.user_workspace_ids()));
create policy "e360 miembros suben fotos web" on storage.objects for insert to authenticated
  with check (bucket_id = 'site-media' and private.can_write_module(private.storage_ws(name), 'website')
              and private.site_photo_count(private.storage_ws(name)) < private.site_photo_limit(private.storage_ws(name)));
create policy "e360 miembros cambian fotos web" on storage.objects for update to authenticated
  using (bucket_id = 'site-media' and private.can_write_module(private.storage_ws(name), 'website'))
  with check (bucket_id = 'site-media' and private.can_write_module(private.storage_ws(name), 'website'));
create policy "e360 miembros borran fotos web" on storage.objects for delete to authenticated
  using (bucket_id = 'site-media' and private.can_write_module(private.storage_ws(name), 'website'));

-- Página pública: solo si está publicada y la cuenta está activa
create or replace function public.public_site(p_slug text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'template', s.template, 'palette', s.palette, 'content', s.content,
    'business', jsonb_build_object('name', w.name, 'phone', w.contact_phone, 'email', w.contact_email, 'address', w.address,
                                   'logo_path', w.logo_path, 'currency', w.currency_code, 'tax_rate', w.tax_rate, 'locale', w.locale))
    from public.sites s join public.workspaces w on w.id = s.workspace_id
   where s.slug = lower(p_slug) and s.is_published and not w.is_disabled
     and exists (select 1 from public.subscriptions x where x.workspace_id = w.id and x.status in ('trialing','active','past_due'));
$$;
grant execute on function public.public_site(text) to anon, authenticated;
