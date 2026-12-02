# ADR-020 — Cómo se mantienen al día los paquetes de la imagen del backend

**Estado:** Aceptada (ejecutada el 02-12-2026) · **Fecha:** 2 de diciembre de 2026

## Contexto

La imagen del backend parte de `eclipse-temurin:<versión exacta>-jre-alpine`, y
esa elección no está en discusión aquí: la JRE la publica Temurin, con sus sumas
de verificación y su almacén de certificados, y reimplementarlo no tiene sentido.
Lo que está en discusión es **qué se hace cuando Alpine publica un parche de
seguridad para un paquete que esa imagen trae dentro**.

Hasta hoy la respuesta era anclar el paquete a mano con `>=` en
`backend/Dockerfile`. Funcionaba, y el registro de cómo funcionó está en el
historial de ese archivo:

| Fecha | Paquete anclado | CVE |
| --- | --- | --- |
| 18-10-2026 | `libexpat` → 2.9.0-r0 | CVE-2026-77214 |
| 23-10-2026 | `brotli-libs` → 1.2.1-r0 | CVE-2026-111497 |
| 05-11-2026 | `libexpat` → 2.10.0-r0 (ascenso del anterior) | CVE-2026-113351, -117610, -118370 |
| 20-11-2026 | `libfontenc` → 1.1.10-r0 | CVE-2026-109908 |
| 01-12-2026 | `libcrypto3`, `libssl3`, `openssl` → 3.5.9-r2 | CVE-2026-124709 |
| 02-12-2026 | `busybox`, `busybox-binsh`, `ssl_client` → 1.37.0-r32 | CVE-2026-140044 |

**Cinco anclajes en seis semanas, más un ascenso, y el quinto llegó un día
después del cuarto.** La lista terminó con **nueve nombres de paquete**, de
cinco paquetes fuente. El propio Dockerfile tenía escrito, desde el cuarto, que
si la cadencia seguía la conversación que tocaba era esta, en su propio ADR.

Hay dos hechos que la cierran.

**1. La lista ya era un `apk upgrade`, peor hecho.** Nueve paquetes flotaban con
`>=`: la imagen ya no era reproducible, ya no era «exactamente la que publica
Temurin». La diferencia no era el control, era *quién elegía*: `apk` resuelve en
cada construcción, mientras la lista a mano la elegía el escaneo del CI al
ponerse rojo, siempre después del hecho y siempre costando una ronda de
atención. Ninguna de esas seis CVE se descubrió por vigilancia; todas por una
compuerta en rojo.

**2. El frontend ya demostró la alternativa, y el mismo día.** La ADR-018 armó
esa imagen sobre `alpine` con `apk upgrade`. El 02-12-2026 apareció
CVE-2026-140044, en un paquete que **las dos imágenes** traían en 1.37.0-r31. El
backend necesitó un commit, una revisión y una ronda de CI. El frontend se
arregló solo: su construcción registra `(1/6) Upgrading busybox (1.37.0-r31 ->
1.37.0-r32)` y Trivy la dio en cero sin que nadie escribiera una línea.

### Lo que había que comprobar antes, y no suponer

`apk upgrade` sobre una imagen ajena da miedo con razón, así que se comprobó en
la fuente primaria —la historia de construcción de la propia imagen, leída del
registro el 02-12-2026— en lugar de recordarlo:

- La base es `alpine-minirootfs-3.24.3` más **nueve paquetes**: `fontconfig`,
  `ttf-dejavu`, `ca-certificates`, `p11-kit-trust`, `musl-locales`,
  `musl-locales-lang`, `tzdata`, `coreutils` y `openssl`. En total, la imagen
  lleva 48 paquetes de Alpine.
- **La JRE no es un paquete de `apk`.** Llega como tarball desde
  `adoptium/temurin25-binaries`, con su suma SHA-256 verificada en la propia
  construcción, y se extrae en `/opt/java/openjdk`. Es la capa de 59,2 MiB. Por
  construcción, `apk upgrade` **no puede tocarla**.
- Los repositorios de la base apuntan a la **rama v3.24**, no a `edge`:
  demostrado porque `apk` resolvió `busybox` a 1.37.0-r32, que es la versión de
  esa rama. `apk upgrade` sube parches dentro de la rama, no cambia de rama.
- El riesgo real, entonces, no es Java: es **la pila de fuentes**. `fontconfig`
  y `ttf-dejavu` sí son paquetes de `apk`, y SICOT los usa de verdad —PDFBox
  mide y dibuja texto al armar los documentos formales, POI al generar el XLSX
  de la solicitud de pedido—. El `libfontenc` del 20-11 salió justo de ahí.

### El hueco que hacía esto arriesgado

La imagen del frontend se abre en el CI desde la ADR-018: `docker run <imagen>
nginx -t`. **La del backend no se abría nunca.** Se construía, se escaneaba por
vulnerabilidades y se desplegaba sin que ninguna compuerta comprobara que
arrancaba. Mover 48 paquetes bajo una JRE sin esa red era la objeción válida, y
no se resuelve con un argumento sino con la compuerta.

| Opción | Qué implica | Por qué no / sí |
| --- | --- | --- |
| **A. Seguir anclando a mano** | Cero cambio estructural | El impuesto está medido: cinco veces en seis semanas, y siempre lo descubre el CI en rojo. No es vigilancia, es reacción |
| **B. Esperar a que Temurin reconstruya** | Cero trabajo | Temurin publica por versión de Java, no por parche de Alpine. El `libexpat` del 18-10 fue exactamente esta espera, y no llegó |
| **C. `apk upgrade` + abrir la imagen en el CI** | Una línea menos de anclajes, un paso más de CI | **Se adopta** |
| **D. Armar la imagen desde `alpine` e instalar la JRE a mano** | Control total, como hizo el frontend | Ahí solo se asumió `nginx.conf`; aquí habría que asumir la descarga de la JRE, su verificación y el almacén de certificados. Se reimplementaría lo que Temurin hace bien |

## Decisión

Se adopta la **opción C**:

1. `backend/Dockerfile` ejecuta **`apk upgrade --no-cache`** en la etapa de
   runtime, antes de cualquier `apk add`.
2. **Ningún paquete anclado a mano.** Los nueve anclajes se borran.
3. La base se sigue fijando **por versión exacta**, nunca por rama: una
   actualización llega como PR de Dependabot y el CI escanea el resultado. Esta
   decisión no cambia eso; cambia solo qué pasa *entre* dos etiquetas.
4. El CI **abre la imagen del backend** y comprueba, en este orden:
   - que la JVM arranca **y es 25.0.4.1**, la que fija la etiqueta. Es la prueba
     de que `apk upgrade` no tocó la JRE, no una suposición;
   - que `fc-list` encuentra al menos una fuente y `fc-match sans` resuelve;
   - que `wget` existe (el `HEALTHCHECK` lo usa), que `/app/app.jar` está y
     pertenece al usuario del contenedor, y que `/informes` es escribible por él.

   No arranca Spring Boot a propósito: el arranque es fail closed (ADR-011) y
   exige PostgreSQL, que ese job no levanta. Que PDFBox dibuje de verdad lo
   cubre la suite del backend, en su propio job.

## Consecuencias

**Lo que se gana:**

- Los parches de Alpine entran **sin intervención**, en la construcción
  siguiente, en lugar de esperar a que una compuerta se ponga roja. Es el
  comportamiento que el frontend ya demostró el 02-12-2026.
- Se van 50 líneas de comentario reactivo del Dockerfile. Lo que explicaban
  —qué se ancló y por qué— vive aquí, en la tabla del contexto, que es su sitio.
- La imagen del backend pasa a tener compuerta propia. Antes de este cambio no
  tenía ninguna, y eso ya era un defecto con los anclajes puestos.

**Lo que se pierde, y hay que saberlo antes de celebrar:**

- Ahora flotan **los 48 paquetes**, no nueve. La imagen construida hoy y la de
  dentro de un mes con el mismo Dockerfile y la misma etiqueta no son idénticas.
  La reproducibilidad exacta ya estaba perdida con los anclajes, pero el alcance
  crece.
- El lado Alpine de la imagen **deja de ser el que Temurin probó**. La red es la
  compuerta nueva, que comprueba lo que SICOT usa; no es una garantía de que
  nada más cambie de comportamiento.
- **El caché de capas puede dejar el `apk upgrade` sin ejecutar.** Reconstruir
  con el mismo Dockerfile reutiliza esa capa, así que un parche publicado hoy no
  entra solo por reconstruir: entra cuando la capa se invalida —al subir la
  etiqueta de la base, al cambiar algo por encima, o en una construcción sin
  caché—. El servidor del Centro reconstruye cada diez minutos (ADR-017) y esas
  reconstrucciones **no** refrescan paquetes por sí solas. Es la misma letra
  pequeña que la ADR-018.

**Lo que queda prohibido:**

- Volver a la lista de anclajes paquete por paquete como respuesta normal a una
  CVE de la base. Si un parche de Alpine no ha llegado, la respuesta es subir la
  etiqueta o esperar la construcción siguiente.
- **Quitar la comprobación de la imagen del backend del CI.** Es la condición
  que hace aceptable el `apk upgrade`; sin ella esta decisión no se habría
  tomado.
- Mover la base a una etiqueta flotante.

## Cuándo revisar

- **Si `apk upgrade` rompe la imagen alguna vez.** Lo dirá la compuerta nueva,
  no el servidor del Centro. Ahí la decisión no es volver atrás en bloque: es
  anclar hacia abajo el paquete concreto que rompió, por su CVE o por su número,
  y dejarlo escrito con fecha.
- **Si la JRE pasara a instalarse como paquete de `apk`.** Hoy no lo es, y toda
  esta decisión se apoya en eso. Si Temurin cambiara de método, `apk upgrade`
  podría mover Java y habría que revisarlo antes de la siguiente etiqueta.
- **Cuando Alpine v3.24 llegue a su fin de soporte.** Es un cambio de rama de la
  base, con su propia revisión, igual que para el frontend.
- **Si Temurin empezara a publicar al ritmo de los parches de Alpine.** El
  `apk upgrade` seguiría siendo inofensivo, pero el argumento que lo sostiene
  —que esa espera no llega— habría dejado de ser cierto, y conviene decirlo.
