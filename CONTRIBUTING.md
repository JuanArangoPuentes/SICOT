# Cómo contribuir a SICOT

Este documento existe porque el flujo de trabajo del proyecto funcionaba, pero
solo vivía en la cabeza de quien lo construye. SICOT lo desarrolla una sola
persona, con un horizonte de tres a cuatro años: lo que no está escrito se
pierde en el siguiente relevo, y en 2029 quien mantenga esto casi con seguridad
no será quien lo escribió.

## Antes de tocar código

1. **Levante el entorno.** Todo está en [`README.md`](README.md). Un
   `docker compose up -d --build` deja los cuatro contenedores corriendo.
2. **Lea las decisiones.** [`docs/decisiones/`](docs/decisiones/) explica *por
   qué* el sistema es como es: por qué los archivos van en la base, cuánta
   pérdida de datos se acepta, por qué no hay Tailwind. Si algo le parece una
   mala decisión, es probable que ya esté discutida ahí — y si no lo está, ese
   es exactamente el momento de escribir un ADR nuevo.

## Modelo de ramas

```
master     ← estable, lo que se despliega. Solo entra desde develop.
  ↑
develop    ← integración. Aquí llega todo el trabajo terminado.
  ↑
tipo/asunto ← su rama personal
```

**Nunca trabaje directo sobre `master` ni sobre `develop`.** Cree siempre una
rama propia desde `develop`:

```bash
git checkout develop && git pull
git checkout -b fix/nombre-corto-del-problema
```

Prefijos en uso: `fix/` para corregir algo roto, `feat/` para funcionalidad
nueva, `chore/` para mantenimiento, `docs/` para documentación.

### La excepción: la configuración que GitHub lee de `master`

Hay una clase de cambio que **no surte efecto aunque su PR contra `develop` esté
mergeado y en verde**: la configuración que GitHub lee de la *rama por defecto*
del repositorio, que aquí es `master`. Entran en esa categoría
`.github/dependabot.yml`, `.github/CODEOWNERS`, las plantillas de issue y de pull
request, y las políticas de seguridad.

Ya ocurrió una vez, y conviene contarlo porque no se nota: la corrección que hacía
que Dependabot abriera sus PRs contra `develop` se mergeó en `develop` el 4 de
septiembre de 2026, y Dependabot siguió abriéndolos contra `master` cada lunes,
porque el archivo que lee es el de `master`. El PR estaba verde, mergeado y
cerrado; la corrección, inerte. Nadie tenía motivo para sospecharlo.

Estos cambios se hacen igual que cualquier otro —rama propia, PR contra
`develop`—, pero **no están activos hasta el siguiente `develop → master`**. Si el
cambio corrige algo que está ocurriendo ahora, ese merge es parte del arreglo, no
un paso posterior opcional.

## Commits

El mensaje debe explicar **por qué**, no qué. El *qué* ya está en el diff.

```
Corrige el agotamiento de memoria al listar documentos

El listado cargaba el contenido binario completo de todos los archivos solo
para descartarlo al construir el DTO. Con 20 MB de tope por archivo, una
veintena bastaba para un OutOfMemoryError.
```

Un mensaje así le ahorra media hora a quien dentro de un año se pregunte por
qué esa consulta es una proyección y no un `findAll`.

## Pull requests

Se abre siempre contra `develop`, nunca contra `master`. La plantilla pide tres
cosas: qué cambia, por qué, y **cómo se verificó**. Esa tercera es la que
importa — «pasa el CI» no es verificación de que la funcionalidad haga lo que
debe.

Un PR no se mergea si el CI está en rojo. Esto es lo que corre
[`ci.yml`](.github/workflows/ci.yml) en cada PR hacia `develop` o `master`; las
seis primeras filas son los chequeos obligatorios de la protección de las dos
ramas:

| Trabajo | Qué hace | Bloquea el PR |
| --- | --- | --- |
| Backend (Java 25 · Maven · PostgreSQL 18) | `./mvnw verify`: pruebas unitarias y de integración, cobertura con umbral (JaCoCo) y el esquema de Flyway validado contra un PostgreSQL 18 real | Sí |
| Frontend (Node 22 · TypeScript) | `npm run typecheck`, `npm run lint` (ESLint con accesibilidad, `--max-warnings=0`), `npm run format:check`, `npm run test:coverage` (con umbral) y el build | Sí |
| MCP (Node 22 · TypeScript) | Compila el servidor MCP | Sí |
| Construcción de imágenes Docker | Construye las imágenes, valida los Compose y el Caddyfile, comprueba que los puertos coincidan y escanea las imágenes con Trivy | Sí |
| Vulnerabilidades en dependencias | Trivy y `npm audit` sobre Maven y los dos `package-lock.json` | Sí |
| Análisis estático de seguridad | Semgrep sobre el código propio y Gitleaks sobre todo el historial | Sí |
| Extremo a extremo (Playwright · escritorio y teléfono) | Levanta PostgreSQL y el backend en perfil `dev` y recorre la interfaz, incluido el proceso GCCON-P-010, en escritorio y en pantalla de teléfono | No es obligatorio en la protección de la rama, pero un PR en rojo aquí no se fusiona |
| Script de respaldo | `scripts/prueba-respaldo-sicot.sh`: lo que deja el respaldo en la carpeta cuando algo falla, el cifrado y la copia remota | Igual que el anterior |
| Informe de dependencias (OWASP) | Segunda opinión sobre el backend con la base de la NVD; publica el HTML | No: informa |

## Qué espera el proyecto de su código

Estas reglas no son estilo, son lo que mantiene el sistema entendible:

- **No inventar datos.** Si el backend no lo confirmó, la interfaz no lo
  afirma. Un estado vacío y un error son pantallas distintas: decirle a un
  supervisor «no tiene contratos» cuando en realidad falló la consulta le hace
  creer que no tiene trabajo pendiente.
- **Fallar diciendo la verdad.** Si Ollama no responde, se devuelve 503 con un
  mensaje honesto; no se fabrica una respuesta.
- **Explicar las decisiones no obvias junto al código.** Si algo se hizo de una
  forma rara por un motivo, el motivo va en un comentario. Quien lo mantenga no
  va a poder preguntarle.
- **Una migración aplicada nunca se edita.** Todo cambio de esquema es una
  migración nueva. Ver
  [`docs/operacion/MODELO_DE_DATOS.md`](docs/operacion/MODELO_DE_DATOS.md).

## Pruebas

- Backend: `./mvnw verify` en `backend/`. Debe quedar en verde antes de abrir
  el PR.
- Frontend, en `frontend/`: `npm run typecheck`, `npm run lint`,
  `npm run test:coverage` (las pruebas con el umbral de cobertura que exige el
  CI) y `npm run build`.
- Formato del frontend: `npm run format` en `frontend/`. El CI lo comprueba con
  `npm run format:check`, así que un PR sin formatear no pasa. No hay que
  discutir el estilo: lo fija `frontend/.oxfmtrc.json` y lo arregla el comando.
- Si corrige un fallo, **añada la prueba que lo habría detectado**. Es la única
  forma de que no vuelva.

La cobertura de rama tiene un mínimo declarado en el CI. No hace falta subirlo,
pero un PR que lo baje no pasa.

## Si algo no cuadra

Abra una incidencia describiendo lo que esperaba y lo que ocurrió. Una
observación bien escrita sobre algo que parece mal diseñado vale tanto como un
parche.
