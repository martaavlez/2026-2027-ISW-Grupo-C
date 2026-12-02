-- Compañero del perfil: la variante del gusanillo que cada usuario elige (HU-60 · Elegir mi compañero).
-- Para una base de datos que ya existe; las nuevas ya lo traen en schema.sql.
--   PGCLIENTENCODING=UTF8 psql -U postgres -d repeat -f db/migrations/005-companero.sql
ALTER TABLE users ADD COLUMN IF NOT EXISTS companion VARCHAR(20) NOT NULL DEFAULT 'cascos';
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_companion_check;
ALTER TABLE users ADD CONSTRAINT users_companion_check
  CHECK (companion IN ('hola', 'cascos', 'fiesta', 'patinando', 'disco', 'none'));
