# ADR-019 — Qué vigila SICOT de sí mismo, y qué queda fuera

**Estado:** Aceptada (ejecutada el 01-12-2026) · **Fecha:** 1 de diciembre de 2026

## Contexto

Se pidió que el servidor detectara errores, incongruencias, intentos de acceso
no autorizado y ataques; que pudiera protegerse, repararse solo, y mandar un
**informe semanal** del estado a una dirección del técnico, diciendo desde qué
dispositivos se entró a SICOT, cuánto tiempo y si el servidor estuvo lento.

Al ir a escribir ese informe apareció el problema de fondo: **tres de los cuatro
datos que pedía no se guardaban en ninguna parte.**

| Lo que ya había | Lo que faltaba |
| --- | --- |
| `SaludDelSistema` + `ReparadorDeServicios`: detecta servicios caídos, los intenta levantar cada 2 min y avisa al técnico (log, archivo y correo) | — |
| `VigilanciaDelRespaldo` y `VigilanciaDeAlmacenamiento` | — |
| `LoginAttemptService`: bloquea fuerza bruta y rociado de contraseñas, por correo y por IP | Lo contaba **en memoria**: un reinicio del contenedor borraba la cuenta |
| `registros`: la bitácora de qué se hizo con cada contrato | **Desde dónde** y **con qué** se entró, y **cuánto duró** la sesión |
| Micrometer publica el rendimiento | Nadie lo **guardaba**: «¿estuvo lento el martes?» no tenía respuesta posible |
| Avisos de incidencia, cuando algo se cae | Un informe **periódico**, cuando no se cae nada |

Un informe con esos datos habría tenido que inventarlos. Y un informe de estado
que inventa es peor que no tener informe, porque alguien decide con él.

Hay además un hecho que esto no puede ignorar: **guardar la IP y el dispositivo
de cada persona es tratar datos personales** (Ley 1581 de 2012). No es un efecto
secundario del diseño; es el propósito de la tabla.

## Decisión

**SICOT registra lo que necesita para informar, informa sin inventar, y dice en
cada informe hasta dónde llega lo que afirma.**

1. **Tres tablas nuevas** (`V27`): `ingresos`, `eventos_de_seguridad` y
   `muestras_de_rendimiento`. Ninguna es camino crítico: si escribir falla, la
   petición de la persona **no** falla por eso.
2. **La duración de una sesión se mide con la actividad real**, refrescando una
   marca con las peticiones que llegan, como mucho una vez cada cinco minutos.
   No se calcula con la caducidad del token: cerrar el portátil no cierra la
   sesión, y esa resta diría que una visita de diez minutos duró ocho horas.
3. **El dispositivo lo declara el cliente** en una cabecera propia
   (`X-SICOT-Cliente`), porque el servidor no lo puede deducir: la instalación
   de escritorio usa el motor web del sistema y su `User-Agent` es idéntico al
   de un navegador. El informe lo presenta **como declaración, no como prueba**.
4. **Los hechos informativos se cuentan agrupados.** Dos de los tipos que se
   detectan —un token no válido y una petición mal formada— los puede provocar
   cualquiera **sin autenticarse**. Con una fila por hecho, llenar el disco del
   servidor costaría minutos y la tabla que detecta ataques sería el ataque.
5. **Dos velocidades de aviso.** Lo GRAVE (un bloqueo por fuerza bruta, un
   documento firmado que dejó de coincidir con su huella) avisa **al momento**,
   como mucho uno cada 30 minutos por tipo. Lo demás espera al informe del
   lunes. Un bloqueo descubierto cinco días después no sirve de nada; un correo
   por cada intento fallido garantiza que nadie lea el siguiente.
6. **El correo de credenciales queda exclusivamente para credenciales.** Lo
   técnico —avisos de caída, avisos de seguridad e informe semanal— va a la
   dirección del técnico. La separación es **por bandeja de destino** y no por
   remitente, porque Gmail exige que el remitente sea la cuenta autenticada:
   separar remitentes obligaría a un segundo servidor SMTP sin ganar nada de lo
   que importa.
7. **El plazo de conservación es una variable**, `sicot.vigilancia.retencion-dias`,
   90 días por omisión, y la purga corre sola a diario.

## Consecuencias

**Lo que se gana:**

- Preguntas que antes no tenían respuesta y ahora sí: quién entró, desde dónde,
  con qué, cuánto tiempo, cuántos intentos de acceso hubo, si el servidor estuvo
  lento y cuántas veces arrancó.
- Los intentos de fuerza bruta **sobreviven al reinicio del contenedor**, que es
  lo que antes los borraba.
- El técnico se entera de un ataque mientras ocurre, no el lunes.

**Lo que cuesta, dicho aquí y no después:**

- **SICOT custodia datos personales nuevos.** Antes guardaba nombres, correos y
  teléfonos; ahora también desde qué IP y con qué dispositivo trabaja cada
  persona. Eso tiene un plazo, una purga automática y un destinatario único, y
  aun así es una responsabilidad más del Centro.
- El informe va por correo a una bandeja de Gmail, con nombres e IP dentro.
- Tres tablas más que crecen solas, con su purga que hay que mantener viva.
- Una cabecera más entre frontend y backend, que además hay que declarar en la
  lista blanca de CORS o el navegador la bloquea en silencio.

**Lo que queda prohibido:**

- **Presentar el dispositivo o el navegador como prueba.** Son cabeceras que
  escribe el cliente.
- **Calcular la duración de una sesión con la caducidad del token.**
- **Escribir una fila por hecho informativo.**
- **Bloquear una IP para todo SICOT** tras acumular hechos de seguridad. Suena a
  defensa y es un riesgo: todo el Centro puede salir a internet por una sola
  dirección, así que ese bloqueo echaría a todo el mundo a la vez. El bloqueo
  por intentos de acceso sigue donde debe estar —en el login, que es donde se
  adivinan contraseñas— y con dos umbrales distintos por ese mismo motivo.

## Lo que NO vigila, y hay que saberlo

- **El sistema operativo del servidor.** Nada de esto ve los accesos por SSH,
  el cortafuegos del Ubuntu ni sus actualizaciones. Eso se atiende con
  herramientas del sistema (`fail2ban`, `unattended-upgrades`), fuera de este
  repositorio.
- **El tráfico en el borde.** Caddy no limita peticiones por IP, y no es un
  descuido: `rate_limit` es un módulo que **no viene compilado en la imagen
  oficial**, así que tenerlo exigiría construir un Caddy propio. Hoy el límite
  vive en la aplicación, donde cubre el caso que importa (el login).
- **Un tirón de pocos segundos** entre dos muestras de rendimiento.
- **Más de una instancia del backend.** Los contadores en memoria
  (`LoginAttemptService`, el agrupado de hechos informativos, el refresco de
  actividad) asumen una sola, que es el despliegue previsto.

## Cuándo revisar

- **Si el Centro monta un sistema de monitoreo de verdad** (Prometheus +
  Grafana, o lo que la institución use). Entonces `muestras_de_rendimiento`
  sobra: ese sistema guarda series temporales mucho mejor que una tabla nuestra,
  y el informe debería leer de ahí.
- **Si se corre más de una instancia del backend.** Todo lo que cuenta en
  memoria tiene que pasar a un almacén compartido, o cada instancia contará por
  su cuenta y los umbrales reales se multiplicarán.
- **Si aparece un Caddy con `rate_limit`** disponible sin compilar, o si el
  sondeo desde internet pasa de ruido a problema.
- **Si cambia la política de datos personales del Centro**, o si alguien pide
  acceso al informe que no sea el técnico.
- **Si el informe semanal deja de leerse.** Un informe que nadie abre es un
  informe que no existe, y entonces el problema no es el informe: es a quién se
  le manda.
