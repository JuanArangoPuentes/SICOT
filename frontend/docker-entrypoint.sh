#!/bin/sh
# ═══════════════════════════════════════════════════════════════════════════
# EL PASO DE PLANTILLA, QUE ANTES HACÍA LA IMAGEN OFICIAL
#
# `nginxinc/nginx-unprivileged` traía un entrypoint que, al arrancar, pasaba
# por `envsubst` todo lo que hubiera en /etc/nginx/templates y dejaba el
# resultado en /etc/nginx/conf.d. De eso depende nginx.conf.template, que es
# una plantilla y no una configuración lista: la CSP cambia entre desarrollo y
# producción por UNA variable (ver su cabecera).
#
# Desde que la imagen se arma sobre Alpine (ADR-018) ese entrypoint no viene
# dado, y este archivo lo reemplaza. Se queda en lo que SICOT usa de verdad y
# no reimplementa el resto de aquel (resolvedores locales, IPv6 automático,
# ajuste de workers): lo que no se usa, no se mantiene.
#
# Después de rendir las plantillas ejecuta lo que se le pase, con `exec` para
# que nginx sea el PID 1 y reciba las señales de Docker tal cual. Eso es lo que
# hace que `docker run <imagen> nginx -t` compruebe la configuración YA
# GENERADA —la que de verdad arrancaría— y no el archivo fuente; el CI depende
# de ese detalle.
# ═══════════════════════════════════════════════════════════════════════════
set -eu

PLANTILLAS="${NGINX_ENVSUBST_TEMPLATE_DIR:-/etc/nginx/templates}"
SUFIJO="${NGINX_ENVSUBST_TEMPLATE_SUFFIX:-.template}"
SALIDA="${NGINX_ENVSUBST_OUTPUT_DIR:-/etc/nginx/conf.d}"

# Vacío = sustituir TODAS las variables del entorno, igual que hacía el
# entrypoint oficial. El Dockerfile lo fija en "^CSP_" y conviene que siga así:
# sin filtro, una variable del entorno llamada como una de nginx ($uri, $args,
# $csp…) se vaciaría dentro de la configuración generada y rompería el arranque
# de formas difíciles de rastrear.
FILTRO="${NGINX_ENVSUBST_FILTER:-}"

if [ ! -d "$SALIDA" ] || [ ! -w "$SALIDA" ]; then
    # Mensaje explícito porque el fallo es desconcertante: sin esto, el `>` de
    # abajo falla con «Permission denied» y una ruta, y el contenedor muere al
    # arrancar sin decir qué hay que arreglar.
    echo "entrypoint: $SALIDA tiene que existir y ser escribible por el usuario $(id -un)." >&2
    echo "entrypoint: ahí es donde se escribe la configuración generada a partir de $PLANTILLAS." >&2
    exit 1
fi

# La lista de variables que `envsubst` puede sustituir, en su formato:
# "${UNA} ${OTRA} ". Se arma recorriendo el entorno con awk y no con
# `env | cut`, que partiría en pedazos cualquier variable con saltos de línea y
# dejaría basura en la lista.
variables="$(awk -v filtro="$FILTRO" \
    'END { for (nombre in ENVIRON) if (nombre ~ filtro) printf "${%s} ", nombre }' \
    </dev/null)"

for plantilla in "$PLANTILLAS"/*"$SUFIJO"; do
    # Si no hay ninguna plantilla, el patrón llega sin expandir y no es un
    # archivo: no es un error, es una imagen sin plantillas.
    [ -f "$plantilla" ] || continue

    destino="$SALIDA/$(basename "$plantilla" "$SUFIJO")"
    envsubst "$variables" <"$plantilla" >"$destino"
    echo "entrypoint: $plantilla → $destino" >&2
done

exec "$@"
