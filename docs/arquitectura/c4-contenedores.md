# Arquitectura · Diagrama C4 de contenedores (nivel 2)

El diagrama de contenedores abre la caja **Hertz** del [diagrama de contexto](c4-contexto.md). La entrega es solo web (ver [ADR-0004](../adr/0004-solo-web-y-sesion-jwt.md)): ya no hay contenedor de aplicación móvil. Cada contenedor indica dónde está publicado (ver [ADR-0007](../adr/0007-despliegue-en-neon-render-y-vercel.md)). Las cajas con borde discontinuo están previstas pero todavía no se han construido: el agente de IA (HU-21 y HU-22) y el envío de correos (HU-11 y HU-18).

```mermaid
flowchart TB
  visitante["<b>Visitante</b><br/><i>[Persona]</i>"]
  usuario["<b>Usuario registrado</b><br/><i>[Persona]</i>"]
  admin["<b>Administrador de la plataforma</b><br/><i>[Persona]</i>"]

  subgraph hertz["Hertz · [Sistema de software]"]
    web["<b>Aplicación web</b><br/><i>[Contenedor: Expo + React Native Web · Vercel]</i><br/>Interfaz adaptable para ordenador<br/>y móvil, y panel de administración.<br/>Guarda el token JWT de la sesión"]
    api["<b>API</b><br/><i>[Contenedor: API REST · Node.js + Express · Render]</i><br/>Lógica de negocio, autenticación con JWT,<br/>permisos y privacidad, avisos<br/>e importación del catálogo"]
    agente["<b>Agente de IA</b> (previsto)<br/><i>[Contenedor: Python · segundo plano]</i><br/>Revisa lo importado cada día,<br/>aplica correcciones seguras<br/>y crea incidencias"]
    bd[("<b>Base de datos</b><br/><i>[Contenedor: PostgreSQL · Neon]</i><br/>Usuarios, catálogo, valoraciones,<br/>reseñas, tableros, comunidades,<br/>avisos, rankings e importaciones")]
  end

  musica["<b>MusicBrainz</b><br/><i>[Sistema externo]</i>"]
  fotos["<b>Wikimedia Commons</b><br/><i>[Sistema externo]</i>"]
  correo["<b>Servicio de correo electrónico</b> (previsto)<br/><i>[Sistema externo]</i>"]

  visitante -- "Usa<br/><i>[HTTPS]</i>" --> web
  usuario -- "Usa<br/><i>[HTTPS]</i>" --> web
  admin -- "Usa el panel de administración<br/><i>[HTTPS]</i>" --> web
  web -- "Peticiones con token JWT<br/><i>[JSON/HTTPS]</i>" --> api
  api -- "Lee y escribe<br/><i>[SQL]</i>" --> bd
  api -. "Avisa de contenido nuevo<br/><i>[cola de tareas]</i>" .-> agente
  agente -. "Lee lo importado y guarda<br/>correcciones, incidencias y registro<br/><i>[SQL]</i>" .-> bd
  api -- "Importa el catálogo<br/><i>[HTTPS/JSON]</i>" --> musica
  api -- "Busca las fotos de los artistas<br/><i>[HTTPS/JSON]</i>" --> fotos
  api -. "Envía correos<br/><i>[API/SMTP]</i>" .-> correo

  classDef person fill:#08427B,stroke:#073B6F,color:#fff
  classDef container fill:#438DD5,stroke:#2E6295,color:#fff
  classDef external fill:#8C8C8C,stroke:#6B6B6B,color:#fff
  class visitante,usuario,admin person
  class web,api,agente,bd container
  class musica,fotos,correo external
  style hertz fill:#ffffff,stroke:#444,stroke-dasharray:6 4,color:#222
  style agente stroke-dasharray:6 4
  style correo stroke-dasharray:6 4
```

Leyenda (notación C4): azul oscuro, personas; azul, contenedores de Hertz; gris, sistemas externos; línea discontinua alrededor, límite del sistema; borde o flecha discontinuos, previsto y todavía sin construir.

## Contenedores

| Contenedor | Tecnología propuesta | Responsabilidad | Historias principales |
| --- | --- | --- | --- |
| **Aplicación web** | Expo con React Native Web y Expo Router ([ADR-0006](../adr/0006-web-con-expo-y-react-native-web.md)), publicada en Vercel; adaptable (dos últimas versiones de Chrome, Firefox, Safari y Edge, en ordenador y móvil) | Interfaz para visitantes, usuarios registrados y, en el panel de administración (`/admin`, con su propia navegación lateral), para el administrador de la plataforma: búsqueda, fichas, valoraciones, reseñas, perfil, favoritos, tableros, rankings, comunidades, avisos y, en el panel, resumen, denuncias, usuarios, catálogo e importaciones. No guarda datos propios: todo lo pide a la API con el token JWT de la sesión (RNF-01, RNF-11). | Todas |
| **API** | API REST con Node.js y Express, publicada en Render | Única puerta de entrada a los datos. Autentica con tokens JWT (RNF-11), comprueba en el servidor el rol y la privacidad de cada contenido (RNF-02), aplica las reglas de negocio, calcula medias, recomendaciones y el ranking semanal, y genera los avisos. Contiene la importación del catálogo desde MusicBrainz y la búsqueda de las fotos de los artistas en Wikimedia Commons. La importación diaria automática está desactivada en producción ([ADR-0008](../adr/0008-importacion-desactivada-en-produccion.md)); el envío de correos está previsto. | Todas; HU-20 (importación), HU-11 y HU-18 (correo) |
| **Base de datos** | PostgreSQL, publicada en Neon | Guarda toda la información de los requisitos de información (RI-01 a RI-21), con una copia de seguridad completa cada domingo (RNF-06). Las contraseñas se guardan cifradas (RNF-03). | Todas |
| **Agente de IA** (previsto) | Python, proceso en segundo plano | Revisa solo el contenido de la importación diaria (duplicados, géneros incorrectos, portadas vacías, fechas imposibles). Aplica solo correcciones seguras y crea una incidencia para el resto; registra cada acción con fecha y motivo (RNF-07). Nunca borra contenido: eso lo decide el administrador (ver ADR-0003). | HU-21, HU-22 |

## Relaciones

| Origen → destino | Protocolo | Para qué |
| --- | --- | --- |
| Personas → Aplicación web | HTTPS | Usar la aplicación desde el ordenador o el móvil. El administrador usa el panel de administración. |
| Aplicación web → API | JSON sobre HTTPS, con token JWT | Todas las operaciones. La web envía en cada petición el token de la sesión (RNF-11). |
| API → Base de datos | SQL | Leer y guardar datos. |
| API → MusicBrainz | HTTPS/JSON | Importación diaria del catálogo sin duplicar elementos ni volver a importar lo que el administrador eliminó (RN-21). Si MusicBrainz no responde, se conserva el catálogo y se reintenta cada hora (RNF-05). En las pruebas se usa una versión simulada (RNF-10). |
| API → Wikimedia Commons | HTTPS/JSON | Después de cada importación diaria correcta, busca la foto de los artistas nuevos siguiendo su enlace de MusicBrainz a Wikidata. Guarda la miniatura con su autor y su licencia, y solo acepta imágenes de `upload.wikimedia.org` (ver ADR-0005). |
| API → Agente de IA | Cola de tareas | Al terminar la importación diaria, la API deja una tarea para que el agente revise solo el contenido nuevo (RN-22). |
| Agente de IA → Base de datos | SQL | Lee lo importado y guarda correcciones automáticas, incidencias pendientes y el registro de sus acciones. |
| API → Servicio de correo | API/SMTP | Envío de la recuperación de contraseña y de los avisos al correo de registro (HU-11, HU-18, RNF-10). |
