-- Espacio de galerías en unidades decimales (1 GB = 1000 MB), igual que se anuncian los planes.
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
    if v_limit is not null and v_used + new.bytes > v_limit::bigint * 1000000 then
      raise exception 'No hay espacio: tu plan incluye % GB para galerías y ya usas % GB. Elimina galerías que ya entregaste o mejora tu plan.',
        round(v_limit / 1000.0, 1), round(v_used / 1e9, 2) using errcode = 'P0001', hint = 'plan_limit_reached';
    end if;
  end if;
  return new;
end $$;
