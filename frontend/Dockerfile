# ── Build stage ──────────────────────────────────────────────────────────────
# Imágenes base fijadas por versión exacta, no por rama ("22-alpine"). Una rama
# flotante cambia por debajo sin que nadie lo revise y, peor, puede dejar de
# moverse sin que nadie lo note: así quedó esta imagen en nginx 1.27, una rama
# cerrada que ya no recibía parches. Ahora una versión nueva llega como PR de
# Dependabot (ecosistema docker) y el CI escanea la imagen resultante con Trivy.
FROM node:22.23.5-alpine AS build

# Usuario no-root también aquí, no sólo en la imagen final. La etapa de build se
# descarta, así que el riesgo no es lo que quede publicado: es que este es el
# único punto de las dos imágenes donde se ejecuta código de terceros con
# permisos de escritura (los scripts `postinstall` de cualquier paquete del
# árbol de npm, que corren durante `npm ci`). Que eso pase como root da acceso
# de escritura a toda la imagen intermedia y al caché de capas de quien
# construya. Como usuario `node` no. Es también el hallazgo DS002 de Trivy.
#
# El directorio se crea y se cede ANTES de cambiar de usuario: `WORKDIR` lo
# crearía como root y después `npm ci` no podría escribir el node_modules.
RUN mkdir -p /build && chown node:node /build
WORKDIR /build
USER node

COPY --chown=node:node package.json package-lock.json ./
RUN npm ci

COPY --chown=node:node . .

# Vite inlines VITE_* variables at build time, so this has to be a build arg,
# not a runtime environment variable.
#
# VACÍO por omisión = mismo origen: la aplicación pide `/api/...` a la misma
# dirección por la que se abrió, y el nginx de esta imagen (o Caddy, en
# producción) la reenvía al backend (ADR-016). Antes el valor por omisión era
# `http://localhost:8080`: una imagen construida sin argumentos —un `docker
# build` a mano— le decía al navegador de OTRO equipo que la API estaba en su
# propia máquina, y la CSP `connect-src 'self'` la bloqueaba además, sin ningún
# error en el servidor.
ARG VITE_API_URL=
ENV VITE_API_URL=$VITE_API_URL
RUN npm run build

# ── Runtime stage ────────────────────────────────────────────────────────────
# LA IMAGEN SE ARMA AQUÍ, no se hereda de `nginxinc/nginx-unprivileged`. El
# cambio es del 01-12-2026 y está decidido en
# docs/decisiones/ADR-018-imagen-del-frontend.md; esto es el resumen, porque
# quien abra este archivo merece saber por qué no se usa la imagen oficial.
#
# 1) Esa imagen DEJÓ DE PUBLICARSE el 19-10-2026. Su rama estable se agotó en
#    1.30.6-alpine, y las nueve CVE que el escaneo del CI encontró el 20-11 en
#    `nginx 1.30.6-r1` se corrigen en 1.30.7-r0, que no existe como imagen.
#    Subir la etiqueta a 1.31.7-alpine —lo primero que se le ocurre a
#    cualquiera— habría puesto el escaneo en verde SIN corregir nada: 1.31.7
#    está dentro del rango vulnerable y Trivy la acepta solo porque compara con
#    el arreglo de la OTRA rama. Era un falso verde, y se rechazó.
#
# 2) Mientras eso duraba, cada CVE de CUALQUIER paquete de esa imagen había que
#    anclarla a mano en este archivo. La línea de anclajes llegó a DIEZ
#    paquetes y se tocó TRES VECES EN OCHO DÍAS. No era un parche: era un
#    impuesto semanal, y ninguna de esas diez líneas podía arreglar el nginx,
#    que es justo el único programa que esta imagen ejecuta.
#
# El `nginx` de Alpine v3.24 va por 1.30.8-r1 —por encima del 1.30.7-r0 que
# corrige las nueve—, y lo que antes era anclar paquetes uno por uno ahora lo
# resuelve `apk add` en cada construcción. Lo que se paga a cambio son dos
# archivos que antes venían dados y ahora se mantienen aquí: nginx.conf y
# docker-entrypoint.sh. Cada uno explica en su cabecera qué reemplaza.
#
# Versión EXACTA y no la rama "3.24", por la misma regla que la etapa de build:
# una rama flotante cambia por debajo sin que nadie la revise. La nueva llega
# como PR de Dependabot y el CI escanea la imagen resultante con Trivy.
FROM alpine:3.24.4

# nginx, y `envsubst` para el paso de plantilla. `gettext-envsubst` trae SOLO
# ese binario: `gettext` entero son un par de megabytes de herramientas de
# traducción que aquí no se usan, y cada megabyte que no está es superficie que
# no hay que escanear.
#
# Aquí NO se fija ninguna versión de paquete a mano, al contrario que la imagen
# anterior: `apk add` instala lo que la rama v3.24 tenga el día de la
# construcción, que es precisamente lo que con la imagen oficial no se podía
# hacer. El día que el escaneo marque un paquete de esta base, el arreglo es
# subir la etiqueta de arriba —no empezar otra lista de anclajes.
#
# `wget` no se instala: el de BusyBox cubre el HEALTHCHECK de abajo (`-qO-`).
# El backend sí lo declara explícito porque su base es de Temurin y puede
# cambiar bajo sus pies; aquí la base es Alpine pelado, y BusyBox es Alpine.
#
# `apk upgrade` ANTES del `add`, y esto es nuevo: con la imagen oficial se
# rechazaba a propósito —«así el resto de la imagen sigue siendo exactamente la
# que publica nginx»—, y ese argumento valía cuando la imagen la publicaba otro.
# Ahora la armamos nosotros, así que no hay ninguna promesa de un tercero que
# romper, y sin esta línea la imagen nace con los paquetes que trae la etiqueta
# de Alpine aunque el repositorio ya tenga el arreglo: medido el 01-12-2026,
# `alpine:3.24.4` trae libcrypto3/libssl3 3.5.9-r0 y el repositorio va por
# 3.5.9-r1, siete CVE medias de diferencia. Ninguna paraba el CI, que filtra
# CRITICAL y HIGH, y es justo por eso que habrían vivido ahí para siempre.
RUN apk upgrade --no-cache \
    && apk add --no-cache nginx gettext-envsubst

# La configuración principal, que el paquete de Alpine trae y NO sirve tal cual
# —declara `user nginx` (un aviso en cada arranque ahora que el proceso no es
# root), escribe los logs a disco en vez de a la salida del contenedor, y hace
# el `include` de conf.d en el contexto raíz, donde un bloque `server` es un
# error de sintaxis—. Los tres motivos, con el porqué de no parchearla con
# `sed`, están en la cabecera de nginx.conf.
COPY nginx.conf /etc/nginx/nginx.conf

# A /etc/nginx/templates y NO a conf.d: el entrypoint pasa por `envsubst` todo
# lo que haya en templates/ y deja el resultado en conf.d. Es lo que permite
# que la CSP cambie entre desarrollo y producción sin duplicar el archivo — ver
# la cabecera de nginx.conf.template.
COPY nginx.conf.template /etc/nginx/templates/default.conf.template
COPY docker-entrypoint.sh /docker-entrypoint.sh
COPY --from=build /build/dist /usr/share/nginx/html

# conf.d tiene que ser ESCRIBIBLE por el usuario del contenedor: ahí deja el
# entrypoint el resultado de `envsubst`, y lo hace ya sin privilegios. El resto
# de /etc/nginx se queda de root y de solo lectura para nginx, que es como debe
# estar: la configuración no se reescribe en caliente.
#
# El usuario se nombra POR NOMBRE —`nginx`, el que crea el paquete de Alpine— y
# NUNCA por número, al contrario que el `USER 101` que necesitaba la imagen
# oficial. El número no es estable: lo asigna el paquete al construir, tomando
# el primer id libre. Medido el 01-12-2026 en esta misma imagen: con solo
# `apk add` nginx queda en uid 100, y con el `apk upgrade` de arriba queda en
# 101, porque `klogd` llega antes y se lleva el 100.
#
# Y el dueño importa de verdad: /var/lib/nginx/tmp —donde nginx vuelca a disco
# una respuesta del proxy que no le cabe en memoria— lo crea el paquete con
# dueño `nginx` y permisos 700. Fijar aquí un número que mañana sea de otro
# usuario dejaría esos directorios ajenos, y /api fallaría SOLO con respuestas
# grandes: la clase de avería que no aparece en ninguna prueba.
RUN chmod 0755 /docker-entrypoint.sh \
    && mkdir -p /etc/nginx/conf.d \
    && chown nginx:nginx /etc/nginx/conf.d
USER nginx

# Orígenes que se AÑADEN a `connect-src 'self'` en la CSP.
#
# Vacío por defecto, que es el valor de producción: allí el proxy sirve la SPA y
# la API en el mismo origen (ADR-009) y no hace falta ninguna excepción. Es
# desarrollo quien la pide, desde docker-compose.yml.
#
# La variable tiene que estar DEFINIDA aunque esté vacía: `envsubst` solo
# sustituye las variables presentes en el entorno, y si faltara dejaría el texto
# literal "${CSP_CONNECT_SRC_EXTRA}" dentro de la cabecera CSP.
ENV CSP_CONNECT_SRC_EXTRA=""

# Limita la sustitución a las variables que empiezan por CSP_. Sin este filtro,
# `envsubst` recibiría la lista COMPLETA del entorno del contenedor y bastaría
# una variable llamada como una de nginx ($uri, $csp, $args…) para vaciarla en
# la configuración generada y romper el arranque de formas difíciles de rastrear.
ENV NGINX_ENVSUBST_FILTER="^CSP_"

EXPOSE 8443

# El healthcheck vive también aquí, no sólo en docker-compose.yml: así la imagen
# se comporta igual cuando se despliega con otra herramienta (docker run, Swarm,
# Kubernetes) que no lea ese archivo. Mismo criterio que backend/Dockerfile, y
# es el hallazgo DS026 de Trivy.
HEALTHCHECK --interval=15s --timeout=5s --start-period=10s --retries=5 \
    CMD wget -qO- http://127.0.0.1:8443/ || exit 1

# El entrypoint rinde las plantillas y después ejecuta con `exec` lo que se le
# pase, así que nginx queda como PID 1 y recibe las señales de Docker tal cual.
# De ahí que `docker run <imagen> nginx -t` —lo que corre el CI— compruebe la
# configuración YA GENERADA y no el archivo fuente.
ENTRYPOINT ["/docker-entrypoint.sh"]
CMD ["nginx", "-g", "daemon off;"]
