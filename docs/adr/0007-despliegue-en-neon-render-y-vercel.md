# ADR-0007. DESPLIEGUE EN NEON, RENDER Y VERCEL

**Estado:** Aceptado  
**Fecha:** 30/11/2026  
**Requisitos relacionados:** RNF-01, RNF-05, RNF-06, RNF-11

## 1. Contexto

La entrega del Sprint 2 tiene que estar publicada y accesible desde cualquier navegador. El proyecto tiene tres partes que se publican por separado: la base de datos PostgreSQL, la API en Node.js y la web, que son archivos estáticos (ver [ADR-0006](0006-web-con-expo-y-react-native-web.md)). No hay presupuesto, así que los servicios tienen que tener un plan gratuito.

## 2. Alternativas consideradas

- **Opción A. Un servidor propio o una máquina virtual:** control total, pero hay que mantener el sistema, los certificados y las copias de seguridad.
- **Opción B. Todo en Render:** la API y la web encajan, pero la base de datos gratuita de Render caduca a los 30 días.
- **Opción C. Neon para la base de datos, Render para la API y Vercel para la web:** cada parte en un servicio gratuito pensado para ella.

## 3. Decisión

Se adopta la **opción C**:

| Parte | Servicio | Cómo se publica |
| --- | --- | --- |
| Base de datos | Neon (PostgreSQL) | Se cargó con el esquema y una copia de la base de datos local; los cambios del esquema se aplican con las migraciones de `db/migrations/` |
| API | Render (Web Service) | Se despliega sola en cada cambio de `develop`; comprobación de salud en `/health` |
| Web | Vercel | Se construye con la configuración de `app/vercel.json` y redirige todas las rutas a `index.html` |

La conexión con Neon va siempre cifrada (`sslmode=require`). Las claves (`DATABASE_URL`, `JWT_SECRET`) solo están en las variables de entorno de Render y nunca en el repositorio. La API solo acepta peticiones de la dirección de la web (`CORS_ORIGIN`).

## 4. Consecuencias

**Positivas:**

- Coste cero y sin servidores que mantener.
- La API se actualiza sola al fusionar en `develop`.
- Cada servicio da HTTPS y su propia dirección.

**Negativas:**

- El plan gratuito de Render duerme la API tras 15 minutos sin uso: la primera petición tarda entre 30 y 60 segundos.
- Neon cierra las conexiones que no se usan, y la API tiene que reponerse sin caerse.
- La dirección de la API se lee al construir la web: si cambia, hay que volver a desplegar la web.
- Las tareas programadas dentro de la API no son fiables mientras duerme (ver [ADR-0008](0008-importacion-desactivada-en-produccion.md)).

**Medidas de mitigación:**

- Abrir la web unos minutos antes de usarla (por ejemplo, antes de una demostración) para despertar la API.
- La conexión con la base de datos usa `keepAlive` y recoge los errores de las conexiones inactivas para que la API no se caiga.
- Las migraciones se aplican en Neon antes de fusionar el cambio que las necesita.
