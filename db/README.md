# Base de datos de Hertz

Esquema relacional en PostgreSQL 16 que implementa los requisitos de información (RI) y las reglas de negocio (RN) que pueden comprobarse en la propia base de datos.

## Archivos

| Archivo | Contenido |
|---|---|
| `schema.sql` | Tipos enumerados, 30 tablas, claves, restricciones e índices |
| `seed.sql` | Datos de prueba ficticios |
| `migrations/` | Cambios del esquema para bases de datos que ya existen (001 a 007) |

El modelo conceptual (diagramas de clases e imágenes, con el archivo editable de draw.io) está en [docs/modelo](../docs/modelo/modelo-conceptual.md).

## Cómo se ejecuta

```bash
createdb hertz
psql -d hertz -f schema.sql
psql -d hertz -f seed.sql
```

`schema.sql` se ejecuta sobre una base de datos vacía. Para empezar de cero, borra la base de datos (`dropdb hertz`) y vuelve a crearla.

Cuando se añade algo al esquema, en `migrations/` hay un archivo para aplicarlo a una base de datos que ya existe, sin borrarla:

```bash
psql -d hertz -f migrations/001-fotos-artistas.sql
psql -d hertz -f migrations/002-portada-tableros.sql
psql -d hertz -f migrations/003-fotos-usuarios.sql
psql -d hertz -f migrations/004-imagen-comunidades.sql
psql -d hertz -f migrations/005-companero.sql
psql -d hertz -f migrations/006-avisos-leidos.sql
psql -d hertz -f migrations/007-aviso-publicacion-eliminada.sql
```

## Base de datos publicada

La base de datos de la versión publicada está en Neon y tiene aplicadas las migraciones 001 a 007. La cadena de conexión solo está en las variables de entorno de Render y nunca se sube al repositorio.

## Datos de prueba

Todos los usuarios y el catálogo son inventados. La contraseña de todos los usuarios es `Hertz2026` (guardada cifrada con bcrypt).

| Usuario | Rol | Notas |
|---|---|---|
| admin | Administrador de la plataforma | Entra directamente al panel de administración (`/admin`) |
| lucia.vinilo | Usuario | Crea la comunidad de ejemplo |
| marco_casete | Usuario | |
| nora.eco | Usuario | |
| teo.bucle | Usuario | Cuenta suspendida |

El catálogo de prueba tiene 3 artistas, 4 álbumes y 10 canciones. Un álbum y una canción tienen dos artistas (RI-07, RI-08). El catálogo real se importa desde MusicBrainz (HU-20): una primera importación por géneros y después las novedades de cada día (ver la sección «Importación del catálogo» del README principal). En las pruebas se usa un mock (RNF-10).

## Reglas comprobadas en la base de datos

| Regla | Cómo se aplica |
|---|---|
| RN-01 · usuario y correo únicos | `UNIQUE` sobre `CITEXT` en el correo e índice único sobre `lower(username)` (no distinguen mayúsculas) |
| RN-05 · una reseña por usuario y elemento | Índices únicos parciales en `reviews` |
| RN-06 · puntuación de 1 a 5 | `CHECK` |
| RN-11 · una sola solicitud de amistad abierta por pareja | Índice único sobre la pareja ordenada |
| RN-14 · un elemento no se repite en un tablero | `UNIQUE` en `board_items` |
| Un único administrador principal por comunidad | Índice único parcial en `community_memberships` |
| RN-23 · borrado completo de la cuenta | `ON DELETE CASCADE` |
| RN-23 · borrar un álbum borra sus canciones y lo que depende de él | `ON DELETE CASCADE` |
| RN-21 · lo eliminado no se vuelve a importar | Tabla `import_exclusions` |
| PA-20-03 · fecha de la última importación correcta | Tabla `import_runs` |
| RI-09, RI-15 · quién resuelve | Columna `resolved_by` en incidencias y denuncias |

El resto de reglas (permisos, privacidad, plazos) se comprueban en la API.
