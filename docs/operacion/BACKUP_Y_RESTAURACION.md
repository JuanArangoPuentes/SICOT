# SICOT — Backup y restauración de la base de datos

## Respaldo automático (recomendado)

`scripts/respaldo-sicot.sh` hace el volcado, **verifica que se pueda leer** y
rota los antiguos. Para programarlo, una sola orden:

```bash
sudo ./scripts/instalar-respaldo.sh /ruta/a/respaldos
```

Deja `sicot-respaldo.timer` encendido y hace un respaldo en ese momento.

**No use una línea de `crontab` para esto.** Es lo que decía este documento
hasta el 11-11-2026, y falló en silencio: ese día el servidor del Centro
llevaba **seis días sin respaldo**, con el cron activo y la línea bien escrita.
El equipo está apagado a las 02:00 —se prende por la mañana— y cron no
recupera las citas que se pierden por eso. El temporizador lleva
`Persistent=true` y sí las recupera al encender. El detalle está en
[`scripts/systemd/sicot-respaldo.timer`](../../scripts/systemd/sicot-respaldo.timer).

La verificación no es un adorno: `pg_dump` puede terminar con código 0 y dejar
un archivo truncado si el disco se llenó a mitad, y eso solo se descubre el día
que hace falta restaurar. El script lee el volcado entero con `pg_restore -f -`
y falla si no es válido. Conserva 14 respaldos por defecto
(`SICOT_BACKUPS_A_CONSERVAR`), para que el disco no se llene en silencio.

El volcado se escribe como `sicot-<fecha>.dump.parcial` y solo pasa a llamarse
`.dump` después de verificarlo; si algo falla, se borra. Así, en la carpeta solo
hay respaldos que se pudieron leer enteros, y eso es lo que cuentan tanto la
rotación como la vigilancia del backend, que solo mira los `.dump` con
contenido. Antes un volcado cortado se quedaba con nombre de respaldo: el
backend lo tomaba por el de anoche y no avisaba, y la rotación iba borrando los
buenos para conservarlo.

La **restauración sigue siendo manual a propósito** (ver más abajo): sobrescribe
datos oficiales y no debe poder ocurrir por un cron mal escrito.

Los volcados se crean con permisos `600` (el script fija `umask 077`): llevan la
base entera, contraseñas cifradas incluidas, y con el umask habitual quedaban
legibles por cualquier cuenta del servidor.

## Cifrar el volcado y sacarlo del servidor

Las dos cosas están **apagadas si no se configuran**, y el script lo avisa en
cada ejecución mientras falten. Lo avisa a propósito: un control que falta en
silencio es el que nadie añade nunca.

### Por qué hacen falta

El `.dump` es la base **entera**: nombres, correos, teléfonos, NIT,
representantes legales y las **coordenadas GPS** de las fotos de evidencia
(V17). Son datos personales bajo la **Ley 1581 de 2012**. Hasta el 20-11-2026
los secretos del despliegue sí tenían procedimiento de cifrado y copia fuera
—está en la sección siguiente, y es correcto— y la base, que es el dato
sensible de verdad, se quedaba en claro en el disco del servidor.

Y un respaldo guardado en el mismo disco que la base cubre el borrado
accidental y la migración mal hecha, que son los casos frecuentes, pero **no
cubre el único irreversible**: que ese disco no vuelva. ADR-002 acepta
explícitamente perder el trabajo del día; no decía qué pasa si no hay disco al
que volver.

### Cómo llegan estas variables al respaldo

Las `SICOT_RESPALDO_*` se escriben en el **`.env` del proyecto**
(`/home/medialab/sicot/.env` en el servidor del Centro) y el propio
`scripts/respaldo-sicot.sh` las lee de ahí.

Esto no fue siempre así, y conviene saberlo porque el fallo era silencioso:
hasta el 02-12-2026 este documento decía lo mismo, pero no era verdad. La unidad
que corre el respaldo —`scripts/systemd/sicot-respaldo.service`— pasa sus
variables con líneas `Environment=`, y ninguna unidad del proyecto usa
`EnvironmentFile`, así que esas líneas del `.env` nunca llegaban al script.
Quien seguía estas instrucciones importaba su clave pública, escribía la
variable y se quedaba con los respaldos **sin cifrar creyendo que estaban
cifrados**; el aviso existía, pero iba al log del servicio, que nadie lee a
diario.

Dos reglas que se derivan de cómo se arregló:

- **Solo se leen las variables que empiezan por `SICOT_RESPALDO_`.** El `.env`
  no puede, por tanto, redefinir `PATH` ni nada ajeno al respaldo.
- **El entorno manda sobre el archivo.** Un `Environment=` de la unidad o un
  `VAR=x ./scripts/respaldo-sicot.sh` siguen ganando, así que se puede probar
  una configuración distinta sin tocar el `.env`.

Se hizo en el script y no con `EnvironmentFile=` en la unidad para que una
corrida a mano y una del temporizador hagan lo mismo —si no, lanzarlo a mano
para comprobar el cifrado habría dejado un volcado en claro— y para que
`JWT_SECRET` y `DB_PASSWORD` no entren en el entorno de la unidad, donde
`systemctl show` los mostraría.

### Cifrado: con clave pública (recomendado)

En el servidor queda solo la clave **pública**, así que quien se lleve el disco
no puede descifrar nada. La privada vive donde viva el técnico.

```bash
gpg --import clave-publica-del-tecnico.asc        # para el respaldo diario
sudo gpg --import clave-publica-del-tecnico.asc   # para el previo a cada actualización
```

Los dos llaveros hacen falta porque los dos respaldos los corren usuarios
distintos: el diario, el dueño del clon (`sicot-respaldo.service`); el que se
hace antes de cada despliegue, root (`sicot-auto-actualizar.service`). Si root
no puede cifrar, ese respaldo falla y el auto-actualizador **no despliega**
(ADR-002): es lo correcto, pero el servidor se queda en la versión anterior
hasta que se importe la clave.

Y en el `.env` del servidor (el script lee de ahí solo las líneas
`SICOT_RESPALDO_*`, sin ejecutar el archivo):

```
SICOT_RESPALDO_GPG_DESTINATARIO=quien.lo.arregla@ejemplo.co
```

### Cifrado: con frase de paso (más fácil, peor)

Cifrado simétrico AES-256 con la frase leída de un archivo. La frase queda en el
**mismo equipo** que el respaldo, así que esto protege el destino remoto y no el
servidor. Sirve cuando el servidor ya se considera de confianza.

```bash
sudo install -d -m 700 -o "$USER" /etc/sicot   # la carpeta también: con 700 de root, el dueño del clon no entra
sudo sh -c 'openssl rand -base64 32 > /etc/sicot/respaldo.pass'
sudo chmod 600 /etc/sicot/respaldo.pass
sudo chown "$USER" /etc/sicot/respaldo.pass   # quien corre el respaldo diario
```

```
SICOT_RESPALDO_GPG_CLAVE_ARCHIVO=/etc/sicot/respaldo.pass
```

> **Guarde una copia de esa frase fuera del servidor.** Sin ella el respaldo no
> se puede restaurar, y entonces no es un respaldo: es un archivo.

### Copia fuera del servidor

Destino de `rsync`: otro disco montado, o un destino por SSH.

```
SICOT_RESPALDO_DESTINO_REMOTO=/mnt/respaldos/sicot/
SICOT_RESPALDO_DESTINO_REMOTO=respaldos@otro-equipo:/srv/sicot/
```

La copia remota la hace solo el respaldo diario. El que corre el
auto-actualizador antes de cada despliegue se queda en el servidor a propósito
(`SICOT_RESPALDO_SOLO_LOCAL=1`): su trabajo es permitir volver atrás si la
versión nueva no arranca, y para eso basta la copia local; si dependiera de la
red o de una clave SSH de root, un corte de red bloquearía los despliegues.

Con SSH hace falta una clave **sin frase de paso** para el usuario que corre el
temporizador, porque nadie va a teclearla a las 2 de la mañana:

```bash
ssh-keygen -t ed25519 -N '' -f ~/.ssh/sicot-respaldo
ssh-copy-id -i ~/.ssh/sicot-respaldo.pub respaldos@otro-equipo
printf 'Host otro-equipo
  IdentityFile ~/.ssh/sicot-respaldo
' >> ~/.ssh/config
```

La cuenta del otro equipo debería poder **solo** escribir en esa carpeta: si
alguien compromete el servidor de SICOT, esa clave es lo que le abre el destino
de los respaldos.

### El orden importa

El script cifra **después** de verificar el volcado, y no antes. La verificación
necesita *leer* el archivo con `pg_restore`, y un archivo cifrado no se puede
leer: cifrar primero dejaría el script «verificando» algo que ningún
`pg_restore` puede abrir, es decir sin verificar nada y sin que se notara.

Si el cifrado falla, el volcado **en claro se conserva** y el script sale con
error. Perder el respaldo por un fallo del cifrado sería cambiar un problema de
confidencialidad por uno de disponibilidad, que es peor.

### Restaurar un respaldo cifrado

Se descifra a un archivo temporal y se restaura como cualquier otro (ver
«Restauración» más abajo):

```bash
gpg -d /var/backups/sicot/sicot-20261120-020000.dump.gpg > /tmp/sicot.dump
# ...restaurar desde /tmp/sicot.dump...
shred -u /tmp/sicot.dump     # o rm, si shred no está
```

El archivo descifrado tiene todo lo que el cifrado protegía: bórrelo en cuanto
termine.

### La vigilancia del backend ya los reconoce

`VigilanciaDelRespaldo` cuenta los `.dump` **y los `.dump.gpg`** con contenido.
Importa decirlo: si no los contara, encender el cifrado habría dejado el
directorio lleno de respaldos correctos y al sistema avisando cada día de que no
hay ninguno, hasta que alguien apagara el aviso por ruidoso — el fallo que esa
clase existe para evitar, provocado por el control que iba a mejorar el
respaldo.

## Lo que el respaldo de la base no cubre

Dos cosas viven fuera de PostgreSQL y no se pueden volver a generar iguales. Se
guardan **una vez al instalar, y otra vez cada vez que cambien**, cifradas y
fuera del servidor (si el disco falla, una copia guardada en él no sirve):

| Qué | Por qué importa |
| --- | --- |
| El `.env` | No guarda datos, pero sin él hay que volver a generar todos los secretos y rehacer la configuración antes de que el servidor arranque |
| La autoridad de certificados de Caddy (`/data/caddy/pki/authorities/local` en el volumen `sicot_caddy_data`) | Es la raíz que se instaló a mano en cada teléfono y equipo (INSTALACION.md). Si se pierde, Caddy crea otra al arrancar y ninguno vuelve a conectar hasta reinstalarla en todos |

Desde la carpeta del proyecto en el servidor (con `COMPOSE_FILE` en el `.env`,
ver INSTALACION.md, paso 1):

```bash
docker compose cp proxy:/data/caddy/pki/authorities/local ./ca-sicot
tar czf - .env ca-sicot | gpg --symmetric --cipher-algo AES256   -o sicot-secretos-$(date +%Y%m%d).tar.gz.gpg
rm -rf ca-sicot
```

`gpg` pide una frase de paso: guárdela por separado del archivo. Copie el
`.gpg` fuera del servidor y bórrelo de él.

Para devolver la autoridad a un servidor reinstalado, antes de que los teléfonos
intenten conectar:

```bash
gpg -d sicot-secretos-AAAAMMDD.tar.gz.gpg | tar xzf -
docker compose cp ./ca-sicot/. proxy:/data/caddy/pki/authorities/local/
docker compose exec proxy rm -rf /data/caddy/certificates/local
docker compose restart proxy
rm -rf ca-sicot
```

El `rm` de en medio borra el certificado del sitio que Caddy ya hubiera emitido
con la autoridad nueva; sin él lo seguiría sirviendo hasta renovarlo, y los
teléfonos lo rechazarían mientras tanto. Al reiniciar, Caddy emite otro con la
autoridad restaurada.

## Procedimiento manual

Sigue siendo válido y es el que conviene correr a mano antes de cualquier
operación riesgosa: una migración nueva, una actualización de versión, limpieza
de datos, etc.

Asume que la base corre en el contenedor `sicot-db` (ver `docker-compose.yml`).
Si corre sin Docker, cambiar `docker exec sicot-db` por el `psql`/`pg_dump`
nativo apuntando a `localhost:5432`.

## Backup

```bash
docker exec sicot-db pg_dump -U sicot -d sicot -F c -f /tmp/sicot.dump
docker cp sicot-db:/tmp/sicot.dump ./sicot-backup-$(date +%Y%m%d-%H%M).dump
```

`-F c` usa el formato "custom" de Postgres (comprimido, permite restaurar
tablas individuales) en vez de SQL plano.

## Restauración

⚠️ Esto sobrescribe los datos actuales de la base `sicot`. Confirmar que es
lo que se quiere antes de correrlo — no hay deshacer.

```bash
docker cp ./sicot-backup-XXXXXXXX-XXXX.dump sicot-db:/tmp/restore.dump
docker exec sicot-db pg_restore -U sicot -d sicot --clean --if-exists /tmp/restore.dump
```

`--clean --if-exists` hace que `pg_restore` borre los objetos existentes
antes de recrearlos, para que la restauración funcione aunque la base ya
tenga el esquema de Flyway aplicado.

## Verificación después de restaurar

```bash
docker exec sicot-db psql -U sicot -d sicot -c "SELECT count(*) FROM contratos;"
docker compose logs backend | grep -i flyway
```

El backend valida el esquema contra las migraciones de Flyway al arrancar
(`spring.jpa.hibernate.ddl-auto=validate`) — si la base restaurada no
coincide con el historial de migraciones esperado, el backend se niega a
arrancar en vez de correr con un esquema inconsistente. Revisar los logs si
eso pasa.

## Qué falta (fuera de alcance de este documento)

- Subir los backups a un almacenamiento fuera de la misma máquina (si el
  disco del servidor falla, un backup guardado ahí mismo no sirve).
