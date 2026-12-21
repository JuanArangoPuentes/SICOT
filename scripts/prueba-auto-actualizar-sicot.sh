#!/usr/bin/env bash
# Prueba de auto-actualizar-sicot.sh: cuándo un despliegue se da por bueno y
# cuándo se vuelve atrás, según queden el proxy y el túnel.
#
# git es el de verdad, con un «GitHub» en una carpeta temporal. docker es un
# doble que lee el estado de cada contenedor de un archivo.
#
#   bash scripts/prueba-auto-actualizar-sicot.sh
set -uo pipefail

SCRIPT="$(cd "$(dirname "$0")" && pwd)/auto-actualizar-sicot.sh"
TRABAJO="$(mktemp -d)"
trap 'rm -rf "$TRABAJO"' EXIT
fallos=0
ok()    { echo "  ok   $*"; }
falla() { echo "  FALLA $*"; fallos=$((fallos + 1)); }

G=(git -c user.name=prueba -c user.email=prueba@ejemplo.co -c init.defaultBranch=master)

# $1: contenedores antes de desplegar; $2: después. «nombre=estado», separados
# por espacios. El estado «reinicios» es un contenedor que se cae y vuelve.
preparar() {
    rm -rf "${TRABAJO:?}"/*
    mkdir -p "$TRABAJO/bin" "$TRABAJO/tmp"
    "${G[@]}" init -q "$TRABAJO/github"
    "${G[@]}" -C "$TRABAJO/github" commit -q --allow-empty -m "la versión de antes"
    "${G[@]}" clone -q "$TRABAJO/github" "$TRABAJO/sicot"
    ANTES="$("${G[@]}" -C "$TRABAJO/github" rev-parse HEAD)"
    "${G[@]}" -C "$TRABAJO/github" commit -q --allow-empty -m "la versión nueva"
    NUEVO="$("${G[@]}" -C "$TRABAJO/github" rev-parse HEAD)"
    tr ' ' '\n' <<< "$1" > "$TRABAJO/ahora"
    tr ' ' '\n' <<< "$2" > "$TRABAJO/despues"

    cat > "$TRABAJO/bin/docker" <<EOF
#!/usr/bin/env bash
T="$TRABAJO"
case "\$1" in
    compose)
        # \`compose exec … psql\` responde la última migración aplicada.
        if [ "\$2" = exec ]; then cat "\$T/migracion" 2>/dev/null; exit 0; fi
        cp "\$T/despues" "\$T/ahora"
        [ ! -e "\$T/migracion-despues" ] || cp "\$T/migracion-despues" "\$T/migracion"
        [ ! -e "\$T/corte" ] || mv "\$T/github" "\$T/sin-red" 2>/dev/null; exit 0 ;;
    inspect)
        estado="\$(sed -n "s/^\$4=//p" "\$T/ahora")"
        [ -n "\$estado" ] || exit 1
        if [[ "\$3" == *StartedAt* ]]; then
            [ "\$estado" = reinicios ] && date +%s%N || echo 2026-01-01T00:00:00Z
        else
            [ "\$estado" = reinicios ] && echo running || echo "\$estado"
        fi ;;
esac
EOF
    # Sin esperas de verdad, y sin depender de que la máquina tenga flock.
    printf '#!/usr/bin/env bash\nexit 0\n' > "$TRABAJO/bin/flock"
    printf '#!/usr/bin/env bash\nexec /bin/sleep 0.1\n' > "$TRABAJO/bin/sleep"
    chmod +x "$TRABAJO/bin/"*
}

desplegar() {
    PATH="$TRABAJO/bin:$PATH" TMPDIR="$TRABAJO/tmp" SICOT_DIR="$TRABAJO/sicot" SICOT_LOG="$TRABAJO/log" \
        SICOT_RESPALDOS="$TRABAJO/respaldos" SICOT_ESPERA_SALUD=3 SICOT_AVISAR_GH=0 \
        bash "$SCRIPT" > "$TRABAJO/salida" 2>&1
}

queda() {
    local corriendo
    corriendo="$(awk 'END {print $2}' "$TRABAJO/sicot/.ultimo-despliegue" 2>/dev/null)"
    if [ "$corriendo" = "$1" ]; then ok "$2"; else falla "$2: $(cat "$TRABAJO/log" "$TRABAJO/salida")"; fi
}

SANOS="sicot-backend=healthy sicot-frontend=healthy"
TODO="$SANOS sicot-proxy=healthy sicot-tunel=running"

echo "todo queda en pie"
preparar "$TODO" "$TODO"; desplegar
queda "$NUEVO" "se queda en la versión nueva"

echo "una instalación sin proxy ni túnel"
preparar "$SANOS" "$SANOS"; desplegar
queda "$NUEVO" "se queda en la versión nueva"

echo "el proxy queda caído"
preparar "$TODO" "$SANOS sicot-proxy=unhealthy sicot-tunel=running"; desplegar
queda "$ANTES" "vuelve atrás"
if grep -q 'dejó caído: sicot-proxy' "$TRABAJO/log"; then ok "el registro dice cuál"; else falla "no dice cuál: $(cat "$TRABAJO/log")"; fi

echo "el túnel desaparece"
preparar "$TODO" "$SANOS sicot-proxy=healthy"; desplegar
queda "$ANTES" "vuelve atrás"

echo "el túnel se cae y se reinicia sin parar"
preparar "$TODO" "$SANOS sicot-proxy=healthy sicot-tunel=reinicios"; desplegar
queda "$ANTES" "vuelve atrás aunque a ratos aparezca corriendo"

echo "el túnel se cae porque se fue Internet"
preparar "$TODO" "$SANOS sicot-proxy=healthy sicot-tunel=restarting"; touch "$TRABAJO/corte"; desplegar
queda "$NUEVO" "no vuelve atrás por un corte del proveedor"

echo "el túnel ya estaba caído antes de desplegar"
preparar "$SANOS sicot-proxy=healthy sicot-tunel=restarting" "$SANOS sicot-proxy=healthy sicot-tunel=restarting"; desplegar
queda "$NUEVO" "no bloquea el despliegue, que puede ser el que lo arregla"

echo "el backend no queda sano"
preparar "$TODO" "sicot-backend=unhealthy sicot-frontend=healthy sicot-proxy=healthy sicot-tunel=running"; desplegar
queda "$ANTES" "vuelve atrás, como siempre"

echo "el backend no queda sano después de migrar la base"
preparar "$TODO" "sicot-backend=unhealthy sicot-frontend=healthy sicot-proxy=healthy sicot-tunel=running"
echo 41 > "$TRABAJO/migracion"; echo 42 > "$TRABAJO/migracion-despues"; desplegar
if [ "$("${G[@]}" -C "$TRABAJO/sicot" rev-parse HEAD)" = "$NUEVO" ]; then ok "no vuelve atrás al código que no arranca con la base migrada"; else falla "volvió atrás con la base migrada: $(cat "$TRABAJO/log")"; fi
if grep -q 'CRÍTICO.*ya migró la base (migración 41 → 42)' "$TRABAJO/log"; then ok "el registro lo dice como crítico"; else falla "el registro no lo dice: $(cat "$TRABAJO/log")"; fi

echo "el backend no queda sano sin haber migrado"
preparar "$TODO" "sicot-backend=unhealthy sicot-frontend=healthy sicot-proxy=healthy sicot-tunel=running"
echo 41 > "$TRABAJO/migracion"; desplegar
queda "$ANTES" "vuelve atrás"

if [ "$fallos" -gt 0 ]; then
    echo "$fallos comprobación(es) fallida(s)."
    exit 1
fi
echo "Todas las comprobaciones pasaron."
