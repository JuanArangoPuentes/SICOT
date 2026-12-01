# Qué vigila SICOT, qué correos manda y cómo leerlos

Para el técnico del Centro. Explica los **tres correos automáticos** que manda
el servidor, qué significa cada cosa que dicen, y qué hacer con ella.

La decisión de fondo —qué se vigila, qué no, y por qué— está en
[ADR-019](../decisiones/ADR-019-que-vigila-sicot-de-si-mismo.md).

## Los tres correos

| Cuándo llega | Qué es | A dónde |
| --- | --- | --- |
| Cuando un servicio se cae y SICOT ya intentó repararlo | Aviso de incidencia, con qué comprobar en el servidor | `SICOT_TECNICO_EMAIL` |
| En cuanto se detecta algo grave de seguridad | Aviso inmediato, como mucho uno cada 30 min por tipo | `SICOT_TECNICO_EMAIL` |
| Los lunes a las 7:20 | **Informe semanal del estado del servidor** | `SICOT_ESTATUS_EMAIL` |

> **La cuenta que entrega las credenciales a los usuarios (`MAIL_USERNAME`) no
> recibe nada de esto.** Queda exclusivamente para credenciales. Lo técnico va a
> la dirección del técnico.

Los tres salen además por el log del contenedor y como archivo en
`SICOT_INFORMES_DIRECTORIO`, por una razón aprendida: el 11-11-2026 el servidor
llevaba seis días sin respaldo, SICOT **sí lo había detectado** y lo había
escrito en el log, y nadie lo leyó.

## Cómo leer el informe semanal

Llega con cinco secciones. Lo importante de cada una:

**1. Quién entró, desde dónde y cuánto tiempo.** Cuántos ingresos, de cuántas
personas, con qué entraron, desde qué direcciones de red y cuánto tiempo estuvo
cada una.

- El **tiempo es «con actividad»**, medido con las peticiones que de verdad
  llegan, con precisión de cinco minutos. Una sesión de un solo clic sale como
  0 minutos, y dejar la pantalla abierta sin tocar nada **no** suma tiempo. Eso
  es a propósito: la alternativa era contar hasta que caduca el token y decir
  que todo el mundo trabaja ocho horas.
- El **dispositivo lo declara el programa que se conecta**. Sirve para saber con
  qué se trabaja normalmente; **no sirve como prueba** de nada.

**2. Intentos de entrar sin permiso.** Lo grave va primero, con su hora, su
cuenta y su dirección. Después el recuento de la semana y las direcciones más
insistentes.

- Una dirección que aparece muchas veces **no es prueba de un ataque**. Muchas
  veces desde **una sola** dirección sí es el patrón que hay que mirar.
- Los intentos fallidos sueltos son ruido normal de cualquier semana: alguien se
  equivocó de tecla. Lo que importa es el patrón.

**3. ¿Estuvo lento?** Peticiones atendidas, duración media **ponderada por
peticiones**, la peor petición medida y cuándo, memoria y número de arranques
del backend.

- Un arranque puede ser un despliegue previsto o una caída. El informe cuenta
  cuántos hubo; **no distingue** entre las dos cosas.
- Los 401 y los 404 **no** cuentan como errores del servidor: son respuestas
  correctas a peticiones incorrectas, y en SICOT el 404 es además deliberado
  (no confirma que algo exista).

**4. Respaldo y espacio.** La antigüedad del último respaldo y cuánto ocupan los
documentos dentro de la base. Si dice que **no se encontró ningún respaldo**,
eso es lo más grave que el informe puede decir: hoy una pérdida de datos no se
podría deshacer.

**5. Lo que este informe NO dice.** Está al final de cada informe, a propósito.
Son los límites de lo que afirma, y conviene leerlos la primera vez.

## Qué hacer con cada cosa

| Lo que dice el informe | Qué hacer |
| --- | --- |
| «No se encontró ningún respaldo» | Lo primero y antes que nada: [BACKUP_Y_RESTAURACION.md](./BACKUP_Y_RESTAURACION.md) |
| Un bloqueo por acumular intentos | Mirar la dirección y la cuenta. Si es alguien del Centro que se equivocó, se desbloquea solo en 15 minutos |
| Muchos intentos desde una sola dirección ajena | Es rociado de contraseñas. SICOT ya lo frena; si insiste, bloquearlo en el cortafuegos del servidor |
| «Un documento firmado dejó de coincidir con su huella» | **Lo más grave.** Significa que el expediente cambió después de firmarse. No tocar nada y escalarlo |
| Un ingreso desde una dirección o un dispositivo que no esperaba | Confirmarlo con la persona. Si no fue ella, restablecer su contraseña: eso revoca todas sus sesiones |
| Muchos arranques del backend sin despliegues | Buscar en el log por qué se muere: lo más probable es memoria |
| «La peor petición medida tardó mucho» de forma repetida | Suele ser el Copiloto (las preguntas al modelo tardan minutos a propósito) o una base sin mantenimiento |
| **El informe no llegó** | Eso también es información: o el servidor no arrancó el planificador, o el correo dejó de funcionar. Revisar `docker compose logs backend` |

## Lo que NO está vigilado aquí

Dicho para que no se busque en el informe:

- **El sistema operativo del servidor**: accesos por SSH, cortafuegos,
  actualizaciones del Ubuntu. Se atiende con `fail2ban` y
  `unattended-upgrades`, fuera de SICOT.
- **El tráfico en el borde.** Caddy no limita peticiones por IP: ese módulo no
  viene compilado en su imagen oficial. El límite vive en la aplicación, donde
  cubre el caso que importa (el login).
- **Más de una instancia del backend.** Lo que se cuenta en memoria asume una
  sola, que es el despliegue previsto.

## Datos personales, y su plazo

`ingresos` y `eventos_de_seguridad` guardan la **IP** y el **dispositivo** de
cada persona, y los correos con los que alguien intentó entrar. Son datos
personales (Ley 1581 de 2012).

- Se conservan **90 días** por omisión y SICOT los borra solos.
- El plazo es una sola variable: `SICOT_VIGILANCIA_RETENCION_DIAS`.
- El informe los envía por correo a `SICOT_ESTATUS_EMAIL`. Quien tenga acceso a
  esa bandeja ve desde dónde trabaja cada funcionario.

Eso último es una decisión del Centro, no del programa. Si esa bandeja la puede
abrir más de una persona, conviene saberlo antes y no después.

## Cómo se configura

En el `.env` del servidor (ver [`.env.example`](../../.env.example), que explica
cada variable):

Las direcciones reales **no se escriben aquí**: este repositorio es público, y
una bandeja que recibe avisos de seguridad no gana nada estando en internet. Van
solo en el `.env` del servidor, que no se versiona.

```bash
SICOT_TECNICO_EMAIL=la.direccion.del.tecnico@ejemplo.co
SICOT_ESTATUS_EMAIL=la.direccion.del.tecnico@ejemplo.co
# Opcionales, con estos valores por omisión:
# SICOT_ESTATUS_CRON=0 20 7 * * MON
# SICOT_VIGILANCIA_RETENCION_DIAS=90
```

Y después:

```bash
docker compose up -d --force-recreate backend
```

Para comprobar que quedó bien, sin esperar al lunes:

```bash
docker compose logs backend | grep -i "informe semanal"
```

Si no hay correo configurado, el log dice exactamente eso en lugar de fallar en
silencio.
