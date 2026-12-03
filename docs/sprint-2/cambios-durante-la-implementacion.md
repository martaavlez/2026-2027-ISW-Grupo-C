# Sprint 2 · Cambios que surgieron durante la implementación

Este documento recoge lo que cambió respecto a lo planificado al implementar las historias del Sprint 2: qué cambió, en qué historia, por qué y en qué documento queda reflejado. Los requisitos, el diseño, el modelo conceptual y la arquitectura ya están actualizados; aquí se resume el porqué de cada cambio. Al final está lo que queda pendiente.

## Cambios generales

| Cambio | Historias | Por qué | Dónde queda reflejado |
| --- | --- | --- | --- |
| La app se llama **Hertz** en lugar de Repeat. | Todas | Es el nombre definitivo elegido en el diseño; «Repeat» era provisional. Se cambió en todo el repositorio: el nombre de la base de datos local (`hertz`), los correos de prueba (`@hertz.test`), la contraseña de prueba (`Hertz2026`), el nombre del paquete de la API y el User-Agent ante MusicBrainz. | README, diagramas C4, diseño, `db/`, `api/` y el pipeline |
| Diseño **Hertz** (carpetas con pestañas, cajas de CD, gusanillos y modo oscuro automático) en lugar del tema «Neón oscuro» del prototipo de Figma. | Todas | Se rediseñó la interfaz antes de empezar a programar. | [hertz.md](../diseno/hertz.md) |
| La aplicación web se hace con **Expo y React Native Web** (con Expo Router). | Todas | Permite tener más adelante la app móvil con el mismo código. Sigue siendo solo web (ADR-0004). | [ADR-0006](../adr/0006-web-con-expo-y-react-native-web.md), [C4 de contenedores](../arquitectura/c4-contenedores.md) |
| La aplicación está **publicada**: base de datos en Neon, API en Render y web en Vercel. | Todas | La entrega tiene que poder usarse desde cualquier navegador, sin coste. | [ADR-0007](../adr/0007-despliegue-en-neon-render-y-vercel.md), README (despliegue) |
| La **importación diaria automática está desactivada** en la versión publicada. | HU-20 | La API de Render duerme tras 15 minutos sin uso y la tarea programada no es fiable. Se propone moverla a GitHub Actions. | [ADR-0008](../adr/0008-importacion-desactivada-en-produccion.md) |
| **Límites de peticiones** por dirección IP en el registro, el inicio de sesión, las consultas y cada tipo de cambio. | Todas las que cambian datos | Protección frente a fuerza bruta, spam y descarga masiva del catálogo. | Requisito nuevo **RNF-12**, trazabilidad, README (seguridad) |
| Los cambios del esquema se aplican con **migraciones** (`db/migrations/001` a `007`). | Varias | Para actualizar las bases de datos que ya existían (la de cada integrante y la publicada) sin borrarlas. | [db/README.md](../../db/README.md), README |
| En Windows, los archivos `.sql` se cargan con `PGCLIENTENCODING=UTF8`. | – | Sin esa opción, las tildes de los datos de prueba se guardan mal. | README (puesta en marcha) |

## Cambios por historia

| Cambio | Historias | Por qué | Dónde queda reflejado |
| --- | --- | --- | --- |
| Las fichas distinguen **álbum, EP y single**, y la discografía del artista se agrupa en Álbumes, EPs y Singles. | HU-04, HU-59 | MusicBrainz distingue los tipos y un EP no es un álbum para el usuario. RI-07 ya tenía el tipo. | RI-07 (sin cambios) |
| **Fotos de los artistas** desde Wikimedia Commons, con su autor y su licencia (migración 001). | HU-59, HU-20 | MusicBrainz no tiene fotos. | [ADR-0005](../adr/0005-fotos-de-artistas-desde-wikimedia.md), RI-06, RNF-10, modelo conceptual, diagramas C4 |
| **Importar un artista concreto** con toda su discografía (`npm run import:artist`). | HU-20 | Algunos artistas no entran por los géneros importados. | README (importación del catálogo) |
| La **búsqueda** muestra resultados mientras se escribe, desde 3 letras, y desde los usuarios y el @usuario de cada reseña se llega a su perfil. | HU-03, HU-24 | Es lo que se espera de un buscador y la forma natural de llegar a otro perfil. | Este documento |
| Al pulsar la **portada** de una canción o un álbum también se abre su ficha, no solo al pulsar el título. | HU-03, HU-04 | Lo pidió el equipo al probar la app. | Este documento |
| El **inicio de sesión** admite correo o nombre de usuario, y la sesión se comprueba al abrir la web. | HU-02 | Comodidad y PA-02-04 (sesión caducada). El mismo mensaje de error en todos los casos, para no revelar qué cuentas existen. | README (seguridad) |
| **«Explorar sin cuenta»** lleva al inicio del visitante, con el ranking semanal. | HU-03, HU-15 | No había forma de entrar como visitante desde la pantalla de bienvenida. | Este documento |
| La **nota se guarda al pulsar** la estrella; la valoración rápida y la reseña con texto son el mismo registro. | HU-05, HU-23 | Así lo pedía el diseño de la ficha, y RI-10 ya definía la reseña sin texto como valoración rápida. | RI-10 (sin cambios) |
| **Editar una reseña** abre el mismo formulario ya relleno y la marca como «editada»; **eliminarla** elimina también su valoración. | HU-08, HU-47 | Reutiliza la pantalla de publicar, y PA-47-01 pide recalcular la media. | RI-10 (observaciones) |
| Una reseña **denunciada** se marca como «denunciada · en revisión» para quien la denunció, también al recargar. | HU-36 | Antes, al recargar, la reseña volvía a salir como si nada. | Este documento |
| Los **favoritos** están dentro del perfil, en la carpeta Favoritos. Las listas largas del perfil van por partes, con «Ver más». | HU-06, HU-07, HU-46 | PA-06-01 ya los ponía en el perfil, y con cientos de elementos la página no puede cargarlo todo de golpe. | [hertz.md](../diseno/hertz.md) |
| Las **pestañas de las carpetas** del perfil tienen posición fija: al elegir una, se abre sin que las demás se muevan. | HU-06, HU-24 | Antes la elegida pasaba siempre a la primera posición y despistaba. | Este documento |
| **Foto de perfil** subida por el usuario y guardada en la base de datos (migración 003); lo mismo para la imagen de las comunidades (migración 004). | HU-45, HU-14, HU-29 | Las imágenes son pequeñas (máximo 1 MB) y así no hace falta un servicio de archivos aparte. | RI-01, RI-13 |
| En el perfil, cada **tablero es una caja de CD** con la portada de uno de sus elementos (migración 002). | HU-06, HU-26 | Idea visual del equipo. Elegir la portada es parte de editar el tablero. | Escenario nuevo PA-26-03 (la HU-26 pasa de 2 a 3 puntos), RI-12, modelo conceptual |
| **Historia nueva HU-60 · Elegir mi compañero** (Could): el gusanillo del perfil (migración 005). | HU-60 | El diseño de Hertz incluía la pantalla HertzCompanero, pero no había historia que la cubriera. | [fichas-hu.md](../requisitos/fichas-hu.md), RI-01, trazabilidad, modelo conceptual |
| **Amistades:** el botón del perfil de otro usuario envía, cancela o responde la solicitud y elimina la amistad. En tu perfil hay una carpeta **Amigos**. | HU-41, HU-58, HU-42 | Hacía falta un sitio para responder las solicitudes. | [hertz.md](../diseno/hertz.md) |
| Los **avisos se ven en la web**: campana con el número de avisos sin leer y pantalla de avisos; al abrirla se marcan como leídos (migración 006). El envío por correo queda pendiente. | HU-11 | Sin servicio de correo, los avisos no llegaban a nadie. | RI-17 (fecha de lectura), ficha de la HU-11, modelo conceptual, [hertz.md](../diseno/hertz.md) |
| Cuando un administrador de comunidad retira una publicación, su autor recibe el aviso **«publicación eliminada»** (migración 007). | HU-39 | Quien publica tiene que saber por qué ha desaparecido su publicación. | RI-17, modelo conceptual |
| Las publicaciones de una comunidad pueden **compartir una canción o un álbum**. | HU-33 | Ya estaba en el modelo conceptual; se mantiene. | RI-14 (sin cambios) |
| **Ranking semanal:** se calcula una vez al día (medianoche de Madrid) con la primera visita, con las valoraciones de los últimos 7 días (al menos 3, contando también las privadas de forma anónima y sin las reseñas retiradas), y se guarda. | HU-15 | Calcularlo en cada visita sería lento y no cambia durante el día. | RN-19 (sin cambios) |
| El **administrador de la plataforma tiene su propio panel** (`/admin`) con barra lateral: resumen, denuncias, usuarios, catálogo e importaciones. No ve la navegación del resto de usuarios. | HU-13, HU-37, HU-40, HU-57 | Es el rol que más cosas resuelve y tiene que ver de un vistazo qué está pendiente. | [hertz.md](../diseno/hertz.md), C4 de contenedores |
| **Aceptar una denuncia** retira la reseña, recalcula la media y acepta las demás denuncias de esa reseña; quien denunció recibe un aviso. | HU-13 | Una reseña denunciada por varias personas solo se resuelve una vez. | RI-15, RI-17 |
| Las reseñas de un **usuario suspendido** dejan de verse mientras dura la suspensión. | HU-37 | Si se suspende a alguien por su contenido, ese contenido no debe seguir visible. | README (seguridad) |
| Antes de **eliminar contenido del catálogo**, el panel muestra a cuántas reseñas, favoritos y tableros afecta, y lo eliminado no se vuelve a importar. | HU-57 | Eliminar es irreversible y RN-23 borra todo lo que depende del elemento. | RN-21, RN-23 |
| Al **eliminar la cuenta** se pide la contraseña. Si eras el único administrador de una comunidad, se nombra administrador a otro miembro; si no hay más miembros, hay que eliminarla antes. | HU-19 | RN-04: una comunidad no puede quedarse sin administrador. | README (seguridad) |

## Documentos actualizados

- **Requisitos:** HU-60, PA-26-03 y el estado de la HU-11 en [fichas-hu.md](../requisitos/fichas-hu.md); RI-01, RI-06, RI-10, RI-12 y RI-17 en [requisitos-de-informacion.md](../requisitos/requisitos-de-informacion.md); RNF-10 y RNF-12 en [requisitos-no-funcionales.md](../requisitos/requisitos-no-funcionales.md); [trazabilidad.md](../requisitos/trazabilidad.md) y el [README de requisitos](../requisitos/README.md), con los recuentos (59 historias, 190 puntos, 12 requisitos no funcionales y 136 pruebas de aceptación) y el estado de cada historia.
- **Modelo conceptual:** compañero del usuario y su enumeración, fecha de lectura de la notificación y tipo «publicaciónEliminada», crédito de la foto del artista y portada del tablero ([modelo-conceptual.md](../modelo/modelo-conceptual.md)).
- **Arquitectura:** ADR-0005 a ADR-0008 ([índice](../adr/README.md)), el ADR-0003 marcado como sin implementar y los diagramas C4 de [contexto](../arquitectura/c4-contexto.md) y [contenedores](../arquitectura/c4-contenedores.md), con Wikimedia Commons, dónde está publicado cada contenedor y lo que está previsto pero sin construir.
- **Diseño:** [hertz.md](../diseno/hertz.md).
- **Repositorio:** [README](../../README.md), [db/README.md](../../db/README.md) y la [estrategia de ramas](../git/estrategia-de-ramas.md).

## Queda pendiente

- **HU-11:** enviar los avisos por correo. Necesita un servicio de correo externo.
- **HU-18:** recuperar la contraseña, que también necesita el servicio de correo.
- **HU-21 y HU-22:** el agente de IA que revisa lo importado cada día y las incidencias que resuelve el administrador (ADR-0003).
- **Importación diaria en producción** con una tarea programada de GitHub Actions (ADR-0008).
- Si el administrador corrige un elemento del catálogo y después se vuelve a importar, la importación podría sobrescribir la corrección. Habría que marcar los campos corregidos a mano para que la importación no los toque.

## Ideas para el futuro

Surgieron al probar la aplicación y no estaban en el backlog:

- Dar «me gusta» a las reseñas y a las publicaciones de las comunidades.
- Compartir un ranking personal de un álbum en una comunidad.
- Una app móvil instalable a partir del mismo código (ADR-0006).
