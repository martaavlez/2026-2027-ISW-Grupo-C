# ADR-0005. FOTOS DE LOS ARTISTAS DESDE WIKIMEDIA COMMONS

**Estado:** Aceptado  
**Fecha:** 25/11/2026  
**Requisitos relacionados:** RI-06, RNF-05, RNF-10 · HU-20, HU-59

## 1. Contexto

La ficha del artista (HU-59) muestra su foto, pero MusicBrainz, de donde se importa el catálogo (ver [ADR-0002](0002-catalogo-en-base-de-datos-propia.md)), no guarda imágenes de los artistas. Sí enlaza cada artista con su entrada de Wikidata, que a su vez enlaza con su foto en Wikimedia Commons. Las fotos de Commons tienen licencias libres que obligan a citar al autor y la licencia.

## 2. Alternativas consideradas

- **Opción A. Sin foto:** la ficha muestra siempre la inicial del artista.
- **Opción B. Servicios comerciales de música** (por ejemplo, las API de plataformas de streaming): tienen fotos de casi todos los artistas, pero piden cuenta y claves, y sus condiciones no permiten guardar las imágenes.
- **Opción C. Wikimedia Commons, a través del enlace de MusicBrainz a Wikidata:** fotos libres, con autor y licencia, sin cuenta ni claves.

## 3. Decisión

Se adopta la **opción C**. Después de cada importación diaria correcta, la API busca la foto de los artistas que aún no la tienen: sigue el enlace de MusicBrainz a Wikidata, toma la imagen principal de Commons y guarda su miniatura (`artists.image_url`) junto con el crédito, que incluye el autor y la licencia (`artists.image_credit`). La ficha del artista muestra el crédito debajo de la foto.

## 4. Consecuencias

**Positivas:**

- La mayoría de los artistas conocidos tienen foto sin coste ni claves.
- Se cumplen las licencias, porque se guarda y se muestra el crédito de cada foto.

**Negativas:**

- Los artistas sin entrada en Wikidata, o sin foto en ella, se quedan sin foto.
- Depende de otro servicio externo más, además de MusicBrainz.

**Medidas de mitigación:**

- Sin foto, la ficha muestra la inicial del artista, igual que antes.
- Solo se aceptan imágenes servidas por `upload.wikimedia.org` y nunca se sustituye una foto que ya exista.
- A cada artista se le busca una sola vez (`artists.image_checked_at`) y como mucho `IMPORT_ARTIST_IMAGES_PER_RUN` artistas por importación, para no saturar el servicio.
- Si Wikimedia no responde, la importación del catálogo no se ve afectada y los artistas que faltan se buscan en la siguiente (RNF-05).
