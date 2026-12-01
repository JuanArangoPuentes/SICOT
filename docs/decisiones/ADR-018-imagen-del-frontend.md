# ADR-018 — Cómo se construye la imagen que sirve la aplicación web

**Estado:** Aceptada (ejecutada el 01-12-2026) · **Fecha:** 1 de diciembre de 2026

## Contexto

El contenedor del frontend es el que sirve la SPA: el origen que ejecuta el
JavaScript de SICOT y en cuyo `localStorage` vive el JWT de la sesión
(ADR-009). Desde el principio partía de la imagen `nginxinc/nginx-unprivileged`,
la variante sin privilegios de la imagen oficial de nginx. Esa elección nunca se
discutió: era la obvia.

Dejó de serlo, y por hechos medibles, no por gusto.

**1. La imagen dejó de publicarse.** `nginxinc/nginx-unprivileged` no publica
nada desde el **19-10-2026**. Su rama estable se agotó en `1.30.6-alpine` y la
mainline en `1.31.7-alpine`. Comprobado contra el registro el 27-11 y otra vez
el 30-11-2026: no existe `1.30.7-alpine` ni `1.31.9-alpine`.

Ya había pasado una vez, y es la misma avería: esta imagen estuvo clavada en
**nginx 1.27**, una rama cerrada que no recibía parches, sin que ninguna
compuerta lo dijera. Entonces se arregló subiendo de rama. Esta vez no se podía.

**2. Nueve CVE sin versión instalable.** El escaneo de imágenes del CI encontró
el 20-11-2026 nueve CVE en el paquete `nginx 1.30.6-r1` —cuatro críticas entre
ellas—, todas corregidas en **1.30.7-r0**. Esa versión no existía como imagen.
El atajo evidente, subir la etiqueta a `1.31.7-alpine`, habría puesto el escaneo
en verde **sin corregir nada**: 1.31.7 está dentro del rango vulnerable que
declara el propio aviso de nginx (`Not vulnerable: 1.31.9+, 1.30.7+`), y Trivy
la acepta solo porque compara con el arreglo de la otra rama. Un falso verde
sobre el servidor que sirve la SPA es peor que un rojo honesto, así que se
rechazó y se puso una excepción fechada en `.trivyignore`, con el análisis de
alcanzabilidad y el plan para el 19-12-2026.

**3. El impuesto semanal.** Mientras eso duraba, cada CVE de *cualquier*
paquete de esa imagen había que anclarla a mano en `frontend/Dockerfile`. La
línea de anclajes llegó a **diez paquetes** y se tocó **tres veces en ocho
días** (`libxml2` dos de ellas). La causa de fondo, medida: aquella imagen traía
**70 paquetes** para servir archivos estáticos. `tiff`, `libx11` y `libxslt` no
participan en servir una SPA y aun así eran deuda de seguridad que bloqueaba el
CI.

| Opción | Qué implica | Por qué no / sí |
| --- | --- | --- |
| **A. Esperar al 19-12** con la excepción puesta | Cero trabajo hoy | Apuesta a que un repositorio parado tres meses publique. Y el impuesto semanal sigue |
| **B. Subir a `1.31.7-alpine`** | Una línea | **Falso verde**: versión vulnerable, y mueve la rama estable a mainline sin ganar nada |
| **C. Armar la imagen sobre `alpine` con el `nginx` de Alpine** | Mantener `nginx.conf` y el entrypoint | Alpine v3.24 va por **1.30.8-r1**, por encima del arreglo |
| **D. Otra imagen de un tercero** | Buscar y confiar en otro proveedor | Cambia el nombre del problema, no el problema |

## Decisión

Se adopta la **opción C: la imagen del frontend se arma en este repositorio**,
sobre `alpine` con el paquete `nginx` de Alpine, y la excepción de
`.trivyignore` se borra en lugar de esperar a que caduque.

Concretamente:

1. `FROM alpine:<versión exacta>`, no la rama, por la regla que ya aplica al
   resto de las imágenes: una rama flotante cambia sin revisión. La nueva llega
   como PR de Dependabot y el CI escanea el resultado.
2. `apk upgrade` **antes** del `apk add`. Esto es nuevo y contradice a propósito
   lo que decía el Dockerfile anterior («así el resto de la imagen sigue siendo
   exactamente la que publica nginx»): ese argumento valía cuando la imagen la
   publicaba otro. Sin esta línea la imagen nace con los paquetes de la
   etiqueta aunque el repositorio ya tenga el arreglo —medido: siete CVE medias
   de `libcrypto3`/`libssl3`, ninguna de las cuales paraba el CI, y por eso
   habrían vivido ahí para siempre.
3. **Ningún paquete anclado a mano.** Lo que antes era una lista que crecía
   ahora lo resuelve `apk` en cada construcción.
4. Se mantienen en el repositorio los dos archivos que antes venían dados:
   `frontend/nginx.conf` y `frontend/docker-entrypoint.sh`. Cada uno explica en
   su cabecera qué reemplaza y por qué no sirve el del paquete.
5. El usuario del contenedor se nombra **por nombre** (`nginx`), nunca por
   número: el uid lo asigna el paquete al construir y no es estable.

## Consecuencias

**Lo que se gana** (medido el 01-12-2026 con trivy 0.74.0, la versión del CI):

- nginx **1.30.8-r1** en lugar de 1.30.6-r1: las nueve CVE desaparecen de
  verdad, no se silencian.
- **0 vulnerabilidades** en la imagen, y 0 también contando LOW, MEDIUM y las
  que no tienen arreglo, **sin ningún archivo de excepciones**.
- **20 paquetes** en lugar de 70, y **19,4 MiB** la imagen completa —con la SPA
  dentro— frente a 57,4 MiB que pesaba la base anterior **vacía**.
- La compuerta del CI vuelve a decir la verdad sin letra pequeña.

**Lo que se pierde, y hay que saberlo antes de celebrar:**

- `nginx.conf` y el entrypoint son ahora nuestros. Si Alpine cambia una ruta
  compilada o un valor por defecto, nos toca a nosotros.
- El entrypoint reimplementa **solo** el paso de plantillas. Los otros scripts
  de la imagen oficial (resolvedores locales, IPv6 automático, ajuste de
  workers) no están: lo que no se usa, no se mantiene. Quien necesite uno
  tendrá que escribirlo.
- Se depende del `nginx` que compila Alpine, cuyo juego de módulos no es el de
  la imagen oficial. Hoy la configuración de SICOT solo usa módulos del núcleo
  (proxy, gzip, try_files, expires, add_header, resolver) y están todos
  —comprobado sirviendo la aplicación y midiendo una respuesta comprimida—,
  pero un módulo de terceros no se podría añadir sin compilar.
- Refrescar los paquetes de la base ya no llega con reconstruir con la misma
  etiqueta: hay que subirla.

**Lo que queda prohibido:**

- Volver a la lista de anclajes paquete por paquete como respuesta normal a una
  CVE de la base. La respuesta es subir la etiqueta.
- Fijar el usuario del contenedor por número.
- Mover nginx a la rama mainline para que un escaneo se ponga verde.

## Cuándo revisar

- **Si `nginxinc/nginx-unprivileged` vuelve a publicar con cadencia** y
  sostiene una rama estable durante un par de ciclos de parches. Volver a ella
  quitaría dos archivos de mantenimiento; antes hay que comprobar que no
  reaparece el impuesto de los 70 paquetes.
- **Si SICOT necesita un módulo de nginx que Alpine no compila.** Ahí la
  decisión cambia: o imagen oficial, o compilar.
- **Cuando Alpine v3.24 llegue a su fin de soporte.** Es un cambio de rama de
  la base, con su propia revisión.
- **Si TLS pasa a terminar en este contenedor** en lugar de en Caddy. Eso
  contradiría la ADR-009 y haría de esta imagen algo bastante más delicado que
  un servidor de archivos estáticos.
