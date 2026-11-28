-- =====================================================================
-- Eventos360 · Etapa 10A · Estilos de edición propios del negocio
-- (los filtros prehechos viven en la app; aquí se guardan los del fotógrafo)
-- =====================================================================
create table public.photo_styles (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references public.workspaces(id) on delete cascade,
  name          text not null check (char_length(name) between 2 and 40),
  params        jsonb not null check (jsonb_typeof(params) = 'object' and pg_column_size(params) < 4000),
  created_at    timestamptz not null default now(),
  unique (workspace_id, name)
);
alter table public.photo_styles enable row level security;
grant select, insert, update, delete on public.photo_styles to authenticated;
create policy "miembros leen" on public.photo_styles for select to authenticated using (workspace_id in (select private.user_workspace_ids()));
create policy "miembros crean" on public.photo_styles for insert to authenticated with check (private.can_write_module(workspace_id, 'deliverables'));
create policy "miembros editan" on public.photo_styles for update to authenticated
  using (private.can_write_module(workspace_id, 'deliverables')) with check (private.can_write_module(workspace_id, 'deliverables'));
create policy "miembros eliminan" on public.photo_styles for delete to authenticated using (private.can_write_module(workspace_id, 'deliverables'));
revoke all on public.photo_styles from anon;
