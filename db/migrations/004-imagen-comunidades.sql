-- Imagen de una comunidad subida por su administrador (HU-14 · Crear una comunidad).
-- Para una base de datos que ya existe; las nuevas ya lo traen en schema.sql.
--   PGCLIENTENCODING=UTF8 psql -U postgres -d repeat -f db/migrations/004-imagen-comunidades.sql
ALTER TABLE communities ADD COLUMN IF NOT EXISTS image_data BYTEA;
ALTER TABLE communities ADD COLUMN IF NOT EXISTS image_type VARCHAR(10);
ALTER TABLE communities DROP CONSTRAINT IF EXISTS communities_image_check;
ALTER TABLE communities ADD CONSTRAINT communities_image_check CHECK (
  (image_data IS NULL AND image_type IS NULL)
  OR (image_type IN ('image/jpeg', 'image/png', 'image/webp') AND octet_length(image_data) <= 1048576)
);
