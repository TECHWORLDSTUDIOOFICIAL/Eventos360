-- =====================================================================
-- Páginas web de ejemplo en las demos (Decoración y Alquiler).
-- Los pedidos por WhatsApp de una demo llegan al WhatsApp de soporte de
-- Eventos360 (así el prospecto prueba el flujo completo).
-- =====================================================================

create or replace function private.demo_site(p_key text, p_ws uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_wa text := coalesce((select value #>> '{}' from public.platform_settings where key = 'support.whatsapp'), '');
        v_item jsonb; v_items jsonb := '[]'::jsonb; r record;
begin
  if p_key not in ('decoracion', 'alquiler') then return; end if;
  if p_key = 'decoracion' then
    for r in select * from (values
      ('Árbol navideño decorado 2.5 m', 'Árbol con luces cálidas, esferas y moño a juego con tu decoración. Incluye montaje y retiro.', 'Navidad', 4500, 'por evento', 'pct', 15),
      ('Decoración de mesa principal', 'Centro de mesa, camino, velas y follaje natural para la mesa de honor.', 'Mesas', 3200, 'por evento', 'none', 0),
      ('Centros de mesa navideños', 'Velas, piñas, ramas de pino y detalles dorados.', 'Mesas', 450, 'c/u', 'none', 0),
      ('Arco de globos dorado', 'Arco orgánico en dorado, blanco y rojo para la entrada o fotomural.', 'Globos', null, '', 'none', 0),
      ('Fotomural navideño', 'Fondo con follaje, luces y letrero con el nombre de tu empresa o familia.', 'Navidad', 6800, 'por evento', 'amount', 800)) a(n, d, c, pr, u, dt, dv)
    loop
      v_items := v_items || jsonb_build_object('id', gen_random_uuid(), 'name', r.n, 'description', r.d, 'image', null, 'category', r.c, 'price', r.pr,
        'unit', r.u, 'discountType', r.dt, 'discount', r.dv, 'tax', 'plus');
    end loop;
    insert into public.sites(workspace_id, slug, template, palette, is_published, content) values (p_ws, 'demo-aurora-decoraciones', 'navidad_clasica', 'rojo_oro', true, jsonb_build_object(
      'order', '["promo","items","about","faq","contact"]'::jsonb,
      'hero', jsonb_build_object('title', 'Aurora Decoraciones', 'tagline', 'Celebra esta Navidad con nosotros', 'text', 'Decoramos fiestas navideñas de empresas, familias y eventos de fin de año. Reserva tu fecha de diciembre con tiempo.', 'image', null, 'cta', 'Cotizar por WhatsApp'),
      'promo', jsonb_build_object('enabled', true, 'title', '15% de descuento en árboles navideños', 'text', 'Reservando antes del 15 de diciembre.', 'ends_on', null),
      'about', jsonb_build_object('enabled', true, 'title', 'Quiénes somos', 'text', 'Esta es una página de ejemplo de una empresa de decoración. Así se ve tu página con tus propios textos, fotos y precios.', 'image', null,
                                  'highlights', '["Montaje y desmontaje incluido","Diseño a tu medida","Atención por WhatsApp"]'::jsonb),
      'items', jsonb_build_object('enabled', true, 'title', 'Decoración navideña', 'text', 'Elige lo que te interesa y envíanos tu solicitud por WhatsApp.', 'list', v_items),
      'gallery', jsonb_build_object('enabled', true, 'title', 'Nuestros trabajos', 'text', '', 'images', '[]'::jsonb),
      'testimonials', jsonb_build_object('enabled', false, 'title', 'Lo que dicen nuestros clientes', 'list', '[]'::jsonb),
      'faq', jsonb_build_object('enabled', true, 'title', 'Preguntas frecuentes', 'list', jsonb_build_array(
        jsonb_build_object('id', gen_random_uuid(), 'q', '¿Con cuánto tiempo debo reservar?', 'a', 'Para diciembre recomendamos reservar con 2 a 3 semanas de anticipación.'),
        jsonb_build_object('id', gen_random_uuid(), 'q', '¿Cómo aparto mi fecha?', 'a', 'Con un anticipo del 50 %. El saldo se paga el día del montaje.'))),
      'contact', jsonb_build_object('enabled', true, 'title', 'Contáctanos', 'text', 'Página de demostración: tu mensaje llegará al equipo de Eventos360.', 'whatsapp', v_wa, 'phone', '', 'email', '', 'address', 'Managua, Nicaragua', 'map_url', '',
                                    'hours', 'Lunes a sábado, 8:00 a. m. a 6:00 p. m.', 'instagram', '', 'facebook', '', 'tiktok', '')));
  else
    for r in select * from (values
      ('Silla Tiffany dorada', 'Ideal para bodas y cenas navideñas.', 'Mobiliario', 40, 'c/u', 'none', 0),
      ('Mesa redonda para 10 personas', 'Incluye mantel blanco.', 'Mobiliario', 180, 'c/u', 'none', 0),
      ('Toldo 6 × 12 m', 'Con instalación y retiro.', 'Toldos', 4500, 'por evento', 'pct', 10),
      ('Roll-up 85 × 200 cm', 'Estructura con tu arte impreso (impresión a consultar).', 'Publicidad', 250, 'por día', 'none', 0),
      ('Pantalla LED 55"', 'Para presentaciones, videos y activaciones de marca.', 'Publicidad', 2500, 'por día', 'none', 0),
      ('Stand modular 3 × 3 m', 'Para ferias y lanzamientos. Montaje incluido.', 'Publicidad', null, '', 'none', 0)) a(n, d, c, pr, u, dt, dv)
    loop
      v_items := v_items || jsonb_build_object('id', gen_random_uuid(), 'name', r.n, 'description', r.d, 'image', null, 'category', r.c, 'price', r.pr,
        'unit', r.u, 'discountType', r.dt, 'discount', r.dv, 'tax', 'plus');
    end loop;
    insert into public.sites(workspace_id, slug, template, palette, is_published, content) values (p_ws, 'demo-el-roble', 'navidad_invierno', 'azul_noche', true, jsonb_build_object(
      'order', '["promo","items","about","faq","contact"]'::jsonb,
      'hero', jsonb_build_object('title', 'El Roble', 'tagline', 'Mobiliario y publicidad para tus eventos', 'text', 'Sillas, mesas, toldos y material publicitario para fiestas de fin de año, ferias y activaciones de marca.', 'image', null, 'cta', 'Cotizar por WhatsApp'),
      'promo', jsonb_build_object('enabled', true, 'title', 'Temporada de fin de año', 'text', '10% de descuento en toldos para fiestas navideñas de empresas.', 'ends_on', null),
      'about', jsonb_build_object('enabled', true, 'title', 'Quiénes somos', 'text', 'Esta es una página de ejemplo de una empresa de alquiler. Así se ve tu página con tus propios textos, fotos y precios.', 'image', null,
                                  'highlights', '["Entrega y retiro","Montaje incluido en toldos","Material publicitario para empresas"]'::jsonb),
      'items', jsonb_build_object('enabled', true, 'title', 'Alquiler', 'text', 'Elige lo que necesitas y la cantidad: te enviamos la cotización por WhatsApp.', 'list', v_items),
      'gallery', jsonb_build_object('enabled', true, 'title', 'Nuestros trabajos', 'text', '', 'images', '[]'::jsonb),
      'testimonials', jsonb_build_object('enabled', false, 'title', 'Lo que dicen nuestros clientes', 'list', '[]'::jsonb),
      'faq', jsonb_build_object('enabled', true, 'title', 'Preguntas frecuentes', 'list', jsonb_build_array(
        jsonb_build_object('id', gen_random_uuid(), 'q', '¿Incluye transporte?', 'a', 'El transporte se cotiza según la zona de entrega.'),
        jsonb_build_object('id', gen_random_uuid(), 'q', '¿Piden depósito?', 'a', 'Sí, un depósito de garantía que se devuelve al recibir el material en buen estado.'))),
      'contact', jsonb_build_object('enabled', true, 'title', 'Contáctanos', 'text', 'Página de demostración: tu mensaje llegará al equipo de Eventos360.', 'whatsapp', v_wa, 'phone', '', 'email', '', 'address', 'Managua, Nicaragua', 'map_url', '',
                                    'hours', 'Lunes a sábado, 7:00 a. m. a 5:00 p. m.', 'instagram', '', 'facebook', '', 'tiktok', '')));
  end if;
end $$;
revoke execute on function private.demo_site(text, uuid) from public, anon, authenticated;

create or replace function private.demo_build(p_key text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare d public.demo_accounts; v_ws uuid; v_plan uuid;
begin
  select * into d from public.demo_accounts where key = p_key for update;
  if d.user_id is null then raise exception 'La cuenta demo % no tiene usuario', p_key; end if;
  select id into v_plan from public.plans where key = d.plan_key;
  insert into public.workspaces(kind, name, created_by, is_demo) values (d.kind, d.workspace_name, d.user_id, true) returning id into v_ws;
  insert into public.workspace_members(workspace_id, user_id, role) values (v_ws, d.user_id, 'owner');
  insert into public.subscriptions(workspace_id, workspace_kind, plan_id, status, current_period_start, current_period_end)
    values (v_ws, d.kind, v_plan, 'active', now(), now() + interval '10 years');
  if d.kind = 'business' then
    insert into public.workspace_specialties(workspace_id, workspace_kind, specialty_key, is_primary)
      select v_ws, d.kind, k, o = 1 from unnest(d.specialties) with ordinality u(k, o);
  end if;
  perform private.demo_seed(p_key, v_ws);
  perform private.demo_extra(p_key, v_ws);
  perform private.demo_ads(p_key, v_ws);
  perform private.demo_site(p_key, v_ws);
  update public.demo_accounts set workspace_id = v_ws, reset_at = now() where key = p_key;
  return v_ws;
end $$;
