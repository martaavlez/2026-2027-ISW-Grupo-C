# Estrategia de ramas

El equipo sigue **GitHub Flow simplificado**, con una rama de integración. Ninguna rama protegida recibe cambios directos: todo entra mediante pull request revisado por otra integrante.

## Ramas

| Rama | Para qué sirve | Quién escribe en ella |
| --- | --- | --- |
| `main` | Versión estable que se entrega y se despliega. Está protegida. | Solo se fusiona `develop` mediante pull request aprobado. |
| `develop` | Rama de integración donde se juntan las historias terminadas. Está protegida. Cada cambio en ella se despliega en Render (API). | Solo se fusionan ramas `feature/…`, `fix/…` y `docs/…` mediante pull request aprobado. |
| `feature/hu-XX-nombre-corto` | Una rama por historia de usuario. | La integrante que tiene asignada la historia. |
| `fix/descripcion-corta` | Corrección de un error que no pertenece a una sola historia (por ejemplo, la conexión con la base de datos). | Quien lo corrige. |
| `docs/descripcion-corta` | Cambios solo de documentación. | Quien la edita. |

Si una historia agrupa varias que se hacen juntas, la rama lleva todos sus números (por ejemplo, `feature/hu-37-hu-13-hu-40-hu-57-admin`). Las correcciones de una historia se hacen en la rama de esa historia, no en una rama `fix/` aparte, para que todo su trabajo quede junto.

El nombre de la rama de cada historia está en su tarea del Planner. Por ejemplo: `feature/hu-01-registro`, `feature/hu-02-inicio-sesion` o `feature/hu-20-importar-catalogo`.

## Flujo de trabajo

```mermaid
gitGraph
  commit id: "README"
  branch develop
  checkout develop
  branch feature/hu-01-registro
  checkout feature/hu-01-registro
  commit id: "feat(hu-01): API"
  commit id: "feat(hu-01): pantalla"
  commit id: "test(hu-01)"
  checkout develop
  merge feature/hu-01-registro id: "PR #1"
  branch feature/hu-02-inicio-sesion
  checkout feature/hu-02-inicio-sesion
  commit id: "feat(hu-02)"
  checkout develop
  merge feature/hu-02-inicio-sesion id: "PR #2"
  checkout main
  merge develop id: "Entrega Sprint 2"
```

1. **Antes de empezar**, actualiza `develop` y crea la rama de la historia desde ella:
   ```bash
   git checkout develop
   git pull
   git checkout -b feature/hu-01-registro
   ```
2. **Trabaja en la rama** con commits pequeños (ver la convención más abajo) y súbela a GitHub:
   ```bash
   git push -u origin feature/hu-01-registro
   ```
3. **Abre un pull request hacia `develop`** cuando la historia esté terminada. GitHub rellena la descripción con la [plantilla](../../.github/pull_request_template.md): descripción, issue relacionado (`Closes #número`) y lista de revisión.
4. **Revisión:** otra integrante revisa el código, lo prueba en local y lo aprueba. El pipeline de CI tiene que estar en verde.
5. **Fusión:** se fusiona con *Create a merge commit* y **la rama no se borra**, para que quede el historial de cada historia. Si el cambio necesita una migración de la base de datos, se aplica en Neon antes de fusionar (ver «Despliegue» en el [README](../../README.md)).
6. **Entrega:** al final del Sprint se abre un pull request de `develop` a `main`, se revisa y se fusiona con *Create a merge commit*.

Si `develop` ha cambiado mientras trabajabas, actualiza tu rama antes de abrir el pull request:

```bash
git checkout develop
git pull
git checkout feature/hu-01-registro
git merge develop
```

## Mensajes de commit

Formato: `tipo(ámbito): descripción breve en presente`.

| Tipo | Cuándo |
| --- | --- |
| `feat` | Nueva funcionalidad |
| `fix` | Corrección de un error |
| `test` | Añadir o cambiar tests |
| `docs` | Documentación |
| `refactor` | Cambio de código que no cambia el comportamiento |
| `chore` | Configuración, dependencias, pipeline |

Ejemplos: `feat(hu-01): validar el formato del correo`, `test(hu-02): login con contraseña incorrecta`, `chore(ci): añadir informe de cobertura`, `docs: documentación del Sprint 2`.

## Reglas de protección

Configuradas en GitHub (*Settings → Rules → Rulesets*) para `main` y `develop`:

- No se puede hacer push directo: los cambios entran por pull request.
- Cada pull request necesita **1 aprobación** de otra integrante.
- Si se suben cambios después de la aprobación, hay que volver a aprobar.
- Todas las conversaciones del pull request tienen que estar resueltas.
- El pipeline de CI (`.github/workflows/ci.yml`) tiene que pasar antes de fusionar.
- No se pueden borrar las ramas ni reescribir su historial (*force push*).
