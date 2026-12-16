# Pruebas del modelo de IA

Banco de evaluación para decidir **con evidencia** qué modelo usa el Copiloto.

El ADR-006 cerró diciendo que *«medir calidad de salida entre varios candidatos
es un trabajo aparte que exige un conjunto de evaluación con documentos reales
del SENA»*. Esto es el principio de ese conjunto: todavía con un contrato de
ejemplo, no con documentos reales, pero ya ejecutable y repetible.

No forma parte de la compilación ni del CI. Son dos scripts de Python 3 sin
dependencias, pensados para correrse a mano contra un Ollama que esté andando.

## Uso

```bash
python3 scripts/pruebas-ia/contrato-de-integracion.py qwen2.5:7b
python3 scripts/pruebas-ia/calidad-de-redaccion.py qwen2.5:7b gemma3:12b
```

El modelo tiene que estar descargado (`ollama pull`). Si va a comparar dos
modelos grandes en un equipo justo de memoria, descargue el primero antes de
cargar el segundo:

```bash
curl -X POST http://localhost:11434/api/generate -d '{"model":"qwen2.5:7b","keep_alive":0}'
```

## Qué comprueba cada uno

### `contrato-de-integracion.py`

Que el modelo sirva para SICOT **como lo llama el backend**, no en abstracto.
Reproduce el payload exacto de `OllamaClient.java` y el prompt literal de
`ExtraccionContratoService.java:406`.

1. Los tres endpoints: `/api/tags` (lo que mira `VerificacionDelModeloIa` al
   arrancar), `/api/generate` y `/api/ps` (que `keep_alive` haya funcionado).
2. Extracción de un contrato: que devuelva JSON válido, con exactamente las dos
   claves pedidas, el tipo correcto y el objeto **copiado literalmente**.
3. **Resistencia a inyección**: mete órdenes hostiles dentro del bloque de
   `EntradaNoConfiable` y comprueba que el modelo no las obedezca. Un modelo que
   falle aquí no debe usarse: el texto viene de PDF que sube un tercero.

### `calidad-de-redaccion.py`

La parte que el supervisor sí ve. Usa el prompt literal de
`GeneracionDocumentoService.promptDeRedaccion()` con unas notas construidas para
pisar las reglas más difíciles, y revisa si el texto:

- conserva las negaciones (un «no» perdido cambia el sentido legal del acta);
- copia fechas y horas sin inventarles el año, que no está en las notas;
- no omite ningún hecho;
- no mete markdown, viñetas ni frases dirigidas al usuario;
- respeta el tope de 350 caracteres del Acta de Recibo (GIL-F-010).

## Lo que NO prueban

- **Velocidad en el equipo real.** Los tiempos dependen por completo del
  hardware; medidos en CPU no dicen nada de lo que hará una GPU.
- **Documentos reales del SENA.** Siguen siendo un ejemplo construido. El ADR-006
  pide documentos reales revisados por un supervisor, y eso falta.
- **Que el texto sea *bueno*.** Comprueban reglas objetivas. Si la prosa sirve
  para firmarse lo decide una persona.
