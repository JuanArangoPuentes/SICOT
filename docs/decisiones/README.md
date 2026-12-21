# Decisiones de arquitectura (ADR)

Este directorio guarda las decisiones que **no son evidentes leyendo el código** y
que alguien tendría que volver a tomar —probablemente mal, y sin saber que ya se
discutió— si no estuvieran escritas.

## Por qué existen

SICOT tiene un horizonte de tres a cuatro años y hoy lo construye una sola
persona. La persona que mantenga este sistema en 2029 casi con seguridad no es
la que lo escribió. Un comentario en el código explica *qué*
hace una línea; un ADR explica *por qué el sistema es así y no de las otras dos
formas que también funcionaban*.

Una revisión de arquitectura de septiembre de 2026 señaló que varias decisiones
grandes del proyecto estaban **implícitas**: nadie las había tomado a propósito,
pero el sistema se estaba construyendo alrededor de ellas igual. Estos documentos
las hacen explícitas.

## Formato

Cada ADR responde cuatro preguntas y nada más:

| Sección | Qué contiene |
| --- | --- |
| **Contexto** | Qué situación obliga a decidir. Hechos, no opiniones. |
| **Decisión** | Qué se decidió, en una frase que se pueda contradecir. |
| **Consecuencias** | Qué se gana, qué se pierde y qué queda prohibido. |
| **Cuándo revisar** | El disparador concreto que obliga a reabrir esto. |

La sección **Cuándo revisar** es la que evita que un ADR se convierta en dogma.
Una decisión correcta hoy puede ser incorrecta con diez veces más datos o con
un requisito nuevo; lo que no puede pasar es que se revierta por accidente,
sin que nadie note que había un motivo.

## Estados

- **Aceptada** — vigente, el sistema se comporta así.
- **Propuesta** — escrita, pendiente de confirmación (normalmente institucional).
- **Reemplazada por ADR-NNN** — ya no aplica; se conserva porque explica por qué
  el código tuvo una forma anterior.

Un ADR **no se edita para cambiar la decisión**: se escribe uno nuevo que lo
reemplaza. Igual que una migración de base de datos aplicada, el historial es
parte del valor.

### Nota del 30-11-2026: «un equipo de tres personas»

Varios ADR anteriores a noviembre (001, 002, 004, 005, 008, 010, 011 y 012)
razonan sobre «un equipo de tres personas». Esa premisa ya no describe el
proyecto: SICOT lo diseña, construye y mantiene **una sola persona**, Juan
Santiago Arango Puentes, con Claude (Anthropic) como asistente de desarrollo
(ver [`AUTORIA.md`](../../AUTORIA.md)). Los ADR no se reescriben —son el registro
de por qué se decidió—, y ninguna de esas decisiones cambia con una persona en
vez de tres: todas elegían lo que menos cuesta operar, y con una persona ese
argumento pesa más, no menos. Donde un ADR dice «el equipo», léase «quien
mantiene SICOT».

## Índice

| ADR | Título | Estado |
| --- | --- | --- |
| [001](./ADR-001-bifurcamiento-de-despliegue.md) | Qué significa "instalación local" para el Supervisor | Aceptada · su decisión la sustituye la [015](./ADR-015-trabajo-sin-conexion-del-supervisor.md) |
| [002](./ADR-002-continuidad-y-perdida-aceptable.md) | Pérdida de datos aceptable y tiempo de recuperación | Aceptada |
| [003](./ADR-003-umbral-de-migracion-de-documentos.md) | Cuándo dejar de guardar los archivos dentro de PostgreSQL | Aceptada |
| [004](./ADR-004-un-solo-sistema-de-estilos.md) | Un solo sistema de estilos en el frontend | Aceptada |
| [005](./ADR-005-gestion-de-secretos.md) | Dónde viven las credenciales y cómo se rotan | Aceptada |
| [006](./ADR-006-modelo-de-ia.md) | Qué modelo de IA local usa el Copiloto | Aceptada |
| [007](./ADR-007-enrutado-y-enlaces-profundos.md) | Enrutado por URL y enlaces compartibles | Aceptada |
| [008](./ADR-008-motor-de-automatizaciones.md) | Dónde viven las automatizaciones de SICOT | Aceptada |
| [009](./ADR-009-terminacion-tls.md) | Dónde termina TLS | Aceptada (ejecutada: Caddy, y desde el 05-11-2026 el túnel de Cloudflare con certificado público) |
| [010](./ADR-010-versionado-de-la-api.md) | Versionado de la API y política de compatibilidad | Aceptada |
| [011](./ADR-011-arranque-fail-closed-y-compuertas-de-seguridad.md) | Arranque fail closed y qué escáner es compuerta en el CI | Aceptada |
| [012](./ADR-012-aplicacion-movil.md) | Qué es "la aplicación móvil" de SICOT | Aceptada |
| [013](./ADR-013-firma-y-distribucion-del-apk.md) | Cómo se firma y se reparte la aplicación de Android | Aceptada |
| [014](./ADR-014-salir-de-spring-boot-3-5.md) | Cuándo y cómo salir de Spring Boot 3.5 | Aceptada (ejecutada el 28-10-2026) |
| [015](./ADR-015-trabajo-sin-conexion-del-supervisor.md) | Trabajo sin conexión del supervisor (sustituye la decisión de la 001) | Aceptada (puntos 1, 3, 4 y 5 ejecutados el 30-10-2026) |
| [016](./ADR-016-propagacion-entre-equipos.md) | Que dos equipos se vean casi al instante | Aceptada (ejecutada el 03-11-2026) |
| [017](./ADR-017-actualizacion-automatica.md) | Que el servidor y la aplicación se actualicen solos | Aceptada (ejecutada el 10-11-2026) |
| [018](./ADR-018-imagen-del-frontend.md) | Cómo se construye la imagen que sirve la aplicación web | Aceptada (ejecutada el 01-12-2026) |
| [019](./ADR-019-que-vigila-sicot-de-si-mismo.md) | Qué vigila SICOT de sí mismo, y qué queda fuera | Aceptada (ejecutada el 01-12-2026) |
| [020](./ADR-020-imagen-del-backend.md) | Cómo se mantienen al día los paquetes de la imagen del backend | Aceptada (ejecutada el 02-12-2026) |
| [021](./ADR-021-lo-que-se-pulsa-es-un-boton.md) | Lo que se pulsa es un `<button>` | Aceptada (ejecutada el 26-11-2026; era la 018 en su rama) |
| [023](./ADR-023-lo-comun-sin-ia.md) | El Copiloto contesta lo común sin IA y decide solo cuándo hace falta el modelo | Aceptada (ejecutada el 21-12-2026) |
