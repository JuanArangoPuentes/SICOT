# Auditoría de salida a producción — 30 de noviembre de 2026

> Foto de una fecha. Describe el SICOT de la rama `release/v1.0.0` el
> 30-11-2026 y lo que se hizo con cada hallazgo antes de la salida a producción
> del 01-12-2026. Lo vigente está en el código y en `docs/`.

## Alcance y método

Revisión de punta a punta, con ojos de quien mañana sube esto a producción y
el jueves lo presenta. Cuatro áreas, cada una revisada leyendo el código y no
la documentación: **backend** (autorización, validación, transacciones, IA,
tareas programadas, configuración, migraciones), **frontend, escritorio y
APK** (sesión, estados honestos, Tauri, Android, el instalador), **despliegue,
operación y CI** (Compose, Dockerfiles, Caddy, nginx, scripts, systemd, flujos
de GitHub, MCP) y **repositorio, documentación y autoría**. Se partió de la
revisión técnica del 20-11-2026
([`REVISION_TECNICA_2026-11-20.md`](./REVISION_TECNICA_2026-11-20.md)), cuyos
arreglos ya estaban integrados, para no repetir lo corregido; dos de sus
hallazgos dados por corregidos no lo estaban (el cifrado del respaldo y una
ruta muerta) y aparecen aquí.

**Antes de auditar se integraron los 12 PR que estaban abiertos y en verde**
(#181, #184, #187, #188, #189, #190, #191, #192, #193, #194, #195, #196) y dos
parches de Dependabot (#182, Temurin 25.0.5; #153, Caddy 2.11.7), para
auditar lo que de verdad va a producción. Sobre ese árbol: backend
`./mvnw verify` con **1 164 pruebas, 0 fallos**; frontend con tipos, linter,
formato, **479 pruebas** y build, todo en verde.

Quedan fuera, a propósito: las **capturas del SECOP** (versión futura) y lo que
solo se puede comprobar con el servidor encendido, que está en la
[guía de la salida a producción](../operacion/SALIDA_A_PRODUCCION.md).

## Veredicto

SICOT llega a producción en buen estado. La autorización por contrato (404 y
no 403, para no revelar qué contratos existen), el arranque que se niega a
levantar sin secretos, la firma con huella SHA-256, los limitadores, la cola
sin red con PBKDF2, las imágenes y acciones fijadas y un CI de nueve trabajos
están por encima de lo habitual. Lo que se encontró son **casos concretos**, no
fallos de diseño: dos que un usuario habría visto mañana (la pantalla en
blanco tras un redespliegue y el 524 al generar documentos con IA por el
túnel), uno de datos personales (el respaldo salía en claro aunque se
configurara el cifrado) y una cadena de documentación que ya no decía lo que
hace el sistema.

| Severidad | Hallazgos | Corregidos | Pendientes |
| --- | ---: | ---: | ---: |
| Alta | 7 | 6 | 1 (prueba en teléfono real) |
| Media | 28 | 25 | 3 |
| Baja | 28 | 25 | 3 |
| **Total** | **63** | **56** | **7** |

Los repetidos entre áreas se cuentan una vez.

## Backend

| # | Sev. | Hallazgo | Estado |
| --- | --- | --- | --- |
| B1 | Alta | Generar un documento con redacción de la IA (y extraer la ficha de un PDF largo) es una petición síncrona que en CPU pasa de los 100 s que el túnel de Cloudflare espera sin respuesta: 524 en el uso normal | Corregido: tope total configurable que cabe en el túnel (80 s la redacción, 60 s la extracción, que después consulta el SECOP). Si la redacción no cabe, el documento sale con las notas tal cual y se dice; si la extracción no cabe, se devuelve lo leído del documento. Un corte por el tope no cuenta como caída de la IA. La respuesta en vivo, como el chat, queda para después |
| B2 | Media | La contraseña temporal que llega por correo no obliga a cambiarse | **Pendiente.** Exige una migración y cambiar el flujo de entrada en el día del lanzamiento; queda en la §18 de las instrucciones y en las notas de la 1.0.0 |
| B3 | Media | Invitar un supervisor envía el correo con la clave dentro de la transacción: si algo falla después, llega la clave de una cuenta que no existe | Corregido: el correo sale después del commit |
| B4 | Media | `/actuator/metrics` y `/prometheus` legibles con cualquier sesión, desde Internet | Corregido: solo ADMINISTRADOR en el backend, y Caddy solo deja salir `/actuator/health` |
| B5 | Baja | Un cliente que se desconecta (descarga o chat cortados) se registraba como «Error interno no controlado» | Corregido |
| B6 | Baja | Todas las tareas programadas compartían un hilo; el reparador de la IA podía ocuparlo minutos | Corregido: grupo de 4 hilos |
| B7 | Baja | Los avisos de calendario de las 06:00 se perdían si el backend se reiniciaba a esa hora | Corregido: se ponen al día al arrancar |
| B8 | Baja | El informe para el técnico llevaba la hora en UTC sin decirlo | Corregido: hora de Bogotá |
| B9 | Baja | Un archivo de casi 20 MB pasaba el chequeo del cliente y el servidor lo rechazaba con un 400 genérico | Corregido: 21 MB por petición y 413 con la cifra |
| B10 | Baja | En producción, sin `DB_PASSWORD`, se heredaba la contraseña de desarrollo | **Pendiente, a propósito.** El Compose de producción ya la exige (y `.env.example` ya no trae un marcador que cuente como definida). Hacer que el backend se niegue a arrancar con ella exige saber antes qué contraseña tiene la base del servidor: si se creó con la de desarrollo, el despliegue de hoy fallaría y volvería atrás. Se comprueba con el servidor encendido, y además rompería el entorno de ensayo, que hereda esa clave |
| B11 | Baja | `backend/README.md` citaba una clase que ya no existe y omitía el paquete `salud` | Corregido |
| B12 | Baja | Las rutas de un documento ignoraban el `{contratoId}` de la URL | Corregido: 404 si no es de ese contrato |

## Frontend, escritorio y APK

| # | Sev. | Hallazgo | Estado |
| --- | --- | --- | --- |
| F1 | Alta | La versión 1.0.0 no estaba en `tauri.conf.json`, `Cargo.toml`, el pom ni el MCP: la publicación se habría detenido y la pantalla de acceso diría 0.10.0 | Corregido |
| F2 | Alta | Sin ningún límite de errores: un fallo de render, o un trozo del código que ya no existe tras un redespliegue automático, dejaba la pantalla en blanco. Y `index.html` sin `Cache-Control` | Corregido: límite de errores con salida honesta, recarga única ante un trozo perdido e `index.html` sin caché |
| F3 | Media | La bitácora decía «Aún no hay acciones registradas» con el servidor caído | Corregido: cargando, error con reintento y vacío de verdad son tres cosas |
| F4 | Media | Al vencer el token (8 h) la sesión se cerraba en silencio y borraba la copia local y la entrada sin red | Corregido: sesión vencida y cerrar sesión son distintas, y se avisa |
| F5 | Media | El instalador y el APK oficiales traían `http://localhost:8080` como servidor: cada instalación nueva fallaba al primer intento | Corregido: vienen con `https://sicot.medialab-sena.com` |
| F6 | Baja | Cambiar el servidor con la sesión abierta enviaba el token y la cola al servidor nuevo | Corregido |
| F7 | Baja | El APK oficial confía en autoridades instaladas por el usuario | Revisado y documentado: se mantiene por la instalación en red local con la autoridad de Caddy |
| F8 | Baja | `frontend/README.md` describía un APK «sin firmar» que se publica firmado desde la 0.4.0 | Corregido |
| F9 | Baja | El `.msi` salía en inglés | Corregido |
| F10 | Baja | Iconos de iOS y de la tienda de Microsoft sin uso; el manifiesto declaraba Android TV | Corregido |
| F11 | Baja | La versión web no tenía icono | Corregido |
| F12 | Baja | La descripción del paquete de Rust iba sin tildes | Corregido |

## Despliegue, operación y CI

| # | Sev. | Hallazgo | Estado |
| --- | --- | --- | --- |
| D1 | Alta | El cifrado y la copia remota del respaldo no se activaban nunca: el manual mandaba ponerlos en el `.env` y nada los leía de ahí. El respaldo salía en claro (datos personales, Ley 1581) | Corregido en el código y probado; **activarlo es del servidor** (paso 2 de la guía) |
| D2 | Media | La llave que firma las actualizaciones de escritorio llegaba a `npm ci` | Corregido |
| D3 | Media | El despacho automático del flujo del APK fallaba con 403 por un permiso que faltaba | Corregido |
| D4 | Media | No había notas de la 1.0.0 | Corregido |
| D5 | Media | Un respaldo previo fallido abría una incidencia en GitHub cada 10 minutos, con 40 líneas del registro del servidor en un repositorio público | Corregido |
| D6 | Media | La verificación del respaldo prefería un `pg_restore` local, que en Ubuntu 24.04 no lee volcados de PostgreSQL 18 | Corregido |
| D7 | Media | Los registros de los contenedores no rotaban | Corregido. Falta la rotación de `/var/log/sicot-*.log`, que se instala en el servidor |
| D8 | Media | La actualización automática da por sano un despliegue sin mirar el proxy ni el túnel | **Pendiente.** Cambiar la lógica que decide volver atrás el mismo día del lanzamiento, sin el servidor para probarla, es más riesgo que el que quita |
| D9 | Media | Ollama sin límite de CPU en un servidor compartido | **Pendiente, requiere el servidor**: la cifra depende de medir la latencia de la IA con el límite puesto |
| D10 | Media | El canal de Remote Control equivale a root (su usuario está en el grupo `docker`) y su comentario decía lo contrario | Comentario corregido; apagarlo cuando no se use es decisión de Juan |
| D11 | Media | `.env.example` proponía `VITE_API_URL=http://localhost:8080`, que rompe el inicio de sesión de la web de desarrollo | Corregido |
| D12 | Baja | El respaldo previo al despliegue podía ir a otra carpeta que nadie vigila | Comprobación añadida a la guía (requiere el servidor) |
| D13 | Baja | El instalador del respaldo mandaba a «probar una restauración» con un script que no restaura nada | Corregido |
| D14 | Baja | Variables que el backend lee y Compose no pasa (`JWT_EXPIRATION_MS`, hilos de Tomcat…) | **Pendiente**: no cambian nada mientras se usen los valores por defecto |
| D15 | Baja | Comentarios que no eran verdad (Persistent en un temporizador monotónico, Docker que «reinicia» un contenedor enfermo, 900 s de espera, Google Fonts) | Corregidos |
| D16 | Baja | `DB_PASSWORD=replace_me` en el ejemplo dejaba arrancar un servidor con esa contraseña | Corregido |
| D17 | Baja | Dependabot no vigilaba el Rust de Tauri | Corregido |
| D18 | Baja | La vuelta atrás no deshace migraciones y el script prometía más | Documentada la regla de migraciones compatibles hacia atrás y el ensayo previo |

## Repositorio, documentación y autoría

| # | Sev. | Hallazgo | Estado |
| --- | --- | --- | --- |
| R1 | Alta | La prueba manual del APK —la compuerta que el proyecto se puso antes de publicar— tiene los puntos 18 a 21 sin recorrer en un teléfono real | **Pendiente: requiere un teléfono real.** Es el paso 7 de la guía, y las notas de la 1.0.0 lo dicen |
| R2 | Alta | `INSTALACION.md` llevaba a una instalación que fallaba en su último paso (pedía un zip; la actualización automática exige un clon de git) | Corregido |
| R3 | Alta | Faltaban el manual de usuario, el glosario, la guía de salida a producción y las notas de la versión | Corregido |
| R4 | Media | Ningún archivo declaraba a Juan como autor; el único que nombraba un autor atribuía el software a MediaLab | Corregido: `AUTORIA.md`, README, Cargo, package.json, pom y Swagger |
| R5 | Media | Restos de otra cuenta del historial temprano: instrucciones de una herramienta retirada que la nombraban responsable de un área, y la configuración de VS Code | Corregido. El historial de git no se reescribe (rompería las versiones publicadas y la actualización del servidor); `AUTORIA.md` lo explica |
| R6 | Media | Textos que suponían «un equipo de tres personas» | Corregido; en los ADR, una nota fechada en su índice |
| R7 | Media | Sobraban en el repositorio un informe suelto en la raíz, la carpeta `orca`, `.vscode` y `.claude/launch.json` | Corregido |
| R8 | Media | La documentación anunciaba Tailwind, retirado por ADR-004 | Corregido |
| R9 | Media | El código siembra 21 sub-pasos y la documentación decía 27 | Corregido |
| R10 | Media | El informe de empalme y la especificación estaban en la 0.6.0 | Corregido |
| R11 | Media | README sin versión, estado, autoría ni roles; diagrama de desarrollo; ADR hasta el 010 | Corregido |
| R12 | Media | `backend/README` y `mcp/README` describían un sistema anterior | Corregido |
| R13 | Media | `.gitignore` no cubría los volcados que los scripts escriben dentro del clon, en un repositorio público | Corregido |
| R14 | Media | Las instrucciones de desarrollo daban por NO implementadas tres funciones que existen | Corregido |
| R15 | Media | Los documentos prometían en cada versión un APK de pruebas que ya nadie subía | Corregido: el flujo de publicación lo vuelve a adjuntar |
| R16 | Baja | README, CONTRIBUTING, SECURITY y la plantilla de PR contaban mal lo que corre el CI | Corregido |
| R17 | Baja | Rutas a documentos que se movieron al histórico | Corregido |
| R18 | Baja | `mvnw.cmd` con CRLF en el índice, modificado en cada clon | Corregido |
| R19 | Baja | Las fuentes de la interfaz se distribuían sin su licencia OFL | Corregido |
| R20 | Baja | El nombre largo del producto cambiaba de un archivo a otro | Corregido en los metadatos; el título de la ventana se deja corto a propósito |
| R21 | Baja | El entorno de ensayo de migraciones no estaba en la documentación de operación | Corregido |

## Lo que queda abierto

1. **Recorrer en un teléfono real** los puntos 18 a 21 de la prueba manual del
   APK y repetir el 7, el 11 y el 17 (R1).
2. **Activar en el servidor** el cifrado del respaldo (D1) y comprobar la
   carpeta del respaldo previo (D12): pasos 0 y 2 de la guía.
3. **Obligar a cambiar la contraseña temporal** al primer ingreso (B2).
4. **Que la actualización automática compruebe el proxy y el túnel** (D8).
5. **Límite de CPU para Ollama** medido en el servidor (D9), y la rotación de
   `/var/log/sicot-*.log` (D7).
6. **Que producción se niegue a arrancar con la contraseña de base de datos de
   desarrollo** (B10), después de comprobar cuál tiene el servidor.
7. La generación de documentos con IA **en vivo**, como el chat (B1, la
   solución de fondo).
8. Las **capturas del SECOP**, fuera de esta auditoría por decisión.
