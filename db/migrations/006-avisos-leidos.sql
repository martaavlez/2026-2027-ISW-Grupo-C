-- Avisos en la web: cuándo los ha visto quien los recibe (HU-11 · Recibir notificaciones).
-- Para una base de datos que ya existe; las nuevas ya lo traen en schema.sql.
--   PGCLIENTENCODING=UTF8 psql -U postgres -d repeat -f db/migrations/006-avisos-leidos.sql
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS read_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS notifications_unread
    ON notifications (recipient_id) WHERE read_at IS NULL;
