# ADR-023 — El Copiloto contesta lo común sin IA y decide solo cuándo hace falta el modelo

**Estado:** Aceptada · **Fecha:** 21 de diciembre de 2026

## Contexto

Desde la revisión del 14 de septiembre de ADR-006, lo que SICOT sabe no se le
pregunta al modelo: `OrdenDelSupervisor`, `CargaEnSecop`, `FichaDeDocumentoFormal`,
`GuiaDelPasoActual`, `FichaDelInsumo` y `FichaDelContrato` contestan en
milisegundos, y al modelo le quedan las preguntas abiertas.

El 21-12-2026 se midió cuánto se escapaba todavía. Se pasaron 86 preguntas de
supervisor (conversación, datos del contrato, cómo se hace algo en SICOT, glosario,
casos concretos y mensajes mixtos) por los atajos de entonces, sobre un contrato
con las 21 subetapas de `GcconP010Plantilla`:

| | Antes | Después |
| --- | --- | --- |
| Llegaban al modelo | 42 (49 %) | 11 (13 %) |
| … y tenían respuesta en los datos de SICOT | 35 | 2 |
| Mensajes mixtos que perdían una parte en silencio | 1 | 0 |

Lo que se escapaba era de cinco clases:

1. **Conversación:** «hola», «gracias», «ok», «adiós», «¿quién eres?». Cada una
   costaba lo mismo que una pregunta abierta: minutos de CPU en el portátil del
   Centro.
2. **La orden dicha como pregunta:** «¿cómo subo las fotos?», «¿dónde descargo el
   acta?», «¿cómo firmo el informe?». La orden («sube la foto») ya tenía respuesta;
   con «?» se descartaba.
3. **Datos que SICOT tiene y ningún atajo daba:** el porcentaje de avance, los
   documentos del contrato, la fecha y la hora, la lista de pasos.
4. **Términos del glosario:** «¿qué es el CDP?», «¿qué es el RUT?».
5. **Mensajes mixtos:** «¿cuánto vale el contrato? Y el contratista entregó
   incompleto, ¿qué hago?». El atajo contestaba el valor y la segunda parte se
   perdía sin aviso, porque no empieza con una palabra interrogativa.

## Decisión

El mensaje recorre estas capas, en orden, y se queda en la primera que lo
contesta. Solo la última usa el modelo.

1. **Conversación pura** (`RespuestasFrecuentes.conversacion`): el mensaje entero
   es un saludo, un agradecimiento, una despedida o «¿quién eres?». Si trae
   cualquier otra palabra, no es conversación.
2. **Órdenes** (`OrdenDelSupervisor`), también dichas como pregunta: «¿cómo /
   dónde» + verbo en primera persona («subo», «descargo», «firmo») o «¿cómo puedo
   / debo…» + infinitivo. «¿Cómo firma el contratista?» (tercera persona) y
   «¿cómo se firma…?» (la contesta la ficha) no cuentan.
3. **Los atajos de ADR-006**, igual que antes.
4. **Preguntas frecuentes por confianza** (`RespuestasFrecuentes.responder`).
   Cada tema tiene palabras obligatorias y un vocabulario. La **confianza** es la
   parte de las palabras con contenido de la pregunta que ese vocabulario explica.
   Se contesta solo si llega a **0,75**. Antes de puntuar, cualquier señal de un
   caso concreto —«si», «pero», «problema», «incompleto», «vencido», una cifra…—
   manda la pregunta al modelo. El glosario exige el término exacto y sale de
   `docs/producto/GLOSARIO.md` (una prueba impide que la copia de los recursos se
   desvíe del original).
5. **El modelo**, con las preguntas que piden criterio.

**Mensajes mixtos:** la parte que contesta un atajo sale exacta, y **solo** la
parte que ningún atajo contesta va al modelo. En vivo, el supervisor ve primero
la parte exacta y después el modelo escribiendo debajo. Antes se le pedía que la
preguntara aparte, lo que costaba la misma inferencia y una vuelta más.

**Medición:** cada mensaje anota su camino en `RegistroDeRutas`, que publica el
contador `sicot.copiloto.respuestas{ruta, ia}` en `/actuator/prometheus`
(Administrador). No guarda ni el texto ni el contrato.

## Consecuencias

**Lo que se gana.** En el conjunto medido, el modelo pasa de atender la mitad de
los mensajes a atender uno de cada ocho, y casi todos los que atiende son casos
que piden criterio. Las respuestas comunes salen al instante, con datos ciertos
del contrato, y con el botón para abrir la pantalla que corresponde.

**Lo que se pierde.** Las respuestas fijas son siempre iguales: menos naturales
que las del modelo. Es el mismo precio que ya se pagó en ADR-006, por la misma
razón: un dato cierto al instante vale más que uno redactado en minutos.

**El riesgo y su control.** Que una pregunta abierta caiga en una respuesta fija
que no le corresponde. Por eso el umbral es alto, los casos concretos se vetan
antes de puntuar, y ante la duda la pregunta va al modelo. Las pruebas
`RespuestasFrecuentesTest` fijan los dos lados: lo que se contesta y lo que tiene
que seguir llegando al modelo.

**Lo que queda prohibido.** Añadir texto al prompt del chat para cubrir una
pregunta común sin mirar antes si cabe en una de estas capas: cada frase del
prompt se paga en cada pregunta (ADR-006, revisión del 18-10-2026).

**Lo que no se decidió aquí.** Qué modelo usa el Copiloto: sigue siendo cosa de
ADR-006 y de lo que se decida aparte.

## Cuándo revisar

- Si el contador muestra que más de una de cada cuatro preguntas de los
  supervisores llega al modelo: hay una clase de pregunta común sin capa.
- Si un supervisor recibe una respuesta fija que no corresponde a lo que
  preguntó: el umbral o el vocabulario de ese tema están mal.
- Si el hardware del despliegue admite un modelo mucho más rápido: entonces la
  conversación y los mixtos podrían volver al modelo sin costo para nadie.
