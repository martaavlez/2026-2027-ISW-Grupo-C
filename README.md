# Hertz

[![CI](https://github.com/martaavlez/2026-2027-ISW-Grupo-C/actions/workflows/ci.yml/badge.svg?branch=develop)](https://github.com/martaavlez/2026-2027-ISW-Grupo-C/actions/workflows/ci.yml)

Aplicación social para valorar, reseñar, organizar y compartir música. Proyecto de Ingeniería del Software · Grupo C · curso 2026-2027.

- **Web publicada:** https://hertz-tawny.vercel.app
- **API publicada:** https://hertz-api.onrender.com (comprobación: `/health`). La primera petición puede tardar hasta un minuto si la API estaba dormida (ver «Despliegue»).

> Durante el diseño la app se llamó «Repeat», que era un nombre provisional. El nombre definitivo es **Hertz**, y es el que se usa en todo el repositorio.

## Estructura del repositorio

| Carpeta | Contenido |
| --- | --- |
| `api/` | API REST: Node.js + Express + PostgreSQL |
| `app/` | Aplicación web adaptable al móvil: Expo + Expo Router (React Native for Web) |
| `db/` | Esquema de la base de datos (`schema.sql`) y datos de prueba (`seed.sql`) |
| `docs/` | Documentación: requisitos, arquitectura, ADR, modelo conceptual, diseño y estrategia de ramas |
| `.github/` | Plantilla de pull request y pipeline de CI (`workflows/ci.yml`) |

## Requisitos

- [Node.js](https://nodejs.org) 20 o superior (versión LTS) y Git.
- [PostgreSQL](https://www.postgresql.org/download/) 16.

## Puesta en marcha en local

### 1. Base de datos

Crea la base de datos y carga el esquema y los datos de prueba (te pedirá la contraseña de tu usuario de PostgreSQL):

```bash
createdb -U postgres hertz
psql -U postgres -d hertz -f db/schema.sql
psql -U postgres -d hertz -f db/seed.sql
```

En Windows, si `createdb` o `psql` no se reconocen, añade `C:\Program Files\PostgreSQL\16\bin` al PATH o usa la terminal *SQL Shell (psql)* que instala PostgreSQL.

En Windows, carga siempre los archivos `.sql` con la codificación UTF-8; si no, las tildes se guardan mal («NeÃ³n» en vez de «Neón»):

```bash
PGCLIENTENCODING=UTF8 psql -U postgres -d hertz -f db/seed.sql
```

Si ya tenías la base de datos creada, aplica los cambios del esquema que haya en `db/migrations/` (ver [db/README.md](db/README.md)), una sola vez cada uno:

```bash
for f in db/migrations/*.sql; do PGCLIENTENCODING=UTF8 psql -U postgres -d hertz -f "$f"; done
```

Las migraciones van de la 001 a la 007 y se pueden aplicar más de una vez sin romper nada. Si creas la base de datos desde cero con `schema.sql`, no hacen falta: el esquema ya las incluye.

### 2. API

```bash
cd api
npm install
cp .env.example .env     # y edita .env con tu usuario y contraseña de PostgreSQL
npm run dev
```

La API queda en http://localhost:3000. Para comprobarla:

- http://localhost:3000/health → `{"status":"ok"}`
- http://localhost:3000/health/db → `{"database":"ok"}` si la conexión con PostgreSQL funciona

### 3. Aplicación

En otra terminal:

```bash
cd app
npm install
cp .env.example .env
npx expo start
```

Pulsa `w` en la terminal. La web se abre en http://localhost:8081 con la pantalla de bienvenida. Para comprobar que la app habla con la API, crea una cuenta desde «Crear cuenta» o entra con uno de los usuarios de prueba de [db/README.md](db/README.md). Con «Explorar sin cuenta» se entra como visitante.

- **Administrador:** el usuario `admin` entra directamente a su panel (`/admin`), con su propia navegación lateral: resumen, denuncias, usuarios, catálogo e importaciones.
- **Móvil:** la entrega es solo web (ADR-0004). Para verla en el móvil, abre la web publicada en su navegador; el diseño es adaptable.

## Comandos

Se ejecutan dentro de `api/` o de `app/`.

| Comando | Qué hace |
| --- | --- |
| `npm test` | Ejecuta los tests |
| `npm run test:coverage` | Ejecuta los tests con informe de cobertura (carpeta `coverage/`) |
| `npm run lint` | Revisa el código con ESLint |
| `npm run format` | Formatea el código con Prettier |
| `npm run format:check` | Comprueba el formato sin cambiar nada (lo que hace el pipeline) |
| `npm run dev` | (`api/`) Arranca la API y la reinicia al guardar |
| `npm run build:web` | (`app/`) Genera la versión web para producción en `dist/` |
| `npm run typecheck` | (`app/`) Comprueba los tipos de TypeScript |
| `npm run import:initial` | (`api/`) Primera importación del catálogo desde MusicBrainz |
| `npm run import:daily` | (`api/`) Importa las novedades desde la última importación correcta |
| `npm run import:artist` | (`api/`) Importa toda la discografía de un artista (`-- --name "…"` o `-- --id <MBID>`) |
| `npm run import:artist-images` | (`api/`) Busca las fotos de los artistas que aún no la tienen |

## Integración continua

El pipeline [`.github/workflows/ci.yml`](.github/workflows/ci.yml) se ejecuta en GitHub Actions en cada push a `develop` y en cada pull request hacia `develop` o `main`. Tiene dos trabajos, uno para `api/` y otro para `app/`, y cada uno hace:

1. Checkout del código.
2. Instalación de dependencias (`npm ci`).
3. Build: lint, formato y, en la app, comprobación de tipos y generación de la web.
4. Tests con cobertura. La API se prueba contra un PostgreSQL real con el esquema de `db/`. Si la cobertura de líneas, sentencias o funciones baja del 80 %, el pipeline falla (ahora mismo está por encima del 90 % en las dos partes).
5. Informe de cobertura: resumen en la página de la ejecución y carpeta `coverage/` descargable como artefacto.
6. Resultado: verde si todo pasa, rojo si algo falla. Se ve en la pestaña **Actions** y en cada pull request.

## Seguridad

Todas las reglas se comprueban en la API, aunque la app también avise antes de enviar (RNF-02): una petición hecha a mano, sin pasar por la interfaz, se rechaza igual.

- **Contraseñas (RNF-03):** mínimo 8 caracteres con una letra y un número, y máximo 72 (el límite de bcrypt). Se guardan con bcrypt (coste 12) y nunca se devuelven.
- **Sesión (RNF-11):** token JWT firmado con HS256 y caducidad de 24 horas. En producción, `JWT_SECRET` es obligatoria. Solo se acepta HS256, así que un token sin firma o manipulado se rechaza; al abrir la web se comprueba con `GET /auth/me` y, si ya no vale, se pide iniciar sesión de nuevo (PA-02-04).
- **Inicio de sesión (HU-02):** con correo o nombre de usuario. El mismo mensaje si el usuario no existe o la contraseña está mal, y la contraseña se compara con bcrypt también cuando el usuario no existe, para que ni el mensaje ni el tiempo de respuesta delaten qué cuentas hay. La suspensión solo se comunica a quien ha puesto la contraseña correcta.
- **Límites de peticiones (RNF-12):** además de los de abajo, cada tipo de cambio (reseñas, amistades, denuncias, publicaciones, acciones del administrador…) tiene su propio tope por IP cada 15 minutos.
- **Fuerza bruta (RNF-12):** el registro y el inicio de sesión (`/auth`) admiten `AUTH_RATE_LIMIT` intentos por IP cada 15 minutos; después responden 429.
- **Descarga masiva (RNF-12):** las fichas del catálogo, el buscador, los perfiles y los favoritos (`/albums`, `/songs`, `/artists`, `/search`, `/me`, `/users`) admiten `READ_RATE_LIMIT` peticiones por IP y minuto.
- **Buscador (HU-03):** el texto se busca tal cual (los comodines `%` y `_` se escapan) y siempre con parámetros. Nunca se busca por correo ni salen cuentas suspendidas o de administración.
- **Valoraciones (HU-05):** solo con sesión, y el autor sale siempre del token, nunca del cuerpo de la petición. La nota se comprueba en la API (entero del 1 al 5) y la media se recalcula en la misma transacción, bloqueando el elemento para que dos valoraciones a la vez no la descuadren (RN-07).
- **Reseñas (HU-23, HU-08, HU-47):** el texto (hasta 2.000 caracteres, sin caracteres de control) y la privacidad se comprueban en la API, se guardan como texto y la pantalla nunca los interpreta como HTML. Solo el autor, sacado del token, puede editar o eliminar su reseña (RN-13). Como mucho 30 cambios de reseñas (publicar, editar o eliminar) por IP cada 15 minutos contra el spam (RNF-12).
- **Favoritos (HU-07, HU-46):** solo con sesión y siempre del usuario del token; marcar dos veces no duplica. La lista (`GET /me/favorites`) y el perfil propio (`GET /me/profile`, HU-06) solo los ve su dueño, nunca con el correo.
- **Perfiles de otros usuarios (HU-24):** solo se muestra lo que quien mira puede ver (RN-08), nunca el correo. Si hay un bloqueo entre los dos, o la cuenta no existe o está suspendida, la respuesta es la misma, para no dar pistas (RN-12).
- **Amistades (HU-41, HU-58, HU-42):** quien envía, cancela, responde o elimina sale siempre del token; solo quien recibe una solicitud puede responderla, y con un bloqueo de por medio no se pueden enviar. Como mucho 60 cambios de amistad por IP cada 15 minutos (RNF-12).
- **Comunidades y publicaciones (épica 7):** los permisos de miembro, administrador y administrador principal se comprueban en la API; una comunidad nunca se queda sin administrador (RN-04, RN-24) y las publicaciones de una comunidad privada solo las ven sus miembros.
- **Panel del administrador (HU-13, HU-37, HU-40, HU-57):** todas las rutas `/admin` exigen el rol de administrador (401 sin sesión y 403 con otro rol). Aceptar una denuncia retira la reseña, recalcula la media y avisa a quien denunció; un usuario suspendido no puede entrar y sus reseñas dejan de verse; lo que el administrador elimina del catálogo no se vuelve a importar (RN-21), y antes de eliminar se le enseña a cuánto contenido afecta.
- **Eliminar la cuenta (HU-19):** pide la contraseña. Se borran el usuario y todo lo suyo (RN-23) y se recalculan las medias de lo que había valorado. Si era el único administrador de una comunidad, primero se nombra a otro miembro; si no hay ninguno, se pide que la elimine o la ceda antes (RN-04).
- **Visibilidad (RN-08, RN-12):** quién ve cada reseña se decide en la consulta SQL con el usuario del token, nunca con datos que mande el cliente. Un token caducado, falso o de un usuario suspendido cuenta como visitante.
- **Peticiones:** cuerpo JSON de 10 KB como máximo, cabeceras de seguridad con Helmet y consultas SQL siempre con parámetros.
- **Errores:** solo se enseñan los mensajes pensados para el usuario; los fallos internos devuelven un 500 sin detalles.
- **Datos únicos (RN-01):** el correo y el nombre de usuario no se repiten ni cambiando mayúsculas, también en la base de datos.

## Importación del catálogo (HU-20)

El catálogo se importa desde la API pública de [MusicBrainz](https://musicbrainz.org), respetando su límite de una petición por segundo e identificándose con el `MUSICBRAINZ_USER_AGENT` (RNF-10).

- **Primera importación:** trae hasta `IMPORT_INITIAL_LIMIT_PER_GENRE` álbumes, EP y singles de cada género de `IMPORT_GENRES`, con sus canciones y artistas. Con los valores por defecto (10 géneros y 500 por género) tarda alrededor de hora y media.
  ```bash
  cd api
  npm run import:initial
  ```
  Para ampliar el catálogo más adelante, se continúa por donde se quedó. Lo que ya existe se actualiza y no se duplica (RN-21):
  ```bash
  npm run import:initial -- --limit 500 --offset 500
  ```
- **Importación diaria:** trae lo publicado desde el día anterior a la última importación correcta. Con `IMPORT_ENABLED=true`, la API la lanza sola cada día a la hora `IMPORT_DAILY_HOUR`. Si al arrancar no ha habido ninguna importación correcta, hace primero la inicial. A mano: `npm run import:daily`. En la versión publicada está desactivada ([ADR-0008](docs/adr/0008-importacion-desactivada-en-produccion.md)).
- **Un artista concreto:** para traer toda la discografía (álbumes, EP y singles) de un artista que no ha entrado por géneros. Primero se busca su identificador de MusicBrainz (MBID), porque puede haber varios artistas con el mismo nombre, y luego se importa; al terminar se busca también su foto. No cuenta como importación diaria.
  ```bash
  npm run import:artist -- --name "Robe"
  npm run import:artist -- --id <MBID>
  ```
- **Fotos de los artistas ([ADR-0005](docs/adr/0005-fotos-de-artistas-desde-wikimedia.md)):** MusicBrainz no tiene fotos, así que se buscan en [Wikimedia Commons](https://commons.wikimedia.org) siguiendo el enlace del artista a Wikidata. Se guarda la miniatura (`artists.image_url`) y el crédito con el autor y la licencia (`artists.image_credit`), que la ficha del artista muestra debajo de la foto. Solo se aceptan imágenes de `upload.wikimedia.org`, nunca se sustituye una foto que ya exista y a cada artista se le busca una sola vez (`artists.image_checked_at`). Después de cada importación diaria correcta se buscan las de hasta `IMPORT_ARTIST_IMAGES_PER_RUN` artistas. A mano:
  ```bash
  npm run import:artist-images -- --limit 100
  ```
- **Si MusicBrainz no responde (PA-20-03):** el catálogo que ya hay no se toca, la importación queda registrada como fallida en la tabla `import_runs` y se reintenta cada hora. La fecha de la última importación correcta se guarda en esa misma tabla para el panel del administrador.
- **Lo eliminado por el administrador no vuelve (RN-21):** se guarda en `import_exclusions` y la importación lo salta.
- **En las pruebas (PA-20-04):** se usa una versión simulada de MusicBrainz (`api/tests/fixtures/musicbrainz.js`) y de Wikimedia. Los tests no pueden llamar a las webs reales.

## Variables de entorno

Cada carpeta tiene un `.env.example` con las variables necesarias. Copia el archivo como `.env` y rellénalo. Los `.env` no se suben al repositorio.

| Variable | Dónde | Para qué |
| --- | --- | --- |
| `PORT` | `api/` | Puerto de la API (por defecto 3000) |
| `DATABASE_URL` | `api/` | Conexión con PostgreSQL |
| `CORS_ORIGIN` | `api/` | Dirección de la web que puede llamar a la API. En producción es obligatoria y no puede ser `*`. Si hay varias, separadas por comas |
| `TRUST_PROXY` | `api/` | Servidores intermedios delante de la API: 0 en local, 1 publicada en Render o Vercel |
| `JWT_SECRET` | `api/` | Clave con la que se firman los tokens de sesión. En producción es obligatoria y de al menos 32 caracteres |
| `AUTH_RATE_LIMIT` | `api/` | Intentos permitidos por IP cada 15 minutos en las rutas de autenticación (por defecto 20) |
| `READ_RATE_LIMIT` | `api/` | Peticiones por IP y minuto a las fichas del catálogo (por defecto 120) |
| `IMPORT_ENABLED` | `api/` | `true` para que la API importe sola las novedades cada día |
| `IMPORT_GENRES` | `api/` | Géneros que se importan (`etiqueta=Nombre`, separados por comas) |
| `IMPORT_INITIAL_LIMIT_PER_GENRE` | `api/` | Álbumes por género en la primera importación (por defecto 500) |
| `IMPORT_DAILY_LIMIT_PER_GENRE` | `api/` | Tope diario de novedades por género (por defecto 1000) |
| `IMPORT_DAILY_HOUR` | `api/` | Hora de la importación diaria, de 0 a 23 (por defecto 3) |
| `IMPORT_ARTIST_IMAGES_PER_RUN` | `api/` | Artistas a los que se busca foto después de cada importación diaria (por defecto 200) |
| `MUSICBRAINZ_USER_AGENT` | `api/` | Nombre y contacto con los que Hertz se identifica ante MusicBrainz |
| `EXPO_PUBLIC_API_URL` | `app/` | Dirección de la API que usa la aplicación |

## Despliegue

La versión publicada usa tres servicios gratuitos ([ADR-0007](docs/adr/0007-despliegue-en-neon-render-y-vercel.md)):

| Parte | Servicio | Dirección | Cómo se actualiza |
| --- | --- | --- | --- |
| Base de datos | [Neon](https://neon.tech) (PostgreSQL) | — | Se cargó con una copia de la base de datos local. Los cambios del esquema se aplican con las migraciones de `db/migrations/`, **antes** de fusionar el cambio que las necesita |
| API | [Render](https://render.com) (Web Service) | https://hertz-api.onrender.com | Sola, en cada cambio de `develop`. Carpeta `api`, `npm ci` y `npm start`; comprobación de salud en `/health` |
| Aplicación web | [Vercel](https://vercel.com) | https://hertz-tawny.vercel.app | Con `cd app && npx vercel --prod`. La configuración está en `app/vercel.json` |

Variables de la API en Render: `NODE_ENV=production`, `DATABASE_URL` (la de Neon, con `sslmode=require`), `JWT_SECRET` (al menos 32 caracteres), `CORS_ORIGIN` (la dirección de la web en Vercel), `TRUST_PROXY=1` e `IMPORT_ENABLED=false` ([ADR-0008](docs/adr/0008-importacion-desactivada-en-produccion.md)). En la cadena de Neon no se pone `channel_binding=require`, porque la librería `pg` de Node no lo admite. Las claves solo están en Render: nunca se suben al repositorio.

Variable de la web en Vercel: `EXPO_PUBLIC_API_URL`, con la dirección de la API en Render. Se lee al construir, así que si cambia hay que volver a desplegar.

El plan gratuito de Render duerme la API tras 15 minutos sin uso: la primera petición tarda entre 30 y 60 segundos en despertarla. Antes de una demostración conviene abrir la web unos minutos antes.

**Orden al publicar un cambio:** aplicar en Neon las migraciones nuevas (si las hay) → fusionar el pull request en `develop` (Render despliega la API) → desplegar la web en Vercel.

## Forma de trabajo

- Ramas, pull requests y mensajes de commit: [docs/git/estrategia-de-ramas.md](docs/git/estrategia-de-ramas.md).
- Requisitos y pruebas de aceptación: [docs/requisitos](docs/requisitos).
- Arquitectura: [docs/arquitectura](docs/arquitectura) y las decisiones en [docs/adr](docs/adr/README.md).
- Modelo conceptual: [docs/modelo](docs/modelo/modelo-conceptual.md) y base de datos: [db/README.md](db/README.md).
- Diseño de la interfaz: [docs/diseno/hertz.md](docs/diseno/hertz.md).
- Qué cambió al implementar el Sprint 2 y qué queda pendiente: [docs/sprint-2](docs/sprint-2/cambios-durante-la-implementacion.md).
