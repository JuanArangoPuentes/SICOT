# ══════════════════════════════════════════════════════════════════════════
# PREPARAR LA IA DE SICOT
#
# Deja el modelo del Copiloto descargado y comprobado en este equipo, y dice
# qué falta cambiar a mano. No toca el .env ni prende SICOT: solo descarga y
# verifica.
#
# ¿Por qué un script y no «ollama pull» a secas? Porque el fallo que ya
# ocurrió una vez (ver ADR-006) no fue la descarga: fue que nadie comprobó
# que el modelo nuevo estuviera, y toda la IA respondió 503 sin que la causa
# fuera evidente. Este script comprueba las cuatro cosas que tienen que
# cumplirse a la vez:
#
#   1. Que Ollama esté instalado y respondiendo.
#   2. Que el equipo tenga la VRAM que el modelo pide (ver ADR-022).
#   3. Que el modelo quede descargado de verdad.
#   4. Que aparezca en /api/tags, que es donde lo busca el backend al
#      arrancar (VerificacionDelModeloIa).
#
# Lo que NO hace, a propósito: escribir el .env. Ese archivo lleva secretos
# y es del equipo, no de un script. Al final se dice exactamente qué línea
# cambiar.
#
# Se usa desde PowerShell:
#   .\preparar-ia.ps1
#   .\preparar-ia.ps1 -Modelo qwen2.5:7b     (equipos sin GPU)
# ══════════════════════════════════════════════════════════════════════════

param(
  # Por defecto, el modelo que propone el ADR-022 para equipos con 12 GB+ de
  # VRAM. En un equipo sin GPU hay que pasar "qwen2.5:7b" a mano.
  [string]$Modelo = "gemma3:12b",
  [int]$PuertoIa = 11434,
  # VRAM mínima en GB que el modelo por defecto necesita para entrar completo.
  [int]$VramMinima = 12,
  # Sin limpiar la pantalla ni esperar una tecla: para llamarlo desde otro
  # script o desde una prueba.
  [switch]$SinPausa
)

$ErrorActionPreference = "Continue"
$urlIa = "http://localhost:$PuertoIa"
$problemas = @()

if (-not $SinPausa) { Clear-Host }

Write-Host ""
Write-Host "  PREPARAR LA IA DE SICOT" -ForegroundColor Cyan
Write-Host "  Modelo pedido: $Modelo"
Write-Host ""

# ── 1. La tarjeta gráfica ─────────────────────────────────────────────────
# Informativo: SICOT funciona sin GPU, solo que más lento. Si la VRAM no
# alcanza, se avisa pero no se detiene: Ollama repartirá el modelo entre
# tarjeta y memoria del equipo, que es legítimo aunque sea menos previsible.
Write-Host "  [1/4] Tarjeta grafica" -ForegroundColor Yellow

$nvidia = Get-Command nvidia-smi -ErrorAction SilentlyContinue
if ($nvidia) {
  $salida = & nvidia-smi --query-gpu=name,memory.total --format=csv,noheader 2>$null
  if ($salida) {
    foreach ($linea in $salida) {
      Write-Host "        $linea" -ForegroundColor Green
    }
    # "12282 MiB" -> 12282. Se toma la primera tarjeta.
    $mib = [int]((@($salida)[0] -split ',')[1] -replace '[^\d]', '')
    $gb = [math]::Round($mib / 1024, 1)
    if ($gb -lt $VramMinima) {
      Write-Host "        Aviso: $gb GB de VRAM, menos de los $VramMinima GB que pide '$Modelo'." -ForegroundColor Yellow
      Write-Host "        Funcionara, repartido entre tarjeta y RAM, pero mas lento." -ForegroundColor Yellow
    }
  }
} else {
  Write-Host "        Sin nvidia-smi: o no hay tarjeta NVIDIA, o faltan los controladores." -ForegroundColor Yellow
  Write-Host "        SICOT funciona igual, solo que la IA va mas lenta." -ForegroundColor Yellow
}
Write-Host ""

# ── 2. Ollama ─────────────────────────────────────────────────────────────
Write-Host "  [2/4] Ollama" -ForegroundColor Yellow

if (-not (Get-Command ollama -ErrorAction SilentlyContinue)) {
  Write-Host "        NO esta instalado." -ForegroundColor Red
  Write-Host "        Descarguelo de https://ollama.com/download y vuelva a correr esto." -ForegroundColor Red
  $problemas += "Ollama no esta instalado"
} else {
  try {
    $null = Invoke-RestMethod -Uri "$urlIa/api/tags" -TimeoutSec 5
    Write-Host "        Respondiendo en $urlIa" -ForegroundColor Green
  } catch {
    Write-Host "        Instalado, pero no responde en $urlIa." -ForegroundColor Red
    Write-Host "        Abra la aplicacion Ollama y espere a que arranque." -ForegroundColor Red
    $problemas += "Ollama no responde"
  }
}
Write-Host ""

# ── 3. La descarga ────────────────────────────────────────────────────────
# Puede tardar: son varios GB. Se deja que ollama muestre su propio avance.
Write-Host "  [3/4] Descargar el modelo" -ForegroundColor Yellow

if ($problemas.Count -eq 0) {
  Write-Host "        Esto puede tardar varios minutos la primera vez." -ForegroundColor Gray
  & ollama pull $Modelo
  if ($LASTEXITCODE -ne 0) {
    Write-Host "        Fallo la descarga de '$Modelo'." -ForegroundColor Red
    Write-Host "        Revise que el nombre sea exacto en https://ollama.com/library" -ForegroundColor Red
    $problemas += "No se pudo descargar $Modelo"
  }
} else {
  Write-Host "        Saltado: primero hay que resolver lo de arriba." -ForegroundColor Gray
}
Write-Host ""

# ── 4. La comprobacion que de verdad importa ──────────────────────────────
# Se pregunta por /api/tags porque es exactamente donde mira el backend al
# arrancar. Que "ollama pull" diga que termino no basta: lo que cuenta es que
# VerificacionDelModeloIa lo encuentre con el nombre EXACTO del .env.
Write-Host "  [4/4] Comprobar como lo vera el backend" -ForegroundColor Yellow

if ($problemas.Count -eq 0) {
  try {
    $tags = Invoke-RestMethod -Uri "$urlIa/api/tags" -TimeoutSec 10
    $nombres = $tags.models | ForEach-Object { $_.name }
    # Ollama devuelve "gemma3:12b"; si el .env dice "gemma3" sin etiqueta,
    # el backend tambien acepta "gemma3:latest". Se comprueban las dos formas.
    $encontrado = $nombres | Where-Object { $_ -eq $Modelo -or $_ -eq "${Modelo}:latest" }
    if ($encontrado) {
      Write-Host "        '$Modelo' visible en /api/tags." -ForegroundColor Green
    } else {
      Write-Host "        '$Modelo' NO aparece en /api/tags." -ForegroundColor Red
      Write-Host "        Modelos que hay: $($nombres -join ', ')" -ForegroundColor Red
      $problemas += "$Modelo no aparece en /api/tags"
    }
  } catch {
    Write-Host "        No se pudo consultar $urlIa/api/tags" -ForegroundColor Red
    $problemas += "No se pudo consultar /api/tags"
  }
} else {
  Write-Host "        Saltado." -ForegroundColor Gray
}

# ── Resultado ─────────────────────────────────────────────────────────────
Write-Host ""
Write-Host "  ----------------------------------------------------------------"
if ($problemas.Count -eq 0) {
  Write-Host "  El modelo esta listo. Faltan DOS cambios a mano:" -ForegroundColor Green
  Write-Host ""
  Write-Host "  1. En el archivo .env de este equipo:"
  Write-Host "         OLLAMA_MODEL=$Modelo" -ForegroundColor Cyan
  Write-Host ""
  Write-Host "  2. En scripts\servidor\estado-sicot.ps1, la linea:"
  Write-Host "         `$modeloIa = `"$Modelo`"" -ForegroundColor Cyan
  Write-Host "     (si no, el panel de estado dira que la IA esta caida)"
  Write-Host ""
  Write-Host "  Despues, reinicie SICOT con «Prender SICOT.bat»."
} else {
  Write-Host "  Quedo sin terminar:" -ForegroundColor Red
  foreach ($p in $problemas) { Write-Host "    - $p" -ForegroundColor Red }
}
Write-Host "  ----------------------------------------------------------------"
Write-Host ""

if (-not $SinPausa) {
  Write-Host "  Pulse una tecla para cerrar..."
  $null = $Host.UI.RawUI.ReadKey("NoEcho,IncludeKeyDown")
}

if ($problemas.Count -gt 0) { exit 1 } else { exit 0 }
