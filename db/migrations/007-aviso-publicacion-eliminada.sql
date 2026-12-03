-- Aviso para el autor de una publicación que eliminan los administradores de la comunidad
-- (HU-39 · Moderar las publicaciones de una comunidad).
-- Para una base de datos que ya existe; las nuevas ya lo traen en schema.sql.
--   PGCLIENTENCODING=UTF8 psql -U postgres -d repeat -f db/migrations/007-aviso-publicacion-eliminada.sql
ALTER TYPE notification_type ADD VALUE IF NOT EXISTS 'post_removed';
CREATE INDEX IF NOT EXISTS community_posts_by_community
    ON community_posts (community_id, created_at DESC);
