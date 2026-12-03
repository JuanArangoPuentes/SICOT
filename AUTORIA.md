# Autoría de SICOT

## Autor

**Juan Santiago Arango Puentes** concibió, diseñó y construyó SICOT, y es la
única persona que lo lidera y lo mantiene. Suyo es el trabajo completo del
sistema:

- el levantamiento del proceso real de supervisión de contratos del Centro y su
  traducción al procedimiento GCCON-P-010 en 6 etapas y 21 sub-pasos;
- la arquitectura y las 21 decisiones registradas en
  [`docs/decisiones/`](./docs/decisiones);
- el backend (Spring Boot, PostgreSQL), la aplicación web, la de escritorio y la
  de Android (React, Tauri), el Copiloto de IA local y el motor de
  automatizaciones;
- las pruebas, la integración continua, el despliegue, la operación del
  servidor y la documentación.

Contacto: jarangop8@soy.sena.edu.co

## Con la asistencia de Claude

El desarrollo se hizo en colaboración con **Claude** (Anthropic), un modelo de
IA usado como asistente de desarrollo: escribió código, pruebas y documentación
bajo la dirección de Juan, que decidió el alcance, revisó y aprobó cada cambio.
Los commits en los que participó lo declaran con la línea
`Co-Authored-By: Claude`.

## Para quién se hizo

SICOT se desarrolló para el **SENA — Centro Tecnológico del Mobiliario,
Regional Antioquia**, que es quien lo usa. Por eso el instalador de Windows
figura publicado a nombre del Centro y la licencia ([`LICENSE`](./LICENSE)) se
emite a su nombre: eso dice quién usa y distribuye el software, no quién lo
hizo.

Las personas del Centro que aparecen en la documentación de producto —por
ejemplo, quien documentó el proceso real del supervisor— aparecen como
**fuentes del conocimiento del negocio** y como usuarios del sistema, no como
autores del software.

## Sobre el historial de git

El historial conserva siete commits del 23 de agosto de 2026 hechos desde otra
cuenta, como prueba del flujo de ramas y fusiones del repositorio en sus
primeros días. No forman parte de la autoría de SICOT. El historial no se
reescribe para quitarlos porque cambiaría el identificador de todos los commits
posteriores: rompería las etiquetas de las versiones publicadas y la
actualización automática del servidor, que sigue `master`.
