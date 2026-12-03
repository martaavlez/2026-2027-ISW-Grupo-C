# ADR-0008. IMPORTACIÓN DIARIA DESACTIVADA EN PRODUCCIÓN

**Estado:** Aceptado (provisional)  
**Fecha:** 02/12/2026  
**Requisitos relacionados:** RN-21, RNF-05, RNF-10 · HU-20

## 1. Contexto

La importación diaria del catálogo (HU-20) es una tarea programada que corre dentro del proceso de la API: con `IMPORT_ENABLED=true`, la API la lanza cada día a la hora `IMPORT_DAILY_HOUR`. En producción la API está en el plan gratuito de Render, que la duerme tras 15 minutos sin uso (ver [ADR-0007](0007-despliegue-en-neon-render-y-vercel.md)). Mientras duerme, la tarea no se lanza; y si se lanza, puede tardar mucho (MusicBrainz solo admite una petición por segundo) y compite con las peticiones de los usuarios.

## 2. Alternativas consideradas

- **Opción A. Activar la importación en Render tal cual:** no se garantiza que se ejecute y, si lo hace, ralentiza la API.
- **Opción B. Pagar un plan de Render que no duerma:** resuelve el problema, pero tiene coste.
- **Opción C. Desactivarla en producción y lanzar las importaciones a mano:** el catálogo publicado se cargó desde la base de datos local, ya importada, y se amplía cuando hace falta con los comandos de importación.
- **Opción D. Una tarea programada de GitHub Actions** que ejecute `npm run import:daily` cada día contra la base de datos de Neon, con la cadena de conexión guardada como secreto del repositorio.

## 3. Decisión

Para la entrega del Sprint 2 se adopta la **opción C**: en Render, `IMPORT_ENABLED=false`. El código de la importación diaria está hecho y probado, y se puede lanzar a mano con `npm run import:daily`.

Como trabajo futuro se propone la **opción D**, que no depende de que la API esté despierta y no le quita recursos.

## 4. Consecuencias

**Positivas:**

- La API publicada responde siempre igual de rápido.
- No hay importaciones a medias por el sueño de Render.

**Negativas:**

- El catálogo publicado no recibe novedades solo: hay que importarlas a mano.
- El panel del administrador muestra como última importación la última que se lanzó.

**Medidas de mitigación:**

- Lo importado nunca se duplica y lo eliminado por el administrador no vuelve (RN-21), así que lanzar la importación a mano es seguro.
- La opción D queda documentada para el siguiente paso.
