-- =====================================================================
-- Páginas web · Fase 2
--   * Contador de visitas y de pedidos enviados por WhatsApp (por día)
--   * Índice público de páginas publicadas: lo usa la publicación del sitio
--     para crear la vista previa al compartir el enlace (WhatsApp, Facebook)
--     y el mapa del sitio para Google.
-- =====================================================================

create table public.site_stats (
  workspace_id  uuid not null references public.workspaces(id) on delete cascade,
  day           date not null,
  views         int not null default 0,
  whatsapp      int not null default 0,
  primary key (workspace_id, day)
);
alter table public.site_stats enable row level security;
create policy "miembros leen" on public.site_stats for select to authenticated
  using (workspace_id in (select private.user_workspace_ids()));
grant select on public.site_stats to authenticated;

-- El visitante (sin cuenta) suma una visita o un pedido. Solo páginas publicadas.
create or replace function public.site_track(p_slug text, p_kind text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_ws uuid; v_tz text;
begin
  if p_kind not in ('view', 'whatsapp') then return; end if;
  select s.workspace_id, w.timezone into v_ws, v_tz from public.sites s join public.workspaces w on w.id = s.workspace_id
   where s.slug = lower(p_slug) and s.is_published and not w.is_disabled;
  if v_ws is null then return; end if;
  insert into public.site_stats(workspace_id, day, views, whatsapp)
  values (v_ws, (now() at time zone coalesce(v_tz, 'America/Managua'))::date, (p_kind = 'view')::int, (p_kind = 'whatsapp')::int)
  on conflict (workspace_id, day) do update
    set views = least(public.site_stats.views + excluded.views, 1000000), whatsapp = least(public.site_stats.whatsapp + excluded.whatsapp, 1000000);
end $$;
grant execute on function public.site_track(text, text) to anon, authenticated;

-- Índice de páginas publicadas (datos que ya son públicos en cada página)
create or replace function public.public_sites_index()
returns table (slug text, title text, description text, image_path text, image_bucket text, updated_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select s.slug,
         left(coalesce(nullif(s.content #>> '{hero,title}', ''), w.name), 90),
         left(coalesce(nullif(s.content #>> '{hero,text}', ''), nullif(s.content #>> '{hero,tagline}', ''), w.name), 200),
         case when coalesce(s.content #>> '{hero,image}', '') <> '' then regexp_replace(s.content #>> '{hero,image}', '^e:', '') else w.logo_path end,
         case when coalesce(s.content #>> '{hero,image}', '') <> '' and s.content #>> '{hero,image}' not like 'e:%' then 'site-media'
              when coalesce(s.content #>> '{hero,image}', '') <> '' or w.logo_path is not null then 'event-media' end,
         s.updated_at
    from public.sites s join public.workspaces w on w.id = s.workspace_id
   where s.is_published and not w.is_disabled
     and exists (select 1 from public.subscriptions x where x.workspace_id = w.id and x.status in ('trialing','active','past_due'))
   order by s.slug
   limit 5000;
$$;
grant execute on function public.public_sites_index() to anon, authenticated;
