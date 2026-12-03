# Arquitectura · Diagrama C4 de contexto (nivel 1)

El diagrama de contexto muestra Hertz como una sola caja: quién lo usa y con qué sistemas externos se comunica. Hertz es una aplicación web adaptable, que se usa desde el navegador del ordenador o del móvil. Se comunica con MusicBrainz, de la que importa el catálogo cada día, con Wikimedia Commons, de donde saca las fotos de los artistas (ver [ADR-0005](../adr/0005-fotos-de-artistas-desde-wikimedia.md)), y, más adelante, con un servicio de correo electrónico que enviará la recuperación de contraseña y los avisos (todavía no está conectado; borde discontinuo).

```mermaid
flowchart TB
  visitante["<b>Visitante</b><br/><i>[Persona]</i><br/>Busca música y consulta fichas,<br/>valoraciones y el ranking semanal"]
  usuario["<b>Usuario registrado</b><br/><i>[Persona]</i><br/>Valora, reseña, crea tableros y rankings,<br/>sigue a otros usuarios y participa<br/>en comunidades (y las administra)"]
  admin["<b>Administrador de la plataforma</b><br/><i>[Persona]</i><br/>Modera denuncias, corrige y elimina<br/>contenido del catálogo y suspende usuarios"]

  hertz["<b>Hertz</b><br/><i>[Sistema de software]</i><br/>Plataforma social para valorar, reseñar,<br/>organizar y compartir música.<br/>Aplicación web adaptable"]

  musica["<b>MusicBrainz</b><br/><i>[Sistema externo]</i><br/>Base de datos musical pública:<br/>canciones, álbumes y artistas"]
  fotos["<b>Wikimedia Commons</b><br/><i>[Sistema externo]</i><br/>Fotos libres de los artistas,<br/>con su autor y su licencia"]
  correo["<b>Servicio de correo electrónico</b> (previsto)<br/><i>[Sistema externo]</i><br/>Envía la recuperación de<br/>contraseña y los avisos"]

  visitante -- "Busca y consulta música<br/><i>[HTTPS]</i>" --> hertz
  usuario -- "Valora, reseña, organiza<br/>y participa en comunidades<br/><i>[HTTPS]</i>" --> hertz
  admin -- "Modera y gestiona el catálogo<br/><i>[HTTPS]</i>" --> hertz
  hertz -- "Importa el catálogo<br/><i>[API pública · HTTPS/JSON]</i>" --> musica
  hertz -- "Busca las fotos de los artistas<br/><i>[API pública · HTTPS/JSON]</i>" --> fotos
  hertz -. "Pide el envío de correos<br/><i>[API/SMTP]</i>" .-> correo
  correo -. "Entrega la recuperación y los avisos<br/><i>[correo electrónico]</i>" .-> usuario

  classDef person fill:#08427B,stroke:#073B6F,color:#fff
  classDef system fill:#1168BD,stroke:#0B4884,color:#fff
  classDef external fill:#8C8C8C,stroke:#6B6B6B,color:#fff
  class visitante,usuario,admin person
  class hertz system
  class musica,fotos,correo external
  style correo stroke-dasharray:6 4
```

Leyenda (notación C4): azul oscuro, personas; azul, el sistema; gris, sistemas externos; borde o flecha discontinuos, previsto y todavía sin construir.
