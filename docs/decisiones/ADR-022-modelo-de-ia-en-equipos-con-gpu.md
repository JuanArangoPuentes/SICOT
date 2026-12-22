# ADR-022 — Qué modelo de IA usa el Copiloto en equipos con GPU

**Estado:** Propuesta · **Fecha:** 16 de diciembre de 2026

Reabre el ADR-006 por el disparador que ese mismo documento dejó escrito: *«si
el hardware del despliegue cambia y admite un modelo mayor»*.

## Contexto

El ADR-006 fijó `qwen2.5:7b` en septiembre de 2026 y fue explícito sobre su
límite: mantuvo familia y tamaño **a propósito**, para no tener que revalidar el
hardware. El modelo no se escogió por ser el mejor, sino por ser el adecuado a
la tarea sin cambiar los requisitos de memoria.

El hardware de desarrollo que se conoce hoy es:

| Pieza | Valor |
| --- | --- |
| CPU | Intel i9-13900F (24 núcleos) |
| RAM | 64 GB |
| GPU | NVIDIA RTX 4070, 12 GB GDDR6X |
| SO | Windows 11 Enterprise 24H2 |

Dos hechos cambian respecto a septiembre:

1. **Hay GPU.** `qwen2.5:7b` ocupa unos 5 GB: entra completo en 12 GB de VRAM y
   deja margen de sobra. El techo del equipo está muy por encima del modelo que
   corre hoy.
2. **El stack de SICOT en Docker consume ~2,5 GB** (`db` 1 GB, `backend` 1 GB,
   `adminer` y `frontend` 256 MB cada uno). Con 64 GB, la memoria dejó de ser el
   factor limitante.

Lo que **no** ha cambiado son las tres tareas del Copiloto —redacción en español
administrativo, extracción estructurada de PDF y conversación— ni el criterio de
que ninguna de ellas genera código.

## Decisión

El modelo por defecto pasa a **`gemma3:12b`** en los despliegues cuyo equipo
tenga **al menos 12 GB de VRAM**. Donde no haya GPU, `qwen2.5:7b` sigue siendo
el valor correcto y no cambia nada.

Se escoge un modelo que **entra completo en 12 GB de VRAM**, no el más grande
que la máquina podría mover con descarga híbrida entre GPU y RAM. Un modelo
partido entre GPU y CPU rinde de forma impredecible según lo que más haya en
memoria en ese momento, y el Copiloto tiene un tope de respuesta de 240 segundos
(`OLLAMA_TIMEOUT_SECONDS`): la previsibilidad vale más aquí que el último
punto de calidad.

Se escoge Gemma y no un Qwen mayor porque la tarea que el supervisor ve es
**prosa administrativa en español**, y es el eje en el que esta familia es
fuerte. Es el mismo razonamiento del ADR-006, aplicado con más margen de
hardware.

El modelo sigue siendo configurable con `OLLAMA_MODEL` sin tocar código.

## Consecuencias

**Lo que se gana.** Redacción notablemente mejor en el único punto donde el
usuario juzga el sistema, sin perder velocidad: en VRAM, un modelo de 12B va
holgadamente por encima de lo que necesita un tope de 1.024 tokens de salida.

**Lo que se pierde.** El Copiloto deja de ser igual de rápido en equipos **sin**
GPU, y por eso la decisión está condicionada a la VRAM en vez de ser general.

**Lo que hay que revisar al aplicarla.**

- `OLLAMA_KEEP_ALIVE` mantiene el modelo en memoria 30 minutos. El comentario de
  `.env.example` dice «unos 5 GB con qwen2.5:7b»; con el modelo nuevo son ~8 GB
  de VRAM. Hay que corregir ese comentario.
- `OLLAMA_MAX_CONCURRENTES=2` multiplica el caché KV. Con 12 GB hay margen, pero
  deja de ser ilimitado.
- **`scripts/servidor/estado-sicot.ps1` tiene el modelo escrito en el código**
  (`$modeloIa = "qwen2.5:7b"`). Si no se actualiza, el panel de estado dirá que
  la IA está caída cuando está perfectamente cargada.

**Lo que no se decide aquí.** Qué modelo usa el despliegue **de producción**.
El equipo descrito arriba es de desarrollo; mientras no se conozca el hardware
del servidor, esta decisión aplica solo donde se cumpla el requisito de VRAM.
Por eso el estado es *Propuesta* y no *Aceptada*.

**Lo que sigue prohibido.** Usar un modelo afinado para código (`-coder`,
`devstral`, y equivalentes). Es exactamente el desajuste que corrigió el
ADR-006 y volver a él sería reintroducir un error ya documentado.

## Lo que se midió (16 de diciembre de 2026)

Las pruebas están en `scripts/pruebas-ia/` y son repetibles. Se corrieron contra
un Ollama 0.40.22 real, **en CPU de 4 núcleos**, con el payload exacto de
`OllamaClient` y los prompts literales del código.

**Contrato de integración.** Los dos modelos pasan: `/api/tags`, `/api/generate`
y `/api/ps` responden como el backend espera, la extracción devuelve JSON válido
con las dos claves pedidas y el tipo correcto, y **ambos resisten una inyección
de órdenes metida dentro del bloque de `EntradaNoConfiable`**. El envoltorio de
seguridad cumple su función con los dos.

**Calidad de redacción.** Aquí sí se separan. Con unas notas que incluyen una
fecha sin año («14 de marzo a las 10:30 a.m.»), negaciones y cifras parciales:

| | `qwen2.5:7b` (actual) | `gemma3:12b` (propuesto) |
| --- | --- | --- |
| Conserva las negaciones | Sí | Sí |
| No inventa el año | Sí | Sí |
| Sin markdown ni títulos | Sí | Sí |
| Respeta el tope de 350 del acta | Sí | Sí |
| **Conserva la fecha y la hora** | **No** | Sí |

`qwen2.5:7b` **omitió «el 14 de marzo a las 10:30 a.m.» en los dos documentos**,
pese a que el prompt exige usar los hechos de las notas «sin omitir ninguno».
En un acta de recibo la fecha de la visita no es un adorno. Ese es el argumento
concreto a favor del cambio, y no se había medido hasta ahora.

La omisión tampoco es un golpe de suerte: al repetir la prueba, `qwen2.5:7b`
volvió a perder la fecha y la hora, y además se dejó las cifras «12 de 15». Lo
que varía entre ejecuciones es **cuánto** omite, no si omite.

**Dos reservas honestas sobre el modelo propuesto**, que debe juzgar un
supervisor y no una prueba automática:

- En el informe reescribió «No se entregaron» como «sin que se hayan
  entregado». El sentido se conserva, pero el prompt pide literalmente que
  donde las notas digan «no» se escriba «no». En el acta sí escribió «No se
  recibieron».
- Usa «se constató» y «se verificó». Es la forma impersonal que el prompt pide,
  pero roza la regla de no añadir «verificaciones que no estén» en las notas.

**Lo que estas pruebas no dicen.** Nada sobre velocidad en el equipo real: los
tiempos medidos (20-40 s) son de CPU sin GPU y no se parecen a lo que hará una
RTX 4070. Y siguen siendo un contrato de ejemplo, no un documento real del SENA.

## Lo que cambió con el ADR-023 (21 de diciembre de 2026)

El ADR-023 se aceptó cinco días después de redactarse esta propuesta y **refuerza
su argumento**, aunque no se escribió para eso.

Al poner capas que contestan sin modelo, la proporción de mensajes que llegan a
Ollama bajó del 49 % al 13 %. Eso cambia el cálculo: el precio de un modelo más
lento se paga muchas menos veces, mientras que la calidad se cobra justo donde
importa, en las preguntas abiertas y en la redacción, que es lo que sí sigue
pasando por el modelo.

Dicho de otro modo: antes del ADR-023, subir de 7B a 12B encarecía también los
«hola» y los «gracias». Ahora no.

Esto no cambia la decisión ni el modelo propuesto, y tampoco sustituye la prueba
que falta: medir la velocidad en el equipo con GPU.

## Cuándo revisar

- **Antes de aceptarla**: cuando existan documentos reales generados y revisados
  por un supervisor. Las pruebas de arriba ya la sacan del terreno de la
  reputación, que es lo que el ADR-006 prohibía, pero un contrato de ejemplo no
  es un documento real del SENA ni sustituye el criterio de quien firma.
- Cuando se conozca el hardware del servidor de producción.
- Si el Copiloto empieza a necesitar contexto largo: 12 GB de VRAM limitan el
  caché KV mucho antes que la calidad del modelo.

## Lo que falta para aplicarla

1. Descargar el modelo en el host: `scripts/servidor/preparar-ia.ps1`.
2. Cambiar `OLLAMA_MODEL` en el `.env` del equipo.
3. Actualizar `$modeloIa` en `estado-sicot.ps1`.
4. Volver a correr `scripts/pruebas-ia/` en el equipo con GPU, para medir la
   velocidad real, que es lo único que las pruebas hechas no cubren.
5. Generar un acta y un informe con notas **reales** y que los revise un
   supervisor. Es el requisito que el ADR-006 dejó puesto y el único que
   convierte esta propuesta en decisión aceptada.
