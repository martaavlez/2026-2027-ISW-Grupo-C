# ADR-0006. APLICACIÓN WEB CON EXPO Y REACT NATIVE WEB

**Estado:** Aceptado  
**Fecha:** 24/11/2026  
**Requisitos relacionados:** RNF-01, RNF-08 · todas las historias con interfaz

## 1. Contexto

El [ADR-0004](0004-solo-web-y-sesion-jwt.md) decide entregar solo una aplicación web adaptable, pero el diseño se pensó para el móvil y el ordenador, y una app móvil instalable queda como trabajo futuro. Hay que elegir con qué se hace la interfaz, de forma que el equipo pueda programarla y probarla en el poco tiempo del Sprint 2 sin cerrar la puerta a esa app.

## 2. Alternativas consideradas

- **Opción A. React para la web** (por ejemplo, con Vite y React Router): la opción más directa para una web, pero una app móvil futura habría que hacerla aparte.
- **Opción B. Expo con React Native Web y Expo Router:** los componentes de React Native se convierten en HTML en el navegador, las pantallas se organizan por archivos (`app/src/app/`) y el mismo código podría generar después la app de Android e iOS.
- **Opción C. Un framework con renderizado en el servidor** (por ejemplo, Next.js): más trabajo de configuración y de despliegue, y tampoco sirve para el móvil.

## 3. Decisión

Se adopta la **opción B**. La web se genera con `npx expo export --platform web` como una aplicación de una sola página (carpeta `dist/`) y se publica como archivos estáticos (ver [ADR-0007](0007-despliegue-en-neon-render-y-vercel.md)). Los tests usan Jest con React Native Testing Library y el pipeline comprueba tipos con TypeScript y genera la web en cada pull request.

## 4. Consecuencias

**Positivas:**

- Una sola base de código que más adelante puede dar la app móvil.
- Rutas por archivos, fáciles de encontrar para todo el equipo (`perfil.tsx`, `album/[id].tsx`, `admin.tsx`…).
- Tipado con TypeScript y tests de componentes en el mismo pipeline que la API.

**Negativas:**

- Algunos estilos y componentes de la web (barra lateral fija, `hover`, enlaces) necesitan ajustes porque React Native no es HTML.
- La web pesa algo más que una hecha solo con React.
- Las librerías tienen que ser compatibles con React Native Web.

**Medidas de mitigación:**

- Componentes propios para lo que se repite (carpetas con pestañas, portadas enlazadas, botones) en lugar de librerías de interfaz.
- Diseño adaptable probado en un móvil de 390 px de ancho y en el ordenador (RNF-01).
