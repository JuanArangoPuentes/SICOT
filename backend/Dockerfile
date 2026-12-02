# ── Build stage ──────────────────────────────────────────────────────────────
# Imágenes base fijadas por versión exacta, no por rama: una actualización llega
# como PR de Dependabot (ecosistema docker), se revisa y el CI escanea la imagen
# resultante con Trivy. Con "25-jre-alpine" cambiaban por debajo sin revisión.
FROM maven:3.9.16-eclipse-temurin-25 AS build
WORKDIR /build

# Cache dependencies separately from source so code edits don't re-download.
COPY pom.xml .
RUN mvn -B dependency:go-offline

COPY src/ src/
RUN mvn -B clean package -DskipTests

# ── Runtime stage ────────────────────────────────────────────────────────────
FROM eclipse-temurin:25.0.5.1_2-jre-alpine
WORKDIR /app

# `apk upgrade` antes de todo, por la ADR-020.
#
# Aquí había una lista de NUEVE paquetes anclados a mano con `>=`, que creció
# cinco veces en seis semanas —libexpat (18-10), brotli-libs (23-10), libfontenc
# (20-11), openssl (01-12), busybox (02-12), más un ascenso de libexpat el
# 05-11— y cuya última entrada llegó un día después de la anterior. Esa lista YA
# era un `apk upgrade`: los nueve paquetes flotaban. Solo que elegidos a mano,
# reactivamente y tarde, porque cada vez lo descubría el escaneo del CI al
# ponerse rojo y alguien tenía que mirar. La ADR-020 explica qué se gana, qué se
# pierde y qué queda prohibido.
#
# Esto NO puede tocar la JRE. Temurin no la instala como paquete `apk`: la baja
# como tarball de adoptium/temurin25-binaries y la extrae en /opt/java/openjdk.
# Comprobado el 02-12-2026 en la historia de construcción de la propia imagen,
# no de memoria. Lo que `apk upgrade` sí mueve son los 48 paquetes de Alpine de
# la base —entre ellos `fontconfig` y `ttf-dejavu`, que SICOT usa de verdad: la
# JRE mide y dibuja texto cuando PDFBox arma los documentos formales y cuando
# POI genera el XLSX de la solicitud de pedido.
#
# Por eso el CI ahora abre esta imagen y mira la JVM, las fuentes y los dos
# binarios de los que dependen el ENTRYPOINT y el HEALTHCHECK. El frontend tenía
# su `nginx -t` desde la ADR-018; el backend no tenía NINGUNA comprobación de su
# imagen, y ese hueco es lo que hacía arriesgado este cambio.
#
# wget se usa en el HEALTHCHECK de abajo; en la imagen alpine viene por
# BusyBox, pero se declara explícito para que un cambio de imagen base no
# rompa la comprobación en silencio.
RUN apk upgrade --no-cache \
    && apk add --no-cache wget \
    && addgroup -S sicot && adduser -S sicot -G sicot

# La carpeta de los informes para el técnico, creada aquí y con su dueño.
#
# docker-compose.prod.yml monta en /informes el volumen `sicot_informes`. Si la
# carpeta no existe en la imagen, Docker la crea al montar, y la crea de root:
# el backend, que corre como `sicot`, no puede escribir. Así estuvo el servidor
# del Centro del 11 al 17-11-2026, con «No se pudo escribir el informe en
# /informes» en cada informe y la carpeta vacía; solo llegaba el correo.
#
# Con la carpeta en la imagen, Docker copia su contenido y su dueño a un volumen
# con nombre cuando lo monta vacío. El volumen que ya existe en ese servidor está
# vacío, así que lo toma al recrearse el contenedor con esta imagen.
RUN mkdir /informes && chown sicot:sicot /informes

COPY --from=build /build/target/sicot-backend-*.jar app.jar
RUN chown sicot:sicot app.jar
USER sicot

EXPOSE 8080

# ── Ajustes de JVM ───────────────────────────────────────────────────────────
#
# MaxRAMPercentage=75 — sin esto la JVM usa su valor por defecto del 25 %, es
# decir 256 MB de heap dentro del contenedor de 1 GB que define
# docker-compose.yml. Tres cuartas partes de la memoria asignada quedaban sin
# usar mientras el proceso se quedaba corto: subir documentos de hasta 20 MB
# con 256 MB de heap deja muy poco margen. El 25 % restante es para el resto
# de la memoria del proceso (metaspace, pilas de hilos, buffers directos), que
# no sale del heap.
#
# ExitOnOutOfMemoryError — un OutOfMemoryError deja la JVM en un estado del que
# no se recupera: los hilos que sobreviven siguen fallando de formas raras y el
# contenedor se queda "arriba" atendiendo peticiones que no puede completar.
# Terminar el proceso hace que Docker lo reinicie (restart: unless-stopped) y
# que el healthcheck refleje la realidad.
#
# UseContainerSupport está activo por defecto desde hace varias versiones; se
# escribe igual porque es la premisa de la que depende MaxRAMPercentage.
#
# stdout.encoding / stderr.encoding — para que los logs NO PIERDAN LOS ACENTOS.
# Desde el JDK 19 esas dos propiedades se derivan de la codificación nativa, y
# cuando `LANG` viene vacío la JVM resuelve `native.encoding = ANSI_X3.4-1968`
# (ASCII): cada tilde y cada eñe sale como «?». El síntoma se vio de verdad:
#     Extracci?n de 'acta.pdf' completada
#     El modelo no respondi? para 'notificacion.pdf'
# Todos los mensajes de SICOT están en español y escritos uno por uno para que
# el técnico del Centro entienda qué pasó sin leer el código; servirlos
# mutilados tira a la basura justo ese trabajo.
#
# RECTIFICACIÓN (02-12-2026), porque aquí decía algo falso: afirmaba que «en
# Alpine, que no trae locales, `LANG` viene vacío». En ESTA base no es así. La
# historia de construcción de `eclipse-temurin:*-jre-alpine`, leída del
# registro, instala `musl-locales` y `musl-locales-lang` y declara
# `LANG=en_US.UTF-8`, `LANGUAGE=en_US:en` y `LC_ALL=en_US.UTF-8`. Esas dos
# líneas de salida mutilada salieron de la suite, que corre FUERA de esta
# imagen, no del contenedor.
#
# Las propiedades se quedan igual, y a propósito: fijan el resultado sin
# depender de qué locales traiga la base ni de si una etiqueta futura los
# quita. Lo que cambia es el motivo escrito, que es lo que alguien leerá dentro
# de un año. `file.encoding` ya es UTF-8 por defecto desde el JDK 18 (JEP 400) y
# no hace falta tocarlo.
ENV JAVA_OPTS="-XX:+UseContainerSupport -XX:MaxRAMPercentage=75 -XX:+ExitOnOutOfMemoryError -Dstdout.encoding=UTF-8 -Dstderr.encoding=UTF-8"

# El healthcheck vive también aquí, no solo en docker-compose.yml: así la
# imagen se comporta igual cuando se despliega con otra herramienta
# (docker run, Swarm, Kubernetes) que no lea ese archivo.
HEALTHCHECK --interval=15s --timeout=5s --start-period=45s --retries=5 \
    CMD wget -qO- http://127.0.0.1:8080/actuator/health || exit 1

# Forma "shell" para que $JAVA_OPTS se expanda; con la forma exec se pasaría
# como una sola cadena literal y la JVM la rechazaría.
ENTRYPOINT ["sh", "-c", "exec java $JAVA_OPTS -jar app.jar"]
