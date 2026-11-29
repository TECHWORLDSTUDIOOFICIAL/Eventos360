-- =====================================================================
-- Aceptación de Términos y Privacidad, y planes sin promesas pendientes
-- =====================================================================

-- Constancia de aceptación (la escribe solo la función de registro)
alter table public.profiles
  add column terms_version text,
  add column terms_accepted_at timestamptz;

-- Funciones aún no construidas: dejan de ofrecerse en los planes.
--  · Recordatorios automáticos (Business Empresarial)
update public.plan_entitlements set is_enabled = false
 where feature_key = 'automations';
--  · Usuarios adicionales en Personal y Profesional (solo existe el equipo en Business):
--    estos planes quedan con un usuario, el propietario.
update public.plan_entitlements e set limit_value = 1, is_enabled = true
  from public.plans p
 where p.id = e.plan_id and e.feature_key = 'members.max' and p.kind in ('personal','professional');
