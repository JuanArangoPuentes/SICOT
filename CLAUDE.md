# CLAUDE.md — Convenciones de SICOT

Contexto para asistentes de IA que trabajen sobre este repositorio. Está escrito
para que un modelo con **contexto limitado** sepa lo esencial sin tener que leer
193.000 líneas: qué versiones corren aquí, cómo se nombra, qué está decidido y
qué no se toca.

> Si algo de este archivo contradice al código, **gana el código**. Avisa de la
> discrepancia en vez de adaptar el código al documento.

---

## 1. Qué es SICOT

Sistema de seguimiento de contratos para el SENA. Lo construye una sola persona
con un horizonte de tres a cuatro años, y eso explica casi todas las decisiones:
se prefiere lo explícito, lo documentado y lo aburrido sobre lo ingenioso.

El idioma del proyecto es el **español**, y eso incluye el código.

---

## 2. Versiones exactas (lo más importante de este archivo)

Este stack es **más nuevo que el corte de entrenamiento de la mayoría de los
modelos**. Si escribes de memoria, te vas a equivocar. Estos son los valores
reales:

### Backend

| Pieza | Versión | Error típico que hay que evitar |
| --- | --- | --- |
| Spring Boot | **4.1.4** | No es 3.x. No uses `@MockBean` (obsoleto desde 3.4). |
| Java | **25** | Usa `record`, `sealed`, pattern matching y virtual threads sin reparo. |
| Jackson | **3** → `import tools.jackson.databind.*` | **No es `com.fasterxml.jackson`.** Este es el fallo más frecuente. |
| Jakarta EE | `jakarta.*` | **Nunca `javax.*`.** |
| Starter web | `spring-boot-starter-webmvc` | Ojo: no es `-web` en Spring Boot 4. |
| Persistencia | Spring Data JPA + PostgreSQL + Flyway | 25 migraciones en `backend/src/main/resources/db/migration/` |
| Seguridad | Spring Security + JJWT | |
| Documentos | PDFBox 3.0.8, POI 5.5.1, Tika 3.4.0 | |

### Frontend

| Pieza | Versión | Nota |
| --- | --- | --- |
| React | **19.3** | Nada de patrones de React 18. |
| React Router | **7.18** | API de v7, no v6. |
| Vite + Vitest | Vite 8 / **Vitest 4** | |
| Tauri | **2.x** | La app de escritorio y la móvil salen de aquí. |
| Recharts | 3.x | |
| Formateo | **oxfmt** | No Prettier. |
| Lint | ESLint 9 (flat config), `--max-warnings=0` | Un warning rompe el CI. |

---

## 3. Nombres: en español

Las clases de dominio, los métodos y los archivos van **en español**, sin
anglicismos y sin notación húngara:

```
RedactorDeDocumentos.java      GuiaDelPasoActual.java
ExtraccionDeterminista.java    VerificacionDelModeloIa.java
LimitadorDeUsoIa.java          NumeroEnLetras.java
```

Los nombres técnicos heredados de un framework (`Controller`, `Repository`,
`Service`, `Dto`) se conservan como sufijo. Todo lo demás se traduce.

Las migraciones Flyway también: `V15__motor_de_automatizaciones.sql`.

**No renombres nada al inglés.** Es el error más común de un modelo que no
conoce el proyecto.

---

## 4. Estructura

```
backend/src/main/java/co/sena/sicot/
├── automatizacion/   Motor de automatizaciones (ADR-008)
├── config/           Configuración de Spring
├── controller/       Endpoints REST
├── dto/ entity/ mapper/ repository/
├── exception/
├── ia/               Copiloto: 35 clases, habla con Ollama
├── salud/            Actuator y chequeos
├── security/         JWT, filtros, compuertas (ADR-011)
└── service/          Lógica de negocio

frontend/src/
├── screens/          Pantallas (GestionPanel, SupervisorPanel…)
├── components/       UI reutilizable; ui.tsx es el sistema de estilos (ADR-004)
└── services/api/     Cliente HTTP y tipos
```

---

## 5. Comandos

Backend (desde `backend/`):

```bash
./mvnw -B -ntp verify
```

Frontend (desde `frontend/`):

```bash
npm run typecheck && npm run lint && npm run format:check && npm run test:run
```

Lo que corre el CI (`.github/workflows/ci.yml`) es exactamente eso, más
`npm run build`, `npm run test:e2e` y `npm audit`. **Si no pasa en local, no
pasa en CI.**

---

## 6. La IA del Copiloto

SICOT corre IA **local con Ollama**, nunca una API de pago: costo cero y ningún
dato de contratación pública sale hacia un tercero (ADR-006). Esto no está en
discusión.

`OllamaClient` depende de **tres endpoints nativos de Ollama**, que no son
compatibles con el formato de OpenAI:

| Endpoint | Para qué |
| --- | --- |
| `POST /api/generate` | Generar, con `format`, `keep_alive` y `options` |
| `GET /api/ps` | Saber si el modelo sigue cargado |
| `GET /api/tags` | `VerificacionDelModeloIa` comprueba el modelo al arrancar |

El modelo se cambia **solo con la variable `OLLAMA_MODEL`**, nunca tocando
código. Si el modelo no está descargado, el backend responde 503 con un mensaje
explícito: **jamás una respuesta inventada**.

Los tres usos reales son redacción en español administrativo, extracción
estructurada de PDF y conversación. **Ninguno genera código**, así que un modelo
afinado para código es la herramienta equivocada (eso ya se decidió en ADR-006).

**El modelo es el último recurso, no el primero (ADR-023).** El mensaje recorre
capas que contestan sin él —conversación, la orden dicha como pregunta, datos que
SICOT ya tiene, glosario— y solo llega al modelo lo que ninguna resuelve: un 13 %
de los mensajes, medido el 21-12-2026. Al redactar observaciones pasa lo mismo:
«ninguna» o «todo bien» los escribe `ObservacionesSinModelo` sin despertar el
modelo. Antes de mandar algo nuevo al modelo, compruebe si una de esas capas ya
lo resuelve.

---

## 7. Reglas que no se rompen

1. **Fail-closed al arrancar.** Si una compuerta de seguridad no puede
   verificarse, el sistema no arranca (ADR-011).
2. **Nunca inventar datos.** Ante un fallo de la IA, 503 honesto.
3. **Un solo sistema de estilos**: `components/ui.tsx` (ADR-004).
4. **Lo que se pulsa es un botón** (ADR-021).
5. **Sin secretos en el repositorio.** `gitleaks` y `trivy` corren en CI (ADR-005).
6. **Los ADR no se editan para cambiar una decisión**: se escribe uno nuevo que
   reemplaza al anterior.

---

## 8. Decisiones de arquitectura

Antes de proponer un cambio estructural, lee `docs/decisiones/`. Hay 23 ADR y es
probable que lo que vas a sugerir ya se haya discutido y descartado, con motivo.

Los más consultados: **006** (modelo de IA), **023** (qué contesta el Copiloto
sin IA), **011** (arranque fail-closed), **004** (estilos), **008**
(automatizaciones), **014** (salida de Spring Boot 3.5).

---

## 9. Git

- Rama de trabajo: `claude/<tema>`. **Nunca commits directos a `main`.**
- Mensajes de commit en español, en imperativo, describiendo el *qué* y el
  *por qué*: `Suma el Cronograma a los indicadores de la vista Contrato`.
- `CHANGELOG.md` se actualiza en los cambios que ve el usuario.
