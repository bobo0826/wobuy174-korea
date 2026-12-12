-- Older projects may not have the audit column defined in schema.sql.
-- This keeps shipping compatible without changing stock quantities or orders.
alter table public.inventory_adjustments
  add column if not exists performed_by text not null default '';

notify pgrst, 'reload schema';
